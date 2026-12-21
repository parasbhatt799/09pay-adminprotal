-- =========================================================================
-- 09Pay Master Wallet Statement (Passbook / Ledger) Migration
-- Features:
--   1. Unified `public.wallet_statement` table (Credits, Debits, Refunds, Commissions)
--   2. Linked Reference ID (`txn_ref_id`) so searching a failed Txn ID displays
--      BOTH the original DEBIT (FAILED) and its REFUND (REFUNDED) entry together
--   3. Exact Opening Balance -> Amount -> Closing Balance tracking inside every Atomic RPC
--   4. Fast server-side Pagination + Summary RPCs (`fetch_wallet_statement_page_rpc`,
--      `get_wallet_statement_summary_rpc`)
-- Run this complete script in Supabase SQL Editor.
-- =========================================================================

-- 1. Create `wallet_statement` Table
CREATE TABLE IF NOT EXISTS public.wallet_statement (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  user_name TEXT DEFAULT '',
  user_mobile TEXT DEFAULT '',
  user_role TEXT DEFAULT 'user',
  txn_ref_id TEXT NOT NULL,
  source_table TEXT DEFAULT '',
  source_id TEXT DEFAULT '',
  utr_number TEXT,
  service_type TEXT NOT NULL,     -- QR_INSTANT, QR_T1_HOLD, QR_T1_SETTLE, COMMISSION, LIVE_BILL, OFFLINE_BILL, BANK_PAYOUT, PENNY_DROP, CC_BILL, ADMIN_ADJUST
  entry_type TEXT NOT NULL,       -- CREDIT, DEBIT, REFUND
  txn_status TEXT NOT NULL DEFAULT 'SUCCESS', -- SUCCESS, PENDING, FAILED, REFUNDED, REJECTED, HOLDING
  base_amount NUMERIC(12,2) DEFAULT 0.00,
  charge_amount NUMERIC(12,2) DEFAULT 0.00,
  amount NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  opening_balance NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  closing_balance NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  remark TEXT DEFAULT '',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Indexes for fast ID search, user filtering, date filtering & pagination
CREATE INDEX IF NOT EXISTS idx_ws_user_created ON public.wallet_statement (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ws_txn_ref ON public.wallet_statement (txn_ref_id);
CREATE INDEX IF NOT EXISTS idx_ws_utr ON public.wallet_statement (utr_number);
CREATE INDEX IF NOT EXISTS idx_ws_created ON public.wallet_statement (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ws_service_entry_status ON public.wallet_statement (service_type, entry_type, txn_status);

-- Prevent duplicate REFUND statement entries for the same transaction
CREATE UNIQUE INDEX IF NOT EXISTS uniq_ws_single_refund
  ON public.wallet_statement (user_id, service_type, txn_ref_id, entry_type)
  WHERE entry_type = 'REFUND';

ALTER TABLE public.wallet_statement ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Allow public access wallet_statement') THEN
    CREATE POLICY "Allow public access wallet_statement" ON public.wallet_statement FOR ALL USING (true) WITH CHECK (true);
  END IF;
END $$;

-- Ensure bill_payments has optional columns used by Live Bill RPCs
ALTER TABLE public.bill_payments ADD COLUMN IF NOT EXISTS charge_amount NUMERIC(12,2) DEFAULT 0.00;
ALTER TABLE public.bill_payments ADD COLUMN IF NOT EXISTS refunded BOOLEAN DEFAULT false;
ALTER TABLE public.bill_payments ADD COLUMN IF NOT EXISTS failure_reason TEXT;

-- 2. Shared Helper: `_record_wallet_statement`
CREATE OR REPLACE FUNCTION public._record_wallet_statement(
  p_user_id UUID,
  p_user_name TEXT,
  p_user_mobile TEXT,
  p_user_role TEXT,
  p_txn_ref_id TEXT,
  p_source_table TEXT,
  p_source_id TEXT,
  p_utr_number TEXT,
  p_service_type TEXT,
  p_entry_type TEXT,
  p_txn_status TEXT,
  p_base_amount NUMERIC,
  p_charge_amount NUMERIC,
  p_amount NUMERIC,
  p_opening_balance NUMERIC,
  p_closing_balance NUMERIC,
  p_remark TEXT DEFAULT ''
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  INSERT INTO public.wallet_statement (
    user_id,
    user_name,
    user_mobile,
    user_role,
    txn_ref_id,
    source_table,
    source_id,
    utr_number,
    service_type,
    entry_type,
    txn_status,
    base_amount,
    charge_amount,
    amount,
    opening_balance,
    closing_balance,
    remark
  ) VALUES (
    p_user_id,
    COALESCE(NULLIF(TRIM(p_user_name), ''), 'User'),
    COALESCE(NULLIF(TRIM(p_user_mobile), ''), ''),
    COALESCE(NULLIF(TRIM(p_user_role), ''), 'user'),
    COALESCE(NULLIF(TRIM(p_txn_ref_id), ''), COALESCE(NULLIF(TRIM(p_source_id), ''), 'TXN-' || to_char(NOW(), 'YYYYMMDDHH24MISSMS'))),
    COALESCE(p_source_table, ''),
    COALESCE(p_source_id, ''),
    NULLIF(TRIM(COALESCE(p_utr_number, '')), ''),
    UPPER(COALESCE(p_service_type, 'OTHER')),
    UPPER(COALESCE(p_entry_type, 'DEBIT')),
    UPPER(COALESCE(p_txn_status, 'SUCCESS')),
    ROUND(GREATEST(COALESCE(p_base_amount, 0), 0), 2),
    ROUND(GREATEST(COALESCE(p_charge_amount, 0), 0), 2),
    ROUND(GREATEST(COALESCE(p_amount, 0), 0), 2),
    ROUND(COALESCE(p_opening_balance, 0), 2),
    ROUND(COALESCE(p_closing_balance, 0), 2),
    COALESCE(p_remark, '')
  )
  ON CONFLICT DO NOTHING;
END;
$$;

-- =========================================================================
-- 3. QR APPROVAL & T+1 SETTLEMENT WITH STATEMENT LOGGING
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
  v_open_wallet NUMERIC(12,2) := 0.00;
  v_open_t1_wallet NUMERIC(12,2) := 0.00;
  v_new_wallet NUMERIC(12,2) := 0.00;
  v_new_t1_wallet NUMERIC(12,2) := 0.00;
  v_ds_open_wallet NUMERIC(12,2) := 0.00;
  v_ds_new_wallet NUMERIC(12,2) := 0.00;
  v_md_open_wallet NUMERIC(12,2) := 0.00;
  v_md_new_wallet NUMERIC(12,2) := 0.00;
  v_settlement_at TIMESTAMPTZ;

  v_ds_rate NUMERIC(5,2);
  v_md_rate NUMERIC(5,2);
  v_ds_comm_pct NUMERIC(5,2);
  v_md_comm_pct NUMERIC(5,2);
  v_ds_comm NUMERIC(12,2) := 0.00;
  v_md_comm NUMERIC(12,2) := 0.00;
  v_admin_net NUMERIC(12,2) := 0.00;
  v_updated_rows INTEGER := 0;
  v_ref_id TEXT;
BEGIN
  SELECT * INTO v_req FROM public.payment_requests WHERE id = p_request_id FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Payment request not found.');
  END IF;

  IF COALESCE(v_req.status, '') <> 'pending' THEN
    RETURN jsonb_build_object(
      'success', false,
      'already_processed', true,
      'status', v_req.status,
      'error', 'Request has already been ' || COALESCE(v_req.status, 'processed') || ' (double credit blocked).'
    );
  END IF;

  SELECT * INTO v_user FROM public.profiles WHERE id = v_req.user_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'User profile not found.');
  END IF;

  v_qr_type := LOWER(COALESCE(v_req.qr_type, 'instant'));
  v_is_t1 := (v_qr_type = 't1');
  v_open_wallet := ROUND(COALESCE(v_user.wallet_balance, 0), 2);
  v_open_t1_wallet := ROUND(COALESCE(v_user.t1_wallet_balance, 0), 2);

  v_charge_percent := CASE
    WHEN v_is_t1 THEN COALESCE(v_user.qr_t1_charge_percent, 0)
    ELSE COALESCE(v_user.qr_charge_percent, 0)
  END;

  v_gross_amount := ROUND(COALESCE(v_req.amount, 0), 2);
  v_total_user_charge := ROUND((v_gross_amount * v_charge_percent) / 100.0, 2);
  v_net_amount := ROUND(v_gross_amount - v_total_user_charge, 2);
  v_ref_id := COALESCE(NULLIF(TRIM(v_req.utr_number), ''), v_req.id::text);

  v_ds_id := COALESCE(v_user.assigned_ds_id, v_user.parent_id);
  IF v_ds_id IS NOT NULL THEN
    SELECT * INTO v_ds FROM public.profiles WHERE id = v_ds_id AND role = 'distributor' FOR UPDATE;
  END IF;

  v_md_id := COALESCE(v_user.assigned_md_id, v_ds.assigned_md_id, v_ds.parent_id);
  IF v_md_id IS NOT NULL THEN
    SELECT * INTO v_md FROM public.profiles WHERE id = v_md_id AND role = 'master_distributor' FOR UPDATE;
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

  IF v_is_t1 THEN
    v_settlement_at := (((NOW() AT TIME ZONE 'Asia/Kolkata')::date + INTERVAL '1 day' + TIME '11:00:00') AT TIME ZONE 'Asia/Kolkata');
  ELSE
    v_settlement_at := NOW();
  END IF;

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

  IF v_is_t1 THEN
    UPDATE public.profiles
    SET t1_wallet_balance = ROUND(v_open_t1_wallet + v_net_amount, 2),
        updated_at = NOW()
    WHERE id = v_req.user_id
    RETURNING wallet_balance, t1_wallet_balance INTO v_new_wallet, v_new_t1_wallet;

    PERFORM public._record_wallet_statement(
      v_req.user_id,
      COALESCE(v_user.full_name, v_req.user_name),
      COALESCE(v_user.mobile_number, v_req.user_mobile),
      COALESCE(v_user.role, 'user'),
      v_ref_id,
      'payment_requests',
      v_req.id::text,
      v_req.utr_number,
      'QR_T1_HOLD',
      'CREDIT',
      'HOLDING',
      v_gross_amount,
      v_total_user_charge,
      v_net_amount,
      v_open_t1_wallet,
      v_new_t1_wallet,
      'T+1 QR Approved -> Held in T+1 Wallet (Releases 11:00 AM Next Day) | UTR: ' || COALESCE(v_req.utr_number, '-')
    );
  ELSE
    UPDATE public.profiles
    SET wallet_balance = ROUND(v_open_wallet + v_net_amount, 2),
        updated_at = NOW()
    WHERE id = v_req.user_id
    RETURNING wallet_balance, t1_wallet_balance INTO v_new_wallet, v_new_t1_wallet;

    PERFORM public._record_wallet_statement(
      v_req.user_id,
      COALESCE(v_user.full_name, v_req.user_name),
      COALESCE(v_user.mobile_number, v_req.user_mobile),
      COALESCE(v_user.role, 'user'),
      v_ref_id,
      'payment_requests',
      v_req.id::text,
      v_req.utr_number,
      'QR_INSTANT',
      'CREDIT',
      'SUCCESS',
      v_gross_amount,
      v_total_user_charge,
      v_net_amount,
      v_open_wallet,
      v_new_wallet,
      'Instant QR Load Credited (' || v_charge_percent || '% fee) | UTR: ' || COALESCE(v_req.utr_number, '-')
    );
  END IF;

  -- DS Commission + Statement
  IF v_ds.id IS NOT NULL AND v_ds_comm > 0 THEN
    v_ds_open_wallet := ROUND(COALESCE(v_ds.wallet_balance, 0), 2);
    UPDATE public.profiles
    SET wallet_balance = ROUND(v_ds_open_wallet + v_ds_comm, 2),
        commission_balance = ROUND(COALESCE(commission_balance, 0) + v_ds_comm, 2),
        updated_at = NOW()
    WHERE id = v_ds.id
    RETURNING wallet_balance INTO v_ds_new_wallet;

    PERFORM public._record_wallet_statement(
      v_ds.id,
      v_ds.full_name,
      v_ds.mobile_number,
      'distributor',
      v_ref_id,
      'payment_requests',
      v_req.id::text,
      v_req.utr_number,
      'COMMISSION',
      'CREDIT',
      'SUCCESS',
      v_gross_amount,
      0,
      v_ds_comm,
      v_ds_open_wallet,
      v_ds_new_wallet,
      'DS QR Commission (' || v_ds_comm_pct || '%) from ' || COALESCE(v_user.full_name, v_req.user_name) || ' [' || UPPER(v_qr_type) || ']'
    );
  END IF;

  -- MD Commission + Statement
  IF v_md.id IS NOT NULL AND v_md_comm > 0 THEN
    v_md_open_wallet := ROUND(COALESCE(v_md.wallet_balance, 0), 2);
    UPDATE public.profiles
    SET wallet_balance = ROUND(v_md_open_wallet + v_md_comm, 2),
        commission_balance = ROUND(COALESCE(commission_balance, 0) + v_md_comm, 2),
        updated_at = NOW()
    WHERE id = v_md.id
    RETURNING wallet_balance INTO v_md_new_wallet;

    PERFORM public._record_wallet_statement(
      v_md.id,
      v_md.full_name,
      v_md.mobile_number,
      'master_distributor',
      v_ref_id,
      'payment_requests',
      v_req.id::text,
      v_req.utr_number,
      'COMMISSION',
      'CREDIT',
      'SUCCESS',
      v_gross_amount,
      0,
      v_md_comm,
      v_md_open_wallet,
      v_md_new_wallet,
      'MD QR Commission (' || v_md_comm_pct || '%) from ' || COALESCE(v_user.full_name, v_req.user_name) || ' [' || UPPER(v_qr_type) || ']'
    );
  END IF;

  INSERT INTO public.commission_logs (
    payment_request_id, qr_type, user_id, user_name, user_mobile,
    amount, user_charge_percent, total_user_charge,
    ds_id, ds_name, ds_charge_percent, ds_commission_earned,
    md_id, md_name, md_charge_percent, md_commission_earned,
    admin_net_retained
  ) VALUES (
    v_req.id, v_qr_type, v_req.user_id,
    COALESCE(v_user.full_name, v_req.user_name),
    COALESCE(v_user.mobile_number, v_req.user_mobile),
    v_gross_amount, v_charge_percent, v_total_user_charge,
    v_ds.id, v_ds.full_name, v_ds_rate, v_ds_comm,
    v_md.id, v_md.full_name, v_md_rate, v_md_comm,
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

CREATE OR REPLACE FUNCTION public.settle_due_t1_payments_atomic(p_user_id UUID DEFAULT NULL)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_rec RECORD;
  v_user public.profiles%ROWTYPE;
  v_open_bal NUMERIC(12,2);
  v_new_bal NUMERIC(12,2);
  v_total_settled_amt NUMERIC(12,2) := 0.00;
  v_total_settled_cnt INTEGER := 0;
  v_ref_id TEXT;
BEGIN
  FOR v_rec IN
    WITH due_rows AS (
      SELECT id, user_id, utr_number, COALESCE(amount, 0) AS gross_amt, COALESCE(net_amount, amount, 0) AS release_amt
      FROM public.payment_requests
      WHERE qr_type = 't1'
        AND status = 'approved'
        AND settlement_status = 'holding'
        AND settlement_at IS NOT NULL
        AND settlement_at <= NOW()
        AND (p_user_id IS NULL OR user_id = p_user_id)
      FOR UPDATE SKIP LOCKED
    )
    UPDATE public.payment_requests pr
    SET settlement_status = 'settled',
        settled_at = NOW()
    FROM due_rows dr
    WHERE pr.id = dr.id
    RETURNING pr.id, pr.user_id, pr.utr_number, dr.gross_amt, dr.release_amt
  LOOP
    IF v_rec.user_id IS NOT NULL AND v_rec.release_amt > 0 THEN
      SELECT * INTO v_user FROM public.profiles WHERE id = v_rec.user_id FOR UPDATE;
      IF FOUND THEN
        v_open_bal := ROUND(COALESCE(v_user.wallet_balance, 0), 2);
        UPDATE public.profiles
        SET t1_wallet_balance = GREATEST(0, ROUND(COALESCE(t1_wallet_balance, 0) - v_rec.release_amt, 2)),
            wallet_balance = ROUND(v_open_bal + v_rec.release_amt, 2),
            updated_at = NOW()
        WHERE id = v_rec.user_id
        RETURNING wallet_balance INTO v_new_bal;

        v_ref_id := COALESCE(NULLIF(TRIM(v_rec.utr_number), ''), v_rec.id::text);

        UPDATE public.wallet_statement
        SET txn_status = 'SETTLED',
            updated_at = NOW()
        WHERE txn_ref_id = v_ref_id
          AND service_type = 'QR_T1_HOLD'
          AND user_id = v_rec.user_id;

        PERFORM public._record_wallet_statement(
          v_rec.user_id,
          v_user.full_name,
          v_user.mobile_number,
          COALESCE(v_user.role, 'user'),
          v_ref_id,
          'payment_requests',
          v_rec.id::text,
          v_rec.utr_number,
          'QR_T1_SETTLE',
          'CREDIT',
          'SUCCESS',
          v_rec.gross_amt,
          ROUND(GREATEST(0, v_rec.gross_amt - v_rec.release_amt), 2),
          v_rec.release_amt,
          v_open_bal,
          v_new_bal,
          'T+1 Settlement Credited to Main Wallet | UTR: ' || COALESCE(v_rec.utr_number, '-')
        );

        v_total_settled_amt := v_total_settled_amt + v_rec.release_amt;
        v_total_settled_cnt := v_total_settled_cnt + 1;
      END IF;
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
-- 4. OFFLINE BILL REQUESTS WITH STATEMENT LOGGING
-- =========================================================================
CREATE OR REPLACE FUNCTION public.submit_offline_bill_atomic(
  p_user_id UUID,
  p_user_name TEXT,
  p_user_mobile TEXT,
  p_bank_name TEXT,
  p_card_number TEXT,
  p_customer_name TEXT,
  p_amount NUMERIC,
  p_charge_amount NUMERIC,
  p_net_amount NUMERIC,
  p_client_request_id TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_existing public.offline_bill_requests%ROWTYPE;
  v_user public.profiles%ROWTYPE;
  v_req_amt NUMERIC(12,2);
  v_req_charge NUMERIC(12,2);
  v_req_net NUMERIC(12,2);
  v_open_bal NUMERIC(12,2);
  v_new_balance NUMERIC(12,2);
  v_inserted public.offline_bill_requests%ROWTYPE;
  v_ref_id TEXT;
BEGIN
  IF p_client_request_id IS NOT NULL AND TRIM(p_client_request_id) <> '' THEN
    SELECT * INTO v_existing FROM public.offline_bill_requests WHERE client_request_id = p_client_request_id LIMIT 1;
    IF FOUND THEN
      SELECT wallet_balance INTO v_new_balance FROM public.profiles WHERE id = v_existing.user_id;
      RETURN jsonb_build_object(
        'success', true,
        'duplicate', true,
        'request', row_to_json(v_existing),
        'new_wallet_balance', COALESCE(v_new_balance, 0)
      );
    END IF;
  END IF;

  v_req_amt := ROUND(GREATEST(COALESCE(p_amount, 0), 0), 2);
  v_req_charge := ROUND(GREATEST(COALESCE(p_charge_amount, 0), 0), 2);
  v_req_net := ROUND(GREATEST(COALESCE(p_net_amount, v_req_amt + v_req_charge), v_req_amt + v_req_charge), 2);

  IF v_req_amt <= 0 OR v_req_net <= 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Invalid offline bill amount.');
  END IF;

  SELECT * INTO v_user FROM public.profiles WHERE id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'User profile not found in database.');
  END IF;

  v_open_bal := ROUND(COALESCE(v_user.wallet_balance, 0), 2);
  IF v_open_bal < v_req_net THEN
    RETURN jsonb_build_object(
      'success', false,
      'insufficient_balance', true,
      'error', 'Insufficient Wallet Balance. Required: ₹' || TRIM(TO_CHAR(v_req_net, '999999990.00')) || ', Available: ₹' || TRIM(TO_CHAR(v_open_bal, '999999990.00'))
    );
  END IF;

  UPDATE public.profiles
  SET wallet_balance = ROUND(v_open_bal - v_req_net, 2),
      updated_at = NOW()
  WHERE id = p_user_id
    AND COALESCE(wallet_balance, 0) >= v_req_net
  RETURNING wallet_balance INTO v_new_balance;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'insufficient_balance', true, 'error', 'Insufficient Wallet Balance during deduction.');
  END IF;

  INSERT INTO public.offline_bill_requests (
    user_id, user_name, user_mobile, bank_name, card_number, customer_name,
    amount, charge_amount, net_amount, status, refunded, client_request_id
  ) VALUES (
    p_user_id,
    COALESCE(NULLIF(TRIM(p_user_name), ''), v_user.full_name, 'User'),
    COALESCE(NULLIF(TRIM(p_user_mobile), ''), v_user.mobile_number, ''),
    p_bank_name, p_card_number, p_customer_name,
    v_req_amt, v_req_charge, v_req_net, 'pending', false,
    NULLIF(TRIM(COALESCE(p_client_request_id, '')), '')
  )
  RETURNING * INTO v_inserted;

  v_ref_id := COALESCE(NULLIF(TRIM(v_inserted.client_request_id), ''), v_inserted.id::text);

  PERFORM public._record_wallet_statement(
    p_user_id,
    COALESCE(NULLIF(TRIM(p_user_name), ''), v_user.full_name, 'User'),
    COALESCE(NULLIF(TRIM(p_user_mobile), ''), v_user.mobile_number, ''),
    COALESCE(v_user.role, 'user'),
    v_ref_id,
    'offline_bill_requests',
    v_inserted.id::text,
    NULL,
    'OFFLINE_BILL',
    'DEBIT',
    'PENDING',
    v_req_amt,
    v_req_charge,
    v_req_net,
    v_open_bal,
    v_new_balance,
    'Offline Bill: ' || COALESCE(p_bank_name, '') || ' Card ****' || RIGHT(COALESCE(p_card_number, ''), 4)
  );

  RETURN jsonb_build_object(
    'success', true,
    'duplicate', false,
    'request', row_to_json(v_inserted),
    'new_wallet_balance', v_new_balance
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.approve_offline_bill_atomic(p_request_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_req public.offline_bill_requests%ROWTYPE;
  v_updated INTEGER := 0;
  v_ref_id TEXT;
BEGIN
  SELECT * INTO v_req FROM public.offline_bill_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Offline bill request not found.');
  END IF;

  IF COALESCE(v_req.status, '') <> 'pending' THEN
    RETURN jsonb_build_object(
      'success', false,
      'already_processed', true,
      'error', 'Request has already been ' || COALESCE(v_req.status, 'processed') || '.'
    );
  END IF;

  UPDATE public.offline_bill_requests
  SET status = 'approved',
      approved_at = NOW()
  WHERE id = p_request_id
    AND status = 'pending';

  GET DIAGNOSTICS v_updated = ROW_COUNT;
  IF v_updated <> 1 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Concurrent approval blocked.');
  END IF;

  v_ref_id := COALESCE(NULLIF(TRIM(v_req.client_request_id), ''), v_req.id::text);

  UPDATE public.wallet_statement
  SET txn_status = 'SUCCESS',
      updated_at = NOW()
  WHERE txn_ref_id = v_ref_id
    AND entry_type = 'DEBIT'
    AND service_type = 'OFFLINE_BILL';

  RETURN jsonb_build_object('success', true, 'request_id', p_request_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.reject_offline_bill_atomic(
  p_request_id UUID,
  p_remark TEXT DEFAULT ''
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_req public.offline_bill_requests%ROWTYPE;
  v_user public.profiles%ROWTYPE;
  v_refund_amt NUMERIC(12,2);
  v_open_bal NUMERIC(12,2) := 0.00;
  v_new_balance NUMERIC(12,2) := 0.00;
  v_updated INTEGER := 0;
  v_ref_id TEXT;
  v_reason TEXT;
BEGIN
  SELECT * INTO v_req FROM public.offline_bill_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Offline bill request not found.');
  END IF;

  IF COALESCE(v_req.status, '') <> 'pending' OR COALESCE(v_req.refunded, false) = true THEN
    RETURN jsonb_build_object(
      'success', false,
      'already_processed', true,
      'error', 'Request has already been ' || COALESCE(v_req.status, 'processed') || ' (duplicate refund blocked).'
    );
  END IF;

  v_refund_amt := ROUND(GREATEST(COALESCE(v_req.net_amount, v_req.amount, 0), 0), 2);
  v_reason := COALESCE(NULLIF(TRIM(p_remark), ''), 'Offline bill rejected');
  v_ref_id := COALESCE(NULLIF(TRIM(v_req.client_request_id), ''), v_req.id::text);

  UPDATE public.offline_bill_requests
  SET status = 'rejected',
      refunded = true,
      remark = COALESCE(p_remark, ''),
      rejected_at = NOW()
  WHERE id = p_request_id
    AND status = 'pending'
    AND COALESCE(refunded, false) = false;

  GET DIAGNOSTICS v_updated = ROW_COUNT;
  IF v_updated <> 1 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Concurrent refund blocked.');
  END IF;

  IF v_req.user_id IS NOT NULL AND v_refund_amt > 0 THEN
    SELECT * INTO v_user FROM public.profiles WHERE id = v_req.user_id FOR UPDATE;
    v_open_bal := ROUND(COALESCE(v_user.wallet_balance, 0), 2);

    UPDATE public.profiles
    SET wallet_balance = ROUND(v_open_bal + v_refund_amt, 2),
        updated_at = NOW()
    WHERE id = v_req.user_id
    RETURNING wallet_balance INTO v_new_balance;

    UPDATE public.wallet_statement
    SET txn_status = 'FAILED',
        updated_at = NOW()
    WHERE txn_ref_id = v_ref_id
      AND entry_type = 'DEBIT'
      AND service_type = 'OFFLINE_BILL';

    PERFORM public._record_wallet_statement(
      v_req.user_id,
      COALESCE(v_user.full_name, v_req.user_name, 'User'),
      COALESCE(v_user.mobile_number, v_req.user_mobile, ''),
      COALESCE(v_user.role, 'user'),
      v_ref_id,
      'offline_bill_requests',
      v_req.id::text,
      NULL,
      'OFFLINE_BILL',
      'REFUND',
      'REFUNDED',
      COALESCE(v_req.amount, 0),
      COALESCE(v_req.charge_amount, 0),
      v_refund_amt,
      v_open_bal,
      v_new_balance,
      'Refund (' || v_ref_id || '): ' || v_reason
    );
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'request_id', p_request_id,
    'user_id', v_req.user_id,
    'refunded_amount', v_refund_amt,
    'new_wallet_balance', v_new_balance
  );
END;
$$;

-- =========================================================================
-- 5. BANK PAYOUT & PENNY DROP WITH STATEMENT LOGGING
-- =========================================================================
CREATE OR REPLACE FUNCTION public.initiate_payout_atomic(
  p_user_id UUID,
  p_user_name TEXT,
  p_user_mobile TEXT,
  p_user_role TEXT DEFAULT 'user',
  p_client_order_id TEXT DEFAULT '',
  p_beneficiary_name TEXT DEFAULT '',
  p_account_number TEXT DEFAULT '',
  p_ifsc_code TEXT DEFAULT '',
  p_bank_name TEXT DEFAULT NULL,
  p_transfer_mode TEXT DEFAULT 'IMPS',
  p_amount NUMERIC DEFAULT 0,
  p_user_charge NUMERIC DEFAULT 0
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_existing public.payout_transactions%ROWTYPE;
  v_user public.profiles%ROWTYPE;
  v_amt NUMERIC(12,2);
  v_charge NUMERIC(12,2);
  v_total_deduct NUMERIC(12,2);
  v_open_bal NUMERIC(12,2);
  v_new_balance NUMERIC(12,2);
  v_inserted public.payout_transactions%ROWTYPE;
BEGIN
  IF p_client_order_id IS NULL OR TRIM(p_client_order_id) = '' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Missing client_order_id.');
  END IF;

  SELECT * INTO v_existing FROM public.payout_transactions WHERE client_order_id = p_client_order_id LIMIT 1;
  IF FOUND THEN
    SELECT wallet_balance INTO v_new_balance FROM public.profiles WHERE id = v_existing.user_id;
    RETURN jsonb_build_object(
      'success', true,
      'duplicate', true,
      'payout', row_to_json(v_existing),
      'new_wallet_balance', COALESCE(v_new_balance, 0)
    );
  END IF;

  v_amt := ROUND(GREATEST(COALESCE(p_amount, 0), 0), 2);
  v_charge := ROUND(GREATEST(COALESCE(p_user_charge, 0), 0), 2);
  v_total_deduct := ROUND(v_amt + v_charge, 2);

  IF v_amt <= 0 OR v_total_deduct <= 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Invalid payout amount.');
  END IF;

  SELECT * INTO v_user FROM public.profiles WHERE id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'User profile not found in database.');
  END IF;

  v_open_bal := ROUND(COALESCE(v_user.wallet_balance, 0), 2);
  IF v_open_bal < v_total_deduct THEN
    RETURN jsonb_build_object(
      'success', false,
      'insufficient_balance', true,
      'error', 'Insufficient Wallet Balance. Required: ₹' || TRIM(TO_CHAR(v_total_deduct, '999999990.00')) || ', Available: ₹' || TRIM(TO_CHAR(v_open_bal, '999999990.00'))
    );
  END IF;

  UPDATE public.profiles
  SET wallet_balance = ROUND(v_open_bal - v_total_deduct, 2),
      updated_at = NOW()
  WHERE id = p_user_id
    AND COALESCE(wallet_balance, 0) >= v_total_deduct
  RETURNING wallet_balance INTO v_new_balance;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'insufficient_balance', true, 'error', 'Insufficient Wallet Balance during deduction.');
  END IF;

  INSERT INTO public.payout_transactions (
    user_id, user_name, user_mobile, user_role, client_order_id,
    beneficiary_name, account_number, ifsc_code, bank_name, transfer_mode,
    amount, user_charge, user_total_deducted, status, refunded
  ) VALUES (
    p_user_id,
    COALESCE(NULLIF(TRIM(p_user_name), ''), v_user.full_name, 'User'),
    COALESCE(NULLIF(TRIM(p_user_mobile), ''), v_user.mobile_number, ''),
    COALESCE(NULLIF(TRIM(p_user_role), ''), v_user.role, 'user'),
    p_client_order_id,
    p_beneficiary_name, p_account_number, p_ifsc_code,
    NULLIF(TRIM(COALESCE(p_bank_name, '')), ''),
    COALESCE(NULLIF(TRIM(p_transfer_mode), ''), 'IMPS'),
    v_amt, v_charge, v_total_deduct, 'pending', false
  )
  RETURNING * INTO v_inserted;

  PERFORM public._record_wallet_statement(
    p_user_id,
    COALESCE(NULLIF(TRIM(p_user_name), ''), v_user.full_name, 'User'),
    COALESCE(NULLIF(TRIM(p_user_mobile), ''), v_user.mobile_number, ''),
    COALESCE(NULLIF(TRIM(p_user_role), ''), v_user.role, 'user'),
    p_client_order_id,
    'payout_transactions',
    v_inserted.id::text,
    NULL,
    'BANK_PAYOUT',
    'DEBIT',
    'PENDING',
    v_amt,
    v_charge,
    v_total_deduct,
    v_open_bal,
    v_new_balance,
    'Bank Payout (' || COALESCE(NULLIF(TRIM(p_transfer_mode), ''), 'IMPS') || ') to ' || COALESCE(p_beneficiary_name, '') || ' A/C ****' || RIGHT(COALESCE(p_account_number, ''), 4)
  );

  RETURN jsonb_build_object(
    'success', true,
    'duplicate', false,
    'payout', row_to_json(v_inserted),
    'new_wallet_balance', v_new_balance
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.finalize_payout_atomic(
  p_client_order_id TEXT,
  p_order_id TEXT DEFAULT NULL,
  p_status TEXT DEFAULT 'success',
  p_utr TEXT DEFAULT NULL,
  p_api_base_fee NUMERIC DEFAULT 0,
  p_api_gst NUMERIC DEFAULT 0,
  p_api_fee NUMERIC DEFAULT 0,
  p_api_total_deducted NUMERIC DEFAULT 0,
  p_gateway_response JSONB DEFAULT '{}'::jsonb
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_po public.payout_transactions%ROWTYPE;
  v_target_status TEXT;
BEGIN
  SELECT * INTO v_po
  FROM public.payout_transactions
  WHERE client_order_id = p_client_order_id OR order_id = p_client_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Payout record not found.');
  END IF;

  IF COALESCE(v_po.refunded, false) = true OR LOWER(COALESCE(v_po.status, '')) = 'failed' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Payout already marked failed and refunded.');
  END IF;

  v_target_status := LOWER(COALESCE(NULLIF(TRIM(p_status), ''), 'success'));

  UPDATE public.payout_transactions
  SET order_id = COALESCE(NULLIF(TRIM(p_order_id), ''), order_id),
      status = v_target_status,
      utr = COALESCE(NULLIF(TRIM(p_utr), ''), utr),
      api_base_fee = COALESCE(p_api_base_fee, api_base_fee, 0),
      api_gst = COALESCE(p_api_gst, api_gst, 0),
      api_fee = COALESCE(p_api_fee, api_fee, 0),
      api_total_deducted = COALESCE(p_api_total_deducted, api_total_deducted, 0),
      gateway_response = CASE WHEN p_gateway_response IS NOT NULL AND p_gateway_response <> '{}'::jsonb THEN p_gateway_response ELSE gateway_response END,
      updated_at = NOW()
  WHERE id = v_po.id
  RETURNING * INTO v_po;

  UPDATE public.wallet_statement
  SET txn_status = UPPER(v_target_status),
      utr_number = COALESCE(NULLIF(TRIM(v_po.utr), ''), NULLIF(TRIM(v_po.order_id), ''), utr_number),
      updated_at = NOW()
  WHERE txn_ref_id = v_po.client_order_id
    AND entry_type = 'DEBIT'
    AND service_type = 'BANK_PAYOUT';

  RETURN jsonb_build_object('success', true, 'payout', row_to_json(v_po));
END;
$$;

CREATE OR REPLACE FUNCTION public.refund_payout_atomic(
  p_client_order_id TEXT,
  p_failure_reason TEXT DEFAULT 'Failed at upstream banking gateway',
  p_gateway_response JSONB DEFAULT '{}'::jsonb
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_po public.payout_transactions%ROWTYPE;
  v_user public.profiles%ROWTYPE;
  v_refund_amt NUMERIC(12,2);
  v_open_bal NUMERIC(12,2) := 0.00;
  v_new_balance NUMERIC(12,2) := 0.00;
  v_updated INTEGER := 0;
  v_reason TEXT;
BEGIN
  SELECT * INTO v_po
  FROM public.payout_transactions
  WHERE client_order_id = p_client_order_id OR order_id = p_client_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Payout record not found for refund.');
  END IF;

  IF LOWER(COALESCE(v_po.status, '')) = 'success' THEN
    RETURN jsonb_build_object('success', false, 'already_processed', true, 'error', 'Cannot refund a successful payout.');
  END IF;

  IF COALESCE(v_po.refunded, false) = true THEN
    RETURN jsonb_build_object('success', false, 'already_refunded', true, 'error', 'Payout already refunded (duplicate refund blocked).');
  END IF;

  v_refund_amt := ROUND(GREATEST(COALESCE(v_po.user_total_deducted, v_po.amount + COALESCE(v_po.user_charge, 0), 0), 0), 2);
  v_reason := COALESCE(NULLIF(TRIM(p_failure_reason), ''), 'Failed at upstream banking gateway');

  UPDATE public.payout_transactions
  SET status = 'failed',
      refunded = true,
      failure_reason = v_reason,
      gateway_response = CASE WHEN p_gateway_response IS NOT NULL AND p_gateway_response <> '{}'::jsonb THEN p_gateway_response ELSE gateway_response END,
      updated_at = NOW()
  WHERE id = v_po.id
    AND LOWER(COALESCE(status, '')) <> 'success'
    AND COALESCE(refunded, false) = false;

  GET DIAGNOSTICS v_updated = ROW_COUNT;
  IF v_updated <> 1 THEN
    RETURN jsonb_build_object('success', false, 'already_refunded', true, 'error', 'Concurrent refund blocked.');
  END IF;

  IF v_po.user_id IS NOT NULL AND v_refund_amt > 0 THEN
    SELECT * INTO v_user FROM public.profiles WHERE id = v_po.user_id FOR UPDATE;
    v_open_bal := ROUND(COALESCE(v_user.wallet_balance, 0), 2);

    UPDATE public.profiles
    SET wallet_balance = ROUND(v_open_bal + v_refund_amt, 2),
        updated_at = NOW()
    WHERE id = v_po.user_id
    RETURNING wallet_balance INTO v_new_balance;

    -- Mark original DEBIT entry as FAILED while preserving it
    UPDATE public.wallet_statement
    SET txn_status = 'FAILED',
        updated_at = NOW()
    WHERE txn_ref_id = v_po.client_order_id
      AND entry_type = 'DEBIT'
      AND service_type = 'BANK_PAYOUT';

    -- Insert linked REFUND entry with EXACT SAME txn_ref_id
    PERFORM public._record_wallet_statement(
      v_po.user_id,
      COALESCE(v_user.full_name, v_po.user_name, 'User'),
      COALESCE(v_user.mobile_number, v_po.user_mobile, ''),
      COALESCE(v_user.role, v_po.user_role, 'user'),
      v_po.client_order_id,
      'payout_transactions',
      v_po.id::text,
      COALESCE(v_po.utr, v_po.order_id),
      'BANK_PAYOUT',
      'REFUND',
      'REFUNDED',
      COALESCE(v_po.amount, 0),
      COALESCE(v_po.user_charge, 0),
      v_refund_amt,
      v_open_bal,
      v_new_balance,
      'Auto Refund (' || v_po.client_order_id || '): ' || v_reason
    );
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'user_id', v_po.user_id,
    'client_order_id', v_po.client_order_id,
    'refunded_amount', v_refund_amt,
    'new_wallet_balance', v_new_balance
  );
END;
$$;

DROP FUNCTION IF EXISTS public.deduct_penny_drop_atomic(UUID, NUMERIC);
CREATE OR REPLACE FUNCTION public.deduct_penny_drop_atomic(
  p_user_id UUID,
  p_charge_amount NUMERIC DEFAULT 0,
  p_ref_id TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_user public.profiles%ROWTYPE;
  v_fee NUMERIC(12,2);
  v_open_bal NUMERIC(12,2);
  v_new_balance NUMERIC(12,2);
  v_ref TEXT;
BEGIN
  v_fee := ROUND(GREATEST(COALESCE(p_charge_amount, 0), 0), 2);

  SELECT * INTO v_user FROM public.profiles WHERE id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'User profile not found.');
  END IF;

  v_open_bal := ROUND(COALESCE(v_user.wallet_balance, 0), 2);

  IF v_fee = 0 THEN
    RETURN jsonb_build_object('success', true, 'new_wallet_balance', v_open_bal);
  END IF;

  IF v_open_bal < v_fee THEN
    RETURN jsonb_build_object('success', false, 'error', 'Insufficient wallet balance for verification fee.');
  END IF;

  UPDATE public.profiles
  SET wallet_balance = ROUND(v_open_bal - v_fee, 2),
      updated_at = NOW()
  WHERE id = p_user_id
    AND COALESCE(wallet_balance, 0) >= v_fee
  RETURNING wallet_balance INTO v_new_balance;

  v_ref := COALESCE(NULLIF(TRIM(COALESCE(p_ref_id, '')), ''), 'PD-' || to_char(NOW(), 'YYYYMMDDHH24MISSMS'));

  PERFORM public._record_wallet_statement(
    p_user_id,
    v_user.full_name,
    v_user.mobile_number,
    COALESCE(v_user.role, 'user'),
    v_ref,
    'payout_verifications',
    v_ref,
    NULL,
    'PENNY_DROP',
    'DEBIT',
    'SUCCESS',
    v_fee,
    0,
    v_fee,
    v_open_bal,
    v_new_balance,
    'Bank Account Penny Drop Verification Fee'
  );

  RETURN jsonb_build_object('success', true, 'new_wallet_balance', v_new_balance, 'ref_id', v_ref);
END;
$$;

-- =========================================================================
-- 6. CC BILL PAY WITH STATEMENT LOGGING
-- =========================================================================
CREATE OR REPLACE FUNCTION public.initiate_cc_bill_atomic(
  p_user_id UUID,
  p_user_name TEXT,
  p_user_mobile TEXT,
  p_client_order_id TEXT,
  p_fetch_id TEXT DEFAULT NULL,
  p_biller_id TEXT DEFAULT NULL,
  p_bank_name TEXT DEFAULT '',
  p_operator_code TEXT DEFAULT '',
  p_card_last4 TEXT DEFAULT '',
  p_customer_name TEXT DEFAULT NULL,
  p_mobile TEXT DEFAULT '',
  p_amount NUMERIC DEFAULT 0,
  p_user_charge NUMERIC DEFAULT 0
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_existing public.cc_bill_payments%ROWTYPE;
  v_user public.profiles%ROWTYPE;
  v_amt NUMERIC(12,2);
  v_charge NUMERIC(12,2);
  v_total_deduct NUMERIC(12,2);
  v_open_bal NUMERIC(12,2);
  v_new_balance NUMERIC(12,2);
  v_inserted public.cc_bill_payments%ROWTYPE;
BEGIN
  IF p_client_order_id IS NULL OR TRIM(p_client_order_id) = '' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Missing client_order_id.');
  END IF;

  SELECT * INTO v_existing FROM public.cc_bill_payments WHERE client_order_id = p_client_order_id LIMIT 1;
  IF FOUND THEN
    SELECT wallet_balance INTO v_new_balance FROM public.profiles WHERE id = v_existing.user_id;
    RETURN jsonb_build_object(
      'success', true,
      'duplicate', true,
      'cc_bill', row_to_json(v_existing),
      'new_wallet_balance', COALESCE(v_new_balance, 0)
    );
  END IF;

  v_amt := ROUND(GREATEST(COALESCE(p_amount, 0), 0), 2);
  v_charge := ROUND(GREATEST(COALESCE(p_user_charge, 0), 0), 2);
  v_total_deduct := ROUND(v_amt + v_charge, 2);

  IF v_amt <= 0 OR v_total_deduct <= 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Invalid CC bill payment amount.');
  END IF;

  SELECT * INTO v_user FROM public.profiles WHERE id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'User profile not found in database.');
  END IF;

  v_open_bal := ROUND(COALESCE(v_user.wallet_balance, 0), 2);
  IF v_open_bal < v_total_deduct THEN
    RETURN jsonb_build_object(
      'success', false,
      'insufficient_balance', true,
      'error', 'Insufficient Wallet Balance. Required: ₹' || TRIM(TO_CHAR(v_total_deduct, '999999990.00')) || ', Available: ₹' || TRIM(TO_CHAR(v_open_bal, '999999990.00'))
    );
  END IF;

  UPDATE public.profiles
  SET wallet_balance = ROUND(v_open_bal - v_total_deduct, 2),
      updated_at = NOW()
  WHERE id = p_user_id
    AND COALESCE(wallet_balance, 0) >= v_total_deduct
  RETURNING wallet_balance INTO v_new_balance;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'insufficient_balance', true, 'error', 'Insufficient Wallet Balance during deduction.');
  END IF;

  INSERT INTO public.cc_bill_payments (
    user_id, user_name, user_mobile, client_order_id, fetch_id, biller_id,
    bank_name, operator_code, card_last4, customer_name, mobile,
    amount, user_charge, user_total_deducted, status, refunded
  ) VALUES (
    p_user_id,
    COALESCE(NULLIF(TRIM(p_user_name), ''), v_user.full_name, 'User'),
    COALESCE(NULLIF(TRIM(p_user_mobile), ''), v_user.mobile_number, p_mobile, ''),
    p_client_order_id,
    NULLIF(TRIM(COALESCE(p_fetch_id, '')), ''),
    NULLIF(TRIM(COALESCE(p_biller_id, '')), ''),
    COALESCE(NULLIF(TRIM(p_bank_name), ''), p_operator_code),
    p_operator_code, p_card_last4,
    NULLIF(TRIM(COALESCE(p_customer_name, '')), ''),
    COALESCE(NULLIF(TRIM(p_mobile), ''), v_user.mobile_number, ''),
    v_amt, v_charge, v_total_deduct, 'pending', false
  )
  RETURNING * INTO v_inserted;

  PERFORM public._record_wallet_statement(
    p_user_id,
    COALESCE(NULLIF(TRIM(p_user_name), ''), v_user.full_name, 'User'),
    COALESCE(NULLIF(TRIM(p_user_mobile), ''), v_user.mobile_number, p_mobile, ''),
    COALESCE(v_user.role, 'user'),
    p_client_order_id,
    'cc_bill_payments',
    v_inserted.id::text,
    NULL,
    'CC_BILL',
    'DEBIT',
    'PENDING',
    v_amt,
    v_charge,
    v_total_deduct,
    v_open_bal,
    v_new_balance,
    'CC Bill Pay: ' || COALESCE(NULLIF(TRIM(p_bank_name), ''), p_operator_code) || ' Card ****' || COALESCE(p_card_last4, '')
  );

  RETURN jsonb_build_object(
    'success', true,
    'duplicate', false,
    'cc_bill', row_to_json(v_inserted),
    'new_wallet_balance', v_new_balance
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.finalize_cc_bill_atomic(
  p_client_order_id TEXT,
  p_order_id TEXT DEFAULT NULL,
  p_status TEXT DEFAULT 'success',
  p_utr TEXT DEFAULT NULL,
  p_api_base_fee NUMERIC DEFAULT 0,
  p_api_gst NUMERIC DEFAULT 0,
  p_api_fee NUMERIC DEFAULT 0,
  p_api_total_deducted NUMERIC DEFAULT 0,
  p_gateway_response JSONB DEFAULT '{}'::jsonb
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_cc public.cc_bill_payments%ROWTYPE;
  v_target_status TEXT;
BEGIN
  SELECT * INTO v_cc
  FROM public.cc_bill_payments
  WHERE client_order_id = p_client_order_id OR order_id = p_client_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'CC bill record not found.');
  END IF;

  IF COALESCE(v_cc.refunded, false) = true OR LOWER(COALESCE(v_cc.status, '')) = 'failed' THEN
    RETURN jsonb_build_object('success', false, 'error', 'CC bill already marked failed and refunded.');
  END IF;

  v_target_status := LOWER(COALESCE(NULLIF(TRIM(p_status), ''), 'success'));

  UPDATE public.cc_bill_payments
  SET order_id = COALESCE(NULLIF(TRIM(p_order_id), ''), order_id),
      status = v_target_status,
      utr = COALESCE(NULLIF(TRIM(p_utr), ''), utr),
      api_base_fee = COALESCE(p_api_base_fee, api_base_fee, 0),
      api_gst = COALESCE(p_api_gst, api_gst, 0),
      api_fee = COALESCE(p_api_fee, api_fee, 0),
      api_total_deducted = COALESCE(p_api_total_deducted, api_total_deducted, 0),
      gateway_response = CASE WHEN p_gateway_response IS NOT NULL AND p_gateway_response <> '{}'::jsonb THEN p_gateway_response ELSE gateway_response END,
      updated_at = NOW()
  WHERE id = v_cc.id
  RETURNING * INTO v_cc;

  UPDATE public.wallet_statement
  SET txn_status = UPPER(v_target_status),
      utr_number = COALESCE(NULLIF(TRIM(v_cc.utr), ''), NULLIF(TRIM(v_cc.order_id), ''), utr_number),
      updated_at = NOW()
  WHERE txn_ref_id = v_cc.client_order_id
    AND entry_type = 'DEBIT'
    AND service_type = 'CC_BILL';

  RETURN jsonb_build_object('success', true, 'cc_bill', row_to_json(v_cc));
END;
$$;

CREATE OR REPLACE FUNCTION public.refund_cc_bill_atomic(
  p_client_order_id TEXT,
  p_failure_reason TEXT DEFAULT 'Rejected by biller network',
  p_gateway_response JSONB DEFAULT '{}'::jsonb
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_cc public.cc_bill_payments%ROWTYPE;
  v_user public.profiles%ROWTYPE;
  v_refund_amt NUMERIC(12,2);
  v_open_bal NUMERIC(12,2) := 0.00;
  v_new_balance NUMERIC(12,2) := 0.00;
  v_updated INTEGER := 0;
  v_reason TEXT;
BEGIN
  SELECT * INTO v_cc
  FROM public.cc_bill_payments
  WHERE client_order_id = p_client_order_id OR order_id = p_client_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'CC bill record not found for refund.');
  END IF;

  IF LOWER(COALESCE(v_cc.status, '')) = 'success' THEN
    RETURN jsonb_build_object('success', false, 'already_processed', true, 'error', 'Cannot refund a successful CC bill payment.');
  END IF;

  IF COALESCE(v_cc.refunded, false) = true THEN
    RETURN jsonb_build_object('success', false, 'already_refunded', true, 'error', 'CC bill already refunded (duplicate refund blocked).');
  END IF;

  v_refund_amt := ROUND(GREATEST(COALESCE(v_cc.user_total_deducted, v_cc.amount + COALESCE(v_cc.user_charge, 0), 0), 0), 2);
  v_reason := COALESCE(NULLIF(TRIM(p_failure_reason), ''), 'Rejected by biller network');

  UPDATE public.cc_bill_payments
  SET status = 'failed',
      refunded = true,
      failure_reason = v_reason,
      gateway_response = CASE WHEN p_gateway_response IS NOT NULL AND p_gateway_response <> '{}'::jsonb THEN p_gateway_response ELSE gateway_response END,
      updated_at = NOW()
  WHERE id = v_cc.id
    AND LOWER(COALESCE(status, '')) <> 'success'
    AND COALESCE(refunded, false) = false;

  GET DIAGNOSTICS v_updated = ROW_COUNT;
  IF v_updated <> 1 THEN
    RETURN jsonb_build_object('success', false, 'already_refunded', true, 'error', 'Concurrent refund blocked.');
  END IF;

  IF v_cc.user_id IS NOT NULL AND v_refund_amt > 0 THEN
    SELECT * INTO v_user FROM public.profiles WHERE id = v_cc.user_id FOR UPDATE;
    v_open_bal := ROUND(COALESCE(v_user.wallet_balance, 0), 2);

    UPDATE public.profiles
    SET wallet_balance = ROUND(v_open_bal + v_refund_amt, 2),
        updated_at = NOW()
    WHERE id = v_cc.user_id
    RETURNING wallet_balance INTO v_new_balance;

    -- Mark original DEBIT entry as FAILED while preserving it
    UPDATE public.wallet_statement
    SET txn_status = 'FAILED',
        updated_at = NOW()
    WHERE txn_ref_id = v_cc.client_order_id
      AND entry_type = 'DEBIT'
      AND service_type = 'CC_BILL';

    -- Insert linked REFUND entry with EXACT SAME txn_ref_id
    PERFORM public._record_wallet_statement(
      v_cc.user_id,
      COALESCE(v_user.full_name, v_cc.user_name, 'User'),
      COALESCE(v_user.mobile_number, v_cc.user_mobile, ''),
      COALESCE(v_user.role, 'user'),
      v_cc.client_order_id,
      'cc_bill_payments',
      v_cc.id::text,
      COALESCE(v_cc.utr, v_cc.order_id),
      'CC_BILL',
      'REFUND',
      'REFUNDED',
      COALESCE(v_cc.amount, 0),
      COALESCE(v_cc.user_charge, 0),
      v_refund_amt,
      v_open_bal,
      v_new_balance,
      'Auto Refund (' || v_cc.client_order_id || '): ' || v_reason
    );
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'user_id', v_cc.user_id,
    'client_order_id', v_cc.client_order_id,
    'refunded_amount', v_refund_amt,
    'new_wallet_balance', v_new_balance
  );
END;
$$;

-- =========================================================================
-- 7. LIVE BILL PAY (BBPS) WITH STATEMENT LOGGING
-- =========================================================================
CREATE OR REPLACE FUNCTION public.initiate_live_bill_atomic(
  p_user_id UUID,
  p_user_name TEXT,
  p_user_mobile TEXT,
  p_client_transaction_id TEXT,
  p_biller_id TEXT DEFAULT 'BBPS',
  p_biller_name TEXT DEFAULT 'BBPS Biller',
  p_category TEXT DEFAULT 'BBPS Utility',
  p_consumer_number TEXT DEFAULT '',
  p_amount NUMERIC DEFAULT 0,
  p_charge_amount NUMERIC DEFAULT 0,
  p_payment_mode TEXT DEFAULT '09Pay Wallet'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_existing public.bill_payments%ROWTYPE;
  v_user public.profiles%ROWTYPE;
  v_amt NUMERIC(12,2);
  v_charge NUMERIC(12,2);
  v_total_deduct NUMERIC(12,2);
  v_open_bal NUMERIC(12,2);
  v_new_balance NUMERIC(12,2);
  v_inserted public.bill_payments%ROWTYPE;
BEGIN
  IF p_client_transaction_id IS NULL OR TRIM(p_client_transaction_id) = '' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Missing client_transaction_id.');
  END IF;

  SELECT * INTO v_existing
  FROM public.bill_payments
  WHERE client_transaction_id = p_client_transaction_id OR transaction_id = p_client_transaction_id
  LIMIT 1;

  IF FOUND THEN
    SELECT wallet_balance INTO v_new_balance FROM public.profiles WHERE id = v_existing.user_id;
    RETURN jsonb_build_object(
      'success', true,
      'duplicate', true,
      'bill', row_to_json(v_existing),
      'new_wallet_balance', COALESCE(v_new_balance, 0)
    );
  END IF;

  v_amt := ROUND(GREATEST(COALESCE(p_amount, 0), 0), 2);
  v_charge := ROUND(GREATEST(COALESCE(p_charge_amount, 0), 0), 2);
  v_total_deduct := ROUND(v_amt + v_charge, 2);

  IF v_amt <= 0 OR v_total_deduct <= 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Invalid bill payment amount.');
  END IF;

  SELECT * INTO v_user FROM public.profiles WHERE id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'User profile not found in database.');
  END IF;

  v_open_bal := ROUND(COALESCE(v_user.wallet_balance, 0), 2);
  IF v_open_bal < v_total_deduct THEN
    RETURN jsonb_build_object(
      'success', false,
      'insufficient_balance', true,
      'error', 'Insufficient Wallet Balance. Required: ₹' || TRIM(TO_CHAR(v_total_deduct, '999999990.00')) || ', Available: ₹' || TRIM(TO_CHAR(v_open_bal, '999999990.00'))
    );
  END IF;

  UPDATE public.profiles
  SET wallet_balance = ROUND(v_open_bal - v_total_deduct, 2),
      updated_at = NOW()
  WHERE id = p_user_id
    AND COALESCE(wallet_balance, 0) >= v_total_deduct
  RETURNING wallet_balance INTO v_new_balance;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'insufficient_balance', true, 'error', 'Insufficient Wallet Balance during deduction.');
  END IF;

  INSERT INTO public.bill_payments (
    user_id, user_name, user_mobile, transaction_id, client_transaction_id,
    biller_id, biller_name, category, consumer_number,
    amount, charge_amount, status, refunded, payment_mode
  ) VALUES (
    p_user_id,
    COALESCE(NULLIF(TRIM(p_user_name), ''), v_user.full_name, 'User'),
    COALESCE(NULLIF(TRIM(p_user_mobile), ''), v_user.mobile_number, ''),
    p_client_transaction_id, p_client_transaction_id,
    COALESCE(NULLIF(TRIM(p_biller_id), ''), 'BBPS'),
    COALESCE(NULLIF(TRIM(p_biller_name), ''), 'BBPS Biller'),
    COALESCE(NULLIF(TRIM(p_category), ''), 'BBPS Utility'),
    COALESCE(NULLIF(TRIM(p_consumer_number), ''), v_user.mobile_number, ''),
    v_amt, v_charge, 'PENDING', false,
    COALESCE(NULLIF(TRIM(p_payment_mode), ''), '09Pay Wallet')
  )
  RETURNING * INTO v_inserted;

  PERFORM public._record_wallet_statement(
    p_user_id,
    COALESCE(NULLIF(TRIM(p_user_name), ''), v_user.full_name, 'User'),
    COALESCE(NULLIF(TRIM(p_user_mobile), ''), v_user.mobile_number, ''),
    COALESCE(v_user.role, 'user'),
    p_client_transaction_id,
    'bill_payments',
    v_inserted.id::text,
    NULL,
    'LIVE_BILL',
    'DEBIT',
    'PENDING',
    v_amt,
    v_charge,
    v_total_deduct,
    v_open_bal,
    v_new_balance,
    'Live Bill Pay: ' || COALESCE(NULLIF(TRIM(p_biller_name), ''), 'BBPS') || ' (' || COALESCE(NULLIF(TRIM(p_consumer_number), ''), '') || ')'
  );

  RETURN jsonb_build_object(
    'success', true,
    'duplicate', false,
    'bill', row_to_json(v_inserted),
    'new_wallet_balance', v_new_balance
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.finalize_live_bill_atomic(
  p_client_transaction_id TEXT,
  p_transaction_id TEXT DEFAULT NULL,
  p_status TEXT DEFAULT 'SUCCESS',
  p_approval_ref TEXT DEFAULT NULL,
  p_gateway_response JSONB DEFAULT '{}'::jsonb
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_bill public.bill_payments%ROWTYPE;
  v_target_status TEXT;
BEGIN
  SELECT * INTO v_bill
  FROM public.bill_payments
  WHERE client_transaction_id = p_client_transaction_id OR transaction_id = p_client_transaction_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Live bill record not found.');
  END IF;

  IF COALESCE(v_bill.refunded, false) = true OR UPPER(COALESCE(v_bill.status, '')) = 'FAILED' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Bill already marked failed and refunded.');
  END IF;

  v_target_status := UPPER(COALESCE(NULLIF(TRIM(p_status), ''), 'SUCCESS'));

  UPDATE public.bill_payments
  SET transaction_id = COALESCE(NULLIF(TRIM(p_transaction_id), ''), transaction_id),
      status = v_target_status,
      approval_ref = COALESCE(NULLIF(TRIM(p_approval_ref), ''), approval_ref),
      gateway_response = CASE WHEN p_gateway_response IS NOT NULL AND p_gateway_response <> '{}'::jsonb THEN p_gateway_response ELSE gateway_response END,
      updated_at = NOW()
  WHERE id = v_bill.id
  RETURNING * INTO v_bill;

  UPDATE public.wallet_statement
  SET txn_status = v_target_status,
      utr_number = COALESCE(NULLIF(TRIM(v_bill.approval_ref), ''), NULLIF(TRIM(v_bill.transaction_id), ''), utr_number),
      updated_at = NOW()
  WHERE txn_ref_id = COALESCE(v_bill.client_transaction_id, v_bill.transaction_id)
    AND entry_type = 'DEBIT'
    AND service_type = 'LIVE_BILL';

  RETURN jsonb_build_object('success', true, 'bill', row_to_json(v_bill));
END;
$$;

CREATE OR REPLACE FUNCTION public.refund_live_bill_atomic(
  p_client_transaction_id TEXT,
  p_failure_reason TEXT DEFAULT 'Bill payment failed at gateway'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_bill public.bill_payments%ROWTYPE;
  v_user public.profiles%ROWTYPE;
  v_refund_amt NUMERIC(12,2);
  v_open_bal NUMERIC(12,2) := 0.00;
  v_new_balance NUMERIC(12,2) := 0.00;
  v_updated INTEGER := 0;
  v_ref_id TEXT;
  v_reason TEXT;
BEGIN
  SELECT * INTO v_bill
  FROM public.bill_payments
  WHERE client_transaction_id = p_client_transaction_id OR transaction_id = p_client_transaction_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Live bill record not found for refund.');
  END IF;

  IF UPPER(COALESCE(v_bill.status, '')) = 'SUCCESS' THEN
    RETURN jsonb_build_object('success', false, 'already_processed', true, 'error', 'Cannot refund a successful bill payment.');
  END IF;

  IF COALESCE(v_bill.refunded, false) = true THEN
    RETURN jsonb_build_object('success', false, 'already_refunded', true, 'error', 'Bill already refunded (duplicate refund blocked).');
  END IF;

  v_refund_amt := ROUND(GREATEST(COALESCE(v_bill.amount, 0) + COALESCE(v_bill.charge_amount, 0), 0), 2);
  v_reason := COALESCE(NULLIF(TRIM(p_failure_reason), ''), 'Bill payment failed at gateway');
  v_ref_id := COALESCE(NULLIF(TRIM(v_bill.client_transaction_id), ''), v_bill.transaction_id);

  UPDATE public.bill_payments
  SET status = 'FAILED',
      refunded = true,
      failure_reason = v_reason,
      updated_at = NOW()
  WHERE id = v_bill.id
    AND UPPER(COALESCE(status, '')) <> 'SUCCESS'
    AND COALESCE(refunded, false) = false;

  GET DIAGNOSTICS v_updated = ROW_COUNT;
  IF v_updated <> 1 THEN
    RETURN jsonb_build_object('success', false, 'already_refunded', true, 'error', 'Concurrent refund blocked.');
  END IF;

  IF v_bill.user_id IS NOT NULL AND v_refund_amt > 0 THEN
    SELECT * INTO v_user FROM public.profiles WHERE id = v_bill.user_id FOR UPDATE;
    v_open_bal := ROUND(COALESCE(v_user.wallet_balance, 0), 2);

    UPDATE public.profiles
    SET wallet_balance = ROUND(v_open_bal + v_refund_amt, 2),
        updated_at = NOW()
    WHERE id = v_bill.user_id
    RETURNING wallet_balance INTO v_new_balance;

    UPDATE public.wallet_statement
    SET txn_status = 'FAILED',
        updated_at = NOW()
    WHERE txn_ref_id = v_ref_id
      AND entry_type = 'DEBIT'
      AND service_type = 'LIVE_BILL';

    PERFORM public._record_wallet_statement(
      v_bill.user_id,
      COALESCE(v_user.full_name, v_bill.user_name, 'User'),
      COALESCE(v_user.mobile_number, v_bill.user_mobile, ''),
      COALESCE(v_user.role, 'user'),
      v_ref_id,
      'bill_payments',
      v_bill.id::text,
      v_bill.approval_ref,
      'LIVE_BILL',
      'REFUND',
      'REFUNDED',
      COALESCE(v_bill.amount, 0),
      COALESCE(v_bill.charge_amount, 0),
      v_refund_amt,
      v_open_bal,
      v_new_balance,
      'Auto Refund (' || v_ref_id || '): ' || v_reason
    );
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'user_id', v_bill.user_id,
    'client_transaction_id', v_ref_id,
    'refunded_amount', v_refund_amt,
    'new_wallet_balance', v_new_balance
  );
END;
$$;

-- =========================================================================
-- 8. SERVER-SIDE WALLET STATEMENT PAGE & SUMMARY RPCs
-- =========================================================================
CREATE OR REPLACE FUNCTION public.fetch_wallet_statement_page_rpc(
  p_user_id UUID DEFAULT NULL,
  p_service TEXT DEFAULT 'ALL',
  p_entry_type TEXT DEFAULT 'ALL',
  p_status TEXT DEFAULT 'ALL',
  p_search TEXT DEFAULT '',
  p_start_date TIMESTAMPTZ DEFAULT NULL,
  p_end_date TIMESTAMPTZ DEFAULT NULL,
  p_limit INTEGER DEFAULT 25,
  p_offset INTEGER DEFAULT 0
)
RETURNS TABLE (
  id UUID,
  user_id UUID,
  user_name TEXT,
  user_mobile TEXT,
  user_role TEXT,
  txn_ref_id TEXT,
  source_table TEXT,
  source_id TEXT,
  utr_number TEXT,
  service_type TEXT,
  entry_type TEXT,
  txn_status TEXT,
  base_amount NUMERIC,
  charge_amount NUMERIC,
  amount NUMERIC,
  opening_balance NUMERIC,
  closing_balance NUMERIC,
  remark TEXT,
  created_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ,
  total_count BIGINT
)
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_search TEXT := TRIM(COALESCE(p_search, ''));
  v_service TEXT := UPPER(TRIM(COALESCE(p_service, 'ALL')));
  v_entry TEXT := UPPER(TRIM(COALESCE(p_entry_type, 'ALL')));
  v_status TEXT := UPPER(TRIM(COALESCE(p_status, 'ALL')));
  v_limit INTEGER := LEAST(GREATEST(COALESCE(p_limit, 25), 1), 500);
  v_offset INTEGER := GREATEST(COALESCE(p_offset, 0), 0);
BEGIN
  RETURN QUERY
  SELECT
    ws.id,
    ws.user_id,
    ws.user_name,
    ws.user_mobile,
    ws.user_role,
    ws.txn_ref_id,
    ws.source_table,
    ws.source_id,
    ws.utr_number,
    ws.service_type,
    ws.entry_type,
    ws.txn_status,
    ws.base_amount,
    ws.charge_amount,
    ws.amount,
    ws.opening_balance,
    ws.closing_balance,
    ws.remark,
    ws.created_at,
    ws.updated_at,
    COUNT(*) OVER() AS total_count
  FROM public.wallet_statement ws
  WHERE (p_user_id IS NULL OR ws.user_id = p_user_id)
    AND (v_service = 'ALL' OR ws.service_type = v_service)
    AND (v_entry = 'ALL' OR ws.entry_type = v_entry)
    AND (v_status = 'ALL' OR ws.txn_status = v_status)
    AND (p_start_date IS NULL OR ws.created_at >= p_start_date)
    AND (p_end_date IS NULL OR ws.created_at <= p_end_date)
    AND (
      v_search = ''
      OR ws.txn_ref_id ILIKE '%' || v_search || '%'
      OR COALESCE(ws.utr_number, '') ILIKE '%' || v_search || '%'
      OR COALESCE(ws.source_id, '') ILIKE '%' || v_search || '%'
      OR COALESCE(ws.user_name, '') ILIKE '%' || v_search || '%'
      OR COALESCE(ws.user_mobile, '') ILIKE '%' || v_search || '%'
      OR COALESCE(ws.remark, '') ILIKE '%' || v_search || '%'
    )
  ORDER BY ws.created_at DESC
  LIMIT v_limit
  OFFSET v_offset;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_wallet_statement_summary_rpc(
  p_user_id UUID DEFAULT NULL,
  p_service TEXT DEFAULT 'ALL',
  p_entry_type TEXT DEFAULT 'ALL',
  p_status TEXT DEFAULT 'ALL',
  p_search TEXT DEFAULT '',
  p_start_date TIMESTAMPTZ DEFAULT NULL,
  p_end_date TIMESTAMPTZ DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_search TEXT := TRIM(COALESCE(p_search, ''));
  v_service TEXT := UPPER(TRIM(COALESCE(p_service, 'ALL')));
  v_entry TEXT := UPPER(TRIM(COALESCE(p_entry_type, 'ALL')));
  v_status TEXT := UPPER(TRIM(COALESCE(p_status, 'ALL')));
  v_result JSONB;
BEGIN
  SELECT jsonb_build_object(
    'total_count', COUNT(*),
    'credit_count', COUNT(*) FILTER (WHERE ws.entry_type = 'CREDIT' AND ws.service_type <> 'QR_T1_HOLD'),
    'credit_amount', COALESCE(SUM(ws.amount) FILTER (WHERE ws.entry_type = 'CREDIT' AND ws.service_type <> 'QR_T1_HOLD'), 0),
    'debit_count', COUNT(*) FILTER (WHERE ws.entry_type = 'DEBIT'),
    'debit_amount', COALESCE(SUM(ws.amount) FILTER (WHERE ws.entry_type = 'DEBIT'), 0),
    'refund_count', COUNT(*) FILTER (WHERE ws.entry_type = 'REFUND'),
    'refund_amount', COALESCE(SUM(ws.amount) FILTER (WHERE ws.entry_type = 'REFUND'), 0),
    'failed_count', COUNT(*) FILTER (WHERE ws.txn_status IN ('FAILED', 'REJECTED')),
    'success_count', COUNT(*) FILTER (WHERE ws.txn_status = 'SUCCESS')
  )
  INTO v_result
  FROM public.wallet_statement ws
  WHERE (p_user_id IS NULL OR ws.user_id = p_user_id)
    AND (v_service = 'ALL' OR ws.service_type = v_service)
    AND (v_entry = 'ALL' OR ws.entry_type = v_entry)
    AND (v_status = 'ALL' OR ws.txn_status = v_status)
    AND (p_start_date IS NULL OR ws.created_at >= p_start_date)
    AND (p_end_date IS NULL OR ws.created_at <= p_end_date)
    AND (
      v_search = ''
      OR ws.txn_ref_id ILIKE '%' || v_search || '%'
      OR COALESCE(ws.utr_number, '') ILIKE '%' || v_search || '%'
      OR COALESCE(ws.source_id, '') ILIKE '%' || v_search || '%'
      OR COALESCE(ws.user_name, '') ILIKE '%' || v_search || '%'
      OR COALESCE(ws.user_mobile, '') ILIKE '%' || v_search || '%'
      OR COALESCE(ws.remark, '') ILIKE '%' || v_search || '%'
    );

  RETURN COALESCE(v_result, '{}'::jsonb);
END;
$$;

-- Grants for PostgREST RPC access
GRANT EXECUTE ON FUNCTION public.approve_qr_payment_atomic(UUID) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.settle_due_t1_payments_atomic(UUID) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.submit_offline_bill_atomic(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, NUMERIC, NUMERIC, NUMERIC, TEXT) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.approve_offline_bill_atomic(UUID) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.reject_offline_bill_atomic(UUID, TEXT) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.initiate_payout_atomic(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, NUMERIC, NUMERIC) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.finalize_payout_atomic(TEXT, TEXT, TEXT, TEXT, NUMERIC, NUMERIC, NUMERIC, NUMERIC, JSONB) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.refund_payout_atomic(TEXT, TEXT, JSONB) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.deduct_penny_drop_atomic(UUID, NUMERIC, TEXT) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.initiate_cc_bill_atomic(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, NUMERIC, NUMERIC) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.finalize_cc_bill_atomic(TEXT, TEXT, TEXT, TEXT, NUMERIC, NUMERIC, NUMERIC, NUMERIC, JSONB) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.refund_cc_bill_atomic(TEXT, TEXT, JSONB) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.initiate_live_bill_atomic(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, NUMERIC, NUMERIC, TEXT) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.finalize_live_bill_atomic(TEXT, TEXT, TEXT, TEXT, JSONB) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.refund_live_bill_atomic(TEXT, TEXT) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.fetch_wallet_statement_page_rpc(UUID, TEXT, TEXT, TEXT, TEXT, TIMESTAMPTZ, TIMESTAMPTZ, INTEGER, INTEGER) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_wallet_statement_summary_rpc(UUID, TEXT, TEXT, TEXT, TEXT, TIMESTAMPTZ, TIMESTAMPTZ) TO anon, authenticated, service_role;
