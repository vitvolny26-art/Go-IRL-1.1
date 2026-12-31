import contextlib
import importlib.util
import io
import os
from pathlib import Path
import sys
import types
import unittest
from unittest.mock import patch

SOURCE = Path(__file__).with_name('v22-parallel-cas-live.py')

class FakeCursor:
    def __init__(self, conn): self.conn=conn; self.rowcount=1
    def __enter__(self): return self
    def __exit__(self,*args): return False
    def execute(self, sql, params=None):
        self.conn.sql.append(sql)
        if 'DELETE FROM' in sql:
            self.rowcount=self.conn.deleted
    def fetchone(self): return ([],)

class FakeConn:
    def __init__(self, deleted=1, commit_error=False):
        self.deleted=deleted; self.commit_error=commit_error; self.sql=[]; self.closed=False; self.commits=0; self.rollbacks=0
    def cursor(self): return FakeCursor(self)
    def commit(self):
        self.commits+=1
        if self.commit_error: raise RuntimeError('commit failed')
    def rollback(self): self.rollbacks+=1
    def close(self): self.closed=True

class DynamicTests(unittest.TestCase):
    def setUp(self):
        self.fake=types.ModuleType('psycopg2')
        self.fake.Error=type('DatabaseError',(Exception,),{})
        self.fake.extensions=types.SimpleNamespace(parse_dsn=lambda d: {'host':'db.fgajrdwtpvmhgnxhwjqs.supabase.co','sslmode':'require'})
        self.mod=types.ModuleType('cas_under_test')
        with patch.dict(sys.modules, {'psycopg2':self.fake}), patch.dict(os.environ, {'PG_TEST_DSN':'mock'}):
            exec(compile(SOURCE.read_bytes(),str(SOURCE),'exec'),self.mod.__dict__)
    def run_main(self,admin,cleanup=None,workers_active=False):
        calls=[]
        def connect():
            conn=admin if not calls else cleanup
            calls.append(conn)
            return conn, 100
        self.mod.connect=connect
        # Prevent actual threads from running; simulate partial start and active worker.
        class Thread:
            def __init__(self,**kwargs): self.ident=None
            def start(self):
                self.ident=1
                raise RuntimeError('thread startup failed')
            def join(self,timeout=None): pass
            def is_alive(self): return workers_active
        self.mod.threading=types.SimpleNamespace(Thread=Thread)
        with contextlib.redirect_stdout(io.StringIO()) as out, contextlib.redirect_stderr(io.StringIO()) as err:
            with self.assertRaises(RuntimeError): self.mod.main()
        return calls,out.getvalue(),err.getvalue()
    def test_commit_failure_triggers_fresh_cleanup(self):
        admin=FakeConn(commit_error=True); cleanup=FakeConn()
        calls,out,_=self.run_main(admin,cleanup)
        self.assertEqual(calls,[admin,cleanup]); self.assertTrue(admin.closed and cleanup.closed)
        self.assertEqual(cleanup.commits,1); self.assertIn('CLEANUP PASS',out)
    def test_cleanup_failure_rolls_back_and_no_pass(self):
        admin=FakeConn(); cleanup=FakeConn(deleted=2)
        calls,out,_=self.run_main(admin,cleanup)
        self.assertEqual(cleanup.rollbacks,1); self.assertEqual(cleanup.commits,0)
        self.assertNotIn('CLEANUP PASS',out); self.assertTrue(cleanup.closed)
    def test_daemon_active_skips_cleanup(self):
        admin=FakeConn(); cleanup=FakeConn()
        calls,out,err=self.run_main(admin,cleanup,workers_active=True)
        self.assertEqual(calls,[admin]); self.assertIn('CLEANUP NOT VERIFIED',err)
        self.assertNotIn('CLEANUP PASS',out)
    def test_pg_blocking_pids_observed_dynamically(self):
        admin=FakeConn(); cleanup=FakeConn()
        calls=[]
        def connect():
            c=admin if not calls else cleanup
            calls.append(c)
            return c, 999
        self.mod.connect=connect
        self.mod.results.update(pid_a=101,pid_b=202,claim_a=1,claim_b=0)
        self.mod.a_claimed.set()
        self.mod.b_attempting.set()
        class Thread:
            def __init__(self,**kwargs): self.ident=None
            def start(self): self.ident=1
            def join(self,timeout=None): pass
            def is_alive(self): return False
        self.mod.threading=types.SimpleNamespace(Thread=Thread)
        class Cursor(FakeCursor):
            def fetchone(self):
                sql=self.conn.sql[-1]
                if 'pg_blocking_pids' in sql: return ([101],)
                if 'state_version, snapshot_revision' in sql: return (2,'q1r1','q2r2')
                return ([],)
        admin.cursor=lambda:Cursor(admin)
        with contextlib.redirect_stdout(io.StringIO()) as out:
            self.mod.main()
        self.assertTrue(any('pg_blocking_pids' in x for x in admin.sql))
        self.assertIn('"server_block_observed": true',out.getvalue())
        self.assertEqual(cleanup.commits,1)
    def test_pg_blocking_pids_wrong_blocker_fails(self):
        admin=FakeConn(); cleanup=FakeConn(); calls=[]
        def connect():
            c=admin if not calls else cleanup; calls.append(c); return c,999
        self.mod.connect=connect
        self.mod.results.update(pid_a=101,pid_b=202)
        self.mod.a_claimed.set(); self.mod.b_attempting.set()
        class Thread:
            def __init__(self,**kwargs): self.ident=None
            def start(self): self.ident=1
            def join(self,timeout=None): pass
            def is_alive(self): return False
        self.mod.threading=types.SimpleNamespace(Thread=Thread)
        class Cursor(FakeCursor):
            def fetchone(self): return ([303],)
        admin.cursor=lambda:Cursor(admin)
        with patch.object(self.mod.time,'monotonic',side_effect=[0,9]), contextlib.redirect_stdout(io.StringIO()) as out:
            with self.assertRaisesRegex(AssertionError,'contention not observed'): self.mod.main()
        self.assertNotIn('"status": "PASS"',out.getvalue())
        self.assertEqual(cleanup.commits,1)
    def test_blocker_sql_direction(self):
        source=SOURCE.read_text()
        self.assertIn('pg_blocking_pids(%s)',source)
        self.assertIn('(results["pid_b"],)',source)
        self.assertIn('results["pid_a"] in blockers',source)

if __name__=='__main__': unittest.main()
