#!/usr/bin/env python3
"""Private loopback-only MASTERS published-contact store. Terminate TLS at a trusted reverse proxy."""
import hmac
import json
import os
import re
import sqlite3
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit

UUID = re.compile(r"^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$", re.I)
RULES = {
    "phone": re.compile(r"tel:\+[1-9][0-9]{6,14}$"),
    "viber": re.compile(r"viber://chat\?number=%2B[1-9][0-9]{6,14}$", re.I),
    "whatsapp": re.compile(r"https://wa\.me/[1-9][0-9]{6,14}$"),
    "telegram": re.compile(r"https://t\.me/(?:[A-Za-z0-9_]{5,32}|\+[1-9][0-9]{6,14})$"),
    "instagram": re.compile(r"https://www\.instagram\.com/[A-Za-z0-9._]{1,30}/$"),
    "messenger": re.compile(r"https://m\.me/[A-Za-z0-9.]{5,100}$"),
}
def validate(contacts):
    if not isinstance(contacts, list) or len(contacts) > 6:
        raise ValueError("invalid_contacts")
    seen = set()
    for entry in contacts:
        if not isinstance(entry, dict) or set(entry) != {"channel", "href"}:
            raise ValueError("invalid_entry")
        channel, href = entry["channel"], entry["href"]
        if not isinstance(channel, str) or channel not in RULES or channel in seen:
            raise ValueError("invalid_channel")
        if not isinstance(href, str) or not RULES[channel].fullmatch(href):
            raise ValueError("invalid_href")
        seen.add(channel)
    return contacts

class Store:
    def __init__(self, path):
        self.path = path
        with self.connect() as db:
            db.execute("CREATE TABLE IF NOT EXISTS published_contacts (profile_id TEXT PRIMARY KEY, payload TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)")
    def connect(self):
        db = sqlite3.connect(self.path, timeout=10)
        db.execute("PRAGMA busy_timeout=10000")
        return db
    def read(self, profile):
        with self.connect() as db:
            row = db.execute("SELECT payload FROM published_contacts WHERE profile_id=?", (profile,)).fetchone()
        return json.loads(row[0]) if row else []
    def replace(self, profile, contacts):
        payload = json.dumps(validate(contacts), separators=(",", ":"))
        with self.connect() as db:
            db.execute("BEGIN IMMEDIATE")
            db.execute("INSERT INTO published_contacts(profile_id,payload,updated_at) VALUES(?,?,CURRENT_TIMESTAMP) ON CONFLICT(profile_id) DO UPDATE SET payload=excluded.payload,updated_at=CURRENT_TIMESTAMP", (profile, payload))
            db.commit()

class Handler(BaseHTTPRequestHandler):
    store = None
    secret = None
    def send(self, code, payload):
        body = json.dumps(payload, separators=(",", ":")).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)
    def handle_request(self):
        # Both GET and PUT require the private server-to-server credential.
        authorization = self.headers.get("Authorization", "")
        if not self.secret or not hmac.compare_digest(authorization, "Bearer " + self.secret):
            return self.send(401, {"error":"unauthorized"})
        profile = urlsplit(self.path).path.strip("/")
        if not UUID.fullmatch(profile):
            return self.send(400, {"error":"invalid_profile_id"})
        if self.command == "GET":
            return self.send(200, {"contacts":self.store.read(profile)})
        if self.command != "PUT":
            return self.send(405, {"error":"method_not_allowed"})
        try:
            length = int(self.headers.get("Content-Length", "-1"))
            if not 0 <= length <= 4096:
                return self.send(413, {"error":"payload_too_large"})
            body = json.loads(self.rfile.read(length))
            if not isinstance(body, dict) or set(body) != {"contacts"}:
                raise ValueError("invalid_body")
            self.store.replace(profile, body["contacts"])
        except (ValueError, UnicodeDecodeError, json.JSONDecodeError):
            return self.send(400, {"error":"invalid_contacts"})
        return self.send(200, {"contacts":body["contacts"]})
    def do_GET(self): self.handle_request()
    def do_PUT(self): self.handle_request()

if __name__ == "__main__":
    secret = os.environ["MASTERS_PUBLIC_CONTACTS_STORE_SECRET"]
    if len(secret) < 32: raise SystemExit("secret must have at least 32 characters")
    Handler.secret = secret
    Handler.store = Store(os.environ["MASTERS_PUBLIC_CONTACTS_DB"])
    # Do not expose directly to the internet. TLS + access controls are reverse-proxy responsibilities.
    ThreadingHTTPServer(("127.0.0.1", int(os.environ.get("MASTERS_PUBLIC_CONTACTS_PORT", "8769"))), Handler).serve_forever()
