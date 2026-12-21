-- =========================================================
-- 09PAY INSTANT PAYOUT MODULE MIGRATION SCRIPT
-- =========================================================
-- Safe, idempotent SQL script to add 24x7 Bank Payout,
-- Dynamic Payout Charge Slabs, and Penny Drop Fee Settings.
--
-- RUN THIS IN SUPABASE SQL EDITOR:
-- https://supabase.com/dashboard/project/_/sql
-- =========================================================

-- 1. Payout Settings Table (Dynamic Penny Drop Charge & Service Toggle)
CREATE TABLE IF NOT EXISTS public.payout_settings (
    id INT PRIMARY KEY DEFAULT 1,
    verify_account_charge NUMERIC(12,2) NOT NULL DEFAULT 3.00,
    is_payout_enabled BOOLEAN NOT NULL DEFAULT true,
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    CONSTRAINT payout_settings_single_row CHECK (id = 1)
);

INSERT INTO public.payout_settings (id, verify_account_charge, is_payout_enabled)
VALUES (1, 3.00, true)
ON CONFLICT (id) DO NOTHING;

-- 2. Payout Charge Slabs Table (Dynamic Admin Slabs)
CREATE TABLE IF NOT EXISTS public.payout_charge_slabs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    min_amount NUMERIC(12,2) NOT NULL,
    max_amount NUMERIC(12,2) NOT NULL,
    charge_type VARCHAR(20) NOT NULL DEFAULT 'flat', -- 'flat' or 'percent'
    charge_amount NUMERIC(12,2) NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'active', -- 'active' or 'inactive'
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 3. Payout Transactions Table
CREATE TABLE IF NOT EXISTS public.payout_transactions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
    user_name VARCHAR(150) NOT NULL,
    user_mobile VARCHAR(15) NOT NULL,
    user_role VARCHAR(50) DEFAULT 'user',
    order_id VARCHAR(100),
    client_order_id VARCHAR(100) NOT NULL UNIQUE,
    utr VARCHAR(100),
    beneficiary_name VARCHAR(150) NOT NULL,
    account_number VARCHAR(30) NOT NULL,
    ifsc_code VARCHAR(20) NOT NULL,
    bank_name VARCHAR(150),
    transfer_mode VARCHAR(20) DEFAULT 'IMPS',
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

-- 4. Bank Account Verification (Penny Drop) Logs Table
CREATE TABLE IF NOT EXISTS public.payout_verifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
    user_name VARCHAR(150),
    account_number VARCHAR(30) NOT NULL,
    ifsc_code VARCHAR(20) NOT NULL,
    name_at_bank VARCHAR(150),
    bank_name VARCHAR(150),
    account_status VARCHAR(50),
    utr VARCHAR(100),
    reference_id VARCHAR(100),
    client_reference_id VARCHAR(100),
    user_charge_deducted NUMERIC(12,2) DEFAULT 0.00,
    api_charge_deducted NUMERIC(12,2) DEFAULT 0.00,
    status VARCHAR(20) NOT NULL DEFAULT 'success',
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 5. Saved & Verified Payout Beneficiaries Table
CREATE TABLE IF NOT EXISTS public.payout_beneficiaries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
    beneficiary_name VARCHAR(150) NOT NULL,
    account_number VARCHAR(30) NOT NULL,
    ifsc_code VARCHAR(20) NOT NULL,
    bank_name VARCHAR(150),
    branch VARCHAR(150),
    city VARCHAR(100),
    is_verified BOOLEAN NOT NULL DEFAULT true,
    verify_reference_id VARCHAR(100),
    last_utr VARCHAR(100),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    CONSTRAINT payout_beneficiaries_unique_acc UNIQUE (user_id, account_number, ifsc_code)
);

-- 6. Indexes
CREATE INDEX IF NOT EXISTS idx_payout_txns_user ON public.payout_transactions(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payout_txns_status ON public.payout_transactions(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payout_verifications_user ON public.payout_verifications(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payout_beneficiaries_user ON public.payout_beneficiaries(user_id, created_at DESC);

-- 7. Enable RLS and Policies
ALTER TABLE public.payout_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payout_charge_slabs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payout_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payout_verifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payout_beneficiaries ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Allow public access payout_settings') THEN
        CREATE POLICY "Allow public access payout_settings" ON public.payout_settings FOR ALL USING (true) WITH CHECK (true);
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Allow public access payout_charge_slabs') THEN
        CREATE POLICY "Allow public access payout_charge_slabs" ON public.payout_charge_slabs FOR ALL USING (true) WITH CHECK (true);
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Allow public access payout_transactions') THEN
        CREATE POLICY "Allow public access payout_transactions" ON public.payout_transactions FOR ALL USING (true) WITH CHECK (true);
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Allow public access payout_verifications') THEN
        CREATE POLICY "Allow public access payout_verifications" ON public.payout_verifications FOR ALL USING (true) WITH CHECK (true);
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Allow public access payout_beneficiaries') THEN
        CREATE POLICY "Allow public access payout_beneficiaries" ON public.payout_beneficiaries FOR ALL USING (true) WITH CHECK (true);
    END IF;
END $$;

-- 8. Realtime Publication
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.payout_settings, public.payout_charge_slabs, public.payout_transactions, public.payout_beneficiaries;
  END IF;
EXCEPTION
  WHEN OTHERS THEN NULL;
END $$;
