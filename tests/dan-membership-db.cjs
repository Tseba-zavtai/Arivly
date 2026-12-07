const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {PGlite}=require('@electric-sql/pglite');
const uid='00000000-0000-4000-8000-000000000001',other='00000000-0000-4000-8000-000000000002',job='00000000-0000-4000-8000-000000000003';
test('DAN membership: monthly caps, discounts, signed-intent grants and refund lots',async t=>{
 const db=new PGlite();
 try{
 await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
 grant usage on schema public to anon,authenticated,service_role;
 create schema auth; create function auth.uid() returns uuid language sql as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 create table users(id uuid primary key,paid_post_credits integer default 0,free_post_credits integer default 2,available_post_credits integer default 2,
 post_credit_last_granted_month date default date_trunc('month',timezone('Asia/Ulaanbaatar',now()))::date,dan_verified_at timestamptz);
 create table dan_identities(user_id uuid primary key);
 create table jobs(id uuid primary key,posted_by_id uuid,deleted_at timestamptz,listing_expires_at timestamptz,is_active boolean,
 available_quantity integer,sponsored_until timestamptz,published_at timestamptz,updated_at timestamptz,bumped_at timestamptz,last_bumped_at timestamptz,bump_count integer default 0,is_sponsored boolean default false);
 create table qpay_service_orders(id uuid primary key default gen_random_uuid(),user_id uuid,status text default 'CREATING',job_id uuid,job_ids uuid[],plan_id text,amount integer,created_at timestamptz default now(),invoice_id text,qr_image text);
 insert into users(id) values('${uid}'),('${other}');
 insert into jobs(id,posted_by_id,listing_expires_at,is_active,available_quantity) values('${job}','${uid}',now()+interval '10 days',true,1);
 select set_config('request.jwt.claim.sub','${uid}',false);`);
 for(const file of ['20261030000000_store_purchases.sql','20261102000000_store_refund_inbox.sql','20261102000100_store_refund_entitlements.sql','20261202001000_dan_membership_benefits.sql','20261202002000_exclude_bump_from_dan_discount.sql']) await db.exec(fs.readFileSync('supabase/migrations/'+file,'utf8'));
 const refresh=async()=>(await db.query('select * from refresh_post_credit_balance()')).rows[0];
 const prepare=async(sku,platform='ios',target=null,user=uid)=>(await db.query('select prepare_store_purchase($1,$2,$3,$4) id',[user,platform,sku,target])).rows[0].id;
 const grant=async(id,sku,tx)=>(await db.query("select grant_verified_store_purchase($1,$2,'ios',$3,$4,'Production',now()) result",[uid,id,sku,tx])).rows[0].result;
 await t.test('phone resets to two; skipped months never accumulate and paid credits survive',async()=>{
   for(const f of [0,1,2]){
     await db.query("update users set free_post_credits=$1,paid_post_credits=4,available_post_credits=$1+4,post_credit_last_granted_month=(current_date-interval '3 months')::date where id=$2",[f,uid]);
     assert.deepEqual(await refresh(),{free_credits:2,paid_credits:4,total_credits:6});
     assert.deepEqual(await refresh(),{free_credits:2,paid_credits:4,total_credits:6});
   }
 });
 await t.test('forged public DAN timestamp does not grant private membership benefits',async()=>{
   await db.query('update users set dan_verified_at=now() where id=$1',[uid]);
   assert.equal((await db.query('select is_dan_benefit_eligible($1) yes',[uid])).rows[0].yes,false);
   await assert.rejects(prepare('mn.tureestei.app.credit1.dan'),/DAN_VERIFICATION_REQUIRED/);
 });
 await t.test('DAN link adds only two once; repeated refresh cannot replenish spent rights',async()=>{
   await db.query('update users set free_post_credits=1,available_post_credits=5 where id=$1',[uid]);
   await db.query('insert into dan_identities values($1)',[uid]);
   assert.deepEqual(await refresh(),{free_credits:3,paid_credits:4,total_credits:7});
   assert.equal((await refresh()).free_credits,3);
   await db.query('update users set free_post_credits=0,available_post_credits=4 where id=$1',[uid]);
   assert.equal((await refresh()).free_credits,0);
   await db.query("update users set post_credit_last_granted_month=(current_date-interval '1 month')::date where id=$1",[uid]);
   assert.deepEqual(await refresh(),{free_credits:4,paid_credits:4,total_credits:8});
 });
 await t.test('six QPay plans discount private DAN identities, Pump keeps regular price',async()=>{
   const plans={credit:3200,credit2:5200,credit3:7200,bump:1200,daily:4000,weekly:20000,monthly:60000};
   for(const [plan,base] of Object.entries(plans)){
     for(const [who,price] of [[uid,plan==='bump'?base:base*.9],[other,base]]){
       assert.equal((await db.query('select qpay_member_unit_price($1,$2) price',[who,plan])).rows[0].price,price);
     }
   }
   const o=(await db.query("select reserve_qpay_listing_order($1,array[$2::uuid],'bump') o",[uid,job])).rows[0].o;
   assert.equal(o.amount,1200);
   await db.query('delete from dan_identities where user_id=$1',[uid]);
   const pending=(await db.query("select reserve_qpay_listing_order($1,array[$2::uuid],'bump') o",[uid,job])).rows[0].o;
   assert.equal(pending.amount,1200);assert.equal(pending.reserved,false);
   await db.query('insert into dan_identities values($1)',[uid]);
   await db.query('delete from qpay_service_orders');
 });
 await t.test('six DAN SKUs preserve exact credit/duration grants and idempotent receipts',async()=>{
   for(const [product,n] of [['credit1',1],['credit2',2],['credit3',3],['sponsor1',1],['sponsor2',7],['sponsor3',30]]){
     await db.query('delete from store_purchase_intents where id not in(select intent_id from store_purchase_receipts)');
     await db.query("update store_purchase_intents set created_at=now()-interval '2 minutes'");
     const sku='mn.tureestei.app.'+product+'.dan',credit=product.startsWith('credit');
     await db.query('update jobs set sponsored_until=null,is_sponsored=false where id=$1',[job]);
     const before=(await db.query('select paid_post_credits p from users where id=$1',[uid])).rows[0].p;
     const id=await prepare(sku,'ios',credit?null:job);
     assert.equal((await grant(id,sku,'dan-'+product)).alreadyGranted,false);
     assert.equal((await grant(id,sku,'dan-'+product)).alreadyGranted,true);
     if(credit){
       assert.equal((await db.query('select paid_post_credits p from users where id=$1',[uid])).rows[0].p,before+n);
       assert.equal((await db.query('select remaining from store_credit_lots l join store_purchase_receipts r on r.id=l.receipt_id where r.intent_id=$1',[id])).rows[0].remaining,n);
     } else assert.equal((await db.query('select round(extract(epoch from(sponsored_until-now()))/86400)::int days from jobs where id=$1',[job])).rows[0].days,n);
   }
   await assert.rejects(prepare('mn.tureestei.app.credit1.dan','android'),/INVALID_SELECTION/);
 });
 await t.test('client roles cannot forge membership marker or invoke private pricing/grant functions',async()=>{
   await db.exec('grant select,update on users to authenticated; set role authenticated');
   try{
     await assert.rejects(db.query('update users set post_credit_monthly_allowance=2 where id=$1',[uid]),/MEMBERSHIP_SERVER_ONLY/);
     await assert.rejects(db.query('update users set dan_verified_at=null where id=$1',[uid]),/MEMBERSHIP_SERVER_ONLY/);
     await assert.rejects(db.query("select qpay_member_unit_price($1,'credit')",[uid]));
     await assert.rejects(db.query('select is_dan_benefit_eligible($1)',[uid]));
     await assert.rejects(prepare('mn.tureestei.app.credit1.dan'));
   } finally {await db.exec('reset role');}
 });
 await t.test('Google DAN offer must be authorized before checkout and match the verified receipt offer',async()=>{
   await db.query("update store_purchase_intents set created_at=now()-interval '2 minutes'");
   const args=[uid,'android','mn.tureestei.app.credit1',null,'dan-verified'];
   await assert.rejects(db.query('select prepare_store_purchase_offer($1,$2,$3,$4,$5)',[uid,'android','mn.tureestei.app.bump',job,'dan-verified']),/INVALID_SELECTION/);
   const id=(await db.query('select prepare_store_purchase_offer($1,$2,$3,$4,$5) id',args)).rows[0].id;
   await db.query('select validate_store_purchase_offer($1,$2,$3)',[uid,id,'dan-verified']);
   await assert.rejects(db.query('select validate_store_purchase_offer($1,$2,null)',[uid,id]),/PURCHASE_MISMATCH/);
   await assert.rejects(db.query('select validate_store_purchase_offer($1,$2,$3)',[other,id,'dan-verified']),/PURCHASE_MISMATCH/);
   await assert.rejects(db.query('select prepare_store_purchase_offer($1,$2,$3,$4,$5)',[other,...args.slice(1)]),/DAN_VERIFICATION_REQUIRED/);
   await db.query('delete from dan_identities where user_id=$1',[uid]);
   await db.query('select validate_store_purchase_offer($1,$2,$3)',[uid,id,'dan-verified']);
   await db.query('insert into dan_identities values($1)',[uid]);
 });
 } finally{await db.close();}
});
