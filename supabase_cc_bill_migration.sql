-- =========================================================
-- 09PAY 8-BANK CREDIT CARD BILL PAY MIGRATION SCRIPT
-- =========================================================
-- Safe, idempotent SQL script for dedicated CC Bill Fetch & Pay
-- across 8 special banks (Kotak, RBL, BoB, DCB, HSBC, PNB, DBS, IDBI)
-- with dynamic Admin Slabs & atomic wallet refund tracking.
--
-- RUN THIS IN SUPABASE SQL EDITOR:
-- https://supabase.com/dashboard/project/_/sql
-- =========================================================

-- 1. CC Bill Settings Table (Service ON/OFF Toggle)
CREATE TABLE IF NOT EXISTS public.cc_bill_settings (
    id INT PRIMARY KEY DEFAULT 1,
    is_cc_bill_enabled BOOLEAN NOT NULL DEFAULT true,
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    CONSTRAINT cc_bill_settings_single_row CHECK (id = 1)
);

INSERT INTO public.cc_bill_settings (id, is_cc_bill_enabled)
VALUES (1, true)
ON CONFLICT (id) DO NOTHING;

-- 2. Dynamic CC Bill Charge Slabs Table (Set by Admin)
CREATE TABLE IF NOT EXISTS public.cc_bill_charge_slabs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    min_amount NUMERIC(12,2) NOT NULL,
    max_amount NUMERIC(12,2) NOT NULL,
    charge_type VARCHAR(20) NOT NULL DEFAULT 'flat', -- 'flat' or 'percent'
    charge_amount NUMERIC(12,2) NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'active', -- 'active' or 'inactive'
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 3. CC Bill Payments Table
CREATE TABLE IF NOT EXISTS public.cc_bill_payments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
    user_name VARCHAR(150) NOT NULL,
    user_mobile VARCHAR(15) NOT NULL,
    order_id VARCHAR(100),
    client_order_id VARCHAR(100) NOT NULL UNIQUE,
    utr VARCHAR(100),
    fetch_id VARCHAR(100),
    biller_id VARCHAR(50),
    bank_name VARCHAR(150) NOT NULL,
    operator_code VARCHAR(20) NOT NULL,
    card_last4 VARCHAR(10) NOT NULL,
    customer_name VARCHAR(150),
    mobile VARCHAR(15) NOT NULL,
    amount NUMERIC(12,2) NOT NULL,
    user_charge NUMERIC(12,2) DEFAULT 0.00,
    user_total_deducted NUMERIC(12,2) NOT NULL,
    api_base_fee NUMERIC(12,2) DEFAULT 0.00,
    api_gst NUMERIC(12,2) DEFAULT 0.00,
    api_fee NUMERIC(12,2) DEFAULT 0.00,
    api_total_deducted NUMERIC(12,2) DEFAULT 0.00,
    status VARCHAR(20) NOT NULL DEFAULT 'pending', -- 'pending', 'success', 'failed'
    failure_reason TEXT,
    refunded BOOLEAN DEFAULT false,
    gateway_response JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 4. Indexes
CREATE INDEX IF NOT EXISTS idx_cc_bill_payments_user ON public.cc_bill_payments(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_cc_bill_payments_status ON public.cc_bill_payments(status, created_at DESC);

-- 5. Enable RLS & Policies
ALTER TABLE public.cc_bill_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cc_bill_charge_slabs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cc_bill_payments ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Allow public access cc_bill_settings') THEN
        CREATE POLICY "Allow public access cc_bill_settings" ON public.cc_bill_settings FOR ALL USING (true) WITH CHECK (true);
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Allow public access cc_bill_charge_slabs') THEN
        CREATE POLICY "Allow public access cc_bill_charge_slabs" ON public.cc_bill_charge_slabs FOR ALL USING (true) WITH CHECK (true);
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Allow public access cc_bill_payments') THEN
        CREATE POLICY "Allow public access cc_bill_payments" ON public.cc_bill_payments FOR ALL USING (true) WITH CHECK (true);
    END IF;
END $$;

-- 6. Realtime Publication
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.cc_bill_settings, public.cc_bill_charge_slabs, public.cc_bill_payments;
  END IF;
EXCEPTION
  WHEN OTHERS THEN NULL;
END $$;
