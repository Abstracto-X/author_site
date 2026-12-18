-- Phase 4 Isolated Staging Bootstrap SQL
-- TARGET ONLY: Staging project (hrhoaodazzctmzuhsicp). NEVER run on production (cqgrulawpwkrdvxagzez).
-- Creates synthetic base tables + RLS + fake test rows (ZERO real reader PII)
-- so Migration 1 (20261211120000_patreon_reconciler_write_foundation.sql) and
-- Migration 2 (20261211121000_patreon_reconciler_enable_write_fence.sql) can be
-- verified end-to-end against real Supabase PostgREST, Vault, and Edge Functions.

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Base application tables matching production schema contracts
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'reader',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND role = 'admin'
  );
$$;

CREATE TABLE IF NOT EXISTS public.reader_access_tiers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text UNIQUE NOT NULL,
  name text NOT NULL,
  tier_rank integer NOT NULL,
  is_active boolean NOT NULL DEFAULT true
);

CREATE TABLE IF NOT EXISTS public.provider_connections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  provider text NOT NULL,
  provider_user_id text NOT NULL,
  provider_account_label text,
  status text NOT NULL DEFAULT 'active',
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  last_synced_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, provider),
  CONSTRAINT provider_connections_provider_provider_user_id_key UNIQUE (provider, provider_user_id)
);

CREATE TABLE IF NOT EXISTS public.provider_tier_mappings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider text NOT NULL,
  provider_tier_id text NOT NULL,
  provider_tier_label text,
  tier_id uuid NOT NULL REFERENCES public.reader_access_tiers(id) ON DELETE CASCADE,
  is_active boolean NOT NULL DEFAULT true,
  UNIQUE (provider, provider_tier_id)
);

CREATE TABLE IF NOT EXISTS public.user_entitlements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  tier_id uuid NOT NULL REFERENCES public.reader_access_tiers(id) ON DELETE CASCADE,
  source text NOT NULL DEFAULT 'manual',
  provider text,
  provider_connection_id uuid REFERENCES public.provider_connections(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'active',
  valid_from timestamptz NOT NULL DEFAULT now(),
  valid_until timestamptz,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS user_entitlements_one_active_provider_per_user_idx
  ON public.user_entitlements (user_id, provider)
  WHERE (provider IS NOT NULL AND status = 'active');

CREATE TABLE IF NOT EXISTS public.entitlement_audit_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid,
  actor_user_id uuid,
  action text NOT NULL,
  source text NOT NULL,
  provider text,
  entitlement_id uuid,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.writer_test_account_tier_override (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  tier_id uuid REFERENCES public.reader_access_tiers(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Stub table to confirm Gate C watchdog never queues reader emails
CREATE TABLE IF NOT EXISTS public.reader_email_queue (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 2. Enable RLS on all 7 base tables (mirrors production RLS posture)
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reader_access_tiers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.provider_connections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.provider_tier_mappings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_entitlements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.entitlement_audit_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.writer_test_account_tier_override ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reader_email_queue ENABLE ROW LEVEL SECURITY;

-- 3. Seed synthetic tiers & Patreon mappings (exact campaign tier IDs, zero PII)
INSERT INTO public.reader_access_tiers (id, slug, name, tier_rank, is_active) VALUES
  ('11111111-1111-4111-8111-111111111110', 'resident-licker',  'Resident Licker',  10, true),
  ('11111111-1111-4111-8111-111111111120', 'resident-tyrant',  'Resident Tyrant',  20, true),
  ('11111111-1111-4111-8111-111111111130', 'resident-nemesis', 'Resident Nemesis', 30, true),
  ('11111111-1111-4111-8111-111111111140', 'resident-evil',    'Resident Evil',    40, true)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.provider_tier_mappings (provider, provider_tier_id, provider_tier_label, tier_id, is_active) VALUES
  ('patreon', '28946758', 'Resident Licker',  '11111111-1111-4111-8111-111111111110', true),
  ('patreon', '29035365', 'Resident Tyrant',  '11111111-1111-4111-8111-111111111120', true),
  ('patreon', '28946791', 'Resident Nemesis', '11111111-1111-4111-8111-111111111130', true),
  ('patreon', '29035411', 'Resident Evil',    '11111111-1111-4111-8111-111111111140', true)
ON CONFLICT (provider, provider_tier_id) DO NOTHING;

-- 4. Seed 3 synthetic test users in auth.users + profiles (zero real reader data)
INSERT INTO auth.users (id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
VALUES
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'authenticated', 'authenticated', 'staging-patron-1@example.invalid', '{}', '{}', now(), now()),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2', 'authenticated', 'authenticated', 'staging-boosty-2@example.invalid', '{}', '{}', now(), now()),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3', 'authenticated', 'authenticated', 'staging-manual-3@example.invalid', '{}', '{}', now(), now())
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.profiles (id, role) VALUES
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'reader'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2', 'reader'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3', 'reader')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.provider_connections (user_id, provider, provider_user_id, provider_account_label, status) VALUES
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'patreon', '90000001', 'staging-patron-1', 'active')
ON CONFLICT (user_id, provider) DO NOTHING;

-- Seed non-Patreon entitlements to prove Boosty / manual / access_key stay untouched
INSERT INTO public.user_entitlements (user_id, tier_id, source, provider, status, valid_from, valid_until)
SELECT 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2', '11111111-1111-4111-8111-111111111130', 'provider_sync', 'boosty_discord', 'active', now(), now() + interval '30 days'
WHERE NOT EXISTS (
  SELECT 1 FROM public.user_entitlements WHERE user_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2' AND provider = 'boosty_discord'
);

INSERT INTO public.user_entitlements (user_id, tier_id, source, provider, status, valid_from, valid_until)
SELECT 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3', '11111111-1111-4111-8111-111111111110', 'manual', NULL, 'active', now(), now() + interval '30 days'
WHERE NOT EXISTS (
  SELECT 1 FROM public.user_entitlements WHERE user_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3' AND source = 'manual'
);

COMMIT;

NOTIFY pgrst, 'reload schema';
