const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript');
function client(seed){
 let saved=seed,requests=0;const exports={};
 const source=fs.readFileSync('lib/phoneOtp.ts','utf8').replace(/^import .*\r?\n/gm,'');
 vm.runInNewContext(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,{exports,Date,JSON,Error,AsyncStorage:{getItem:async()=>saved,setItem:async(k,v)=>{saved=v},removeItem:async()=>{saved=null}},supabase:{functions:{invoke:async(name,{body})=>{requests++;return {data:body.action==='complete'?{ok:true}:{challengeId:'test-challenge'}}}}}});
 return {api:exports,count:()=>requests,stored:()=>saved};
}
test('reopening unexpired OTP resumes without sending another SMS',async()=>{
 const c=client();await c.api.requestPhoneOtp('+97699112233','signup');await c.api.resumeOrRequestPhoneOtp('+97699112233','signup');assert.equal(c.count(),1);
});
test('expired, different phone and different purpose do not reuse challenges',async()=>{
 for(const seed of [{phone:'+97699112233',purpose:'signup',expiresAt:0},{phone:'+97699112234',purpose:'signup',expiresAt:Date.now()+60000},{phone:'+97699112233',purpose:'recovery',expiresAt:Date.now()+60000}]){
 const c=client(JSON.stringify({...seed,challengeId:'old'}));await c.api.resumeOrRequestPhoneOtp('+97699112233','signup');assert.equal(c.count(),1);
 }
});
test('completion removes pending cache and never stores code or password',async()=>{
 const c=client();await c.api.requestPhoneOtp('+97699112233','signup');assert.doesNotMatch(c.stored(),/password|123456/);await c.api.completePhoneOtp('test-challenge','123456','synthetic-password');assert.equal(c.stored(),null);
});
