const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript');
const exportsOffer={};vm.runInNewContext(ts.transpileModule(fs.readFileSync('lib/googlePurchaseOffer.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,{exports:exportsOffer});
const select=exportsOffer.selectGooglePurchaseOffer;
const regular={offerId:null,offerToken:'regular',formattedPrice:'3,200₮'};
const member={offerId:'dan-verified',offerToken:'member',formattedPrice:'2,880₮',discountDisplayInfo:{percentageDiscount:10}};
test('Google selects DAN offer only for verified member and does not silently substitute base price',()=>{
 assert.equal(select([member,regular],false),regular);assert.equal(select([regular,member],true),member);
 assert.equal(select([regular],true),undefined);assert.equal(select([member],false),undefined);
 assert.equal(select([{...member,offerId:'other'}],true),undefined);
 assert.equal(select([{...member,discountDisplayInfo:{percentageDiscount:5}}],true),undefined);
 assert.equal(select([{...member,rentalDetailsAndroid:{}}],true),undefined);
 assert.equal(select([member,regular],true,'mn.tureestei.app.bump'),regular);
});
test('QPay keeps Pump regular while discounting other member plans',()=>{
 const exports={};vm.runInNewContext(ts.transpileModule(fs.readFileSync('lib/membershipPricing.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,{exports});
 assert.equal(exports.qpayMemberPrice(1200,true,'bump'),1200);
 assert.equal(exports.qpayMemberPrice(3200,true,'credit'),2880);
 assert.equal(exports.qpayMemberPrice(3200,false,'credit'),3200);
});
function verifier(allow=false){const exports={};vm.runInNewContext(ts.transpileModule(fs.readFileSync('supabase/functions/store-purchases/verification.ts','utf8').replace(/^import .*\r?\n/gm,''),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,{exports,Deno:{env:{get:()=>String(allow)}}});return exports;}
const purchase={productLineItem:[{productId:'mn.tureestei.app.credit1',productOfferDetails:{quantity:1,offerId:'dan-verified'}}],purchaseStateContext:{purchaseState:'PURCHASED'},orderId:'GPA.synthetic',obfuscatedExternalAccountId:'user',obfuscatedExternalProfileId:'intent',purchaseCompletionTime:'2026-12-02T04:00:00Z'};
test('Google V2 binds verified offer, SKU, account, single quantity and purchased state',()=>{
 const v=verifier();assert.equal(v.validateGoogleV2(purchase,'mn.tureestei.app.credit1','user').offerId,'dan-verified');
 for(const data of [{...purchase,purchaseStateContext:{purchaseState:'PENDING'}},{...purchase,obfuscatedExternalAccountId:'other'},
 {...purchase,productLineItem:[...purchase.productLineItem,...purchase.productLineItem]},
 {...purchase,productLineItem:[{...purchase.productLineItem[0],productOfferDetails:{quantity:2}}]},
 {...purchase,productLineItem:[{...purchase.productLineItem[0],productOfferDetails:{quantity:1,offerId:'unknown'}}]},
 {...purchase,productLineItem:[{...purchase.productLineItem[0],productOfferDetails:{quantity:1,rentOfferDetails:{}}}]},
 {...purchase,purchaseCompletionTime:'bad'}, {...purchase,testPurchaseContext:{fopType:'TEST'}}])assert.throws(()=>v.validateGoogleV2(data,'mn.tureestei.app.credit1','user'));
 assert.equal(verifier(true).validateGoogleV2({...purchase,testPurchaseContext:{fopType:'TEST'}},'mn.tureestei.app.credit1','user').environment,'Sandbox');
});
