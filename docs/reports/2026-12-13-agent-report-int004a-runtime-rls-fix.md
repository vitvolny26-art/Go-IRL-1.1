# INT004A runtime RLS correction

CI 49174110996 failed runtime linking (22/23). RLS row-lock policy corrected in fc152d0; exact CI 49174778752 confirmed 23/23 tests and Typecheck PASS; Lint failed two unnecessary escapes at line 61; Build skipped. This patch removes those escapes only. Repeat CI pending. No PROD operations. Rate limiting, bounded cleanup and specialized functions remain gated on full CI PASS.
