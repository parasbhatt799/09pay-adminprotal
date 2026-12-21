-- =========================================================
-- 09PAY LIVE BILL PAY (BBPS) SERVICE TOGGLE MIGRATION
-- =========================================================
-- Idempotent migration to persist the Admin ON/OFF toggle
-- for Live Bill Pay across all devices and browsers.
--
-- RUN THIS IN SUPABASE SQL EDITOR:
-- https://supabase.com/dashboard/project/_/sql
-- =========================================================

CREATE TABLE IF NOT EXISTS public.live_bill_settings (
    id INT PRIMARY KEY DEFAULT 1,
    is_live_bill_enabled BOOLEAN NOT NULL DEFAULT true,
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    CONSTRAINT live_bill_settings_single_row CHECK (id = 1)
);

INSERT INTO public.live_bill_settings (id, is_live_bill_enabled)
VALUES (1, true)
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.live_bill_settings ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_policies
        WHERE tablename = 'live_bill_settings'
          AND policyname = 'Allow public access live_bill_settings'
    ) THEN
        CREATE POLICY "Allow public access live_bill_settings"
            ON public.live_bill_settings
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
          AND tablename = 'live_bill_settings'
    ) THEN
        ALTER PUBLICATION supabase_realtime ADD TABLE public.live_bill_settings;
    END IF;
EXCEPTION WHEN OTHERS THEN
    NULL;
END $$;
