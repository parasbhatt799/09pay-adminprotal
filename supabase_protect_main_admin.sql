-- ============================================================
-- 09Pay: Protect Main Admin Account (7777077377) at DB Level
-- Prevents DELETE, SUSPEND, DEMOTION, or MOBILE NUMBER CHANGE
-- Run once in Supabase SQL Editor.
-- ============================================================

-- 1. Add is_protected column (idempotent)
ALTER TABLE public.profiles
ADD COLUMN IF NOT EXISTS is_protected BOOLEAN NOT NULL DEFAULT FALSE;

-- 2. Mark Main Admin (7777077377) as protected
UPDATE public.profiles
SET is_protected = TRUE,
    role = 'admin',
    status = 'active'
WHERE regexp_replace(COALESCE(mobile_number, ''), '\D', '', 'g') = '7777077377';

-- 3. Trigger function to enforce database-level immutability for Main Admin
CREATE OR REPLACE FUNCTION public.enforce_main_admin_protection()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_is_main_admin BOOLEAN;
BEGIN
  v_is_main_admin := (
    COALESCE(OLD.is_protected, FALSE) = TRUE
    OR regexp_replace(COALESCE(OLD.mobile_number, ''), '\D', '', 'g') = '7777077377'
  );

  IF NOT v_is_main_admin THEN
    IF TG_OP = 'DELETE' THEN
      RETURN OLD;
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Main Admin account (7777077377) is protected and cannot be deleted.';
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF COALESCE(NEW.is_protected, FALSE) = FALSE THEN
      RAISE EXCEPTION 'Main Admin protection flag cannot be removed.';
    END IF;

    IF LOWER(COALESCE(NEW.role, '')) <> 'admin' THEN
      RAISE EXCEPTION 'Main Admin role cannot be changed.';
    END IF;

    IF LOWER(COALESCE(NEW.status, '')) <> 'active' THEN
      RAISE EXCEPTION 'Main Admin account cannot be suspended or deactivated.';
    END IF;

    IF regexp_replace(COALESCE(NEW.mobile_number, ''), '\D', '', 'g') <> '7777077377' THEN
      RAISE EXCEPTION 'Main Admin mobile number (7777077377) is locked.';
    END IF;

    RETURN NEW;
  END IF;

  RETURN NEW;
END;
$$;

-- 4. Attach trigger to profiles table
DROP TRIGGER IF EXISTS trg_protect_main_admin ON public.profiles;
CREATE TRIGGER trg_protect_main_admin
BEFORE DELETE OR UPDATE ON public.profiles
FOR EACH ROW
EXECUTE FUNCTION public.enforce_main_admin_protection();
