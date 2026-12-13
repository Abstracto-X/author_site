-- Regression checks. Run ONLY in a disposable profile_authz_fixture database.
\set ON_ERROR_STOP on
BEGIN;
DO $$
BEGIN
  IF current_database() <> 'profile_authz_fixture' THEN
    RAISE EXCEPTION 'Use only the disposable profile_authz_fixture database';
  END IF;
END;
$$;

-- Verify permissions on the corrected schema; do not exercise escalation.
DO $$
BEGIN
  IF has_column_privilege('authenticated','public.profiles','role','UPDATE')
     OR has_column_privilege('authenticated','public.profiles','id','UPDATE')
     OR has_column_privilege('authenticated','public.profiles','created_at','UPDATE')
     OR has_any_column_privilege('authenticated','public.profiles','INSERT')
     OR has_any_column_privilege('anon','public.profiles','INSERT, UPDATE') THEN
    RAISE EXCEPTION 'Unexpected effective write privilege for a browser account';
  END IF;
  IF NOT has_column_privilege('service_role','public.profiles','role','UPDATE') THEN
    RAISE EXCEPTION 'Trusted role management no longer works';
  END IF;
END;
$$;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
UPDATE public.profiles SET username = 'safe-edit', display_name = 'Reader Edit',
  avatar_url = 'https://example.invalid/avatar', updated_at = now()
WHERE id = auth.uid();
DO $$
BEGIN
  IF public.is_admin() OR NOT EXISTS (
    SELECT FROM public.profiles WHERE id=auth.uid() AND username='safe-edit' AND role='reader'
  ) THEN
    RAISE EXCEPTION 'Normal reader edit or admin classification failed';
  END IF;
  UPDATE public.profiles SET display_name='wrong target'
    WHERE id='22222222-2222-4222-8222-222222222222';
  IF FOUND THEN RAISE EXCEPTION 'Reader can edit a different profile'; END IF;
  IF EXISTS (SELECT FROM public.fixture_admin_content) THEN
    RAISE EXCEPTION 'Reader can access admin fixture content';
  END IF;
END;
$$;
SELECT set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
UPDATE public.profiles SET bio='Legitimate author bio' WHERE id=auth.uid();
DO $$
BEGIN
  IF NOT public.is_admin() OR NOT EXISTS (SELECT FROM public.fixture_admin_content)
     OR NOT EXISTS (SELECT FROM public.profiles WHERE id=auth.uid() AND bio='Legitimate author bio')
  THEN
    RAISE EXCEPTION 'Existing admin lost protected access or author profile editing';
  END IF;
END;
$$;
ROLLBACK;
