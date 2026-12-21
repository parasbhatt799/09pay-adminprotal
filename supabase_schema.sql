-- =========================================================
-- 09PAY SUPABASE DATABASE SCHEMA (FULL UPDATED VERSION)
-- =========================================================
-- Execute this script in your Supabase SQL Editor:
-- https://supabase.com/dashboard/project/_/sql

-- 1. Create/Update Profiles Table
CREATE TABLE IF NOT EXISTS public.profiles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    full_name VARCHAR(150) NOT NULL,
    mobile_number VARCHAR(15) NOT NULL UNIQUE,
    password VARCHAR(255) NOT NULL,
    role VARCHAR(20) NOT NULL DEFAULT 'user', -- 'admin' or 'user'
    status VARCHAR(20) NOT NULL DEFAULT 'active', -- 'active' or 'inactive'
    qr_charge_percent NUMERIC(5,2) DEFAULT 0.00, -- Custom QR charge % per user
    wallet_balance NUMERIC(12,2) DEFAULT 0.00, -- User wallet balance
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Ensure columns exist if table already created
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS first_name VARCHAR(100);
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS middle_name VARCHAR(100);
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS last_name VARCHAR(100);
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS email VARCHAR(150);
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS home_address TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS firm_address TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS profile_pic TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS qr_charge_percent NUMERIC(5,2) DEFAULT 0.00;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS custom_offline_charge NUMERIC(10,2);
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS wallet_balance NUMERIC(12,2) DEFAULT 0.00;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS reference VARCHAR(150);
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS user_code VARCHAR(50);
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS is_first_login BOOLEAN DEFAULT true;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS kyc_status VARCHAR(20) DEFAULT 'not_submitted';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS kyc_rejection_reason TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS pan_number VARCHAR(20);
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS aadhaar_number VARCHAR(20);
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS pan_card_pic TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS aadhaar_front_pic TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS aadhaar_back_pic TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS cheque_pic TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS kyc_submitted_at TIMESTAMPTZ;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS kyc_reviewed_at TIMESTAMPTZ;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS parent_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS assigned_md_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS assigned_ds_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS commission_balance NUMERIC(12,2) DEFAULT 0.00;

-- 2. Create QR Codes List Table
CREATE TABLE IF NOT EXISTS public.qr_codes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    qr_name VARCHAR(150) NOT NULL,
    upi_id VARCHAR(150) NOT NULL,
    mobile_number VARCHAR(15) NOT NULL,
    qr_percent NUMERIC(5,2) NOT NULL DEFAULT 0.00,
    qr_image_url TEXT NOT NULL,
    activated_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.qr_codes ADD COLUMN IF NOT EXISTS activated_at TIMESTAMPTZ;

-- 3. Create Active QR Configuration Table (Single Active Record)
CREATE TABLE IF NOT EXISTS public.active_qr_config (
    id INT PRIMARY KEY DEFAULT 1,
    qr_code_id UUID REFERENCES public.qr_codes(id) ON DELETE CASCADE,
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    CONSTRAINT single_row CHECK (id = 1)
);

-- 4. Create Payment Requests Table
CREATE TABLE IF NOT EXISTS public.payment_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
    user_name VARCHAR(150) NOT NULL,
    user_mobile VARCHAR(15) NOT NULL,
    qr_code_id UUID REFERENCES public.qr_codes(id) ON DELETE SET NULL,
    upi_id VARCHAR(150),
    amount NUMERIC(12,2) NOT NULL,
    utr_number VARCHAR(12) NOT NULL,
    last4_card VARCHAR(4),
    proof_image_url TEXT,
    status VARCHAR(20) NOT NULL DEFAULT 'pending', -- 'pending', 'approved', 'rejected'
    charge_percent NUMERIC(5,2) DEFAULT 0.00,
    net_amount NUMERIC(12,2) DEFAULT 0.00,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Ensure QR association & remark columns exist on payment_requests table
ALTER TABLE public.payment_requests ADD COLUMN IF NOT EXISTS qr_code_id UUID REFERENCES public.qr_codes(id) ON DELETE SET NULL;
ALTER TABLE public.payment_requests ADD COLUMN IF NOT EXISTS upi_id VARCHAR(150);
ALTER TABLE public.payment_requests ADD COLUMN IF NOT EXISTS activation_log_id UUID REFERENCES public.qr_activation_logs(id) ON DELETE SET NULL;
ALTER TABLE public.payment_requests ADD COLUMN IF NOT EXISTS remark TEXT;

-- 5. Create QR Activation History Logs Table (Logs every activation/deactivation session)
CREATE TABLE IF NOT EXISTS public.qr_activation_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    qr_code_id UUID REFERENCES public.qr_codes(id) ON DELETE CASCADE,
    qr_name VARCHAR(150) NOT NULL,
    upi_id VARCHAR(150) NOT NULL,
    mobile_number VARCHAR(15) NOT NULL,
    qr_percent NUMERIC(5,2) DEFAULT 0.00,
    status VARCHAR(20) NOT NULL DEFAULT 'active', -- 'active' or 'inactive'
    activated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    deactivated_at TIMESTAMPTZ
);

-- 6. Create Billers Table (Stores 22,800+ BBPS Billers)
CREATE TABLE IF NOT EXISTS public.billers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    biller_id VARCHAR(100) NOT NULL UNIQUE,
    biller_name VARCHAR(255) NOT NULL,
    category VARCHAR(100),
    payment_modes JSONB DEFAULT '[]'::jsonb,
    metadata JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 5. Create Dynamic Rejection Reasons Table
CREATE TABLE IF NOT EXISTS public.rejection_reasons (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  category VARCHAR(50) NOT NULL, -- 'qr_request', 'bill_payment', 'kyc'
  reason_text VARCHAR(255) NOT NULL,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Insert Default Rejection Reasons
INSERT INTO public.rejection_reasons (category, reason_text)
SELECT 'qr_request', 'Invalid UTR / Ref Number'
WHERE NOT EXISTS (SELECT 1 FROM public.rejection_reasons WHERE category = 'qr_request' AND reason_text = 'Invalid UTR / Ref Number');

INSERT INTO public.rejection_reasons (category, reason_text)
SELECT 'qr_request', 'Amount Mismatch with Bank Statement'
WHERE NOT EXISTS (SELECT 1 FROM public.rejection_reasons WHERE category = 'qr_request' AND reason_text = 'Amount Mismatch with Bank Statement');

INSERT INTO public.rejection_reasons (category, reason_text)
SELECT 'qr_request', 'Payment Not Credited to Bank Account'
WHERE NOT EXISTS (SELECT 1 FROM public.rejection_reasons WHERE category = 'qr_request' AND reason_text = 'Payment Not Credited to Bank Account');

INSERT INTO public.rejection_reasons (category, reason_text)
SELECT 'bill_payment', 'Invalid Consumer / Account Number'
WHERE NOT EXISTS (SELECT 1 FROM public.rejection_reasons WHERE category = 'bill_payment' AND reason_text = 'Invalid Consumer / Account Number');

INSERT INTO public.rejection_reasons (category, reason_text)
SELECT 'bill_payment', 'Bill Payment Declined by Utility Biller'
WHERE NOT EXISTS (SELECT 1 FROM public.rejection_reasons WHERE category = 'bill_payment' AND reason_text = 'Bill Payment Declined by Utility Biller');

INSERT INTO public.rejection_reasons (category, reason_text)
SELECT 'kyc', 'Blurry or Unreadable Identity Document'
WHERE NOT EXISTS (SELECT 1 FROM public.rejection_reasons WHERE category = 'kyc' AND reason_text = 'Blurry or Unreadable Identity Document');

INSERT INTO public.rejection_reasons (category, reason_text)
SELECT 'kyc', 'Name Mismatch with Bank Account'
WHERE NOT EXISTS (SELECT 1 FROM public.rejection_reasons WHERE category = 'kyc' AND reason_text = 'Name Mismatch with Bank Account');

-- 7. Enable Row Level Security (RLS)
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.qr_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.active_qr_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.qr_activation_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.billers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rejection_reasons ENABLE ROW LEVEL SECURITY;

-- 8. Public Access RLS Policies
DO $$ 
BEGIN
    -- profiles
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Allow public access profiles') THEN
        CREATE POLICY "Allow public access profiles" ON public.profiles FOR ALL USING (true) WITH CHECK (true);
    END IF;

    -- qr_codes
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Allow public access qr_codes') THEN
        CREATE POLICY "Allow public access qr_codes" ON public.qr_codes FOR ALL USING (true) WITH CHECK (true);
    END IF;

    -- active_qr_config
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Allow public access active_qr_config') THEN
        CREATE POLICY "Allow public access active_qr_config" ON public.active_qr_config FOR ALL USING (true) WITH CHECK (true);
    END IF;

    -- payment_requests
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Allow public access payment_requests') THEN
        CREATE POLICY "Allow public access payment_requests" ON public.payment_requests FOR ALL USING (true) WITH CHECK (true);
    END IF;

    -- qr_activation_logs
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Allow public access qr_activation_logs') THEN
        CREATE POLICY "Allow public access qr_activation_logs" ON public.qr_activation_logs FOR ALL USING (true) WITH CHECK (true);
    END IF;

    -- billers
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Allow public access billers') THEN
        CREATE POLICY "Allow public access billers" ON public.billers FOR ALL USING (true) WITH CHECK (true);
    END IF;

    -- bill_payments
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Allow public access bill_payments') THEN
        CREATE POLICY "Allow public access bill_payments" ON public.bill_payments FOR ALL USING (true) WITH CHECK (true);
    END IF;
END $$;

-- 9. Create Bill Payments Logs Table (Stores all utility, credit card & mobile bill payments)
CREATE TABLE IF NOT EXISTS public.bill_payments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
    user_name VARCHAR(150) NOT NULL,
    user_mobile VARCHAR(15) NOT NULL,
    transaction_id VARCHAR(100) NOT NULL UNIQUE,
    client_transaction_id VARCHAR(100),
    biller_id VARCHAR(100) NOT NULL,
    biller_name VARCHAR(255) NOT NULL,
    category VARCHAR(100) NOT NULL,
    consumer_number VARCHAR(100),
    amount NUMERIC(12,2) NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'SUCCESS', -- 'SUCCESS', 'PENDING', 'FAILED'
    approval_ref VARCHAR(100),
    payment_mode VARCHAR(50) DEFAULT '09Pay Wallet',
    gateway_response JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.bill_payments ENABLE ROW LEVEL SECURITY;

-- 10. Create Bank List Table
CREATE TABLE IF NOT EXISTS public.bank_list (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    bank_name VARCHAR(150) NOT NULL UNIQUE,
    status VARCHAR(20) DEFAULT 'active',
    created_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE public.bank_list ADD COLUMN IF NOT EXISTS status VARCHAR(20) DEFAULT 'active';

-- 11. Create Charge Slabs Table
CREATE TABLE IF NOT EXISTS public.charge_slabs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    min_amount NUMERIC(12,2) NOT NULL,
    max_amount NUMERIC(12,2) NOT NULL,
    charge_amount NUMERIC(12,2) NOT NULL,
    status VARCHAR(20) DEFAULT 'active',
    created_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE public.charge_slabs ADD COLUMN IF NOT EXISTS status VARCHAR(20) DEFAULT 'active';

-- 12. Create Offline Bill Requests Table
CREATE TABLE IF NOT EXISTS public.offline_bill_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
    user_name VARCHAR(150) NOT NULL,
    user_mobile VARCHAR(15) NOT NULL,
    bank_name VARCHAR(150) NOT NULL,
    card_number VARCHAR(20) NOT NULL,
    customer_name VARCHAR(150) NOT NULL,
    amount NUMERIC(12,2) NOT NULL,
    charge_amount NUMERIC(12,2) DEFAULT 0.00,
    net_amount NUMERIC(12,2) NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'pending', -- 'pending', 'approved', 'rejected'
    remark TEXT,
    approved_at TIMESTAMPTZ,
    rejected_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Add custom_offline_charge to profiles
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS custom_offline_charge NUMERIC(5,2);

-- Enable Row Level Security (RLS)
ALTER TABLE public.bank_list ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.charge_slabs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.offline_bill_requests ENABLE ROW LEVEL SECURITY;

-- 13. Create KYC Requests Table
CREATE TABLE IF NOT EXISTS public.kyc_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
    user_name VARCHAR(150) NOT NULL,
    user_mobile VARCHAR(15) NOT NULL,
    first_name VARCHAR(100),
    middle_name VARCHAR(100),
    last_name VARCHAR(100),
    home_address TEXT,
    firm_address TEXT,
    selfie_pic TEXT,
    pan_number VARCHAR(20),
    pan_card_pic TEXT,
    aadhaar_number VARCHAR(20),
    aadhaar_front_pic TEXT,
    aadhaar_back_pic TEXT,
    cheque_pic TEXT,
    status VARCHAR(20) NOT NULL DEFAULT 'pending', -- 'pending', 'approved', 'rejected'
    rejection_reason TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.kyc_requests ENABLE ROW LEVEL SECURITY;

-- 14. Create Commission Logs Table
CREATE TABLE IF NOT EXISTS public.commission_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    payment_request_id UUID REFERENCES public.payment_requests(id) ON DELETE SET NULL,
    user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
    user_name VARCHAR(150) NOT NULL,
    user_mobile VARCHAR(15) NOT NULL,
    amount NUMERIC(12,2) NOT NULL,
    user_charge_percent NUMERIC(5,2) NOT NULL,
    total_user_charge NUMERIC(12,2) NOT NULL,
    ds_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    ds_name VARCHAR(150),
    ds_charge_percent NUMERIC(5,2),
    ds_commission_earned NUMERIC(12,2) DEFAULT 0.00,
    md_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    md_name VARCHAR(150),
    md_charge_percent NUMERIC(5,2),
    md_commission_earned NUMERIC(12,2) DEFAULT 0.00,
    admin_net_retained NUMERIC(12,2) DEFAULT 0.00,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.commission_logs ENABLE ROW LEVEL SECURITY;

-- RLS Policies
DO $$ 
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Allow public access bank_list') THEN
        CREATE POLICY "Allow public access bank_list" ON public.bank_list FOR ALL USING (true) WITH CHECK (true);
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Allow public access charge_slabs') THEN
        CREATE POLICY "Allow public access charge_slabs" ON public.charge_slabs FOR ALL USING (true) WITH CHECK (true);
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Allow public access offline_bill_requests') THEN
        CREATE POLICY "Allow public access offline_bill_requests" ON public.offline_bill_requests FOR ALL USING (true) WITH CHECK (true);
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Allow public access kyc_requests') THEN
        CREATE POLICY "Allow public access kyc_requests" ON public.kyc_requests FOR ALL USING (true) WITH CHECK (true);
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Allow public access commission_logs') THEN
        CREATE POLICY "Allow public access commission_logs" ON public.commission_logs FOR ALL USING (true) WITH CHECK (true);
    END IF;
END $$;

-- Seed Default Accounts
INSERT INTO public.profiles (full_name, mobile_number, password, role, status, qr_charge_percent, wallet_balance, is_first_login, kyc_status)
VALUES ('System Admin', '9876543210', '12345678', 'admin', 'active', 0.00, 0.00, false, 'approved')
ON CONFLICT (mobile_number) DO NOTHING;

INSERT INTO public.profiles (full_name, mobile_number, password, role, status, qr_charge_percent, wallet_balance, is_first_login, kyc_status)
VALUES ('Demo Master Distributor', '9888877777', '12345678', 'master_distributor', 'active', 1.00, 0.00, false, 'approved')
ON CONFLICT (mobile_number) DO NOTHING;

INSERT INTO public.profiles (full_name, mobile_number, password, role, status, qr_charge_percent, wallet_balance, is_first_login, kyc_status)
VALUES ('Demo Distributor', '9777766666', '12345678', 'distributor', 'active', 1.50, 0.00, false, 'approved')
ON CONFLICT (mobile_number) DO NOTHING;

INSERT INTO public.profiles (full_name, mobile_number, password, role, status, qr_charge_percent, wallet_balance, is_first_login, kyc_status)
VALUES ('Demo User', '9123456789', '87654321', 'user', 'active', 2.00, 0.00, false, 'approved')
ON CONFLICT (mobile_number) DO NOTHING;

-- 15. Enable Supabase Realtime WebSockets Publication
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    CREATE PUBLICATION supabase_realtime FOR TABLE public.payment_requests, public.offline_bill_requests, public.profiles, public.active_qr_config, public.rejection_reasons, public.kyc_requests, public.commission_logs;
  ELSE
    ALTER PUBLICATION supabase_realtime ADD TABLE public.payment_requests, public.offline_bill_requests, public.profiles, public.active_qr_config, public.rejection_reasons, public.kyc_requests, public.commission_logs;
  END IF;
EXCEPTION
  WHEN OTHERS THEN NULL;
END $$;

