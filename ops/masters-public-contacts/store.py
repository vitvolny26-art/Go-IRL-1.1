#!/usr/bin/env python3
"""Private localhost-only MASTERS published-links store. Deploy separately on VPS.
No private drafts or owner identifiers are stored. Reverse proxy must not expose this port.
"""
import hmac
import json
import os
import re
import sqlite3
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import unquote, urlsplit

UUID = re.compile(r"^[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$")
ALLOWED = {
    "phone": re.compile(r"tel:\\+[1-9][0-9]{6,14}"),
    "viber": re.compile(r"viber://chat\\?number=%2B[1-9][0-9]{6,14}", re.I),
    "whatsapp": re.compile(r"https://wa\\.me/[1-9][0-9]{6,14}"),
    "telegram": re.compile(r"https://t\\.me/[A-Za-z0-9_]{5,32}"),
    "instagram": re.compile(r"https://www\\.instagram\\.com/[A-Za-z0-9._]{1,30}/"),
    "messenger": re.compile(r"https://m\\.me/[A-Za-z0-9.]{5,100}"),
}

def validate(contacts):
    if not isinstance(contacts, list) or len(contacts) > 6:
        return False
    seen = set()
    for item in contacts:
        if not isinstance(item, dict) or set(item) != {"channel", "href"}:
            return False
        channel, href = item["channel"], item["href"]
        if not isinstance(channel, str) or not isinstance(href, str) or channel in seen:
            return False
        if channel not in ALLOWED or not ALLOWED[channel].fullmatch(href):
            return False
        seen.add(channel)
    return True

class Handler(BaseHTTPRequestHandler):
    def respond(self, code, payload):
        body = json.dumps(payload, separators=(",", ":")).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def serve(self, write=False):
        expected = os.environ["MASTERS_PUBLIC_CONTACTS_STORE_SECRET"]
        provided = self.headers.get("Authorization", "")
        if not hmac.compare_digest(provided, "Bearer " + expected):
            return self.respond(401, {"error": "unauthorized"})
        path = urlsplit(self.path)
        profile = unquote(path.path.lstrip("/"))
        if path.query or not UUID.fullmatch(profile):
            return self.respond(400, {"error": "invalid_profile"})
        if write:
            try:
                size = int(self.headers.get("Content-Length", "-1"))
                if size < 0 or size > 4096:
                    return self.respond(413, {"error": "invalid_size"})
                payload = json.loads(self.rfile.read(size))
                contacts = payload.get("contacts") if isinstance(payload, dict) else None
                if not validate(contacts):
                    return self.respond(400, {"error": "invalid_contacts"})
            except (ValueError, UnicodeDecodeError):
                return self.respond(400, {"error": "invalid_json"})
        with sqlite3.connect(os.environ["MASTERS_PUBLIC_CONTACTS_DB"], timeout=5) as db:
            db.execute("CREATE TABLE IF NOT EXISTS published (profile_id TEXT PRIMARY KEY, links_json TEXT NOT NULL)")
            if write:
                # One transaction replaces the complete snapshot; [] revokes all channels.
                with db:
                    db.execute("INSERT INTO published(profile_id, links_json) VALUES (?, ?) ON CONFLICT(profile_id) DO UPDATE SET links_json=excluded.links_json", (profile, json.dumps(contacts)))
                return self.respond(200, {"contacts": contacts})
            row = db.execute("SELECT links_json FROM published WHERE profile_id=?", (profile,)).fetchone()
            return self.respond(200, {"contacts": json.loads(row[0]) if row else []})

    def do_GET(self):
        self.serve()

    def do_PUT(self):
        self.serve(True)

if __name__ == "__main__":
    if not os.environ.get("MASTERS_PUBLIC_CONTACTS_STORE_SECRET") or not os.environ.get("MASTERS_PUBLIC_CONTACTS_DB"):
        raise SystemExit("missing required configuration")
    ThreadingHTTPServer(("127.0.0.1", int(os.environ.get("MASTERS_CONTACTS_PORT", "8731"))), Handler).serve_forever()
