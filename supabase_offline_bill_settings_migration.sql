-- =========================================================
-- 09PAY OFFLINE BILL PAY SERVICE TOGGLE MIGRATION
-- =========================================================
-- Idempotent migration to persist the Admin ON/OFF toggle
-- for Offline Bill Pay across all devices and browsers.
--
-- RUN THIS IN SUPABASE SQL EDITOR:
-- https://supabase.com/dashboard/project/_/sql
-- =========================================================

CREATE TABLE IF NOT EXISTS public.offline_bill_settings (
    id INT PRIMARY KEY DEFAULT 1,
    is_offline_bill_enabled BOOLEAN NOT NULL DEFAULT true,
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    CONSTRAINT offline_bill_settings_single_row CHECK (id = 1)
);

INSERT INTO public.offline_bill_settings (id, is_offline_bill_enabled)
VALUES (1, true)
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.offline_bill_settings ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_policies
        WHERE tablename = 'offline_bill_settings'
          AND policyname = 'Allow public access offline_bill_settings'
    ) THEN
        CREATE POLICY "Allow public access offline_bill_settings"
            ON public.offline_bill_settings
            FOR ALL
            USING (true)
            WITH CHECK (true);
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime'
          AND tablename = 'offline_bill_settings'
    ) THEN
        ALTER PUBLICATION supabase_realtime ADD TABLE public.offline_bill_settings;
    END IF;
EXCEPTION WHEN OTHERS THEN
    NULL;
END $$;
