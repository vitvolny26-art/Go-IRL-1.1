# Local SQLite transaction analogue; no external database connection.
import sqlite3
import tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
with tempfile.TemporaryDirectory() as directory:
    path = Path(directory) / "fixture.sqlite"
    with sqlite3.connect(path) as db:
        db.execute("CREATE TABLE codes (digest TEXT PRIMARY KEY, client TEXT, redirect TEXT, challenge TEXT, resource TEXT, expires INTEGER, consumed INTEGER)")
        db.execute("INSERT INTO codes VALUES ('fixture','client','redirect','challenge','resource',200,NULL)")
    def redeem(client="client", now=100):
        with sqlite3.connect(path, timeout=10) as db:
            return db.execute("UPDATE codes SET consumed=? WHERE digest=? AND client=? AND redirect=? AND challenge=? AND resource=? AND consumed IS NULL AND expires>? RETURNING digest",(now,"fixture",client,"redirect","challenge","resource",now)).fetchall()
    assert redeem("wrong")==[]
    assert redeem(now=200)==[]
    with ThreadPoolExecutor(max_workers=8) as pool:
        results=list(pool.map(lambda _: redeem(),range(8)))
    assert sum(bool(r) for r in results)==1
    assert redeem()==[]
    print("Atomic SQL analogue PASS: wrong client, expiry, 8 concurrent attempts, replay")
