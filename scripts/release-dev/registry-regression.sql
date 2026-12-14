-- Disposable DB only; fixture roles emulate internal access, not Supabase JWT roles.
\set ON_ERROR_STOP on
BEGIN;
SET ROLE release_fixture_writer;
INSERT INTO release_dev_fixture.release_registry(release_id,environment) VALUES('fixture-1','development');
INSERT INTO release_dev_fixture.release_components VALUES
('fixture-1','website','build-1',repeat('a',40),repeat('b',64),'v1','v1',0,1,'2026-01-01Z'),
('fixture-1','chatgpt-site','site-1',NULL,repeat('c',64),'v1','v1',0,1,'2026-01-01Z');
DO $$
BEGIN
 IF release_dev_fixture.append_check('fixture-1','website',repeat('d',64),'2026-01-02Z','MATCH','build-1',repeat('b',64)) <> 'INSERTED' THEN RAISE EXCEPTION 'insert failed'; END IF;
 IF release_dev_fixture.append_check('fixture-1','website',repeat('d',64),'2026-01-02Z','MATCH','build-1',repeat('b',64)) <> 'REPLAY' THEN RAISE EXCEPTION 'replay failed'; END IF;
 IF (SELECT count(*) FROM release_dev_fixture.release_checks) <> 1 THEN RAISE EXCEPTION 'duplicate'; END IF;
 BEGIN
 PERFORM release_dev_fixture.append_check('fixture-1','website',repeat('d',64),'2026-01-02Z','DRIFT','build-2',repeat('c',64));
 RAISE EXCEPTION 'expected conflict';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM <> 'idempotency_conflict' THEN RAISE; END IF; END;
 BEGIN
 INSERT INTO release_dev_fixture.release_checks(release_id,component,evidence_id,observed_at,verdict,observed_build_id,observed_sha256)
 VALUES('fixture-1','website',repeat('e',64),'2026-01-02Z','MATCH','wrong',repeat('b',64));
 RAISE EXCEPTION 'expected inconsistent match';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM <> 'inconsistent_match' THEN RAISE; END IF; END;
 BEGIN
 INSERT INTO release_dev_fixture.release_registry(release_id,environment) VALUES('prod','production');
 RAISE EXCEPTION 'production accepted';
 EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN
 UPDATE release_dev_fixture.release_checks SET verdict='DRIFT';
 RAISE EXCEPTION 'update allowed';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
 DELETE FROM release_dev_fixture.release_components;
 RAISE EXCEPTION 'delete allowed';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 RAISE NOTICE 'REGISTRY writer insert/replay/conflict/immutability/dev scope PASS';
END $$;
RESET ROLE;
SET ROLE release_fixture_reader;
DO $$ BEGIN
 IF (SELECT count(*) FROM release_dev_fixture.release_checks) <> 1 THEN RAISE EXCEPTION 'reader missing evidence'; END IF;
 BEGIN
 INSERT INTO release_dev_fixture.release_registry(release_id,environment) VALUES('forbidden','development');
 RAISE EXCEPTION 'reader write allowed';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
 PERFORM release_dev_fixture.append_check('fixture-1','website',repeat('f',64),'2026-01-02Z','UNKNOWN',NULL,NULL);
 RAISE EXCEPTION 'reader function allowed';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 RAISE NOTICE 'REGISTRY reader read-only PASS';
END $$;
RESET ROLE;
SET ROLE release_fixture_guest;
DO $$ BEGIN
 BEGIN PERFORM count(*) FROM release_dev_fixture.release_checks;
 RAISE EXCEPTION 'guest read allowed';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM release_dev_fixture.append_check('fixture-1','website',repeat('f',64),'2026-01-02Z','UNKNOWN',NULL,NULL);
 RAISE EXCEPTION 'guest function allowed';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 RAISE NOTICE 'REGISTRY guest deny PASS';
END $$;
RESET ROLE;
DO $$ BEGIN
 IF (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='release_dev_fixture' AND c.relkind='r' AND c.relrowsecurity AND c.relforcerowsecurity) <> 3 THEN RAISE EXCEPTION 'RLS missing'; END IF;
 RAISE NOTICE 'REGISTRY forced RLS metadata 3/3 PASS';
END $$;
ROLLBACK;
