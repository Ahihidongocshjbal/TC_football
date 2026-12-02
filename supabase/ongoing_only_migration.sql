-- ============================================================
-- TRUECHIP FOOTBALL: REMOVE THE UPCOMING SEASON STATE
-- Run once in Supabase SQL Editor after deploying the updated Admin files.
-- Safe to re-run.
-- ============================================================

-- Promote existing seasons that were previously saved as "upcoming".
-- They will now be available in the live-update selector and the Admin delete action.
update public.seasons
set status = 'ongoing',
    is_published = true,
    updated_at = now()
where status = 'upcoming';

-- ============================================================
-- END
-- ============================================================
