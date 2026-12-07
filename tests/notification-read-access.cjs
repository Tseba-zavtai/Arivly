const test=require('node:test'),assert=require('node:assert/strict'),fs=require('fs');const {PGlite}=require('@electric-sql/pglite');
test('actual migration allows own read acknowledgement only; recipient/content forgery and foreign reads are denied',async()=>{const db=new PGlite();try{
await db.exec(`create role anon;create role authenticated;create schema auth;grant usage on schema auth to authenticated;
create function auth.uid() returns uuid language sql as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
create table notifications(id int primary key,user_id uuid,title text,is_read boolean default false);alter table notifications enable row level security;
grant select,update on notifications to authenticated;create policy own_read on notifications for select to authenticated using(user_id=auth.uid());
insert into notifications(id,user_id,title) values(1,'00000000-0000-4000-8000-000000000001','own'),(2,'00000000-0000-4000-8000-000000000002','foreign');`);
await db.exec(fs.readFileSync('supabase/migrations/20261204002000_notification_read_and_realtime.sql','utf8'));
await db.exec(`set role authenticated;set test.uid='00000000-0000-4000-8000-000000000001'`);
assert.equal((await db.query('update notifications set is_read=true where id=1 returning id')).rows.length,1);
assert.equal((await db.query('update notifications set is_read=true where id=2 returning id')).rows.length,0);
assert.equal((await db.query('select * from notifications')).rows.length,1);
await assert.rejects(db.query("update notifications set title='forged' where id=1"),/permission denied/);
await assert.rejects(db.query("update notifications set user_id='00000000-0000-4000-8000-000000000002' where id=1"),/permission denied/);
await assert.rejects(db.query("insert into notifications(id,title)values(3,'fake')"),/permission denied/);
await db.exec('reset role;set role anon');await assert.rejects(db.query('update notifications set is_read=true'),/permission denied/);
}finally{await db.close()}});
