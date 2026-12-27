---
title: GO IRL Self-Hosted Runner Operations
owner: Tech Lead
status: Active
source_of_truth: false
last_review: 2026-12-27
next_review: 2027-01-27
---

# GO IRL Self-Hosted Runner Operations

## Purpose

Separate repository verification from VPS operations. Ordinary branch checks and AUTO125 exact-SHA verification run on GitHub-hosted Linux. The dedicated VPS runner handles deployment and host-specific operations.

```text
ChatGPT -> GitHub -> GitHub-hosted runner -> pnpm checks
Green exact-main CI -> GitHub Actions -> VPS runner -> deployment
```

GitHub remains the source of truth; neither runner becomes a code or documentation authority.

## Installed runner

```text
Repository: vitvolny26-art/Go-IRL-1.1
Runner name: dedirock-goirl-1
Runner group: Default
Labels: self-hosted, Linux, X64, goirl
Install directory: /opt/actions-runner
Work directory: /opt/actions-runner/_work
Service user: goirl-runner
Service: actions.runner.vitvolny26-art-Go-IRL-1.1.dedirock-goirl-1.service
```

The runner must not run as `root`.

## Verification workflow

```text
Workflow file: .github/workflows/self-hosted-verify.yml
Workflow name: Self-hosted verification (historical stable name)
Execution: GitHub-hosted ubuntu-latest
Trigger: push fix/**, feat/**, chore/**, test/** or explicit workflow_dispatch
Checkout: exact requested ref/SHA; verify HEAD
Permissions: contents: read
```

The workflow runs:

```text
pnpm install --frozen-lockfile
pnpm run test
pnpm run typecheck
pnpm run lint
pnpm run build
```

It must not deploy, push, merge, accept arbitrary shell input, or access `.env`, secrets, auth, RLS, migrations, or destructive SQL.

## Run from GitHub

Open:

```text
GitHub -> Actions -> Self-hosted verification -> Run workflow -> main
```

A successful run must show green results for install, test, typecheck, lint, and build.

## Service checks

Run as `root` only for service administration:

```bash
cd /opt/actions-runner
./svc.sh status
./svc.sh start
./svc.sh stop
```

Normal state:

```text
Active: active (running)
GitHub runner status: Idle
```

During a job, GitHub may show the runner as Active or Busy. Inspect current jobs and the actual Runner.Worker before restarting. Do not restart just because a deployment is queued.

### 2026-12-27 incident

The sole matching VPS runner was busy with the `verify` job (09:36:05–09:45:44 Europe/Prague); JobDispatcher renewed its lease every minute. Restarting the service canceled a progressing verification, then the deploy immediately started and succeeded (#475, `17a59b2`). The connection was alive; this was queue contention, not a stuck listener. Ordinary branch and exact-SHA verification now target `ubuntu-latest`, while the production deployment workflow keeps its original labels, exact-main CI gate and publish/health checks. Host-specific installation and maintenance jobs still serialize on the VPS. Do not deploy a watchdog that kills an active Runner.Worker. Alert on a prolonged queue and verify job identity before intervention.

## Known setup failures

### Invalid work folder

Symptom:

```text
/usr/bin/bash: /opt/actions-runner/Runner: No such file or directory
```

Cause: setup output was accidentally entered as the work-folder value.

Required value in `/opt/actions-runner/.runner`:

```json
"workFolder": "_work"
```

After correction, restart the service.

### Font cache permission failure

Symptom:

```text
EACCES: permission denied, open '/tmp/go-irl-fontconfig/fonts.conf'
```

Repair as `root`:

```bash
rm -rf /tmp/go-irl-fontconfig
install -d -m 0775 -o goirl-runner -g goirl-runner /tmp/go-irl-fontconfig
```

Then rerun the failed GitHub Actions job.

### Node.js action warning

Treat runtime deprecation warnings from third-party actions as non-blocking unless the affected step fails. Do not set insecure compatibility flags merely to hide a warning. Upgrade actions only through a separately reviewed workflow change.

## Security boundaries

- Keep the runner repository-scoped.
- Keep `GITHUB_TOKEN` permissions read-only for verification.
- Do not install or run it as `root`.
- Do not expose registration tokens in chat, logs, screenshots, or documentation.
- Registration tokens are temporary and must be regenerated if exposed.
- Do not add deployment or arbitrary command inputs without explicit approval.
- Do not give the runner access to production secrets unless a separately reviewed workflow requires them.

## Historical verified baseline

The original setup was validated by workflow run `29549050132` with install, test, typecheck, lint, and build passing. This run is historical evidence, not proof of current runner availability. Recheck the current commit SHA and terminal workflow result before declaring a new change green.
