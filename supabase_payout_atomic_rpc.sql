-- =========================================================================
-- 09Pay Atomic Instant Bank Payout & Penny Drop RPCs
-- 1. Mandatory single-time wallet deduction before Payout API (`initiate_payout_atomic`)
-- 2. Status/UTR/fee finalization (`finalize_payout_atomic`)
-- 3. Guaranteed single-time wallet refund on failure (`refund_payout_atomic`)
-- 4. Atomic Penny Drop fee deduction (`deduct_penny_drop_atomic`)
-- Run this in Supabase SQL Editor
-- =========================================================================

-- 1. Initiate Bank Payout + Mandatory Atomic Wallet Deduction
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
  v_new_balance NUMERIC(12,2);
  v_inserted public.payout_transactions%ROWTYPE;
BEGIN
  IF p_client_order_id IS NULL OR TRIM(p_client_order_id) = '' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Missing client_order_id.');
  END IF;

  -- Idempotency check
  SELECT *
  INTO v_existing
  FROM public.payout_transactions
  WHERE client_order_id = p_client_order_id
  LIMIT 1;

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

  -- Lock user profile row exclusively before balance check & deduction
  SELECT *
  INTO v_user
  FROM public.profiles
  WHERE id = p_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'User profile not found in database.');
  END IF;

  IF COALESCE(v_user.wallet_balance, 0) < v_total_deduct THEN
    RETURN jsonb_build_object(
      'success', false,
      'insufficient_balance', true,
      'error', 'Insufficient Wallet Balance. Required: ₹' || TRIM(TO_CHAR(v_total_deduct, '999999990.00')) || ', Available: ₹' || TRIM(TO_CHAR(COALESCE(v_user.wallet_balance, 0), '999999990.00'))
    );
  END IF;

  -- Mandatory Atomic Wallet Deduction
  UPDATE public.profiles
  SET wallet_balance = ROUND(COALESCE(wallet_balance, 0) - v_total_deduct, 2),
      updated_at = NOW()
  WHERE id = p_user_id
    AND COALESCE(wallet_balance, 0) >= v_total_deduct
  RETURNING wallet_balance INTO v_new_balance;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'success', false,
      'insufficient_balance', true,
      'error', 'Insufficient Wallet Balance during deduction.'
    );
  END IF;

  -- Insert payout record as pending + refunded=false in SAME transaction
  INSERT INTO public.payout_transactions (
    user_id,
    user_name,
    user_mobile,
    user_role,
    client_order_id,
    beneficiary_name,
    account_number,
    ifsc_code,
    bank_name,
    transfer_mode,
    amount,
    user_charge,
    user_total_deducted,
    status,
    refunded
  ) VALUES (
    p_user_id,
    COALESCE(NULLIF(TRIM(p_user_name), ''), v_user.full_name, 'User'),
    COALESCE(NULLIF(TRIM(p_user_mobile), ''), v_user.mobile_number, ''),
    COALESCE(NULLIF(TRIM(p_user_role), ''), v_user.role, 'user'),
    p_client_order_id,
    p_beneficiary_name,
    p_account_number,
    p_ifsc_code,
    NULLIF(TRIM(COALESCE(p_bank_name, '')), ''),
    COALESCE(NULLIF(TRIM(p_transfer_mode), ''), 'IMPS'),
    v_amt,
    v_charge,
    v_total_deduct,
    'pending',
    false
  )
  RETURNING * INTO v_inserted;

  RETURN jsonb_build_object(
    'success', true,
    'duplicate', false,
    'payout', row_to_json(v_inserted),
    'new_wallet_balance', v_new_balance
  );
END;
$$;

-- 2. Finalize Payout Status (pending -> success / pending)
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
  SELECT *
  INTO v_po
  FROM public.payout_transactions
  WHERE client_order_id = p_client_order_id
     OR order_id = p_client_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Payout record not found.');
  END IF;

  -- Never overwrite a failed & already refunded payout back to success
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

  RETURN jsonb_build_object('success', true, 'payout', row_to_json(v_po));
END;
$$;

-- 3. Guaranteed Single-Time Refund on Bank Payout Failure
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
  v_refund_amt NUMERIC(12,2);
  v_new_balance NUMERIC(12,2);
  v_updated INTEGER := 0;
BEGIN
  -- Lock payout row exclusively
  SELECT *
  INTO v_po
  FROM public.payout_transactions
  WHERE client_order_id = p_client_order_id
     OR order_id = p_client_order_id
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

  -- Mark failed & refunded=true FIRST before crediting wallet
  UPDATE public.payout_transactions
  SET status = 'failed',
      refunded = true,
      failure_reason = COALESCE(NULLIF(TRIM(p_failure_reason), ''), 'Failed at upstream banking gateway'),
      gateway_response = CASE WHEN p_gateway_response IS NOT NULL AND p_gateway_response <> '{}'::jsonb THEN p_gateway_response ELSE gateway_response END,
      updated_at = NOW()
  WHERE id = v_po.id
    AND LOWER(COALESCE(status, '')) <> 'success'
    AND COALESCE(refunded, false) = false;

  GET DIAGNOSTICS v_updated = ROW_COUNT;
  IF v_updated <> 1 THEN
    RETURN jsonb_build_object('success', false, 'already_refunded', true, 'error', 'Concurrent refund blocked.');
  END IF;

  -- Lock user profile & credit wallet ONCE
  IF v_po.user_id IS NOT NULL AND v_refund_amt > 0 THEN
    PERFORM 1 FROM public.profiles WHERE id = v_po.user_id FOR UPDATE;

    UPDATE public.profiles
    SET wallet_balance = ROUND(COALESCE(wallet_balance, 0) + v_refund_amt, 2),
        updated_at = NOW()
    WHERE id = v_po.user_id
    RETURNING wallet_balance INTO v_new_balance;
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

-- 4. Atomic Penny Drop Fee Deduction (Row-Locked)
CREATE OR REPLACE FUNCTION public.deduct_penny_drop_atomic(
  p_user_id UUID,
  p_charge_amount NUMERIC DEFAULT 0
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_user public.profiles%ROWTYPE;
  v_fee NUMERIC(12,2);
  v_new_balance NUMERIC(12,2);
BEGIN
  v_fee := ROUND(GREATEST(COALESCE(p_charge_amount, 0), 0), 2);

  SELECT * INTO v_user FROM public.profiles WHERE id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'User profile not found.');
  END IF;

  IF v_fee = 0 THEN
    RETURN jsonb_build_object('success', true, 'new_wallet_balance', COALESCE(v_user.wallet_balance, 0));
  END IF;

  IF COALESCE(v_user.wallet_balance, 0) < v_fee THEN
    RETURN jsonb_build_object('success', false, 'error', 'Insufficient wallet balance for verification fee.');
  END IF;

  UPDATE public.profiles
  SET wallet_balance = ROUND(COALESCE(wallet_balance, 0) - v_fee, 2),
      updated_at = NOW()
  WHERE id = p_user_id
    AND COALESCE(wallet_balance, 0) >= v_fee
  RETURNING wallet_balance INTO v_new_balance;

  RETURN jsonb_build_object('success', true, 'new_wallet_balance', v_new_balance);
END;
$$;

GRANT EXECUTE ON FUNCTION public.initiate_payout_atomic(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, NUMERIC, NUMERIC) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.finalize_payout_atomic(TEXT, TEXT, TEXT, TEXT, NUMERIC, NUMERIC, NUMERIC, NUMERIC, JSONB) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.refund_payout_atomic(TEXT, TEXT, JSONB) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.deduct_penny_drop_atomic(UUID, NUMERIC) TO anon, authenticated, service_role;
