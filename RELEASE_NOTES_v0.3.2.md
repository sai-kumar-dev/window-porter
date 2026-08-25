# Window Porter v0.3.2 — UI Fixes

This release fixes a critical bug where `popup.html` was missing numerous DOM elements required by `popup.js`, which caused the entire popup UI to fail on load and prevented the capture and restore functionality from working.

**Highlights:**
- Restored missing `saveSearch`, `saveFilter`, `inspectPanel`, `safetyEnabled`, `reportPanel` and associated UI components to `popup.html`.
- Extension is now fully functional again in the browser.
