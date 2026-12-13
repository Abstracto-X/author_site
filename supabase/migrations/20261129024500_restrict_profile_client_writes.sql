-- Emergency profile authorization containment. Owner review/apply only.
BEGIN;
SET LOCAL lock_timeout = '5s';

-- RLS chooses rows, not columns. Remove the broad privileges first so a
-- table grant cannot override our editable-column list.
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER
  ON TABLE public.profiles FROM PUBLIC, anon, authenticated;

-- Remove existing column-level write grants too (including grant options).
DO $$
DECLARE
  cols text;
BEGIN
  SELECT string_agg(format('%I', attname), ', ' ORDER BY attnum)
    INTO cols
  FROM pg_catalog.pg_attribute
  WHERE attrelid = 'public.profiles'::regclass AND attnum > 0 AND NOT attisdropped;
  EXECUTE format('REVOKE INSERT (%1$s), UPDATE (%1$s), REFERENCES (%1$s) ON TABLE public.profiles FROM PUBLIC, anon, authenticated', cols);
END;
$$;

-- Reader UI sends updated_at; the author profile form also uses bio.
-- Browser accounts cannot insert profiles; the existing signup trigger
-- inserts the default reader profile using its database owner.
GRANT UPDATE (username, display_name, avatar_url, bio, updated_at)
  ON TABLE public.profiles TO authenticated;

-- Check EFFECTIVE access, including inherited grants. Abort the transaction
-- rather than leave an inherited path or silently break server maintenance.
DO $$
DECLARE
  r text;
  c text;
  editable constant text[] := ARRAY['username','display_name','avatar_url','bio','updated_at'];
BEGIN
  FOREACH r IN ARRAY ARRAY['anon','authenticated'] LOOP
    IF has_table_privilege(r, 'public.profiles', 'INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER') THEN
      RAISE EXCEPTION 'Unexpected effective table privilege for % on public.profiles', r;
    END IF;
    FOR c IN SELECT attname::text FROM pg_catalog.pg_attribute
      WHERE attrelid = 'public.profiles'::regclass AND attnum > 0 AND NOT attisdropped
    LOOP
      IF has_column_privilege(r, 'public.profiles', c, 'INSERT, REFERENCES')
        OR has_column_privilege(r, 'public.profiles', c, 'UPDATE')
          IS DISTINCT FROM (r = 'authenticated' AND c = ANY(editable))
      THEN
        RAISE EXCEPTION 'Unexpected effective column privilege for % on public.profiles.%', r, c;
      END IF;
    END LOOP;
  END LOOP;
  IF NOT has_column_privilege('service_role', 'public.profiles', 'role', 'UPDATE') THEN
    RAISE EXCEPTION 'Trusted server profile role maintenance permission is missing';
  END IF;
END;
$$;

NOTIFY pgrst, 'reload schema';
COMMIT;
