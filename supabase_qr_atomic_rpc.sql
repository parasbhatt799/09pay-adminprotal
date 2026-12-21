-- =========================================================================
-- 09Pay Atomic QR Approval RPC (100% Double-Credit Prevention)
-- Run this in Supabase SQL Editor
-- =========================================================================

-- 1. Prevent duplicate commission log entries for the same payment_request_id
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_indexes
    WHERE schemaname = 'public'
      AND indexname = 'idx_commission_logs_unique_payment_req'
  ) THEN
    CREATE UNIQUE INDEX idx_commission_logs_unique_payment_req
      ON public.commission_logs(payment_request_id)
      WHERE payment_request_id IS NOT NULL;
  END IF;
EXCEPTION
  WHEN others THEN
    -- Ignore if legacy duplicate rows already exist; RPC FOR UPDATE lock still prevents all new duplicates
    NULL;
END $$;

-- 2. Atomic PostgreSQL Function for Approving QR Payment Requests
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

  v_charge_percent NUMERIC(5,2);
  v_gross_amount NUMERIC(12,2);
  v_total_user_charge NUMERIC(12,2);
  v_net_amount NUMERIC(12,2);
  v_new_wallet NUMERIC(12,2);

  v_ds_rate NUMERIC(5,2);
  v_md_rate NUMERIC(5,2);
  v_ds_comm_pct NUMERIC(5,2);
  v_md_comm_pct NUMERIC(5,2);
  v_ds_comm NUMERIC(12,2) := 0.00;
  v_md_comm NUMERIC(12,2) := 0.00;
  v_admin_net NUMERIC(12,2) := 0.00;
  v_updated_rows INTEGER := 0;
BEGIN
  -- Lock the payment_requests row exclusively until this transaction completes.
  -- Any concurrent second call for the same ID waits here and then sees status = 'approved'.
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

  -- Lock user profile row before reading & incrementing wallet balance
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

  v_charge_percent := COALESCE(v_user.qr_charge_percent, 0);
  v_gross_amount := ROUND(COALESCE(v_req.amount, 0), 2);
  v_total_user_charge := ROUND((v_gross_amount * v_charge_percent) / 100.0, 2);
  v_net_amount := ROUND(v_gross_amount - v_total_user_charge, 2);

  -- Resolve optional Distributor (DS) & Master Distributor (MD)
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

  v_ds_rate := CASE WHEN v_ds.id IS NOT NULL THEN COALESCE(v_ds.qr_charge_percent, 0) ELSE v_charge_percent END;
  v_md_rate := CASE WHEN v_md.id IS NOT NULL THEN COALESCE(v_md.qr_charge_percent, 0) ELSE v_ds_rate END;

  v_ds_comm_pct := CASE WHEN v_ds.id IS NOT NULL THEN GREATEST(0, v_charge_percent - v_ds_rate) ELSE 0 END;
  v_ds_comm := ROUND((v_gross_amount * v_ds_comm_pct) / 100.0, 2);

  v_md_comm_pct := CASE WHEN v_md.id IS NOT NULL THEN GREATEST(0, v_ds_rate - v_md_rate) ELSE 0 END;
  v_md_comm := ROUND((v_gross_amount * v_md_comm_pct) / 100.0, 2);

  v_admin_net := ROUND(v_total_user_charge - v_ds_comm - v_md_comm, 2);

  -- Atomically flip status from pending -> approved
  UPDATE public.payment_requests
  SET status = 'approved',
      charge_percent = v_charge_percent,
      net_amount = v_net_amount
  WHERE id = p_request_id
    AND status = 'pending';

  GET DIAGNOSTICS v_updated_rows = ROW_COUNT;
  IF v_updated_rows <> 1 THEN
    RAISE EXCEPTION 'Concurrent QR approval blocked for %', p_request_id;
  END IF;

  -- Atomically increment User Wallet Balance
  UPDATE public.profiles
  SET wallet_balance = ROUND(COALESCE(wallet_balance, 0) + v_net_amount, 2),
      updated_at = NOW()
  WHERE id = v_req.user_id
  RETURNING wallet_balance INTO v_new_wallet;

  -- Credit Distributor Commission if applicable
  IF v_ds.id IS NOT NULL AND v_ds_comm > 0 THEN
    UPDATE public.profiles
    SET wallet_balance = ROUND(COALESCE(wallet_balance, 0) + v_ds_comm, 2),
        commission_balance = ROUND(COALESCE(commission_balance, 0) + v_ds_comm, 2),
        updated_at = NOW()
    WHERE id = v_ds.id;
  END IF;

  -- Credit Master Distributor Commission if applicable
  IF v_md.id IS NOT NULL AND v_md_comm > 0 THEN
    UPDATE public.profiles
    SET wallet_balance = ROUND(COALESCE(wallet_balance, 0) + v_md_comm, 2),
        commission_balance = ROUND(COALESCE(commission_balance, 0) + v_md_comm, 2),
        updated_at = NOW()
    WHERE id = v_md.id;
  END IF;

  -- Insert Commission Audit Log
  INSERT INTO public.commission_logs (
    payment_request_id,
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
    p_request_id,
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
  );

  RETURN jsonb_build_object(
    'success', true,
    'request_id', p_request_id,
    'user_id', v_req.user_id,
    'gross_amount', v_gross_amount,
    'charge_percent', v_charge_percent,
    'total_user_charge', v_total_user_charge,
    'net_amount', v_net_amount,
    'new_wallet_balance', v_new_wallet,
    'ds_commission_earned', v_ds_comm,
    'md_commission_earned', v_md_comm,
    'admin_net_retained', v_admin_net
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.approve_qr_payment_atomic(UUID) TO anon, authenticated, service_role;
