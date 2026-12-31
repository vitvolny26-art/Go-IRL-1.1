import contextlib, io, os, sys, types, threading, time, unittest
from unittest.mock import patch, Mock
from test_v22_dynamic import SOURCE, FakeConn, FakeCursor
REAL_THREAD = threading.Thread

class FaultTests(unittest.TestCase):
    def setUp(self):
        self.pg=types.ModuleType('psycopg2'); self.pg.Error=type('DBError',(Exception,),{})
        self.pg.extensions=types.SimpleNamespace(parse_dsn=lambda _:dict(host='db.fgajrdwtpvmhgnxhwjqs.supabase.co',sslmode='require'))
        self.m=types.ModuleType('isolated')
        with patch.dict(sys.modules,psycopg2=self.pg),patch.dict(os.environ,PG_TEST_DSN='mock'):
            exec(compile(SOURCE.read_bytes(),str(SOURCE),'exec'),self.m.__dict__)
    def test_cleanup_commit_ack_lost(self):
        a,c=FakeConn(),FakeConn(commit_error=True)
        self.m.connect=Mock(side_effect=[(a,999),(c,998)])
        self.m.results.update(pid_a=101,pid_b=202,claim_a=1,claim_b=0)
        self.m.a_claimed.set(); self.m.b_attempting.set()
        class Cursor(FakeCursor):
            def fetchone(self):
                return ([101],) if 'pg_blocking_pids' in self.conn.sql[-1] else (2,'q1r1','q2r2')
        a.cursor=lambda:Cursor(a)
        self.m.worker_a=lambda:None; self.m.worker_b=lambda:None
        with contextlib.redirect_stdout(io.StringIO()) as out:
            with self.assertRaisesRegex(RuntimeError,'commit failed'): self.m.main()
        self.assertNotIn('PASS',out.getvalue()); self.assertEqual(c.rollbacks,1); self.assertTrue(c.closed)
    def test_initial_connection_failure(self):
        self.m.connect=Mock(side_effect=self.pg.Error('offline'))
        with contextlib.redirect_stdout(io.StringIO()) as out:
            with self.assertRaises(self.pg.Error): self.m.main()
        self.assertEqual(self.m.connect.call_count,1); self.assertNotIn('PASS',out.getvalue())
    def test_cleanup_connection_failure(self):
        a=FakeConn(commit_error=True)
        self.m.connect=Mock(side_effect=[(a,999),self.pg.Error('offline')])
        with contextlib.redirect_stdout(io.StringIO()) as out:
            with self.assertRaises(self.pg.Error): self.m.main()
        self.assertTrue(a.closed); self.assertNotIn('PASS',out.getvalue())
    def test_real_daemon_wait(self):
        a=FakeConn(); self.m.connect=Mock(return_value=(a,999))
        stop=threading.Event(); started=threading.Event(); threads=[]
        self.m.a_claimed.set(); self.m.b_attempting.set(); self.m.results.update(pid_a=101,pid_b=202)
        class Cursor(FakeCursor):
            def fetchone(self): return ([101],)
        a.cursor=lambda:Cursor(a)
        def worker(): started.set(); stop.wait(2)
        self.m.worker_a=worker; self.m.worker_b=worker
        class ShortThread(REAL_THREAD):
            def __init__(self,**kw): super().__init__(**kw); threads.append(self)
            def join(self,timeout=None): super().join(min(timeout,0.03) if timeout is not None else None)
        self.m.threading=types.SimpleNamespace(Thread=ShortThread)
        try:
            t=time.monotonic()
            with contextlib.redirect_stdout(io.StringIO()) as out,contextlib.redirect_stderr(io.StringIO()) as err:
                with self.assertRaisesRegex(RuntimeError,'workers still active'): self.m.main()
            self.assertTrue(started.is_set()); self.assertGreaterEqual(time.monotonic()-t,0.1)
            self.assertTrue(all(x.daemon and x.is_alive() for x in threads)); self.assertEqual(self.m.connect.call_count,1)
            self.assertIn('CLEANUP NOT VERIFIED',err.getvalue()); self.assertNotIn('PASS',out.getvalue())
        finally:
            stop.set()
            for x in threads: x.join(1)
        self.assertTrue(all(not x.is_alive() for x in threads))
