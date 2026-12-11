# INT001: trusted channel worker release

**Do not install the 9d3e336 bootstrap or use the legacy wildcard sudo grant.**
The GitHub runner is an unprivileged activation client. It cannot install root
programs, configure systemd, copy its workspace into a privileged directory, or
supply environment files. No Supabase credentials go into the deployment workflow.

## One-time, administrator-owned setup

- Use an administrator-controlled session and reviewed source independent of the
  self-hosted runner directory. Back up the current unit, helper and sudo policy.
  If the legacy worker is still running, plan its cutover separately; the activation
  helper refuses to replace a running legacy instance without a managed release.
- Provision the dedicated, non-login `goirl-channel-worker` service user without
  sudo, runner groups or write access to the release. Install the reviewed helper
  and systemd template as root in their fixed destinations. Use the existing
  provisioning channel for the root-owned 0600 environment file, including the
  worker enable flag, public origin, Supabase URL and service key. Reload systemd
  and enable the unit without starting it until the first release is staged.
- Replace, rather than supplement, the wildcard rule for this helper with
  `ops/sudoers/go-irl-channel-worker`. Validate the effective policy with
  `visudo -c` and an administrator review of `sudo -l -U goirl-runner`.
  Reject any other rule or root helper that can replace these files or this policy.
- Ensure all deployment directories are root-owned and not group/other writable.
  Do not point any protected path at a runner-controlled directory.

## Each release

1. Build the exact GitHub main SHA in an isolated unprivileged builder against the
   lockfile. Verify the source SHA and artifact integrity via the administrator's
   trusted channel. Stage the complete reviewed runtime (emitted JS, package
   metadata and materialized runtime dependencies) as ordinary files/directories
   under `/opt/go-irl/channel-worker/releases/<SHA>`. Reject symlinks, special
   files and untrusted ownership; don't unarchive runner content as root.
2. After reviewing that immutable tree, the administrator provisions the exact SHA
   in root-owned mode-0600 `/opt/go-irl/channel-worker/approved-sha`. No value may
   come solely from the runner. Only then authorize the governed deploy.
3. The helper validates its fixed paths, runs the existing bounded canary as the
   service user, restarts the fixed unit, verifies the candidate process directory
   and invocation, and runs the existing queue smoke (it creates a test event).
   It attests the deployed SHA only after those checks. On failure it restores the
   prior link and restarts the old release, or stops the service on first deploy.
   Preserve both the GitHub job evidence and the VPS attestation.
