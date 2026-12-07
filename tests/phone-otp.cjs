const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript');
const {webcrypto}=require('node:crypto');
const ID='11111111-1111-4111-8111-111111111111';
async function run(body,state={}){
 let handler;const calls=[];
 const db={rpc:async(name,args)=>{calls.push({name,args});if(name==='reserve_phone_otp')return {data:state.reserveError?{error:state.reserveError}:{ok:true}};if(name==='claim_phone_otp')return {data:state.claimError?{error:state.claimError}:{ok:true,phone:'+97699112233',purpose:state.purpose??'signup',user_id:state.userId??null,completed:state.completed??false}};return {};},
 from:()=>({update:patch=>({eq:async()=>{calls.push({name:'update',patch});return {}}})}),
 auth:{admin:{createUser:async args=>{calls.push({name:'createUser',args});return state.createError?{error:Error('failed')}:{data:{user:{id:'synthetic-user'}}}},getUserById:async id=>{calls.push({name:'getUser',id});return {data:{user:{email:state.otherEmail?'other@example.com':'u97699112233@example.com'}}}},updateUserById:async(id,args)=>{calls.push({name:'changePassword',id,args});return {}}}}};
 let source=fs.readFileSync('supabase/functions/phone-otp/index.ts','utf8').replace(/^import .*\r?\n/gm,'');
 vm.runInNewContext(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,{serve:fn=>handler=fn,createClient:()=>db,Deno:{env:{get:()=>state.unconfigured?'': 'synthetic-server-secret-32-characters'}},crypto:webcrypto,TextEncoder,Uint8Array,Uint32Array,AbortSignal,Date,Response,console,
 fetch:async(url,opts)=>{calls.push({name:'sms',url,payload:JSON.parse(opts.body)});return new Response(JSON.stringify({success:!state.smsError}),{status:state.smsError?502:200})}});
 const response=await handler(new Request('https://test.invalid',{method:'POST',headers:{'content-type':'application/json','x-real-ip':'192.0.2.1'},body:JSON.stringify(body)}));
 return {status:response.status,data:await response.json(),calls};
}
const signup={action:'request',phone:'99112233',purpose:'signup',termsAccepted:true};
const complete={action:'complete',challengeId:ID,code:'123456',password:'synthetic-password'};
test('SMS signup validates phone and consent before provider call',async()=>{
 for(const body of [{...signup,phone:'123'},{...signup,termsAccepted:false}]){const r=await run(body);assert.equal(r.status,400);assert.equal(r.calls.length,0);}
});
test('phone duplicate, cooldown and rate limits prevent provider spend',async()=>{
 for(const reserveError of ['phone_registered','cooldown','rate_limited']){const r=await run(signup,{reserveError});assert.ok(r.status>=400);assert.equal(r.calls.some(c=>c.name==='sms'),false);}
});
test('only server generated hash goes to DB; OTP is not returned to client',async()=>{
 const r=await run(signup);assert.equal(r.status,200);assert.ok(r.data.challengeId);assert.equal(r.data.code,undefined);
 const reserve=r.calls.find(c=>c.name==='reserve_phone_otp');assert.match(reserve.args.p_hash,/^[0-9a-f]{64}$/);assert.equal(reserve.args.p_phone,'+97699112233');
 const sms=r.calls.find(c=>c.name==='sms');assert.equal(sms.payload.phone,'99112233');assert.match(sms.payload.message,/Arivly/);assert.match(sms.payload.message,/\b\d{6}\b/);assert.equal(r.calls.some(c=>c.name==='createUser'),false);
});
test('SMS provider rejection invalidates challenge without creating account',async()=>{
 const r=await run(signup,{smsError:true});assert.equal(r.status,502);assert.equal(r.calls.find(c=>c.name==='update').patch.failed,true);assert.equal(r.calls.some(c=>c.name==='createUser'),false);
});
test('missing server secrets fails closed without sending SMS',async()=>{const r=await run(signup,{unconfigured:true});assert.equal(r.status,503);assert.equal(r.calls.length,0);});
test('wrong, expired and busy OTP cannot create an account or reset password',async()=>{
 for(const claimError of ['invalid_code','code_expired','busy']){const r=await run(complete,{claimError});assert.equal(r.status,400);assert.equal(r.calls.some(c=>['createUser','changePassword'].includes(c.name)),false);}
});
test('valid SMS registration creates compatible phone/password account without DAN',async()=>{
 const r=await run(complete);assert.equal(r.data.ok,true);const created=r.calls.find(c=>c.name==='createUser');assert.equal(created.args.email,'u97699112233@example.com');assert.equal(created.args.user_metadata.auth_provider,'phone_otp');assert.equal(created.args.phone_confirm,true);assert.equal(r.calls.find(c=>c.name==='finish_phone_signup').args.p_user_id,'synthetic-user');
});
test('retry after committed account creation cannot overwrite existing password',async()=>{
 const r=await run(complete,{userId:'existing-verified-user'});assert.equal(r.data.ok,true);assert.equal(r.calls.some(c=>['createUser','changePassword'].includes(c.name)),false);
});
test('recovery updates only OTP-bound account with matching phone login',async()=>{
 const r=await run(complete,{purpose:'recovery',userId:'bound-user'});assert.equal(r.data.ok,true);assert.equal(r.calls.find(c=>c.name==='changePassword').id,'bound-user');
});
test('completed recovery retries do not reset password twice',async()=>{
 const r=await run(complete,{purpose:'recovery',userId:'bound-user',completed:true});assert.equal(r.data.ok,true);assert.equal(r.calls.some(c=>c.name==='changePassword'),false);
});
test('changed account cannot be recovered and lease is released',async()=>{
 const r=await run(complete,{purpose:'recovery',userId:'bound-user',otherEmail:true});assert.equal(r.status,503);assert.equal(r.calls.some(c=>c.name==='changePassword'),false);assert.equal(r.calls.at(-1).patch.leased_until,null);
});
test('creation failure releases lease and exposes no raw error',async()=>{
 const r=await run(complete,{createError:true});assert.equal(r.status,503);assert.equal(r.data.error,'phone_auth_unavailable');assert.equal(r.calls.at(-1).patch.leased_until,null);
});
