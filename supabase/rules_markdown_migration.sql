-- Truechip Football Championship: Markdown rules editor + site_content permissions
-- Run once in Supabase Dashboard > SQL Editor.
-- This migration is safe to run again.

ALTER TABLE public.site_content
  ADD COLUMN IF NOT EXISTS content_markdown text;

-- Postgres table privileges are separate from RLS policies.
-- RLS still restricts which rows/operations each role can access.
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT ON TABLE public.site_content TO anon, authenticated;
GRANT INSERT, UPDATE ON TABLE public.site_content TO authenticated;

-- The site_content admin policies query admin_users, so authenticated needs SELECT.
GRANT SELECT ON TABLE public.admin_users TO authenticated;

ALTER TABLE public.site_content ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_users ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anyone can read published site content" ON public.site_content;
CREATE POLICY "Anyone can read published site content"
  ON public.site_content
  FOR SELECT
  TO anon, authenticated
  USING (content_key = 'rules');

DROP POLICY IF EXISTS "Admins can insert site content" ON public.site_content;
CREATE POLICY "Admins can insert site content"
  ON public.site_content
  FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.admin_users AS a
      WHERE a.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Admins can update site content" ON public.site_content;
CREATE POLICY "Admins can update site content"
  ON public.site_content
  FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.admin_users AS a
      WHERE a.user_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.admin_users AS a
      WHERE a.user_id = auth.uid()
    )
  );

NOTIFY pgrst, 'reload schema';
