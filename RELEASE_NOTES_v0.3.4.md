# Window Porter v0.3.4 — Smart Restore Planning

This patch release fixes demonstrated runtime and design problems in the core session-portability workflow.

## Fixes & Improvements
- **Smart Restore Planner**: Before restoring, Window Porter now compares all saved windows against all live windows to suggest the safest, non-destructive mapping.
- **Window-Aware TXT**: The `.urls.txt` export now uses a v2 format that preserves multi-window boundaries instead of flattening them. Legacy generic TXT imports are fully backwards compatible.
- **Explicit Duplicate Policies**: Duplicate handling is now strictly enforced as `Create all`, `Skip matching tabs`, or `Reuse matching tabs`.
- **Native New Tab Support**: Safely maps browser-native New Tab pages (e.g. `chrome://newtab/` to `about:newtab`) without navigating the target browser into error states.
