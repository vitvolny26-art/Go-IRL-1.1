-- INT012.01.07 isolated fixture only. Never apply to a connected Supabase project.
-- Run as owner of a disposable local PostgreSQL database.
BEGIN;
CREATE SCHEMA release_dev_fixture;
REVOKE ALL ON SCHEMA release_dev_fixture FROM PUBLIC;
CREATE ROLE release_fixture_writer NOLOGIN NOSUPERUSER NOBYPASSRLS;
CREATE ROLE release_fixture_reader NOLOGIN NOSUPERUSER NOBYPASSRLS;
CREATE ROLE release_fixture_guest NOLOGIN NOSUPERUSER NOBYPASSRLS;
CREATE TABLE release_dev_fixture.release_registry (
 release_id text PRIMARY KEY CHECK (release_id ~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,95}$'),
 environment text NOT NULL CHECK (environment = 'development'),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE release_dev_fixture.release_components (
 release_id text NOT NULL REFERENCES release_dev_fixture.release_registry(release_id),
 component text NOT NULL CHECK (component IN ('website','vps','telegram','chatgpt-site')),
 build_id text NOT NULL CHECK (build_id ~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,95}$'),
 git_sha text,
 artifact_sha256 text NOT NULL CHECK (artifact_sha256 ~ '^[0-9a-f]{64}$'),
 api_contract text NOT NULL CHECK (api_contract ~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,95}$'),
 mcp_contract text NOT NULL CHECK (mcp_contract ~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,95}$'),
 schema_min integer NOT NULL CHECK (schema_min >= 0),
 schema_max integer NOT NULL CHECK (schema_max >= schema_min),
 built_at timestamptz NOT NULL,
 PRIMARY KEY (release_id,component),
 CHECK ((component = 'chatgpt-site' AND git_sha IS NULL) OR
 (component <> 'chatgpt-site' AND git_sha IS NOT NULL AND git_sha ~ '^[0-9a-f]{40}$'))
);
CREATE TABLE release_dev_fixture.release_checks (
 release_id text NOT NULL,
 component text NOT NULL,
 evidence_id text NOT NULL CHECK (evidence_id ~ '^[0-9a-f]{64}$'),
 observed_at timestamptz NOT NULL,
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 verdict text NOT NULL CHECK (verdict IN ('MATCH','DRIFT','UNKNOWN','STALE')),
 observed_build_id text CHECK (observed_build_id ~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,95}$'),
 observed_sha256 text CHECK (observed_sha256 ~ '^[0-9a-f]{64}$'),
 PRIMARY KEY (release_id,component,evidence_id),
 FOREIGN KEY (release_id,component) REFERENCES release_dev_fixture.release_components(release_id,component),
 CHECK (observed_at <= recorded_at),
 CHECK (verdict <> 'MATCH' OR (observed_build_id IS NOT NULL AND observed_sha256 IS NOT NULL))
);
DO $$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['release_registry','release_components','release_checks'] LOOP
  EXECUTE format('ALTER TABLE release_dev_fixture.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('ALTER TABLE release_dev_fixture.%I FORCE ROW LEVEL SECURITY',t);
  EXECUTE format('REVOKE ALL ON release_dev_fixture.%I FROM PUBLIC',t);
  EXECUTE format('GRANT SELECT ON release_dev_fixture.%I TO release_fixture_reader, release_fixture_writer',t);
  EXECUTE format('CREATE POLICY read_internal ON release_dev_fixture.%I FOR SELECT TO release_fixture_reader, release_fixture_writer USING (true)',t);
  EXECUTE format('GRANT INSERT ON release_dev_fixture.%I TO release_fixture_writer',t);
  EXECUTE format('CREATE POLICY append_internal ON release_dev_fixture.%I FOR INSERT TO release_fixture_writer WITH CHECK (true)',t);
 END LOOP;
END $$;
GRANT USAGE ON SCHEMA release_dev_fixture TO release_fixture_writer,release_fixture_reader,release_fixture_guest;
-- Trusted writer only; not a public RPC. Duplicate key with different content fails closed.
CREATE FUNCTION release_dev_fixture.append_check(
 p_release text,p_component text,p_evidence text,p_observed timestamptz,
 p_verdict text,p_build text,p_hash text
) RETURNS text LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE old_row release_dev_fixture.release_checks%ROWTYPE;
DECLARE target release_dev_fixture.release_components%ROWTYPE;
BEGIN
 SELECT * INTO STRICT target FROM release_dev_fixture.release_components
 WHERE release_id=p_release AND component=p_component;
 IF p_verdict='MATCH' AND (p_build IS DISTINCT FROM target.build_id OR p_hash IS DISTINCT FROM target.artifact_sha256
 OR p_observed < target.built_at) THEN
  RAISE EXCEPTION 'inconsistent_match';
 END IF;
 INSERT INTO release_dev_fixture.release_checks(release_id,component,evidence_id,observed_at,verdict,observed_build_id,observed_sha256)
 VALUES(p_release,p_component,p_evidence,p_observed,p_verdict,p_build,p_hash)
 ON CONFLICT (release_id,component,evidence_id) DO NOTHING;
 IF FOUND THEN RETURN 'INSERTED'; END IF;
 SELECT * INTO STRICT old_row FROM release_dev_fixture.release_checks
 WHERE release_id=p_release AND component=p_component AND evidence_id=p_evidence;
 IF ROW(old_row.observed_at,old_row.verdict,old_row.observed_build_id,old_row.observed_sha256)
 IS DISTINCT FROM ROW(p_observed,p_verdict,p_build,p_hash) THEN
  RAISE EXCEPTION 'idempotency_conflict';
 END IF;
 RETURN 'REPLAY';
END $$;
REVOKE ALL ON FUNCTION release_dev_fixture.append_check(text,text,text,timestamptz,text,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION release_dev_fixture.append_check(text,text,text,timestamptz,text,text,text) TO release_fixture_writer;
-- Guard direct insert too; trusted writer still supplies evidence, never a proof of authenticity.
CREATE FUNCTION release_dev_fixture.guard_check() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE target release_dev_fixture.release_components%ROWTYPE;
BEGIN
 SELECT * INTO STRICT target FROM release_dev_fixture.release_components
 WHERE release_id=NEW.release_id AND component=NEW.component;
 NEW.recorded_at := clock_timestamp();
 IF NEW.verdict='MATCH' AND (NEW.observed_build_id IS DISTINCT FROM target.build_id OR NEW.observed_sha256 IS DISTINCT FROM target.artifact_sha256 OR NEW.observed_at < target.built_at) THEN
 RAISE EXCEPTION 'inconsistent_match';
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION release_dev_fixture.guard_check() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION release_dev_fixture.guard_check() TO release_fixture_writer;
CREATE TRIGGER guard_check BEFORE INSERT ON release_dev_fixture.release_checks FOR EACH ROW EXECUTE FUNCTION release_dev_fixture.guard_check();
COMMIT;
