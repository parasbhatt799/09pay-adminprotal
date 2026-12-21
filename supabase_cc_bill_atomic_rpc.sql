-- =========================================================================
-- 09Pay Atomic 8-Bank CC Bill Pay RPCs
-- 1. Mandatory single-time wallet deduction before API call (`initiate_cc_bill_atomic`)
-- 2. Status/UTR/fee finalization (`finalize_cc_bill_atomic`)
-- 3. Guaranteed single-time wallet refund on failure (`refund_cc_bill_atomic`)
-- Run this in Supabase SQL Editor
-- =========================================================================

-- 1. Initiate CC Bill Pay + Mandatory Atomic Wallet Deduction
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
  v_new_balance NUMERIC(12,2);
  v_inserted public.cc_bill_payments%ROWTYPE;
BEGIN
  IF p_client_order_id IS NULL OR TRIM(p_client_order_id) = '' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Missing client_order_id.');
  END IF;

  -- Idempotency check
  SELECT *
  INTO v_existing
  FROM public.cc_bill_payments
  WHERE client_order_id = p_client_order_id
  LIMIT 1;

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

  -- Insert CC bill record as pending + refunded=false in SAME transaction
  INSERT INTO public.cc_bill_payments (
    user_id,
    user_name,
    user_mobile,
    client_order_id,
    fetch_id,
    biller_id,
    bank_name,
    operator_code,
    card_last4,
    customer_name,
    mobile,
    amount,
    user_charge,
    user_total_deducted,
    status,
    refunded
  ) VALUES (
    p_user_id,
    COALESCE(NULLIF(TRIM(p_user_name), ''), v_user.full_name, 'User'),
    COALESCE(NULLIF(TRIM(p_user_mobile), ''), v_user.mobile_number, p_mobile, ''),
    p_client_order_id,
    NULLIF(TRIM(COALESCE(p_fetch_id, '')), ''),
    NULLIF(TRIM(COALESCE(p_biller_id, '')), ''),
    COALESCE(NULLIF(TRIM(p_bank_name), ''), p_operator_code),
    p_operator_code,
    p_card_last4,
    NULLIF(TRIM(COALESCE(p_customer_name, '')), ''),
    COALESCE(NULLIF(TRIM(p_mobile), ''), v_user.mobile_number, ''),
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
    'cc_bill', row_to_json(v_inserted),
    'new_wallet_balance', v_new_balance
  );
END;
$$;

-- 2. Finalize CC Bill Status (pending -> success / pending)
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
  SELECT *
  INTO v_cc
  FROM public.cc_bill_payments
  WHERE client_order_id = p_client_order_id
     OR order_id = p_client_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'CC bill record not found.');
  END IF;

  -- Never overwrite a failed & already refunded record back to success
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

  RETURN jsonb_build_object('success', true, 'cc_bill', row_to_json(v_cc));
END;
$$;

-- 3. Guaranteed Single-Time Refund on CC Bill Failure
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
  v_refund_amt NUMERIC(12,2);
  v_new_balance NUMERIC(12,2);
  v_updated INTEGER := 0;
BEGIN
  -- Lock CC bill record exclusively
  SELECT *
  INTO v_cc
  FROM public.cc_bill_payments
  WHERE client_order_id = p_client_order_id
     OR order_id = p_client_order_id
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

  -- Mark failed & refunded=true FIRST before crediting wallet
  UPDATE public.cc_bill_payments
  SET status = 'failed',
      refunded = true,
      failure_reason = COALESCE(NULLIF(TRIM(p_failure_reason), ''), 'Rejected by biller network'),
      gateway_response = CASE WHEN p_gateway_response IS NOT NULL AND p_gateway_response <> '{}'::jsonb THEN p_gateway_response ELSE gateway_response END,
      updated_at = NOW()
  WHERE id = v_cc.id
    AND LOWER(COALESCE(status, '')) <> 'success'
    AND COALESCE(refunded, false) = false;

  GET DIAGNOSTICS v_updated = ROW_COUNT;
  IF v_updated <> 1 THEN
    RETURN jsonb_build_object('success', false, 'already_refunded', true, 'error', 'Concurrent refund blocked.');
  END IF;

  -- Lock user profile & credit wallet ONCE
  IF v_cc.user_id IS NOT NULL AND v_refund_amt > 0 THEN
    PERFORM 1 FROM public.profiles WHERE id = v_cc.user_id FOR UPDATE;

    UPDATE public.profiles
    SET wallet_balance = ROUND(COALESCE(wallet_balance, 0) + v_refund_amt, 2),
        updated_at = NOW()
    WHERE id = v_cc.user_id
    RETURNING wallet_balance INTO v_new_balance;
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

GRANT EXECUTE ON FUNCTION public.initiate_cc_bill_atomic(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, NUMERIC, NUMERIC) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.finalize_cc_bill_atomic(TEXT, TEXT, TEXT, TEXT, NUMERIC, NUMERIC, NUMERIC, NUMERIC, JSONB) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.refund_cc_bill_atomic(TEXT, TEXT, JSONB) TO anon, authenticated, service_role;
