# INT002 — Unified public read API contract

Status: draft, docs-only. Merge target: `main`. Deploy target: none.

## Scope

This contract defines a stable, read-only API surface for the GO IRL web/PWA, Telegram, ChatGPT/MCP and future channel adapters. It does not change production routing, database schema, authentication, Meta channel switches, or deployment configuration.

## Endpoints

All endpoints are versioned under `/api/v1` and return JSON.

- `GET /cities`: active cities and stable city identifiers.
- `GET /events`: published events filtered by city, date range and category.
- `GET /movies`: published movies with stable movie identifiers and metadata.
- `GET /screenings`: published screenings filtered by city, movie, cinema and date range.
- `GET /search`: read-only search across published movies, events, cinemas and cities.

## Common contract

Successful responses include:

```json
{
  "data": [],
  "meta": { "request_id": "string", "page": 1, "page_size": 25, "total": 0 }
}
```

Errors use a stable shape:

```json
{
  "error": { "code": "string", "message": "string", "details": {} },
  "meta": { "request_id": "string" }
}
```

Rules:

- only published/public records are returned;
- pagination is mandatory for collection endpoints;
- default page size is 25, maximum is 100;
- dates use ISO-8601 with explicit timezone;
- IDs are stable opaque strings;
- unknown filters fail with a typed 400 error;
- provider/channel credentials never appear in responses;
- cache and rate-limit behavior must be documented per endpoint.

## Acceptance gates

Before implementation is merged:

1. OpenAPI or equivalent machine-readable contract is committed.
2. Contract tests cover success, empty result, pagination, invalid filter and authorization boundaries.
3. Web/PWA and adapter consumers can use stable IDs without provider-specific fields.
4. Production route behavior is unchanged until a separate implementation PR is approved.
5. The implementation PR has a separate review and deployment decision.
