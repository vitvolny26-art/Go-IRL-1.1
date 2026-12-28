#!/bin/sh
# MASTERS staging-only read-only VPS inspection. NOT a deploy/installer.
# Do not run through multi-trigger workflows. No secrets or config contents printed.
set -eu
export LC_ALL=C
printf '%s\n' 'MASTERS_STAGING_INSPECT_BEGIN'
printf '%s\n' '=== host and service status ==='
hostname
for service in nginx caddy; do
  printf '%s=' "$service"
  systemctl is-active "$service" 2>/dev/null || true
done
printf '%s\n' '=== staging path metadata (not file contents) ==='
for path in /opt/go-irl-stage /opt/go-irl-stage/masters-contacts /var/lib/goirl-staging/masters-contacts /etc/nginx/sites-enabled/masters-contacts-staging.conf; do
  if [ -e "$path" ]; then
    stat -c 'path=%n type=%F mode=%a owner=%U group=%G' "$path"
  else
    printf 'MISSING %s\n' "$path"
  fi
done
printf '%s\n' '=== bounded service socket metadata ==='
# Socket table is not filtered by PID or credentials. No payloads inspected.
if command -v ss >/dev/null 2>&1; then
  ss -ltn | awk 'NR==1 || $4 ~ /:8769$/ || $4 ~ /:443$/'
else
  echo 'ss unavailable'
fi
printf '%s\n' '=== staging service metadata ==='
for service in goirl-masters-contacts-staging.service masters-contacts-staging.service; do
  printf '%s=' "$service"
  systemctl is-active "$service" 2>/dev/null || true
done
printf '%s\n' '=== TLS readiness metadata ==='
for path in /etc/ssl/masters-contacts/fullchain.pem /etc/ssl/masters-contacts/privkey.pem; do
  if [ -e "$path" ]; then
    # Do not output certificate/key bytes, paths beyond fixed names, or fingerprints.
    stat -c 'present=%n mode=%a owner=%U group=%G' "$path"
  else
    printf 'MISSING %s\n' "$path"
  fi
done
printf '%s\n' '=== isolated SQLite metadata ==='
# Only the fixed staging path. Never inspect records or reveal contact payloads.
for path in /var/lib/goirl-staging/masters-contacts/contacts.sqlite /opt/go-irl-stage/masters-contacts/contacts.sqlite; do
  if [ -e "$path" ]; then
    stat -c 'present=%n size=%s mode=%a owner=%U group=%G' "$path"
  else
    printf 'MISSING %s\n' "$path"
  fi
done
printf '%s\n' 'MASTERS_STAGING_INSPECT_READ_ONLY_DONE'
