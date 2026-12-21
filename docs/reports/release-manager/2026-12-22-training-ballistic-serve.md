# Ball001 — ballistic serve prototype

- Source: vitvolny26-art/volleyball-trainer, dedicated Ball000 branch from a881643; public baseline 25dd126.
- Target: GO IRL main, existing Vercel project go-irl-1-1, /training; no DNS, VPS, proxy or trainer preview changes.
- Preserve calibrated WebP backgrounds, left/center/right targets and ten-attempt series. New court projection and SI-unit ballistic calculation supply gravity, net fault, out, in-court and target-hit outcomes, independent of target verdict and render framerate.
- Aim via touch/pointer or focused arrow keys; power 60–140%; projected ball and shadow, marker only after landing. No camera, spin, air resistance, wind or bounce in this baseline; court photograph calibration approximates real projection.
- Tests: 7 ball-flight/projection cases in the Node test suite; existing source tests remain. Exact-head CI and deployment readback are required before declaring release complete.
- Rollback: revert the release PR to restore the previous tested public UI.
- Roadmap: https://docs.google.com/document/d/1RJ6t5Q3-W7CdpJanyCdCk82xsMuO2YlXyWLgSBCI_FY/edit
