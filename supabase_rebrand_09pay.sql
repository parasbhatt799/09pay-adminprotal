-- =========================================================================
-- 09Pay Rebrand SQL Migration Script
-- Converts existing Payverse User IDs (user_code) & Wallet labels to 09Pay
-- Run this in Supabase SQL Editor
-- =========================================================================

-- 1. Update existing user_code IDs in profiles (e.g. payverse_user_001 -> 09Pay_user_001)
UPDATE public.profiles
SET user_code = REGEXP_REPLACE(user_code, 'payverse', '09Pay', 'gi'),
    updated_at = NOW()
WHERE user_code ILIKE '%payverse%';

-- 2. Update default & existing payment_mode in bill_payments
ALTER TABLE public.bill_payments
  ALTER COLUMN payment_mode SET DEFAULT '09Pay Wallet';

UPDATE public.bill_payments
SET payment_mode = REGEXP_REPLACE(payment_mode, 'payverse', '09Pay', 'gi')
WHERE payment_mode ILIKE '%payverse%';
