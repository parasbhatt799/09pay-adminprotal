-- =========================================================================
-- 09Pay Atomic Live Bill Pay (BBPS) + Wallet Statement RPCs
-- 1. `initiate_live_bill_atomic` (Mandatory wallet cut + DEBIT ledger entry)
-- 2. `finalize_live_bill_atomic` (Mark SUCCESS + update ledger row)
-- 3. `refund_live_bill_atomic` (Single-time refund + SAME ID REFUND ledger entry)
-- =========================================================================

ALTER TABLE public.bill_payments ADD COLUMN IF NOT EXISTS charge_amount NUMERIC(12,2) DEFAULT 0.00;
ALTER TABLE public.bill_payments ADD COLUMN IF NOT EXISTS refunded BOOLEAN DEFAULT false;
ALTER TABLE public.bill_payments ADD COLUMN IF NOT EXISTS failure_reason TEXT;

-- 1. Initiate Live Bill + Mandatory Atomic Wallet Deduction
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

  SELECT *
  INTO v_existing
  FROM public.bill_payments
  WHERE client_transaction_id = p_client_transaction_id
     OR transaction_id = p_client_transaction_id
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

  SELECT *
  INTO v_user
  FROM public.profiles
  WHERE id = p_user_id
  FOR UPDATE;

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
    RETURN jsonb_build_object(
      'success', false,
      'insufficient_balance', true,
      'error', 'Insufficient Wallet Balance during deduction.'
    );
  END IF;

  INSERT INTO public.bill_payments (
    user_id,
    user_name,
    user_mobile,
    transaction_id,
    client_transaction_id,
    biller_id,
    biller_name,
    category,
    consumer_number,
    amount,
    charge_amount,
    status,
    refunded,
    payment_mode
  ) VALUES (
    p_user_id,
    COALESCE(NULLIF(TRIM(p_user_name), ''), v_user.full_name, 'User'),
    COALESCE(NULLIF(TRIM(p_user_mobile), ''), v_user.mobile_number, ''),
    p_client_transaction_id,
    p_client_transaction_id,
    COALESCE(NULLIF(TRIM(p_biller_id), ''), 'BBPS'),
    COALESCE(NULLIF(TRIM(p_biller_name), ''), 'BBPS Biller'),
    COALESCE(NULLIF(TRIM(p_category), ''), 'BBPS Utility'),
    COALESCE(NULLIF(TRIM(p_consumer_number), ''), v_user.mobile_number, ''),
    v_amt,
    v_charge,
    'PENDING',
    false,
    COALESCE(NULLIF(TRIM(p_payment_mode), ''), '09Pay Wallet')
  )
  RETURNING * INTO v_inserted;

  -- Record DEBIT statement entry if wallet_statement table exists
  IF to_regclass('public.wallet_statement') IS NOT NULL THEN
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
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'duplicate', false,
    'bill', row_to_json(v_inserted),
    'new_wallet_balance', v_new_balance
  );
END;
$$;

-- 2. Finalize Live Bill Status (PENDING -> SUCCESS / PENDING)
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
  SELECT *
  INTO v_bill
  FROM public.bill_payments
  WHERE client_transaction_id = p_client_transaction_id
     OR transaction_id = p_client_transaction_id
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

  IF to_regclass('public.wallet_statement') IS NOT NULL THEN
    UPDATE public.wallet_statement
    SET txn_status = v_target_status,
        utr_number = COALESCE(NULLIF(TRIM(p_approval_ref), ''), NULLIF(TRIM(p_transaction_id), ''), utr_number),
        updated_at = NOW()
    WHERE txn_ref_id = COALESCE(v_bill.client_transaction_id, v_bill.transaction_id)
      AND entry_type = 'DEBIT'
      AND service_type = 'LIVE_BILL';
  END IF;

  RETURN jsonb_build_object('success', true, 'bill', row_to_json(v_bill));
END;
$$;

-- 3. Guaranteed Single-Time Refund on Live Bill Failure (Same ID linked!)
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
  SELECT *
  INTO v_bill
  FROM public.bill_payments
  WHERE client_transaction_id = p_client_transaction_id
     OR transaction_id = p_client_transaction_id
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

    IF to_regclass('public.wallet_statement') IS NOT NULL THEN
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

GRANT EXECUTE ON FUNCTION public.initiate_live_bill_atomic(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, NUMERIC, NUMERIC, TEXT) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.finalize_live_bill_atomic(TEXT, TEXT, TEXT, TEXT, JSONB) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.refund_live_bill_atomic(TEXT, TEXT) TO anon, authenticated, service_role;
