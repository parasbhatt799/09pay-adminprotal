-- =========================================================================
-- 09Pay Performance Indexes, Paginated QR Fetch & Database Summary RPCs
-- 1. High-speed indexes for payment_requests & other transaction tables
-- 2. Paginated lightweight QR list RPC (excludes heavy Base64 screenshots)
-- 3. Database-level QR summary cards RPC (`get_qr_summary_rpc`)
-- 4. Database-level 6-service dashboard summary RPC (`get_dashboard_summary_rpc`)
-- Run this in Supabase SQL Editor
-- =========================================================================

-- 1. Performance Indexes
CREATE INDEX IF NOT EXISTS idx_payment_requests_created_at
  ON public.payment_requests(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_payment_requests_status_created
  ON public.payment_requests(status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_payment_requests_user_created
  ON public.payment_requests(user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_offline_bill_created_at
  ON public.offline_bill_requests(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_offline_bill_status_created
  ON public.offline_bill_requests(status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_bill_payments_created_at
  ON public.bill_payments(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_bill_payments_user_created
  ON public.bill_payments(user_id, created_at DESC);

-- =========================================================================
-- 2. Paginated QR Requests RPC (Excludes proof_image_url for instant load)
-- =========================================================================
CREATE OR REPLACE FUNCTION public.fetch_qr_requests_page_rpc(
  p_user_id UUID DEFAULT NULL,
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
  qr_code_id UUID,
  upi_id VARCHAR,
  amount NUMERIC,
  utr_number VARCHAR,
  last4_card VARCHAR,
  status VARCHAR,
  charge_percent NUMERIC,
  net_amount NUMERIC,
  remark TEXT,
  created_at TIMESTAMPTZ,
  has_proof BOOLEAN,
  total_count BIGINT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  WITH filtered AS (
    SELECT
      pr.id,
      pr.user_id,
      pr.user_name,
      pr.user_mobile,
      pr.qr_code_id,
      pr.upi_id,
      pr.amount,
      pr.utr_number,
      pr.last4_card,
      pr.status,
      pr.charge_percent,
      pr.net_amount,
      pr.remark,
      pr.created_at,
      (pr.proof_image_url IS NOT NULL AND pr.proof_image_url <> '') AS has_proof
    FROM public.payment_requests pr
    WHERE (p_user_id IS NULL OR pr.user_id = p_user_id)
      AND (p_status IS NULL OR LOWER(p_status) = 'all' OR LOWER(pr.status) = LOWER(p_status))
      AND (
        p_search IS NULL OR TRIM(p_search) = ''
        OR pr.user_name ILIKE '%' || TRIM(p_search) || '%'
        OR pr.user_mobile ILIKE '%' || TRIM(p_search) || '%'
        OR pr.utr_number ILIKE '%' || TRIM(p_search) || '%'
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

-- =========================================================================
-- 3. Database-Level QR Summary Cards RPC
-- =========================================================================
CREATE OR REPLACE FUNCTION public.get_qr_summary_rpc(p_user_id UUID DEFAULT NULL)
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT jsonb_build_object(
    'total_count', COUNT(*),
    'pending_count', COUNT(*) FILTER (WHERE pr.status = 'pending'),
    'approved_count', COUNT(*) FILTER (WHERE pr.status = 'approved'),
    'rejected_count', COUNT(*) FILTER (WHERE pr.status = 'rejected'),
    'pending_amount', COALESCE(SUM(pr.amount) FILTER (WHERE pr.status = 'pending'), 0),
    'approved_amount', COALESCE(SUM(pr.amount) FILTER (WHERE pr.status = 'approved'), 0),
    'rejected_amount', COALESCE(SUM(pr.amount) FILTER (WHERE pr.status = 'rejected'), 0),
    'net_credited_total', COALESCE(SUM(COALESCE(pr.net_amount, pr.amount)) FILTER (WHERE pr.status = 'approved'), 0),
    'approved_charge_total', COALESCE(
      SUM(
        CASE
          WHEN pr.net_amount IS NOT NULL THEN GREATEST(0, pr.amount - pr.net_amount)
          ELSE ROUND((pr.amount * COALESCE(pr.charge_percent, p.qr_charge_percent, 0)) / 100.0, 2)
        END
      ) FILTER (WHERE pr.status = 'approved'),
      0
    )
  )
  FROM public.payment_requests pr
  LEFT JOIN public.profiles p ON p.id = pr.user_id
  WHERE (p_user_id IS NULL OR pr.user_id = p_user_id);
$$;

-- =========================================================================
-- 4. Database-Level 6-Service Dashboard Summary RPC
-- =========================================================================
CREATE OR REPLACE FUNCTION public.get_dashboard_summary_rpc(
  p_user_id UUID DEFAULT NULL,
  p_start_date TIMESTAMPTZ DEFAULT NULL,
  p_end_date TIMESTAMPTZ DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
AS $$
DECLARE
  v_qr JSONB;
  v_offline JSONB;
  v_payout JSONB;
  v_verify JSONB;
  v_cc JSONB;
  v_bill JSONB;
  v_users_count BIGINT := 0;
BEGIN
  -- 1. QR Payments
  SELECT jsonb_build_object(
    'approved_count', COUNT(*) FILTER (WHERE pr.status = 'approved'),
    'pending_count', COUNT(*) FILTER (WHERE pr.status = 'pending'),
    'approved_amount', COALESCE(SUM(pr.amount) FILTER (WHERE pr.status = 'approved'), 0),
    'pending_amount', COALESCE(SUM(pr.amount) FILTER (WHERE pr.status = 'pending'), 0),
    'net_credited_total', COALESCE(SUM(COALESCE(pr.net_amount, pr.amount)) FILTER (WHERE pr.status = 'approved'), 0),
    'charge_total', COALESCE(
      SUM(
        CASE
          WHEN pr.net_amount IS NOT NULL THEN GREATEST(0, pr.amount - pr.net_amount)
          ELSE ROUND((pr.amount * COALESCE(pr.charge_percent, p.qr_charge_percent, 0)) / 100.0, 2)
        END
      ) FILTER (WHERE pr.status = 'approved'),
      0
    )
  ) INTO v_qr
  FROM public.payment_requests pr
  LEFT JOIN public.profiles p ON p.id = pr.user_id
  WHERE (p_user_id IS NULL OR pr.user_id = p_user_id)
    AND (p_start_date IS NULL OR pr.created_at >= p_start_date)
    AND (p_end_date IS NULL OR pr.created_at <= p_end_date);

  -- 2. Offline Bill Payments
  SELECT jsonb_build_object(
    'submitted_count', COUNT(*),
    'approved_count', COUNT(*) FILTER (WHERE status = 'approved'),
    'pending_count', COUNT(*) FILTER (WHERE status = 'pending'),
    'rejected_count', COUNT(*) FILTER (WHERE status = 'rejected'),
    'approved_amount', COALESCE(SUM(amount) FILTER (WHERE status = 'approved'), 0),
    'charge_total', COALESCE(SUM(charge_amount) FILTER (WHERE status = 'approved'), 0)
  ) INTO v_offline
  FROM public.offline_bill_requests
  WHERE (p_user_id IS NULL OR user_id = p_user_id)
    AND (p_start_date IS NULL OR created_at >= p_start_date)
    AND (p_end_date IS NULL OR created_at <= p_end_date);

  -- 3. Bank Payouts
  SELECT jsonb_build_object(
    'success_count', COUNT(*) FILTER (WHERE status = 'success'),
    'success_amount', COALESCE(SUM(amount) FILTER (WHERE status = 'success'), 0),
    'charge_total', COALESCE(SUM(user_charge) FILTER (WHERE status = 'success'), 0)
  ) INTO v_payout
  FROM public.payout_transactions
  WHERE (p_user_id IS NULL OR user_id = p_user_id)
    AND (p_start_date IS NULL OR created_at >= p_start_date)
    AND (p_end_date IS NULL OR created_at <= p_end_date);

  -- 4. Bank Verification (Penny Drop)
  SELECT jsonb_build_object(
    'success_count', COUNT(*) FILTER (WHERE status = 'success'),
    'failed_count', COUNT(*) FILTER (WHERE status <> 'success'),
    'fee_total', COALESCE(SUM(user_charge_deducted) FILTER (WHERE status = 'success'), 0)
  ) INTO v_verify
  FROM public.payout_verifications
  WHERE (p_user_id IS NULL OR user_id = p_user_id)
    AND (p_start_date IS NULL OR created_at >= p_start_date)
    AND (p_end_date IS NULL OR created_at <= p_end_date);

  -- 5. CC Bill Pay (8 Banks)
  SELECT jsonb_build_object(
    'success_count', COUNT(*) FILTER (WHERE status = 'success'),
    'success_amount', COALESCE(SUM(amount) FILTER (WHERE status = 'success'), 0),
    'charge_total', COALESCE(SUM(user_charge) FILTER (WHERE status = 'success'), 0)
  ) INTO v_cc
  FROM public.cc_bill_payments
  WHERE (p_user_id IS NULL OR user_id = p_user_id)
    AND (p_start_date IS NULL OR created_at >= p_start_date)
    AND (p_end_date IS NULL OR created_at <= p_end_date);

  -- 6. Live Bill Payments (BBPS)
  SELECT jsonb_build_object(
    'success_count', COUNT(*) FILTER (WHERE UPPER(status) = 'SUCCESS'),
    'success_amount', COALESCE(SUM(amount) FILTER (WHERE UPPER(status) = 'SUCCESS'), 0),
    'charge_total', COALESCE(SUM(COALESCE(charge_amount, 0)) FILTER (WHERE UPPER(status) = 'SUCCESS'), 0)
  ) INTO v_bill
  FROM public.bill_payments
  WHERE (p_user_id IS NULL OR user_id = p_user_id)
    AND (p_start_date IS NULL OR created_at >= p_start_date)
    AND (p_end_date IS NULL OR created_at <= p_end_date);

  IF p_user_id IS NULL THEN
    SELECT COUNT(*) INTO v_users_count FROM public.profiles WHERE role <> 'admin';
  END IF;

  RETURN jsonb_build_object(
    'qr', COALESCE(v_qr, '{}'::jsonb),
    'offline', COALESCE(v_offline, '{}'::jsonb),
    'payout', COALESCE(v_payout, '{}'::jsonb),
    'verify', COALESCE(v_verify, '{}'::jsonb),
    'cc_bill', COALESCE(v_cc, '{}'::jsonb),
    'live_bill', COALESCE(v_bill, '{}'::jsonb),
    'users_count', v_users_count
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.fetch_qr_requests_page_rpc(UUID, TEXT, TEXT, INTEGER, INTEGER) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_qr_summary_rpc(UUID) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_dashboard_summary_rpc(UUID, TIMESTAMPTZ, TIMESTAMPTZ) TO anon, authenticated, service_role;
