-- =========================================================================
-- 09Pay History Pagination Indexes & Database-Level Summary Card RPCs
-- Covers: Offline Bill, Live Bill (BBPS), Bank Payout, Penny Drop, CC Bill
-- Run this in Supabase SQL Editor
-- =========================================================================

-- 1. Ensure all history tables have high-speed sorting/filtering indexes
CREATE INDEX IF NOT EXISTS idx_payout_verifications_status_created
  ON public.payout_verifications(status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_bill_payments_status_created
  ON public.bill_payments(status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_payout_txns_created
  ON public.payout_transactions(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_cc_bill_created
  ON public.cc_bill_payments(created_at DESC);

-- =========================================================================
-- 2. Offline Bill History Summary Cards RPC
-- =========================================================================
CREATE OR REPLACE FUNCTION public.get_offline_bill_summary_rpc(
  p_user_id UUID DEFAULT NULL,
  p_start_date TIMESTAMPTZ DEFAULT NULL,
  p_end_date TIMESTAMPTZ DEFAULT NULL
)
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT jsonb_build_object(
    'total_count', COUNT(*),
    'pending_count', COUNT(*) FILTER (WHERE status = 'pending'),
    'approved_count', COUNT(*) FILTER (WHERE status = 'approved'),
    'rejected_count', COUNT(*) FILTER (WHERE status = 'rejected'),
    'pending_amount', COALESCE(SUM(amount) FILTER (WHERE status = 'pending'), 0),
    'approved_amount', COALESCE(SUM(amount) FILTER (WHERE status = 'approved'), 0),
    'rejected_amount', COALESCE(SUM(amount) FILTER (WHERE status = 'rejected'), 0),
    'approved_charge_total', COALESCE(SUM(charge_amount) FILTER (WHERE status = 'approved'), 0)
  )
  FROM public.offline_bill_requests
  WHERE (p_user_id IS NULL OR user_id = p_user_id)
    AND (p_start_date IS NULL OR created_at >= p_start_date)
    AND (p_end_date IS NULL OR created_at <= p_end_date);
$$;

-- =========================================================================
-- 3. Live Bill (BBPS) History Summary Cards RPC
-- =========================================================================
CREATE OR REPLACE FUNCTION public.get_live_bill_summary_rpc(p_user_id UUID DEFAULT NULL)
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT jsonb_build_object(
    'total_count', COUNT(*),
    'success_count', COUNT(*) FILTER (WHERE UPPER(status) = 'SUCCESS'),
    'pending_count', COUNT(*) FILTER (WHERE UPPER(status) = 'PENDING'),
    'failed_count', COUNT(*) FILTER (WHERE UPPER(status) = 'FAILED'),
    'total_volume', COALESCE(SUM(amount), 0),
    'success_amount', COALESCE(SUM(amount) FILTER (WHERE UPPER(status) = 'SUCCESS'), 0),
    'pending_amount', COALESCE(SUM(amount) FILTER (WHERE UPPER(status) = 'PENDING'), 0),
    'failed_amount', COALESCE(SUM(amount) FILTER (WHERE UPPER(status) = 'FAILED'), 0),
    'charge_total', COALESCE(SUM(COALESCE(charge_amount, 0)) FILTER (WHERE UPPER(status) = 'SUCCESS'), 0)
  )
  FROM public.bill_payments
  WHERE (p_user_id IS NULL OR user_id = p_user_id);
$$;

-- =========================================================================
-- 4. Bank Payout History Summary Cards RPC
-- =========================================================================
CREATE OR REPLACE FUNCTION public.get_payout_summary_rpc(p_user_id UUID DEFAULT NULL)
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT jsonb_build_object(
    'total_count', COUNT(*),
    'success_count', COUNT(*) FILTER (WHERE status = 'success'),
    'pending_count', COUNT(*) FILTER (WHERE status = 'pending'),
    'failed_count', COUNT(*) FILTER (WHERE status = 'failed'),
    'success_amount', COALESCE(SUM(amount) FILTER (WHERE status = 'success'), 0),
    'pending_amount', COALESCE(SUM(amount) FILTER (WHERE status = 'pending'), 0),
    'failed_amount', COALESCE(SUM(amount) FILTER (WHERE status = 'failed'), 0),
    'user_charge_total', COALESCE(SUM(user_charge) FILTER (WHERE status = 'success'), 0)
  )
  FROM public.payout_transactions
  WHERE (p_user_id IS NULL OR user_id = p_user_id);
$$;

-- =========================================================================
-- 5. Penny Drop Bank Verification History Summary Cards RPC
-- =========================================================================
CREATE OR REPLACE FUNCTION public.get_verification_summary_rpc(p_user_id UUID DEFAULT NULL)
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT jsonb_build_object(
    'total_count', COUNT(*),
    'success_count', COUNT(*) FILTER (WHERE status = 'success'),
    'failed_count', COUNT(*) FILTER (WHERE status <> 'success'),
    'user_fee_total', COALESCE(SUM(user_charge_deducted) FILTER (WHERE status = 'success'), 0),
    'api_fee_total', COALESCE(SUM(api_charge_deducted) FILTER (WHERE status = 'success'), 0)
  )
  FROM public.payout_verifications
  WHERE (p_user_id IS NULL OR user_id = p_user_id);
$$;

-- =========================================================================
-- 6. 8-Bank CC Bill Pay History Summary Cards RPC
-- =========================================================================
CREATE OR REPLACE FUNCTION public.get_cc_bill_summary_rpc(p_user_id UUID DEFAULT NULL)
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT jsonb_build_object(
    'total_count', COUNT(*),
    'success_count', COUNT(*) FILTER (WHERE status = 'success'),
    'pending_count', COUNT(*) FILTER (WHERE status = 'pending'),
    'failed_count', COUNT(*) FILTER (WHERE status = 'failed'),
    'success_amount', COALESCE(SUM(amount) FILTER (WHERE status = 'success'), 0),
    'pending_amount', COALESCE(SUM(amount) FILTER (WHERE status = 'pending'), 0),
    'failed_amount', COALESCE(SUM(amount) FILTER (WHERE status = 'failed'), 0),
    'user_charge_total', COALESCE(SUM(user_charge) FILTER (WHERE status = 'success'), 0)
  )
  FROM public.cc_bill_payments
  WHERE (p_user_id IS NULL OR user_id = p_user_id);
$$;

-- =========================================================================
-- 7. KYC Requests Indexes, Lightweight Paginated Fetch & Summary Cards RPC
-- =========================================================================
CREATE INDEX IF NOT EXISTS idx_kyc_requests_created_at
  ON public.kyc_requests(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_kyc_requests_status_created
  ON public.kyc_requests(status, created_at DESC);

CREATE OR REPLACE FUNCTION public.fetch_kyc_requests_page_rpc(
  p_status TEXT DEFAULT 'all',
  p_search TEXT DEFAULT '',
  p_limit INTEGER DEFAULT 25,
  p_offset INTEGER DEFAULT 0
)
RETURNS TABLE (
  id UUID,
  user_id UUID,
  user_name VARCHAR,
  user_mobile VARCHAR,
  first_name VARCHAR,
  middle_name VARCHAR,
  last_name VARCHAR,
  home_address TEXT,
  firm_address TEXT,
  pan_number VARCHAR,
  aadhaar_number VARCHAR,
  status VARCHAR,
  rejection_reason TEXT,
  created_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ,
  has_selfie BOOLEAN,
  has_pan_pic BOOLEAN,
  has_aadhaar_front BOOLEAN,
  has_aadhaar_back BOOLEAN,
  has_cheque BOOLEAN,
  total_count BIGINT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  WITH filtered AS (
    SELECT
      kr.id,
      kr.user_id,
      kr.user_name,
      kr.user_mobile,
      kr.first_name,
      kr.middle_name,
      kr.last_name,
      kr.home_address,
      kr.firm_address,
      kr.pan_number,
      kr.aadhaar_number,
      kr.status,
      kr.rejection_reason,
      kr.created_at,
      kr.updated_at,
      (kr.selfie_pic IS NOT NULL AND kr.selfie_pic <> '') AS has_selfie,
      (kr.pan_card_pic IS NOT NULL AND kr.pan_card_pic <> '') AS has_pan_pic,
      (kr.aadhaar_front_pic IS NOT NULL AND kr.aadhaar_front_pic <> '') AS has_aadhaar_front,
      (kr.aadhaar_back_pic IS NOT NULL AND kr.aadhaar_back_pic <> '') AS has_aadhaar_back,
      (kr.cheque_pic IS NOT NULL AND kr.cheque_pic <> '') AS has_cheque
    FROM public.kyc_requests kr
    WHERE (p_status IS NULL OR LOWER(p_status) = 'all' OR LOWER(kr.status) = LOWER(p_status))
      AND (
        p_search IS NULL OR TRIM(p_search) = ''
        OR kr.user_name ILIKE '%' || TRIM(p_search) || '%'
        OR kr.user_mobile ILIKE '%' || TRIM(p_search) || '%'
        OR kr.pan_number ILIKE '%' || TRIM(p_search) || '%'
        OR kr.aadhaar_number ILIKE '%' || TRIM(p_search) || '%'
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

CREATE OR REPLACE FUNCTION public.get_kyc_summary_rpc()
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT jsonb_build_object(
    'total_count', COUNT(*),
    'pending_count', COUNT(*) FILTER (WHERE LOWER(status) = 'pending'),
    'approved_count', COUNT(*) FILTER (WHERE LOWER(status) = 'approved'),
    'rejected_count', COUNT(*) FILTER (WHERE LOWER(status) = 'rejected')
  )
  FROM public.kyc_requests;
$$;

-- =========================================================================
-- 8. User Management (`profiles`) Indexes, Paginated Fetch & Summary RPC
-- =========================================================================
CREATE INDEX IF NOT EXISTS idx_profiles_created_at
  ON public.profiles(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_profiles_role_status_created
  ON public.profiles(role, status, created_at DESC);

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
  custom_offline_charge NUMERIC,
  wallet_balance NUMERIC,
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
      p.custom_offline_charge,
      p.wallet_balance,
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

CREATE OR REPLACE FUNCTION public.get_users_summary_rpc()
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT jsonb_build_object(
    'total_count', COUNT(*),
    'active_count', COUNT(*) FILTER (WHERE LOWER(status) <> 'suspended'),
    'suspended_count', COUNT(*) FILTER (WHERE LOWER(status) = 'suspended'),
    'admin_count', COUNT(*) FILTER (WHERE LOWER(role) = 'admin'),
    'user_count', COUNT(*) FILTER (WHERE LOWER(role) = 'user'),
    'distributor_count', COUNT(*) FILTER (WHERE LOWER(role) = 'distributor'),
    'md_count', COUNT(*) FILTER (WHERE LOWER(role) = 'master_distributor'),
    'total_wallet_balance', COALESCE(SUM(wallet_balance), 0)
  )
  FROM public.profiles;
$$;

GRANT EXECUTE ON FUNCTION public.get_offline_bill_summary_rpc(UUID, TIMESTAMPTZ, TIMESTAMPTZ) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_live_bill_summary_rpc(UUID) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_payout_summary_rpc(UUID) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_verification_summary_rpc(UUID) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_cc_bill_summary_rpc(UUID) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.fetch_kyc_requests_page_rpc(TEXT, TEXT, INTEGER, INTEGER) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_kyc_summary_rpc() TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.fetch_users_page_rpc(TEXT, TEXT, TEXT, INTEGER, INTEGER) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_users_summary_rpc() TO anon, authenticated, service_role;
