-- =========================================================================
-- 09Pay Additive Markup System Migration (Instant QR & T+1 QR)
-- Model:
--   Admin sets MD base rate (e.g. 0.30%)
--   MD sets DS markup (e.g. +0.40%) => DS Effective Rate = 0.70%
--   DS sets User markup (e.g. +0.30%) => User Final Charge = 1.00%
--   Direct Admin Users => 100% of charge retained by Admin
-- =========================================================================

-- 1. Add separate Instant & T+1 Markup columns on profiles
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS qr_markup_percent NUMERIC(5,2) DEFAULT 0.00;

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS qr_t1_markup_percent NUMERIC(5,2) DEFAULT 0.00;

-- 2. Backfill existing hierarchy markups safely from current effective rates
-- 2a. Distributors under Master Distributors
UPDATE public.profiles ds
SET
  qr_markup_percent = GREATEST(0, ROUND(COALESCE(ds.qr_charge_percent, 0) - COALESCE(md.qr_charge_percent, 0), 2)),
  qr_t1_markup_percent = GREATEST(0, ROUND(COALESCE(ds.qr_t1_charge_percent, 0) - COALESCE(md.qr_t1_charge_percent, 0), 2))
FROM public.profiles md
WHERE ds.role = 'distributor'
  AND COALESCE(ds.assigned_md_id, ds.parent_id) = md.id
  AND md.role = 'master_distributor';

-- 2b. Retailer Users under Distributors
UPDATE public.profiles u
SET
  qr_markup_percent = GREATEST(0, ROUND(COALESCE(u.qr_charge_percent, 0) - COALESCE(ds.qr_charge_percent, 0), 2)),
  qr_t1_markup_percent = GREATEST(0, ROUND(COALESCE(u.qr_t1_charge_percent, 0) - COALESCE(ds.qr_t1_charge_percent, 0), 2))
FROM public.profiles ds
WHERE u.role = 'user'
  AND COALESCE(u.assigned_ds_id, u.parent_id) = ds.id
  AND ds.role = 'distributor';

-- 2c. Retailer Users directly under Master Distributors (no DS)
UPDATE public.profiles u
SET
  qr_markup_percent = GREATEST(0, ROUND(COALESCE(u.qr_charge_percent, 0) - COALESCE(md.qr_charge_percent, 0), 2)),
  qr_t1_markup_percent = GREATEST(0, ROUND(COALESCE(u.qr_t1_charge_percent, 0) - COALESCE(md.qr_t1_charge_percent, 0), 2))
FROM public.profiles md
WHERE u.role = 'user'
  AND u.assigned_ds_id IS NULL
  AND COALESCE(u.assigned_md_id, u.parent_id) = md.id
  AND md.role = 'master_distributor';

-- 3. Cascade Recalculation RPC (keeps effective qr_charge_percent & qr_t1_charge_percent synced top-down)
CREATE OR REPLACE FUNCTION public.recalculate_qr_hierarchy_rates_rpc(p_root_id UUID DEFAULT NULL)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_updated_ds INTEGER := 0;
  v_updated_users INTEGER := 0;
BEGIN
  -- Level 1: Update Distributors under MD(s)
  UPDATE public.profiles ds
  SET
    qr_charge_percent = ROUND(COALESCE(md.qr_charge_percent, 0) + GREATEST(0, COALESCE(ds.qr_markup_percent, 0)), 2),
    qr_t1_charge_percent = ROUND(COALESCE(md.qr_t1_charge_percent, 0) + GREATEST(0, COALESCE(ds.qr_t1_markup_percent, 0)), 2),
    updated_at = NOW()
  FROM public.profiles md
  WHERE ds.role = 'distributor'
    AND COALESCE(ds.assigned_md_id, ds.parent_id) = md.id
    AND md.role = 'master_distributor'
    AND (p_root_id IS NULL OR md.id = p_root_id OR ds.id = p_root_id);

  GET DIAGNOSTICS v_updated_ds = ROW_COUNT;

  -- Level 2a: Update Retailer Users under Distributor(s)
  UPDATE public.profiles u
  SET
    qr_charge_percent = ROUND(COALESCE(ds.qr_charge_percent, 0) + GREATEST(0, COALESCE(u.qr_markup_percent, 0)), 2),
    qr_t1_charge_percent = ROUND(COALESCE(ds.qr_t1_charge_percent, 0) + GREATEST(0, COALESCE(u.qr_t1_markup_percent, 0)), 2),
    updated_at = NOW()
  FROM public.profiles ds
  WHERE u.role = 'user'
    AND COALESCE(u.assigned_ds_id, u.parent_id) = ds.id
    AND ds.role = 'distributor'
    AND (
      p_root_id IS NULL
      OR ds.id = p_root_id
      OR COALESCE(ds.assigned_md_id, ds.parent_id) = p_root_id
      OR u.id = p_root_id
    );

  GET DIAGNOSTICS v_updated_users = ROW_COUNT;

  -- Level 2b: Update Retailer Users directly under Master Distributor(s) (no DS)
  UPDATE public.profiles u
  SET
    qr_charge_percent = ROUND(COALESCE(md.qr_charge_percent, 0) + GREATEST(0, COALESCE(u.qr_markup_percent, 0)), 2),
    qr_t1_charge_percent = ROUND(COALESCE(md.qr_t1_charge_percent, 0) + GREATEST(0, COALESCE(u.qr_t1_markup_percent, 0)), 2),
    updated_at = NOW()
  FROM public.profiles md
  WHERE u.role = 'user'
    AND u.assigned_ds_id IS NULL
    AND COALESCE(u.assigned_md_id, u.parent_id) = md.id
    AND md.role = 'master_distributor'
    AND (p_root_id IS NULL OR md.id = p_root_id OR u.id = p_root_id);

  RETURN jsonb_build_object(
    'success', true,
    'updated_distributors', v_updated_ds,
    'updated_users', v_updated_users
  );
END;
$$;

-- 4. Update fetch_users_page_rpc to include qr_markup_percent & qr_t1_markup_percent
DROP FUNCTION IF EXISTS public.fetch_users_page_rpc(TEXT, TEXT, TEXT, INTEGER, INTEGER);

CREATE OR REPLACE FUNCTION public.fetch_users_page_rpc(
  p_role TEXT DEFAULT 'all',
  p_status TEXT DEFAULT 'all',
  p_search TEXT DEFAULT '',
  p_limit INTEGER DEFAULT 25,
  p_offset INTEGER DEFAULT 0
)
RETURNS TABLE (
  id UUID,
  full_name VARCHAR,
  first_name VARCHAR,
  middle_name VARCHAR,
  last_name VARCHAR,
  email VARCHAR,
  mobile_number VARCHAR,
  password VARCHAR,
  role VARCHAR,
  status VARCHAR,
  qr_charge_percent NUMERIC,
  qr_t1_charge_percent NUMERIC,
  qr_markup_percent NUMERIC,
  qr_t1_markup_percent NUMERIC,
  custom_offline_charge NUMERIC,
  wallet_balance NUMERIC,
  t1_wallet_balance NUMERIC,
  commission_balance NUMERIC,
  reference VARCHAR,
  user_code VARCHAR,
  home_address TEXT,
  firm_address TEXT,
  kyc_status VARCHAR,
  parent_id UUID,
  assigned_md_id UUID,
  assigned_ds_id UUID,
  profile_pic TEXT,
  has_profile_pic BOOLEAN,
  created_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ,
  total_count BIGINT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  WITH filtered AS (
    SELECT
      p.id,
      p.full_name,
      p.first_name,
      p.middle_name,
      p.last_name,
      p.email,
      p.mobile_number,
      p.password,
      p.role,
      p.status,
      p.qr_charge_percent,
      COALESCE(p.qr_t1_charge_percent, 0) AS qr_t1_charge_percent,
      COALESCE(p.qr_markup_percent, 0) AS qr_markup_percent,
      COALESCE(p.qr_t1_markup_percent, 0) AS qr_t1_markup_percent,
      p.custom_offline_charge,
      p.wallet_balance,
      COALESCE(p.t1_wallet_balance, 0) AS t1_wallet_balance,
      p.commission_balance,
      p.reference,
      p.user_code,
      p.home_address,
      p.firm_address,
      p.kyc_status,
      p.parent_id,
      p.assigned_md_id,
      p.assigned_ds_id,
      CASE
        WHEN p.profile_pic IS NOT NULL AND LENGTH(p.profile_pic) <= 512 THEN p.profile_pic
        ELSE NULL
      END AS profile_pic,
      (p.profile_pic IS NOT NULL AND p.profile_pic <> '') AS has_profile_pic,
      p.created_at,
      p.updated_at
    FROM public.profiles p
    WHERE (p_role IS NULL OR LOWER(p_role) = 'all' OR LOWER(p.role) = LOWER(p_role))
      AND (p_status IS NULL OR LOWER(p_status) = 'all' OR LOWER(p.status) = LOWER(p_status))
      AND (
        p_search IS NULL OR TRIM(p_search) = ''
        OR p.full_name ILIKE '%' || TRIM(p_search) || '%'
        OR p.mobile_number ILIKE '%' || TRIM(p_search) || '%'
        OR p.first_name ILIKE '%' || TRIM(p_search) || '%'
        OR p.last_name ILIKE '%' || TRIM(p_search) || '%'
        OR p.user_code ILIKE '%' || TRIM(p_search) || '%'
      )
  )
  SELECT
    f.*,
    COUNT(*) OVER() AS total_count
  FROM filtered f
  ORDER BY f.created_at DESC
  LIMIT GREATEST(COALESCE(p_limit, 25), 1)
  OFFSET GREATEST(COALESCE(p_offset, 0), 0);
$$;

GRANT EXECUTE ON FUNCTION public.recalculate_qr_hierarchy_rates_rpc(UUID) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.fetch_users_page_rpc(TEXT, TEXT, TEXT, INTEGER, INTEGER) TO anon, authenticated, service_role;
