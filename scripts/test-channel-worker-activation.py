"""Model the production unit and filesystem without sudo, network, or systemd."""
import os
from pathlib import Path
import subprocess
import tempfile
import unittest

SOURCE = Path(__file__).resolve().parents[1] / "ops/workerctl/go-irl-channel-workerctl"
TARGET = "a" * 40
PREVIOUS = "b" * 40

MOCK = """#!/usr/bin/env python3
from pathlib import Path
import os, sys
d=Path(os.environ['FAKE']); cmd=Path(sys.argv[0]).name; a=sys.argv[1:]
def get(k):
    p=d/k
    return p.read_text() if p.exists() else ''
if cmd=='id': print(0)
elif cmd=='systemd-run':
    assert any('User=goirl-channel-worker' in v for v in a)
    if a[-1].startswith('--fixture-id=') and get('fail_smoke'): sys.exit(5)
elif cmd=='systemctl':
    if a[0]=='show':
        key=[s.split('=',1)[1] for s in a if s.startswith('--property=')][0]
        print({'FragmentPath':'/etc/systemd/system/go-irl-channel-inbound-worker.service',
               'DropInPaths':'','User':'goirl-channel-worker',
               'WorkingDirectory':str(d/'base/current'),
               'MainPID':'999','InvocationID':get('invocation')}[key])
    elif a[0]=='is-enabled': print('enabled')
    elif a[0]=='is-active': sys.exit(0 if get('active') else 3)
    elif a[0]=='stop': (d/'active').write_text('')
    elif a[0]=='restart':
        (d/'active').write_text('yes')
        if not get('fixed_invocation'):
            (d/'invocation').write_text(str(int(get('invocation') or '0')+1))
        l=d/'proc/999/cwd'
        l.unlink(missing_ok=True)
        l.symlink_to((d/'base/current').resolve())
    else: raise Exception(a)
"""

class ActivationTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.d = Path(self.temp.name)
        self.base = self.d / "base"
        for sub in ("base/releases", "etc/go-irl", "bin", "proc/999"):
            (self.d / sub).mkdir(parents=True)
        env = self.d / "etc/go-irl/channel-inbound-worker.env"
        env.write_text("test-only\n")
        env.chmod(0o600)
        for cmd in ("id", "systemctl", "systemd-run"):
            target = self.d / "bin" / cmd
            target.write_text(MOCK)
            target.chmod(0o755)
        self.helper = self.d / "helper"
        # Adapt only fixed paths and UID predicates on a private copy.
        uid = os.getuid()
        src = SOURCE.read_text()
        src = src.replace("PATH=/usr", f"PATH={self.d}/bin:/usr")
        src = src.replace("base=/opt/go-irl/channel-worker", f"base={self.base}")
        src = src.replace("env_file=/etc/go-irl/", f"env_file={self.d}/etc/go-irl/")
        src = src.replace('in /opt /opt/go-irl "$base" "$base/releases" /etc /etc/go-irl;',
                          f'in "$base" "$base/releases" {self.d}/etc {self.d}/etc/go-irl;')
        src = src.replace("-uid 0", f"-uid {uid}").replace("'0:600:regular file'", f"'{uid}:600:regular file'")
        src = src.replace('"/proc/$pid/cwd"', f'"{self.d}/proc/$pid/cwd"')
        self.helper.write_text(src)
        self.target = self.release(TARGET)

    def release(self, sha):
        p = self.base / "releases" / sha
        (p / ".worker-dist/scripts").mkdir(parents=True)
        (p / "node_modules").mkdir()
        for name in ("package.json", ".worker-dist/scripts/channel-inbound-worker.js",
                     ".worker-dist/scripts/channel-inbound-queue-smoke.js"):
            (p / name).touch()
        return p

    def approve(self):
        p = self.base / "approved-sha"
        p.write_text(TARGET + "\n")
        p.chmod(0o600)

    def run_helper(self, payload=None):
        return subprocess.run(
            ["sh", str(self.helper), "activate"], text=True, capture_output=True,
            input=payload if payload is not None else f"{TARGET} 123 1\n",
            env={**os.environ, "FAKE": str(self.d)}, timeout=10,
        )

    def assert_blocked(self, result, marker):
        self.assertNotEqual(result.returncode, 0)
        self.assertIn(marker, result.stderr)

    def test_requires_admin_approval(self):
        self.assert_blocked(self.run_helper(), "administrator_approval_missing")
        self.assertFalse((self.base / "current").exists())

    def test_rejects_malformed_sha(self):
        result = self.run_helper(f"{'a' * 39}z 123 1\n")
        self.assert_blocked(result, "invalid_sha")

    def test_rejects_unmanaged_legacy(self):
        self.approve()
        (self.d / "active").write_text("yes")
        self.assert_blocked(self.run_helper(), "legacy_runtime_requires_admin_migration")

    def test_rejects_symbolic_links(self):
        self.approve()
        (self.target / "unexpected").symlink_to(self.target / "package.json")
        self.assert_blocked(self.run_helper(), "release_tree_not_protected")

    def test_first_activation_attests_and_consumes_approval(self):
        self.approve()
        result = self.run_helper()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("queue_smoke=ok", result.stdout)
        self.assertEqual((self.base / "current").resolve(), self.target)
        self.assertEqual((self.base / "release-sha").read_text().strip(), TARGET)
        self.assertFalse((self.base / "approved-sha").exists())

    def test_failed_smoke_restores_previous_without_attesting(self):
        self.approve()
        previous = self.release(PREVIOUS)
        (self.base / "current").symlink_to(previous)
        (self.base / "release-sha").write_text(PREVIOUS + "\n")
        (self.d / "active").write_text("yes")
        (self.d / "fail_smoke").write_text("yes")
        self.assert_blocked(self.run_helper(), "rollback=previous_release_restored")
        self.assertEqual((self.base / "current").resolve(), previous)
        self.assertEqual((self.base / "release-sha").read_text().strip(), PREVIOUS)

    def test_requires_new_service_invocation(self):
        self.approve()
        (self.d / "invocation").write_text("1")
        (self.d / "fixed_invocation").write_text("yes")
        self.assert_blocked(self.run_helper(), "worker_not_restarted")
        self.assertFalse((self.base / "release-sha").exists())
        self.assertFalse((self.base / "current").is_symlink())

if __name__ == "__main__":
    unittest.main(verbosity=2)
