-- Prospect CRM: run once in your Supabase project (SQL Editor > New query > paste > Run).
-- Every row belongs to one signed-in user, and row-level security stops anyone
-- reading or changing another user's rows. Row contents are encrypted in the
-- browser, so even the project owner sees only ciphertext.

create table if not exists public.keyring (
  user_id    uuid primary key default auth.uid() references auth.users on delete cascade,
  salt       text not null,   -- password-derived key: salt, iv, wrapped data key
  iv         text not null,
  wrapped    text not null,
  rsalt      text not null,   -- recovery-code-derived key: salt, iv, wrapped data key
  riv        text not null,
  rwrapped   text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.vault (
  user_id    uuid not null default auth.uid() references auth.users on delete cascade,
  kind       text not null,  -- p prospect, c call, d document, s settings
  id         text not null check (length(id) <= 64),
  iv         text not null,
  data       text not null check (length(data) <= 200000),
  updated_at timestamptz not null default now(),
  primary key (user_id, kind, id)
);

alter table public.vault drop constraint if exists vault_kind_check;
alter table public.vault add constraint vault_kind_check check (kind in ('p', 'c', 'd', 's'));

alter table public.keyring enable row level security;
alter table public.vault   enable row level security;

drop policy if exists "own keyring" on public.keyring;
create policy "own keyring" on public.keyring for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

drop policy if exists "own vault" on public.vault;
create policy "own vault" on public.vault for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

revoke all on public.keyring, public.vault from anon;
grant select, insert, update, delete on public.keyring, public.vault to authenticated;

-- Documents: uploaded files, encrypted in the browser, in a private storage bucket.
-- Each user can only touch files under a folder named with their own user id.
insert into storage.buckets (id, name, public, file_size_limit)
values ('docs', 'docs', false, 52428800)
on conflict (id) do update set file_size_limit = excluded.file_size_limit;

drop policy if exists "own docs select" on storage.objects;
drop policy if exists "own docs insert" on storage.objects;
drop policy if exists "own docs update" on storage.objects;
drop policy if exists "own docs delete" on storage.objects;
create policy "own docs select" on storage.objects for select to authenticated
  using (bucket_id = 'docs' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "own docs insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'docs' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "own docs update" on storage.objects for update to authenticated
  using (bucket_id = 'docs' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'docs' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "own docs delete" on storage.objects for delete to authenticated
  using (bucket_id = 'docs' and (storage.foldername(name))[1] = (select auth.uid())::text);
