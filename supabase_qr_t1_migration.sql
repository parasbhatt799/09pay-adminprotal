-- =========================================================================
-- 09Pay QR T+1 Module Migration & Atomic Settlement RPCs
-- 1. Separate T+1 User Charge Rate (qr_t1_charge_percent) & T+1 Wallet Balance (t1_wallet_balance)
-- 2. Dual Active QR Support (id=1 Instant QR, id=2 T+1 QR)
-- 3. Payment Requests T+1 Tagging, Holding Wallet, & Next-Day 11:00 AM IST Settlement
-- 4. Atomic Approve + Atomic Auto-Settle RPCs (Zero Double-Credit Guarantee)
-- Run this in Supabase SQL Editor
-- =========================================================================

-- 1. Profiles: Add T+1 QR Rate & T+1 Holding Wallet Balance
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS qr_t1_charge_percent NUMERIC(5,2) DEFAULT 0.00;

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS t1_wallet_balance NUMERIC(12,2) DEFAULT 0.00;

-- 2. QR Codes & Activation Logs: Add qr_type ('instant' | 't1')
ALTER TABLE public.qr_codes
  ADD COLUMN IF NOT EXISTS qr_type VARCHAR(15) NOT NULL DEFAULT 'instant';

ALTER TABLE public.qr_codes
  ADD COLUMN IF NOT EXISTS is_enabled BOOLEAN DEFAULT true;

ALTER TABLE public.qr_codes
  ADD COLUMN IF NOT EXISTS status VARCHAR(20) DEFAULT 'active';

ALTER TABLE public.qr_activation_logs
  ADD COLUMN IF NOT EXISTS qr_type VARCHAR(15) NOT NULL DEFAULT 'instant';

-- 3. Active QR Config: Support row id=1 (Instant) & id=2 (T+1)
ALTER TABLE public.active_qr_config DROP CONSTRAINT IF EXISTS single_row;
ALTER TABLE public.active_qr_config DROP CONSTRAINT IF EXISTS valid_qr_config_row;

ALTER TABLE public.active_qr_config
  ADD COLUMN IF NOT EXISTS is_online BOOLEAN DEFAULT true;

ALTER TABLE public.active_qr_config
  ADD COLUMN IF NOT EXISTS is_image_live BOOLEAN DEFAULT true;

ALTER TABLE public.active_qr_config
  ADD CONSTRAINT valid_qr_config_row CHECK (id IN (1, 2));

INSERT INTO public.active_qr_config (id, is_online, is_image_live)
VALUES (2, true, true)
ON CONFLICT (id) DO NOTHING;

-- 4. Payment Requests: Add qr_type & T+1 settlement tracking
ALTER TABLE public.payment_requests
  ADD COLUMN IF NOT EXISTS qr_type VARCHAR(15) NOT NULL DEFAULT 'instant';

ALTER TABLE public.payment_requests
  ADD COLUMN IF NOT EXISTS settlement_status VARCHAR(20) NOT NULL DEFAULT 'settled';

ALTER TABLE public.payment_requests
  ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ;

ALTER TABLE public.payment_requests
  ADD COLUMN IF NOT EXISTS settlement_at TIMESTAMPTZ;

ALTER TABLE public.payment_requests
  ADD COLUMN IF NOT EXISTS settled_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_payment_requests_qr_type_created
  ON public.payment_requests(qr_type, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_payment_requests_t1_due
  ON public.payment_requests(qr_type, status, settlement_status, settlement_at);

-- 4b. Commission Logs: Add qr_type ('instant' | 't1') & backfill from payment_requests
ALTER TABLE public.commission_logs
  ADD COLUMN IF NOT EXISTS qr_type VARCHAR(15) NOT NULL DEFAULT 'instant';

UPDATE public.commission_logs cl
SET qr_type = LOWER(COALESCE(pr.qr_type, 'instant'))
FROM public.payment_requests pr
WHERE cl.payment_request_id = pr.id
  AND LOWER(COALESCE(cl.qr_type, 'instant')) <> LOWER(COALESCE(pr.qr_type, 'instant'));

-- =========================================================================
-- 5. Atomic QR Approval RPC (Instant -> Main Wallet, T+1 -> T+1 Wallet until Next Day 11:00 AM IST)
-- =========================================================================
CREATE OR REPLACE FUNCTION public.approve_qr_payment_atomic(p_request_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_req public.payment_requests%ROWTYPE;
  v_user public.profiles%ROWTYPE;
  v_ds public.profiles%ROWTYPE;
  v_md public.profiles%ROWTYPE;

  v_ds_id UUID;
  v_md_id UUID;

  v_is_t1 BOOLEAN := false;
  v_qr_type TEXT := 'instant';
  v_charge_percent NUMERIC(5,2);
  v_gross_amount NUMERIC(12,2);
  v_total_user_charge NUMERIC(12,2);
  v_net_amount NUMERIC(12,2);
  v_new_wallet NUMERIC(12,2) := 0.00;
  v_new_t1_wallet NUMERIC(12,2) := 0.00;
  v_settlement_at TIMESTAMPTZ;

  v_ds_rate NUMERIC(5,2);
  v_md_rate NUMERIC(5,2);
  v_ds_comm_pct NUMERIC(5,2);
  v_md_comm_pct NUMERIC(5,2);
  v_ds_comm NUMERIC(12,2) := 0.00;
  v_md_comm NUMERIC(12,2) := 0.00;
  v_admin_net NUMERIC(12,2) := 0.00;
  v_updated_rows INTEGER := 0;
BEGIN
  -- Lock request row exclusively
  SELECT *
  INTO v_req
  FROM public.payment_requests
  WHERE id = p_request_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'Payment request not found.'
    );
  END IF;

  IF COALESCE(v_req.status, '') <> 'pending' THEN
    RETURN jsonb_build_object(
      'success', false,
      'already_processed', true,
      'status', v_req.status,
      'error', 'Request has already been ' || COALESCE(v_req.status, 'processed') || ' (double credit blocked).'
    );
  END IF;

  -- Lock user profile row
  SELECT *
  INTO v_user
  FROM public.profiles
  WHERE id = v_req.user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'User profile not found.'
    );
  END IF;

  v_qr_type := LOWER(COALESCE(v_req.qr_type, 'instant'));
  v_is_t1 := (v_qr_type = 't1');

  -- Use Instant rate OR T+1 rate based on qr_type
  v_charge_percent := CASE
    WHEN v_is_t1 THEN COALESCE(v_user.qr_t1_charge_percent, 0)
    ELSE COALESCE(v_user.qr_charge_percent, 0)
  END;

  v_gross_amount := ROUND(COALESCE(v_req.amount, 0), 2);
  v_total_user_charge := ROUND((v_gross_amount * v_charge_percent) / 100.0, 2);
  v_net_amount := ROUND(v_gross_amount - v_total_user_charge, 2);

  -- Resolve optional DS & MD
  v_ds_id := COALESCE(v_user.assigned_ds_id, v_user.parent_id);
  IF v_ds_id IS NOT NULL THEN
    SELECT *
    INTO v_ds
    FROM public.profiles
    WHERE id = v_ds_id AND role = 'distributor'
    FOR UPDATE;
  END IF;

  v_md_id := COALESCE(v_user.assigned_md_id, v_ds.assigned_md_id, v_ds.parent_id);
  IF v_md_id IS NOT NULL THEN
    SELECT *
    INTO v_md
    FROM public.profiles
    WHERE id = v_md_id AND role = 'master_distributor'
    FOR UPDATE;
  END IF;

  v_ds_rate := CASE
    WHEN v_ds.id IS NOT NULL THEN
      CASE WHEN v_is_t1 THEN COALESCE(v_ds.qr_t1_charge_percent, 0) ELSE COALESCE(v_ds.qr_charge_percent, 0) END
    ELSE v_charge_percent
  END;

  v_md_rate := CASE
    WHEN v_md.id IS NOT NULL THEN
      CASE WHEN v_is_t1 THEN COALESCE(v_md.qr_t1_charge_percent, 0) ELSE COALESCE(v_md.qr_charge_percent, 0) END
    ELSE v_ds_rate
  END;

  v_ds_comm_pct := CASE WHEN v_ds.id IS NOT NULL THEN GREATEST(0, v_charge_percent - v_ds_rate) ELSE 0 END;
  v_ds_comm := ROUND((v_gross_amount * v_ds_comm_pct) / 100.0, 2);

  v_md_comm_pct := CASE WHEN v_md.id IS NOT NULL THEN GREATEST(0, v_ds_rate - v_md_rate) ELSE 0 END;
  v_md_comm := ROUND((v_gross_amount * v_md_comm_pct) / 100.0, 2);

  v_admin_net := ROUND(v_total_user_charge - v_ds_comm - v_md_comm, 2);

  -- Next Day 11:00 AM IST for T+1; immediate NOW() for Instant
  IF v_is_t1 THEN
    v_settlement_at := (((NOW() AT TIME ZONE 'Asia/Kolkata')::date + INTERVAL '1 day' + TIME '11:00:00') AT TIME ZONE 'Asia/Kolkata');
  ELSE
    v_settlement_at := NOW();
  END IF;

  -- Atomically flip status pending -> approved
  UPDATE public.payment_requests
  SET status = 'approved',
      qr_type = v_qr_type,
      charge_percent = v_charge_percent,
      net_amount = v_net_amount,
      approved_at = NOW(),
      settlement_status = CASE WHEN v_is_t1 THEN 'holding' ELSE 'settled' END,
      settlement_at = v_settlement_at,
      settled_at = CASE WHEN v_is_t1 THEN NULL ELSE NOW() END
  WHERE id = p_request_id
    AND status = 'pending';

  GET DIAGNOSTICS v_updated_rows = ROW_COUNT;
  IF v_updated_rows <> 1 THEN
    RAISE EXCEPTION 'Concurrent QR approval blocked for %', p_request_id;
  END IF;

  -- Credit User: Instant -> Main Wallet; T+1 -> T+1 Holding Wallet
  IF v_is_t1 THEN
    UPDATE public.profiles
    SET t1_wallet_balance = ROUND(COALESCE(t1_wallet_balance, 0) + v_net_amount, 2),
        updated_at = NOW()
    WHERE id = v_req.user_id
    RETURNING wallet_balance, t1_wallet_balance INTO v_new_wallet, v_new_t1_wallet;
  ELSE
    UPDATE public.profiles
    SET wallet_balance = ROUND(COALESCE(wallet_balance, 0) + v_net_amount, 2),
        updated_at = NOW()
    WHERE id = v_req.user_id
    RETURNING wallet_balance, t1_wallet_balance INTO v_new_wallet, v_new_t1_wallet;
  END IF;

  -- Credit Distributor & Master Distributor commissions
  IF v_ds.id IS NOT NULL AND v_ds_comm > 0 THEN
    UPDATE public.profiles
    SET wallet_balance = ROUND(COALESCE(wallet_balance, 0) + v_ds_comm, 2),
        commission_balance = ROUND(COALESCE(commission_balance, 0) + v_ds_comm, 2),
        updated_at = NOW()
    WHERE id = v_ds.id;
  END IF;

  IF v_md.id IS NOT NULL AND v_md_comm > 0 THEN
    UPDATE public.profiles
    SET wallet_balance = ROUND(COALESCE(wallet_balance, 0) + v_md_comm, 2),
        commission_balance = ROUND(COALESCE(commission_balance, 0) + v_md_comm, 2),
        updated_at = NOW()
    WHERE id = v_md.id;
  END IF;

  INSERT INTO public.commission_logs (
    payment_request_id,
    qr_type,
    user_id,
    user_name,
    user_mobile,
    amount,
    user_charge_percent,
    total_user_charge,
    ds_id,
    ds_name,
    ds_charge_percent,
    ds_commission_earned,
    md_id,
    md_name,
    md_charge_percent,
    md_commission_earned,
    admin_net_retained
  ) VALUES (
    v_req.id,
    v_qr_type,
    v_req.user_id,
    COALESCE(v_user.full_name, v_req.user_name),
    COALESCE(v_user.mobile_number, v_req.user_mobile),
    v_gross_amount,
    v_charge_percent,
    v_total_user_charge,
    v_ds.id,
    v_ds.full_name,
    v_ds_rate,
    v_ds_comm,
    v_md.id,
    v_md.full_name,
    v_md_rate,
    v_md_comm,
    v_admin_net
  )
  ON CONFLICT DO NOTHING;

  RETURN jsonb_build_object(
    'success', true,
    'request_id', v_req.id,
    'user_id', v_req.user_id,
    'qr_type', v_qr_type,
    'settlement_status', CASE WHEN v_is_t1 THEN 'holding' ELSE 'settled' END,
    'settlement_at', v_settlement_at,
    'gross_amount', v_gross_amount,
    'charge_percent', v_charge_percent,
    'total_user_charge', v_total_user_charge,
    'net_amount', v_net_amount,
    'new_wallet_balance', COALESCE(v_new_wallet, 0),
    'new_t1_wallet_balance', COALESCE(v_new_t1_wallet, 0),
    'ds_commission_earned', v_ds_comm,
    'md_commission_earned', v_md_comm
  );
END;
$$;

-- =========================================================================
-- 6. Atomic T+1 Settlement Release RPC (Moves Due T+1 Wallet -> Main Wallet at 11:00 AM+)
-- =========================================================================
CREATE OR REPLACE FUNCTION public.settle_due_t1_payments_atomic(p_user_id UUID DEFAULT NULL)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_rec RECORD;
  v_total_settled_amt NUMERIC(12,2) := 0.00;
  v_total_settled_cnt INTEGER := 0;
BEGIN
  -- Lock only due T+1 rows that are still in 'holding' state, settle per user atomically
  FOR v_rec IN
    WITH due_rows AS (
      SELECT id, user_id, COALESCE(net_amount, amount, 0) AS amt
      FROM public.payment_requests
      WHERE qr_type = 't1'
        AND status = 'approved'
        AND settlement_status = 'holding'
        AND settlement_at IS NOT NULL
        AND settlement_at <= NOW()
        AND (p_user_id IS NULL OR user_id = p_user_id)
      FOR UPDATE SKIP LOCKED
    ),
    updated_reqs AS (
      UPDATE public.payment_requests pr
      SET settlement_status = 'settled',
          settled_at = NOW()
      FROM due_rows dr
      WHERE pr.id = dr.id
      RETURNING dr.user_id, dr.amt
    )
    SELECT user_id, ROUND(SUM(amt), 2) AS release_amount, COUNT(*) AS row_count
    FROM updated_reqs
    GROUP BY user_id
  LOOP
    IF v_rec.user_id IS NOT NULL AND v_rec.release_amount > 0 THEN
      UPDATE public.profiles
      SET t1_wallet_balance = GREATEST(0, ROUND(COALESCE(t1_wallet_balance, 0) - v_rec.release_amount, 2)),
          wallet_balance = ROUND(COALESCE(wallet_balance, 0) + v_rec.release_amount, 2),
          updated_at = NOW()
      WHERE id = v_rec.user_id;

      v_total_settled_amt := v_total_settled_amt + v_rec.release_amount;
      v_total_settled_cnt := v_total_settled_cnt + v_rec.row_count;
    END IF;
  END LOOP;

  RETURN jsonb_build_object(
    'success', true,
    'settled_count', v_total_settled_cnt,
    'settled_amount', v_total_settled_amt
  );
END;
$$;

-- =========================================================================
-- 7. Updated Paginated QR Requests & Summary RPCs (Supports qr_type filter & T+1 fields)
-- =========================================================================
DROP FUNCTION IF EXISTS public.fetch_qr_requests_page_rpc(UUID, TEXT, TEXT, INTEGER, INTEGER);
DROP FUNCTION IF EXISTS public.fetch_qr_requests_page_rpc(UUID, TEXT, TEXT, INTEGER, INTEGER, TEXT);

CREATE OR REPLACE FUNCTION public.fetch_qr_requests_page_rpc(
  p_user_id UUID DEFAULT NULL,
  p_status TEXT DEFAULT 'all',
  p_search TEXT DEFAULT '',
  p_limit INTEGER DEFAULT 25,
  p_offset INTEGER DEFAULT 0,
  p_qr_type TEXT DEFAULT 'all'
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
  qr_type VARCHAR,
  settlement_status VARCHAR,
  approved_at TIMESTAMPTZ,
  settlement_at TIMESTAMPTZ,
  settled_at TIMESTAMPTZ,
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
      COALESCE(pr.qr_type, 'instant')::VARCHAR AS qr_type,
      COALESCE(pr.settlement_status, 'settled')::VARCHAR AS settlement_status,
      pr.approved_at,
      pr.settlement_at,
      pr.settled_at,
      pr.created_at,
      (pr.proof_image_url IS NOT NULL AND pr.proof_image_url <> '') AS has_proof
    FROM public.payment_requests pr
    WHERE (p_user_id IS NULL OR pr.user_id = p_user_id)
      AND (p_status IS NULL OR LOWER(p_status) = 'all' OR LOWER(pr.status) = LOWER(p_status))
      AND (p_qr_type IS NULL OR LOWER(p_qr_type) = 'all' OR LOWER(COALESCE(pr.qr_type, 'instant')) = LOWER(p_qr_type))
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
    'instant_count', COUNT(*) FILTER (WHERE COALESCE(pr.qr_type, 'instant') = 'instant'),
    't1_count', COUNT(*) FILTER (WHERE pr.qr_type = 't1'),
    't1_holding_count', COUNT(*) FILTER (WHERE pr.qr_type = 't1' AND pr.status = 'approved' AND pr.settlement_status = 'holding'),
    't1_holding_amount', COALESCE(SUM(COALESCE(pr.net_amount, pr.amount)) FILTER (WHERE pr.qr_type = 't1' AND pr.status = 'approved' AND pr.settlement_status = 'holding'), 0),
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
-- 8. Update fetch_users_page_rpc to include qr_t1_charge_percent & t1_wallet_balance
-- =========================================================================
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

-- Optional background pg_cron schedule (runs automatically if pg_cron is enabled on Supabase)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'cron') THEN
    PERFORM cron.schedule(
      '09pay_settle_due_t1_qr',
      '* * * * *',
      'SELECT public.settle_due_t1_payments_atomic(NULL);'
    );
  END IF;
EXCEPTION
  WHEN others THEN
    NULL;
END $$;

GRANT EXECUTE ON FUNCTION public.approve_qr_payment_atomic(UUID) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.settle_due_t1_payments_atomic(UUID) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.fetch_qr_requests_page_rpc(UUID, TEXT, TEXT, INTEGER, INTEGER, TEXT) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_qr_summary_rpc(UUID) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.fetch_users_page_rpc(TEXT, TEXT, TEXT, INTEGER, INTEGER) TO anon, authenticated, service_role;
