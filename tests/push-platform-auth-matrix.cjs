const test=require('node:test'),assert=require('node:assert/strict'),fs=require('fs');const {PGlite}=require('@electric-sql/pglite');
test('16 Android/iOS × DAN/phone routes queue request to owner and approval to requester',async()=>{
 const db=new PGlite();try{
 await db.exec(`create role anon;create role authenticated;create role service_role;create schema auth;create schema net;create schema cron;
 create function auth.uid() returns uuid language sql as $$select null::uuid$$;
 create function net.http_post(url text,headers jsonb,body jsonb,timeout_milliseconds integer) returns bigint language sql as $$select 1::bigint$$;
 create function cron.schedule(text,text,text) returns bigint language sql as $$select 1::bigint$$;
 create table auth.users(id uuid primary key);
 create table public.users(id uuid primary key,expo_push_token text);
 create table public.rental_requests(id uuid primary key,owner_id uuid,requester_id uuid,status text,insurance_premium numeric default 0,insurance_status text);
 create table public.rental_reviews(request_id uuid,reviewer_id uuid,reviewed_user_id uuid);
 create table public.notifications(id uuid primary key default gen_random_uuid(),user_id uuid,title text,body text,is_read boolean,type text,related_id uuid,created_at timestamptz default now());`);
 await db.exec(fs.readFileSync('supabase/migrations/20261121000000_reliable_rental_push.sql','utf8'));
 await db.exec(fs.readFileSync('supabase/migrations/20261204001000_complete_rental_event_notifications.sql','utf8'));
 await db.exec(fs.readFileSync('supabase/migrations/20261204003000_repeat_rental_transition_push.sql','utf8'));
 const kinds=['android-dan','android-phone','ios-dan','ios-phone'];const uuid=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
 for(let n=0;n<8;n++){await db.query('insert into auth.users values($1)',[uuid(n+1)]);await db.query('insert into public.users values($1,null)',[uuid(n+1)]);await db.query('insert into public.push_devices(token,user_id) values($1,$2)',[`ExpoPushToken[synthetic-${n+1}]`,uuid(n+1)]);}
 let requests=0;
 for(let from=0;from<4;from++)for(let to=0;to<4;to++){
  const sender=from+1,owner=from===to?to+5:to+1,rid=uuid(100+requests++);
  await db.query("insert into rental_requests(id,owner_id,requester_id,status) values($1,$2,$3,'pending')",[rid,uuid(owner),uuid(sender)]);
  let r=await db.query('select q.user_id,q.token,q.url,n.type from rental_push_queue q join notifications n on n.id=q.notification_id where n.related_id=$1',[rid]);
  assert.equal(r.rows.length,1,`${kinds[from]} -> ${kinds[to]} request`);assert.equal(r.rows[0].user_id,uuid(owner));assert.equal(r.rows[0].token,`ExpoPushToken[synthetic-${owner}]`);assert.ok(r.rows[0].url.endsWith(rid));
  await db.query("update rental_requests set status='approved' where id=$1",[rid]);
  r=await db.query("select q.user_id,q.token from rental_push_queue q join notifications n on n.id=q.notification_id where n.related_id=$1 and n.type='rental_status'",[rid]);
  assert.equal(r.rows.length,1,`${kinds[to]} approval -> ${kinds[from]}`);assert.equal(r.rows[0].user_id,uuid(sender));assert.equal(r.rows[0].token,`ExpoPushToken[synthetic-${sender}]`);
  await db.query("update rental_requests set status='approved' where id=$1",[rid]);
  assert.equal((await db.query('select count(*)::int n from notifications where related_id=$1',[rid])).rows[0].n,2,'no duplicate on unchanged status');
  for(const [status,recipient] of [['handover_requested',owner],['in_rent',sender],['paid',owner],['completed',sender]]){
   await db.query('update rental_requests set status=$1 where id=$2',[status,rid]);
   const latest=await db.query('select user_id from notifications where related_id=$1',[rid]);
   assert.equal(latest.rows.at(-1).user_id,uuid(recipient),status+' recipient');
  }
  for(const [reviewer,reviewed] of [[owner,sender],[sender,owner]]){
   await db.query('insert into rental_reviews values($1,$2,$3)',[rid,uuid(reviewer),uuid(reviewed)]);
   const reviews=await db.query("select user_id from notifications where related_id=$1 and title='Танд үнэлгээ ирлээ'",[rid]);
   assert.equal(reviews.rows.at(-1).user_id,uuid(reviewed));
  }
  await db.query('insert into rental_reviews values($1,$2,$3)',[rid,uuid(999),uuid(owner)]);
  assert.equal((await db.query('select count(*)::int n from notifications where related_id=$1',[rid])).rows[0].n,8,'outsider review cannot notify');
 }
 assert.equal((await db.query('select count(*)::int n from rental_push_queue')).rows[0].n,128);
 await db.query("update rental_requests set status='approved' where id=$1",[uuid(100)]);
 for(const status of ['handover_requested','approved','handover_requested'])await db.query('update rental_requests set status=$1 where id=$2',[status,uuid(100)]);
 assert.equal((await db.query('select count(*)::int n from rental_push_queue')).rows[0].n,132,'real repeated transitions still notify');
 await db.query("update rental_requests set status='handover_requested' where id=$1",[uuid(100)]);
 assert.equal((await db.query('select count(*)::int n from rental_push_queue')).rows[0].n,132,'unchanged status still deduplicates');
 console.log('16 routes / 128 correctly addressed queued notifications; no external SMS/push sent');
 }finally{await db.close();}
});
