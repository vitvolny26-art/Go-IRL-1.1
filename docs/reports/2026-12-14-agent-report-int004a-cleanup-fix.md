# INT004A cleanup permission correction
CI 49175576615 on ec919c15 failed 1/25: cleanup SELECT FOR UPDATE SKIP LOCKED lacked UPDATE privilege on transaction table. Rate start and function-only runtime tests passed. Grant UPDATE(expires_at) only to NOLOGIN function owner, not runtime or maintenance caller. Repeat CI required. No PROD operations.
