const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript');
test('account cleanup preserves shared banners, seasonal and site media',async()=>{
 const removed=[],acked=[];
 const buckets=['seasonal-images','banners','announcements','web-content','post-images','UserProfile','avatars','unknown'];
 const exports={};
 vm.runInNewContext(ts.transpileModule(fs.readFileSync('supabase/functions/_shared/accountDeletion.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,{exports,console});
 await exports.cleanDeletedAccountFiles({rpc:async()=>({data:buckets.map((bucket_id,i)=>({id:i,bucket_id,object_name:'synthetic'}))}),storage:{from:bucket=>({remove:async()=>{removed.push(bucket);return {}}})},from:()=>({delete:()=>({eq:async(_key,id)=>{acked.push(id);return {}}})})});
 assert.deepEqual(removed,['post-images','UserProfile','avatars']);assert.equal(acked.length,buckets.length);
});
