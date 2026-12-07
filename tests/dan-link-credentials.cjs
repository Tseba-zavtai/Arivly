const {PGlite}=require('@electric-sql/pglite');const fs=require('fs'),assert=require('node:assert/strict');
(async()=>{const db=new PGlite();await db.exec(`create role anon;create role authenticated;create role service_role;create schema auth;create table auth.users(id uuid primary key,email text,encrypted_password text);create table public.users(id uuid primary key,phone text,dan_onboarding_completed_at timestamptz);create table public.dan_identities(user_id uuid primary key,verified_at timestamptz default now());`);
const id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
for(let n=1;n<=5;n++){await db.query('insert into auth.users values($1,$2,$3)',[id(n),n===2?'dan-fresh@identity.tureesly.invalid':n===4?'u97699112234@example.com':'u97699112233@example.com',n===3?'':n===2?null:'existing-hash']);await db.query('insert into public.users values($1,$2,null)',[id(n),n===2?null:'+97699112233']);}
await db.query('insert into public.dan_identities(user_id) values($1)',[id(1)]);
await db.exec(fs.readFileSync('supabase/migrations/20261203000000_skip_completed_phone_credentials_on_dan_link.sql','utf8'));
for(let n=2;n<=5;n++)await db.query('insert into public.dan_identities(user_id) values($1)',[id(n)]);
const r=await db.query('select id,dan_onboarding_completed_at from public.users order by id');assert.deepEqual(r.rows.map(x=>!!x.dan_onboarding_completed_at),[true,false,false,false,true]);
const before=(await db.query('select * from auth.users order by id')).rows;await db.query('update public.dan_identities set verified_at=now() where user_id=$1',[id(5)]);assert.deepEqual((await db.query('select * from auth.users order by id')).rows,before);
console.log('PASS: existing-link backfill, new phone link, fresh DAN onboarding, missing password, mismatched phone, unchanged credentials');await db.close();})().catch(e=>{console.error(e);process.exitCode=1});
