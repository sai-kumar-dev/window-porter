# Window Porter v0.3.3 — Beta Reliability & Regression Guards

This release adds comprehensive release-engineering guards to prevent future UI and packaging regressions.

**Highlights:**
- Dynamic TXT-import generator metadata (no longer hardcoded to v0.3.0).
- Popup DOM-contract regression protection included in CI.
- Manifest resource validation ensures bundled zips contain exactly the expected runtime files.
- Corrected canonical reproducibility verification.
- BUILD_MANIFEST generation is now strictly integrated and verified.
- Additional release/security verification hardening.
- No WPS format change, no permission increase, and no cloud/network behavior change.

Browser runtime compatibility testing remains ongoing as part of the v0.3.x public beta. This release was validated through automated/static tests and reproducible builds; it does not claim new graphical browser runtime coverage.
