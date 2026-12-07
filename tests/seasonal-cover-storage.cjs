const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript');
function load({missing=false,uploadError=false,remoteType='image/png',remoteStatus=200,size=4}={}){
 const events=[],exports={};const prefix='https://test.supabase.co/storage/v1/object/public/seasonal-images/';
 const bucket={getPublicUrl:path=>({data:{publicUrl:prefix+path}}),upload:async(path,bytes)=>{events.push(['upload',path,bytes.byteLength]);return {error:uploadError?Error('upload failed'):null}},download:async path=>{events.push(['readback',path]);return missing?{error:Error('Object not found')}:{data:{size}}}};
 vm.runInNewContext(ts.transpileModule(fs.readFileSync('lib/seasonalCoverStorage.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,{exports,require:()=>({supabase:{storage:{from:name=>{assert.equal(name,'seasonal-images');return bucket}}}}),URL,Date,Math,AbortController,setTimeout,clearTimeout,fetch:async()=>new Response(new Uint8Array(4),{status:remoteStatus,headers:{'Content-Type':remoteType}})});
 return {exports,events,prefix};
}
test('mobile upload returns a public server URL only after successful readback',async()=>{
 const f=load();const url=await f.exports.uploadSeasonalCover(new ArrayBuffer(4));assert.ok(url.startsWith(f.prefix));assert.deepEqual(f.events.map(e=>e[0]),['upload','readback']);
});
test('missing managed cover cannot be saved as a successful image',async()=>{
 const f=load({missing:true});await assert.rejects(f.exports.persistSeasonalCover(f.prefix+'lost.jpg'),/баталгаажуулж/);assert.equal(f.events[0][0],'readback');
});
test('upload response without persistent object cannot report success',async()=>{
 const f=load({missing:true});await assert.rejects(f.exports.uploadSeasonalCover(new ArrayBuffer(4)),/баталгаажуулж/);
});
test('external URL is copied to managed Storage instead of saving its expiring URL',async()=>{
 const f=load();const url=await f.exports.persistSeasonalCover('https://image.example/cover.png?expires=soon');assert.ok(url.startsWith(f.prefix));assert.deepEqual(f.events.map(e=>e[0]),['upload','readback']);
});
test('phone temporary URLs and HTML error responses cannot become cover URLs',async()=>{
 for(const input of ['file:///phone/photo.jpg','blob:https://example/test'])await assert.rejects(load().exports.persistSeasonalCover(input));
 const f=load({remoteType:'text/html'});await assert.rejects(f.exports.persistSeasonalCover('https://example/404.jpg'));assert.equal(f.events.length,0);
});
test('failed upload and size mismatch are surfaced without returning a URL',async()=>{
 await assert.rejects(load({uploadError:true}).exports.uploadSeasonalCover(new ArrayBuffer(4)),/upload failed/);
 await assert.rejects(load({size:3}).exports.uploadSeasonalCover(new ArrayBuffer(4)),/баталгаажуулж/);
});
