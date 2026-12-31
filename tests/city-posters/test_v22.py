import ast
import pathlib
import types
import unittest
from unittest.mock import Mock, patch

SOURCE = pathlib.Path(__file__).with_name('v22-parallel-cas-live.py').read_text()
TREE = ast.parse(SOURCE)

class TestCAS(unittest.TestCase):
    def test_real_source_compiles(self):
        compile(SOURCE, 'v22-parallel-cas-live.py', 'exec')

    def test_daemon_workers_and_bounded_join(self):
        main = next(n for n in TREE.body if isinstance(n, ast.FunctionDef) and n.name == 'main')
        calls = [n for n in ast.walk(main) if isinstance(n, ast.Call)]
        threads = [n for n in calls if isinstance(n.func, ast.Attribute) and n.func.attr == 'Thread']
        self.assertEqual(len(threads), 2)
        self.assertTrue(all(any(k.arg == 'daemon' and isinstance(k.value, ast.Constant) and k.value.value is True for k in t.keywords) for t in threads))
        joins = [n for n in calls if isinstance(n.func, ast.Attribute) and n.func.attr == 'join']
        self.assertTrue(joins)
        self.assertTrue(all(any(k.arg == 'timeout' for k in j.keywords) for j in joins))

    def test_blocker_direction(self):
        self.assertIn('pg_blocking_pids(%s)', SOURCE)
        self.assertIn('(results["pid_b"],)', SOURCE)
        self.assertIn('results["pid_a"] in blockers', SOURCE)

    def test_commit_uncertain_sets_created_before_commit(self):
        main = next(n for n in TREE.body if isinstance(n, ast.FunctionDef) and n.name == 'main')
        try_node = next(n for n in main.body if isinstance(n, ast.Try))
        body = try_node.body
        created_idx = next(i for i,n in enumerate(body) if isinstance(n, ast.Assign) and any(isinstance(t, ast.Name) and t.id == 'created' for t in n.targets))
        commit_idx = next(i for i,n in enumerate(body) if isinstance(n, ast.Expr) and isinstance(n.value, ast.Call) and isinstance(n.value.func, ast.Attribute) and n.value.func.attr == 'commit')
        self.assertLess(created_idx, commit_idx)

    def test_cleanup_not_attempted_if_workers_active(self):
        self.assertIn('if active:', SOURCE)
        self.assertIn('CLEANUP NOT VERIFIED', SOURCE)
        self.assertIn('fixture retained for manual cleanup', SOURCE)

    def test_cleanup_zero_or_one_only(self):
        self.assertIn('deleted not in (0, 1)', SOURCE)
        self.assertIn('if "output" in locals() and deleted == 1:', SOURCE)

    def test_cleanup_connection_is_new(self):
        self.assertIn('cleanup, _ = connect()', SOURCE)
        self.assertIn('SET LOCAL lock_timeout', SOURCE)

    def test_worker_a_lock_wait_exceeds_observation_window(self):
        # Regression detector: worker A can rollback after 10s while main
        # waits up to 10s for B and then up to 8s for lock observation.
        self.assertIn('release_a.wait(timeout=30)', SOURCE)
        self.assertIn('b_attempting.wait(timeout=10)', SOURCE)
        self.assertIn('deadline = time.monotonic() + 8', SOURCE)

if __name__ == '__main__': unittest.main()
