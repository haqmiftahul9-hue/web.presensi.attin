-- ==============================================================================
-- MIGRASI 021: HARDENING TABEL push_subscriptions UNTUK WEB PUSH NYATA
-- ==============================================================================
-- Dirancang idempotent (Re-run Safe) & selaras dengan Security Hardening Batch B:
--   1. Menambahkan kolom `auth_user_id UUID` & `unit_id TEXT` pada
--      `public.push_subscriptions`, sekaligus menjaga kolom `user_id` opsional
--      untuk kompatibilitas mundur.
--   2. Menambahkan constraint unik pada `endpoint` agar subscribe ulang pada
--      perangkat yang sama melakukan upsert tanpa baris duplikat.
--   3. Memperbarui RLS memakai `TO authenticated`, `(SELECT auth.uid())`, serta
--      `USING` + `WITH CHECK`, dan mencabut akses `anon`.
-- ==============================================================================

ALTER TABLE public.push_subscriptions
  ADD COLUMN IF NOT EXISTS auth_user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS unit_id TEXT;

ALTER TABLE public.push_subscriptions
  ALTER COLUMN user_id DROP NOT NULL;

-- Hapus duplikat endpoint lama (pertahankan baris terbaru) sebelum membuat index unik.
DELETE FROM public.push_subscriptions a
USING public.push_subscriptions b
WHERE a.endpoint = b.endpoint
  AND (
    a.updated_at < b.updated_at
    OR (a.updated_at = b.updated_at AND a.id::text < b.id::text)
  );

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.push_subscriptions'::regclass
      AND conname = 'push_subscriptions_endpoint_key'
  ) THEN
    ALTER TABLE public.push_subscriptions
      ADD CONSTRAINT push_subscriptions_endpoint_key UNIQUE (endpoint);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_push_subscriptions_auth_user_active
  ON public.push_subscriptions (auth_user_id)
  WHERE is_active = TRUE;

CREATE INDEX IF NOT EXISTS idx_push_subscriptions_unit_active
  ON public.push_subscriptions (unit_id)
  WHERE is_active = TRUE;

DROP TRIGGER IF EXISTS set_push_subscriptions_updated_at ON public.push_subscriptions;
CREATE OR REPLACE FUNCTION public.touch_push_subscriptions_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.updated_at := NOW();
  RETURN NEW;
END $$;

CREATE TRIGGER set_push_subscriptions_updated_at
BEFORE UPDATE ON public.push_subscriptions
FOR EACH ROW EXECUTE FUNCTION public.touch_push_subscriptions_updated_at();

ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.push_subscriptions FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.push_subscriptions TO authenticated;

DROP POLICY IF EXISTS "Users manage own push subscriptions" ON public.push_subscriptions;
DROP POLICY IF EXISTS "Superadmin manage all push subscriptions" ON public.push_subscriptions;
DROP POLICY IF EXISTS "Users select own push subscriptions" ON public.push_subscriptions;
DROP POLICY IF EXISTS "Users insert own push subscriptions" ON public.push_subscriptions;
DROP POLICY IF EXISTS "Users update own push subscriptions" ON public.push_subscriptions;
DROP POLICY IF EXISTS "Users delete own push subscriptions" ON public.push_subscriptions;

CREATE POLICY "Users select own push subscriptions" ON public.push_subscriptions
FOR SELECT TO authenticated USING (
  (SELECT auth.uid()) = auth_user_id
  OR (auth_user_id IS NULL AND user_id = public.get_current_staff_id()::INTEGER)
  OR public.get_current_user_role() = 'Superadmin'
);

CREATE POLICY "Users insert own push subscriptions" ON public.push_subscriptions
FOR INSERT TO authenticated WITH CHECK (
  (SELECT auth.uid()) = auth_user_id
  OR public.get_current_user_role() = 'Superadmin'
);

CREATE POLICY "Users update own push subscriptions" ON public.push_subscriptions
FOR UPDATE TO authenticated USING (
  (SELECT auth.uid()) = auth_user_id
  OR (auth_user_id IS NULL AND user_id = public.get_current_staff_id()::INTEGER)
  OR public.get_current_user_role() = 'Superadmin'
) WITH CHECK (
  (SELECT auth.uid()) = auth_user_id
  OR public.get_current_user_role() = 'Superadmin'
);

CREATE POLICY "Users delete own push subscriptions" ON public.push_subscriptions
FOR DELETE TO authenticated USING (
  (SELECT auth.uid()) = auth_user_id
  OR (auth_user_id IS NULL AND user_id = public.get_current_staff_id()::INTEGER)
  OR public.get_current_user_role() = 'Superadmin'
);

-- ==============================================================================
-- AKHIR MIGRASI 021
-- ==============================================================================
