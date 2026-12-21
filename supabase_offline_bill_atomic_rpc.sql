-- =========================================================================
-- 09Pay Atomic Offline Bill Payment RPCs
-- 1. Mandatory single-time wallet deduction on submit (`submit_offline_bill_atomic`)
-- 2. Single-time approval lock (`approve_offline_bill_atomic`)
-- 3. Single-time rejection & automatic wallet refund (`reject_offline_bill_atomic`)
-- Run this in Supabase SQL Editor
-- =========================================================================

-- 1. Add idempotency & refund tracking columns safely
ALTER TABLE public.offline_bill_requests
  ADD COLUMN IF NOT EXISTS client_request_id VARCHAR(120);

ALTER TABLE public.offline_bill_requests
  ADD COLUMN IF NOT EXISTS refunded BOOLEAN DEFAULT false;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_indexes
    WHERE schemaname = 'public'
      AND indexname = 'idx_offline_bill_client_req_unique'
  ) THEN
    CREATE UNIQUE INDEX idx_offline_bill_client_req_unique
      ON public.offline_bill_requests(client_request_id)
      WHERE client_request_id IS NOT NULL;
  END IF;
EXCEPTION
  WHEN others THEN NULL;
END $$;

-- =========================================================================
-- RPC 1: Submit Offline Bill Request + Mandatory Atomic Wallet Deduction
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
  v_new_balance NUMERIC(12,2);
  v_inserted public.offline_bill_requests%ROWTYPE;
BEGIN
  -- 1. Idempotency check (prevents double deduction on retries/double-clicks)
  IF p_client_request_id IS NOT NULL AND TRIM(p_client_request_id) <> '' THEN
    SELECT *
    INTO v_existing
    FROM public.offline_bill_requests
    WHERE client_request_id = p_client_request_id
    LIMIT 1;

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
    RETURN jsonb_build_object(
      'success', false,
      'error', 'Invalid offline bill amount.'
    );
  END IF;

  -- 2. Lock user's profile row exclusively so concurrent tabs cannot overspend
  SELECT *
  INTO v_user
  FROM public.profiles
  WHERE id = p_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'User profile not found in database.'
    );
  END IF;

  IF COALESCE(v_user.wallet_balance, 0) < v_req_net THEN
    RETURN jsonb_build_object(
      'success', false,
      'insufficient_balance', true,
      'error', 'Insufficient Wallet Balance. Required: ₹' || TRIM(TO_CHAR(v_req_net, '999999990.00')) || ', Available: ₹' || TRIM(TO_CHAR(COALESCE(v_user.wallet_balance, 0), '999999990.00'))
    );
  END IF;

  -- 3. Mandatory Atomic Wallet Deduction (Guaranteed single deduction)
  UPDATE public.profiles
  SET wallet_balance = ROUND(COALESCE(wallet_balance, 0) - v_req_net, 2),
      updated_at = NOW()
  WHERE id = p_user_id
    AND COALESCE(wallet_balance, 0) >= v_req_net
  RETURNING wallet_balance INTO v_new_balance;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'success', false,
      'insufficient_balance', true,
      'error', 'Insufficient Wallet Balance during deduction.'
    );
  END IF;

  -- 4. Insert Offline Bill Request in the SAME transaction (if insert fails, deduction rolls back)
  INSERT INTO public.offline_bill_requests (
    user_id,
    user_name,
    user_mobile,
    bank_name,
    card_number,
    customer_name,
    amount,
    charge_amount,
    net_amount,
    status,
    refunded,
    client_request_id
  ) VALUES (
    p_user_id,
    COALESCE(NULLIF(TRIM(p_user_name), ''), v_user.full_name, 'User'),
    COALESCE(NULLIF(TRIM(p_user_mobile), ''), v_user.mobile_number, ''),
    p_bank_name,
    p_card_number,
    p_customer_name,
    v_req_amt,
    v_req_charge,
    v_req_net,
    'pending',
    false,
    NULLIF(TRIM(COALESCE(p_client_request_id, '')), '')
  )
  RETURNING * INTO v_inserted;

  RETURN jsonb_build_object(
    'success', true,
    'duplicate', false,
    'request', row_to_json(v_inserted),
    'new_wallet_balance', v_new_balance
  );
END;
$$;

-- =========================================================================
-- RPC 2: Approve Offline Bill Request (Row-Locked Single Transition)
-- =========================================================================
CREATE OR REPLACE FUNCTION public.approve_offline_bill_atomic(p_request_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_req public.offline_bill_requests%ROWTYPE;
  v_updated INTEGER := 0;
BEGIN
  SELECT *
  INTO v_req
  FROM public.offline_bill_requests
  WHERE id = p_request_id
  FOR UPDATE;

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

  RETURN jsonb_build_object('success', true, 'request_id', p_request_id);
END;
$$;

-- =========================================================================
-- RPC 3: Reject Offline Bill Request + Single-Time Atomic Wallet Refund
-- =========================================================================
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
  v_refund_amt NUMERIC(12,2);
  v_new_balance NUMERIC(12,2);
  v_updated INTEGER := 0;
BEGIN
  -- 1. Lock the offline bill request row exclusively
  SELECT *
  INTO v_req
  FROM public.offline_bill_requests
  WHERE id = p_request_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Offline bill request not found.');
  END IF;

  -- 2. Block any double-refund or post-approval rejection
  IF COALESCE(v_req.status, '') <> 'pending' OR COALESCE(v_req.refunded, false) = true THEN
    RETURN jsonb_build_object(
      'success', false,
      'already_processed', true,
      'error', 'Request has already been ' || COALESCE(v_req.status, 'processed') || ' (duplicate refund blocked).'
    );
  END IF;

  v_refund_amt := ROUND(GREATEST(COALESCE(v_req.net_amount, v_req.amount, 0), 0), 2);

  -- 3. Atomically mark rejected & refunded FIRST before crediting wallet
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

  -- 4. Lock user's profile and refund deducted amount exactly once
  IF v_req.user_id IS NOT NULL AND v_refund_amt > 0 THEN
    PERFORM 1 FROM public.profiles WHERE id = v_req.user_id FOR UPDATE;

    UPDATE public.profiles
    SET wallet_balance = ROUND(COALESCE(wallet_balance, 0) + v_refund_amt, 2),
        updated_at = NOW()
    WHERE id = v_req.user_id
    RETURNING wallet_balance INTO v_new_balance;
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

GRANT EXECUTE ON FUNCTION public.submit_offline_bill_atomic(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, NUMERIC, NUMERIC, NUMERIC, TEXT) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.approve_offline_bill_atomic(UUID) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.reject_offline_bill_atomic(UUID, TEXT) TO anon, authenticated, service_role;
