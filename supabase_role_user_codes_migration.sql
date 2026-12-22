-- ============================================================
-- 09Pay: Role-Based Sequential User IDs Migration
-- Updates existing accounts to:
--   admin              -> 09Pay_Admin01, 09Pay_Admin02, ... (Main Admin 7777077377 = 09Pay_Admin01)
--   master_distributor -> 09Pay_MD01, 09Pay_MD02, ...
--   distributor        -> 09Pay_DS01, 09Pay_DS02, ...
--   user               -> 09Pay_User01, 09Pay_User02, ...
-- Safe to run once in Supabase SQL Editor.
-- ============================================================

-- Step 1: Temporarily prefix existing user_code to avoid any UNIQUE constraint collisions during renumbering
UPDATE public.profiles
SET user_code = 'TMP_' || id::text;

-- Step 2: Assign clean sequential role-based IDs
WITH ranked AS (
  SELECT
    id,
    CASE LOWER(COALESCE(role, 'user'))
      WHEN 'admin' THEN '09Pay_Admin'
      WHEN 'master_distributor' THEN '09Pay_MD'
      WHEN 'distributor' THEN '09Pay_DS'
      ELSE '09Pay_User'
    END AS prefix,
    ROW_NUMBER() OVER (
      PARTITION BY LOWER(COALESCE(role, 'user'))
      ORDER BY
        CASE WHEN regexp_replace(COALESCE(mobile_number, ''), '\D', '', 'g') = '7777077377' THEN 0 ELSE 1 END,
        created_at ASC NULLS LAST,
        id ASC
    ) AS rn
  FROM public.profiles
)
UPDATE public.profiles p
SET user_code = r.prefix || LPAD(r.rn::text, 2, '0')
FROM ranked r
WHERE p.id = r.id;

-- Verify updated IDs
SELECT full_name, mobile_number, role, user_code
FROM public.profiles
ORDER BY role, user_code;
