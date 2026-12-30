-- Minimal stand-in for the parts of a Supabase project that GO IRL migrations rely on.
-- For local and CI rebuild checks only. Never run it against a Supabase project.
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls; create role supabase_admin superuser; create role authenticator noinherit; create role supabase_auth_admin; create role supabase_storage_admin;
grant anon,authenticated,service_role to authenticator;
create schema extensions; create extension pgcrypto schema extensions; create extension unaccent schema extensions; create extension btree_gist;
set search_path to public,extensions;
grant usage on schema public,extensions to anon,authenticated,service_role;
alter default privileges in schema public grant all on tables to anon,authenticated,service_role;
alter default privileges in schema public grant all on functions to anon,authenticated,service_role;
alter default privileges in schema public grant all on sequences to anon,authenticated,service_role;
create schema auth; grant usage on schema auth to anon,authenticated,service_role;
create function auth.jwt() returns jsonb language sql stable as $$select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb$$;
create function auth.uid() returns uuid language sql stable as $$select nullif(auth.jwt()->>'sub','')::uuid$$;
create function auth.role() returns text language sql stable as $$select auth.jwt()->>'role'$$;
create table auth.users(id uuid primary key default gen_random_uuid(),email text,raw_user_meta_data jsonb,raw_app_meta_data jsonb,created_at timestamptz default now());
create table auth.identities(id uuid primary key default gen_random_uuid(),provider_id text,user_id uuid,provider text,identity_data jsonb);
create schema storage; grant usage on schema storage to anon,authenticated,service_role;
create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[],created_at timestamptz default now(),updated_at timestamptz default now(),owner uuid,avif_autodetection boolean);
create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text,owner uuid,owner_id text,metadata jsonb,created_at timestamptz default now(),updated_at timestamptz default now(),path_tokens text[]);
alter table storage.objects enable row level security;
create function storage.foldername(name text) returns text[] language sql immutable as $$select (string_to_array(name,'/'))[1:array_length(string_to_array(name,'/'),1)-1]$$;
create schema vault; create table vault.decrypted_secrets(id uuid,name text,decrypted_secret text);
create schema net; create function net.http_post(url text,body jsonb default '{}',params jsonb default '{}',headers jsonb default '{}',timeout_milliseconds int default 1000) returns bigint language sql as 'select 1::bigint';
create schema cron; create table cron.job(jobid bigserial primary key,jobname text,schedule text,command text,active boolean default true,database text,username text,nodename text,nodeport int);
create function cron.schedule(n text,s text,c text) returns bigint language sql as 'insert into cron.job(jobname,schedule,command) values(n,s,c) returning jobid';
create function cron.unschedule(j bigint) returns boolean language sql as 'delete from cron.job where jobid=j returning true';
create function cron.unschedule(n text) returns boolean language sql as 'delete from cron.job where jobname=n returning true';
create function cron.alter_job(job_id bigint,schedule text default null,command text default null,database text default null,username text default null,active boolean default null) returns void language sql as 'select';
create publication supabase_realtime;
