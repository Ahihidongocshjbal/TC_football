-- Truechip Football Championship: Admin + persistent rules
-- Run this entire script in Supabase Dashboard > SQL Editor.
create table if not exists public.admin_users (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
create table if not exists public.site_content (
  content_key text primary key,
  content_html text not null default '',
  content_markdown text,
  updated_at timestamptz not null default now()
);
alter table public.admin_users enable row level security;
alter table public.site_content enable row level security;
drop policy if exists "Admins can read their own admin record" on public.admin_users;
create policy "Admins can read their own admin record" on public.admin_users for select to authenticated using (user_id = auth.uid());
drop policy if exists "Anyone can read published site content" on public.site_content;
create policy "Anyone can read published site content" on public.site_content for select to anon, authenticated using (content_key = 'rules');
drop policy if exists "Admins can insert site content" on public.site_content;
create policy "Admins can insert site content" on public.site_content for insert to authenticated with check (exists (select 1 from public.admin_users a where a.user_id = auth.uid()));
drop policy if exists "Admins can update site content" on public.site_content;
create policy "Admins can update site content" on public.site_content for update to authenticated using (exists (select 1 from public.admin_users a where a.user_id = auth.uid())) with check (exists (select 1 from public.admin_users a where a.user_id = auth.uid()));
-- SQL grants are required in addition to RLS policies.
grant usage on schema public to anon, authenticated;
grant select on public.site_content to anon, authenticated;
grant insert, update on public.site_content to authenticated;
grant select on public.admin_users to authenticated;

-- No public INSERT/UPDATE/DELETE policy is intentionally created for admin_users.
-- After creating the Auth user in Supabase, add that user's UUID to admin_users.

notify pgrst, 'reload schema';
