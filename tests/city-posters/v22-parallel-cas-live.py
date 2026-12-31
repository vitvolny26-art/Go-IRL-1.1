#!/usr/bin/env python3
"""City Posters Queue v2.2 REAL two-session CAS. STATUS: NOT RUN.

Requires existing VPS Python 3 + psycopg2, and PG_TEST_DSN set securely in the
VPS environment. No installation, credential printing, or production access.
Run: python3 tests/city-posters/v22-parallel-cas-live.py
"""
import json
import os
import queue
import sys
import threading
import time
import uuid

try:
    import psycopg2
except ImportError:
    sys.exit("NOT RUN: psycopg2 is not installed; no packages were installed")

HOST = "db.fgajrdwtpvmhgnxhwjqs.supabase.co"
dsn = os.environ.get("PG_TEST_DSN", "")
if not dsn:
    sys.exit("NOT RUN: PG_TEST_DSN missing")
try:
    opts = psycopg2.extensions.parse_dsn(dsn)
except Exception:
    sys.exit("NOT RUN: invalid PG_TEST_DSN (contents withheld)")
if opts.get("host") != HOST or opts.get("sslmode") not in ("require", "verify-ca", "verify-full"):
    sys.exit("NOT RUN: DSN must explicitly specify exact TEST host and sslmode=require/verify-ca/verify-full")

key = "v22_parallel_cas_" + uuid.uuid4().hex
snapshot = {
    "queue_id": key,
    "snapshot_revision": "q1r1",
    "owner_chat_id": 123,
    "items": [{"id": "c1", "revision": "r1", "state": "queued", "expires_ms": 4102444800000}],
}
errors = queue.Queue()
ready = threading.Event()
a_claimed = threading.Event()
b_attempting = threading.Event()
release_a = threading.Event()
results = {}
lock = threading.Lock()


def connect():
    c = psycopg2.connect(dsn, connect_timeout=8, application_name="city_posters_v22_parallel_cas_test")
    c.autocommit = False
    try:
        with c.cursor() as cur:
            cur.execute("SET LOCAL statement_timeout = '12000ms'")
            cur.execute("SELECT pg_backend_pid(), inet_server_addr()::text")
            pid, _ = cur.fetchone()
        c.rollback()
        return c, pid
    except BaseException:
        try:
            c.close()
        except psycopg2.Error:
            pass
        raise


def claim(conn, revision):
    with conn.cursor() as cur:
        cur.execute("SET LOCAL statement_timeout = '12000ms'")
        cur.execute(
            """SELECT count(*) FROM public.city_posters_queue_advance(
                 %s, 1, 'q1r1', %s, %s::jsonb, '{}'::jsonb)""",
            (key, revision, json.dumps(snapshot)),
        )
        return cur.fetchone()[0]


def worker_a():
    conn = None
    try:
        conn, pid = connect()
        with lock:
            results["pid_a"] = pid
        if not ready.wait(timeout=8):
            raise RuntimeError("session coordination timeout")
        n = claim(conn, "q2r2")
        with lock:
            results["claim_a"] = n
        if n != 1:
            raise AssertionError("session A failed to claim")
        a_claimed.set()  # transaction A remains OPEN and holds row lock
        if not release_a.wait(timeout=10):
            raise RuntimeError("session B did not attempt CAS in time")
        conn.commit()
    except Exception as exc:
        errors.put(("A", type(exc).__name__, str(exc)))
        if conn:
            try:
                conn.rollback()
            except psycopg2.Error:
                pass
        a_claimed.set()
    finally:
        if conn:
            try:
                conn.close()
            except psycopg2.Error:
                pass


def worker_b():
    conn = None
    try:
        conn, pid = connect()
        with lock:
            results["pid_b"] = pid
        if not ready.wait(timeout=8):
            raise RuntimeError("session coordination timeout")
        if not a_claimed.wait(timeout=8):
            raise RuntimeError("session A did not claim")
        if not errors.empty():
            raise RuntimeError("session A failed")
        # A has updated the row but has NOT committed.
        b_attempting.set()
        n = claim(conn, "q3r3")  # must wait for A's row lock and then lose CAS
        with lock:
            results["claim_b"] = n
        conn.commit()
    except Exception as exc:
        errors.put(("B", type(exc).__name__, str(exc)))
        if conn:
            try:
                conn.rollback()
            except psycopg2.Error:
                pass
        b_attempting.set()
    finally:
        if conn:
            try:
                conn.close()
            except psycopg2.Error:
                pass


def main():
    admin = None
    created = False
    try:
        admin, _admin_pid = connect()
        with admin.cursor() as cur:
            cur.execute(
                """INSERT INTO public.city_posters_queue
                 (queue_key,state_version,snapshot_revision,snapshot,outbox,used_keys,claim_id,receipt)
                 VALUES (%s,1,'q1r1',%s::jsonb,'{}'::jsonb,'[]'::jsonb,'q1r1','{}'::jsonb)""",
                (key, json.dumps(snapshot)),
            )
        # Mark before COMMIT: if commit acknowledgement is lost, cleanup must
        # still check whether the uniquely named fixture was persisted.
        created = True
        admin.commit()
        # Daemon threads permit process exit after bounded joins if libpq hangs.
        # In that case no cleanup or PASS is claimed.
        ta = threading.Thread(target=worker_a, daemon=True)
        tb = threading.Thread(target=worker_b, daemon=True)
        ta.start()
        tb.start()
        ready.set()
        if not b_attempting.wait(timeout=10):
            raise RuntimeError("session B did not start")
        if not a_claimed.is_set() or not errors.empty():
            raise RuntimeError("session A failed before B attempt")
        # Prove real lock contention via PostgreSQL, not just thread events.
        deadline = time.monotonic() + 8
        observed_block = False
        while time.monotonic() < deadline:
            if not errors.empty():
                raise RuntimeError("worker failed before lock observation")
            if "pid_a" not in results or "pid_b" not in results:
                raise RuntimeError("missing backend PID")
            with admin.cursor() as cur:
                cur.execute("SELECT pg_blocking_pids(%s)", (results["pid_b"],))
                blockers = cur.fetchone()[0]
            admin.rollback()
            if results.get("pid_a") == results.get("pid_b"):
                raise AssertionError("PostgreSQL sessions share a backend PID")
            if results["pid_a"] in blockers:
                observed_block = True
                break
            time.sleep(0.05)
        if not observed_block:
            raise AssertionError("PostgreSQL row-lock contention not observed")
        release_a.set()
        ta.join(timeout=15)
        tb.join(timeout=15)
        if ta.is_alive() or tb.is_alive():
            raise RuntimeError("worker threads failed to finish")
        if not errors.empty():
            raise RuntimeError("worker errors: " + repr(list(errors.queue)))
        if results.get("pid_a") == results.get("pid_b") or not all(
            isinstance(results.get(x), int) for x in ("pid_a", "pid_b")
        ):
            raise AssertionError("sessions did not have distinct backend PIDs")
        if (results.get("claim_a"), results.get("claim_b")) != (1, 0):
            raise AssertionError("CAS outcome was not exactly one winner")
        with admin.cursor() as cur:
            cur.execute(
                "SELECT state_version, snapshot_revision, claim_id FROM public.city_posters_queue WHERE queue_key=%s",
                (key,),
            )
            state = cur.fetchone()
        admin.rollback()
        if state != (2, "q1r1", "q2r2"):
            raise AssertionError("post-CAS invariants failed")
        output = {
            "status": "PASS", "test": "real_parallel_cas",
            "pid_a": results["pid_a"], "pid_b": results["pid_b"],
            "claim_a": 1, "claim_b": 0, "state_version": state[0],
            "snapshot_revision": state[1], "claim_id": state[2],
            "fixture_key": key, "server_block_observed": True,
        }
    finally:
        release_a.set()
        for thread in (locals().get("ta"), locals().get("tb")):
            if thread is not None:
                try:
                    if thread.ident is not None:
                        thread.join(timeout=15)
                except RuntimeError:
                    pass
        active = any(t is not None and t.is_alive()
                     for t in (locals().get("ta"), locals().get("tb")))
        if admin:
            try:
                if not admin.closed:
                    admin.rollback()
            except psycopg2.Error:
                pass
            finally:
                try:
                    admin.close()
                except psycopg2.Error:
                    pass
        if created:
            if active:
                print("CLEANUP NOT VERIFIED: worker still active; fixture key=" + key, file=sys.stderr)
                raise RuntimeError("workers still active; fixture retained for manual cleanup")
            # Fresh connection: cleanup works even if observer/admin connection failed.
            cleanup = None
            try:
                cleanup, _ = connect()
                with cleanup.cursor() as cur:
                    cur.execute("SET LOCAL lock_timeout = '3000ms'")
                    cur.execute("DELETE FROM public.city_posters_queue WHERE queue_key=%s", (key,))
                    deleted = cur.rowcount
                if deleted not in (0, 1):
                    raise RuntimeError("fixture cleanup affected unexpected number of rows")
                cleanup.commit()
                print("CLEANUP PASS: TEST fixture absent" if deleted == 0 else "CLEANUP PASS: exactly one TEST fixture deleted")
                if "output" in locals() and deleted == 1:
                    print(json.dumps(output, sort_keys=True))
            except Exception:
                if cleanup and not cleanup.closed:
                    try:
                        cleanup.rollback()
                    except psycopg2.Error:
                        pass
                raise
            finally:
                if cleanup:
                    try:
                        cleanup.close()
                    except psycopg2.Error:
                        pass


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print("FAIL: " + type(exc).__name__ + " (details withheld)", file=sys.stderr)
        sys.exit(1)
