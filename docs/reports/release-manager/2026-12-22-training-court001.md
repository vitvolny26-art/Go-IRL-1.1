# COURT001 — beach volleyball 3D court

Separate mode from existing ballistic serve on /training. Source: volleyball-trainer COURT000 from Ball000 b014e84; public baseline 36eb2f0. Real metric 16 x 8 m, 5 m free zone, no centre line, 2.43/2.24 m net, transparent mesh and adjustable camera. Pinned Three.js renderer, offline/browser bundle generated only during build. No CDN and no modification to existing public serve mechanics.

Tests: six dimension/boundary checks, existing Ball001 tests, full CI, bundle build and HTTP verification. Browser rendering and production alias must be checked after release. No tracking, ball integration, panorama or photorealistic textures in this scene.

Merge target: GitHub main of Go-IRL-1.1. Deploy target: existing Vercel go-irl-1-1. Rollback by reverting release PR. Roadmap: https://docs.google.com/document/d/1iWxBdK4LvQ-mfwmFuwJWaAavtFBJeFMdLXazE7HsWvE/edit.
