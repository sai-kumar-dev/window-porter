## [0.3.4] - 2026-08-25
### Fixed
- TXT flattening: Window Porter v2 TXT preserves window boundaries.
- Current-window mapping: Replaced blind saved-window 0 mapping with smart similarity-based planner.
- Duplicate policy UI: Fixed enum mismatch between UI and background logic.
- New Tab handling: Safely maps native New Tab pages across browsers (Chrome <-> Firefox <-> Edge).
- Replace Current: Create-before-delete safety guarantees maintained with explicit Skip/Reuse handling.

# Changelog
## 0.3.3 — 2026-08-24

### Reliability & Release-Regression Hardening

- Implemented dynamic TXT-import generator metadata instead of hardcoding an old release version.
- Added a static popup DOM-contract test to prevent UI regressions.
- Added strict manifest resource validation to ensure required files exist and are correctly bundled.
- Corrected canonical reproducibility verification to accurately propagate `SOURCE_DATE_EPOCH`.
- Fully integrated and verified `BUILD_MANIFEST.json` and `SHA256SUMS.txt` generation in the release pipeline.
- Hardened release and security verification scripts.
- Removed stale version metadata from the core parser logic.
- No WPS format-version change, no permission increase, and no cloud/network behavior change.
- Browser runtime validation testing remains ongoing.

## 0.3.2 — 2026-08-24

### Popup UI Runtime Fix

- Fixed a major runtime UI regression where `popup.js` expected UI elements that were missing from `popup.html`, causing the entire popup to crash on load.
- Restored the missing save search, save filters, invert selection, restore inspector, selective restore controls, duplicate policy control, restore report, and safety snapshot controls.
- This is the first runtime/UI regression discovered during public-beta testing.
- No WPS format change, no permission increase, and no cloud/network behavior change.
- Public beta remains pre-v1.

## 0.3.1 — 2026-08-18

### Reproducible Builds & Release Hardening

- Implemented deterministic ZIP timestamps (`SOURCE_DATE_EPOCH`), stable file ordering, and normalized ZIP metadata to guarantee bit-for-bit reproducible builds.
- Added a `verify_reproducible_build.py` checker.
- Added a comprehensive `verify_release.py` verifier with CI security/release guards.
- Ensured deterministic SHA-256 artifacts and integrated build provenance (`BUILD_MANIFEST.json`).
- Added additional fixtures and test coverage.
- No intentional browser-runtime behavior change.


## 0.3.0 — 2026-08-18

Public beta release.

### Portable session foundation

- Browser-neutral WPS v1 format.
- Current-window and all-normal-window capture.
- JSON/TXT/HTML export and JSON/TXT import.
- Tab order, active state, pinned state, muted state, groups, group metadata, and window metadata.
- Browser-generated group IDs are normalized to portable WPS IDs.

### Selective save and restore

- Select whole windows, groups, individual grouped tabs, or ungrouped tabs.
- Selection-mode toggle preserves fast save-all as the default workflow.
- Search and filter selectors.
- All / None / Invert controls.
- Expand / Collapse controls.
- Live selected-tab counts.
- Partial group selection preserves membership for selected members.
- Imported-session inspection and selective restore.

### Restore behavior

- New-window, append-current, and replace-current restore modes.
- Exact-URL duplicate policies: keep, skip, or reuse where supported by the restore flow.
- Optional window geometry restore.
- Restore reports with created/reused/skipped/recovery/group/warning counts.
- Restricted/internal URL recovery page.
- Imported-URL safety guard for `javascript:`, `data:`, and `blob:` schemes.

### Recovery

- Opt-in local safety snapshots.
- Manual snapshot action.
- Configurable interval and retention.
- Startup re-registration of snapshot alarms.

### Browser support

- Dedicated Chromium build.
- Dedicated Firefox 139+ Full build.
- Dedicated Firefox Legacy/ESR build.
- Firefox Legacy omits the newer `tabGroups` permission.
- Group restore degrades in layers: full metadata, membership-only, or flattened tabs.

### Project / open source

- MIT license.
- Privacy and security documentation.
- WPS format specification and JSON schema.
- Compatibility, architecture, support, roadmap, and contributing documentation.
- GitHub issue/PR templates and CI workflow.

### Privacy model

- No cloud backend.
- No account requirement.
- No telemetry or analytics.
- No content scripts or host permissions.
- No cookie, history, password, or request-interception access.
