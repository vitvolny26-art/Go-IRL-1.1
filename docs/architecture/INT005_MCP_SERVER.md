# INT005 — GO IRL MCP server preparation

Status: design only; stacked on INT002 head 9473578, not approved for release.
Goal: expose the existing public catalog to ChatGPT without a second database or duplicated business logic.

## Proposed read-only tools
- list_cities(language)
- list_movies(city, language, time, q, limit)
- list_screenings(city, language, time, q, limit)
- list_events(city, language, time, vertical, q, limit)
- search_catalog(city, language, time, vertical, q, limit)

Delegate to INT002 public catalog contract; preserve truncation metadata, distinguish empty data from upstream failure. No fabricated results. Six locales cs/en/ru/uk/pl/sk. Default city Olomouc, language cs, limit 50, max 100; city registry is authoritative.

## Architecture and release gates
- Verify current official MCP and ChatGPT Apps SDK transport, tool metadata and security requirements before implementation.
- Prefer Streamable HTTP, stateless read-only tools, explicit input schemas and structured results; evaluate existing Vercel router reuse to stay within 12-function Hobby limit. Do not add a new function without count verification.
- Fixed server-side catalog target; no caller-supplied URLs, no privileged Supabase credentials, no account data, no mutations. Bound input, output, timeout and concurrency. Treat catalog text as untrusted content.
- INT004 owns identity linking; private profile/favorites and write tools excluded until authentication and authorization design is verified.
- INT006 owns ChatGPT app submission and publication.
- Tests: tool discovery, valid and invalid inputs, six locales, empty results, upstream failures, truncation, transport compatibility, security, preview smoke and CI on exact head.
- INT002 final CI remains outstanding. Keep branch stacked and do not merge or deploy production. Rebase onto approved base only after explicit release approval.
