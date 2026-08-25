# Release Process

Window Porter follows a strict deterministic build process to ensure supply-chain security and artifact reproducibility.

## Prerequisites
- Node.js 22
- Python 3.12
- Ubuntu (canonical build environment)

## Steps

1. **Verify working tree is clean**
   Ensure all changes are committed and pushed to `main`. No untracked files should be present.

2. **Update version and changelog**
   Update the version in `package.json`, `manifest.json`, and all `manifests/*.json` variants.
   Add a chronological entry to `CHANGELOG.md`.

3. **Draft Release Notes**
   Create a concise `RELEASE_NOTES_v<VERSION>.md` file (e.g. `RELEASE_NOTES_v0.3.3.md`).
   Include details on runtime changes, WPS format changes, permissions, and network behavior.
   **Crucial:** Disclose whether actual browser runtime compatibility testing was performed. Do not conflate static verification with graphical runtime execution.

4. **Verify Release**
   Run the comprehensive release verification suite.
   ```bash
   python3 scripts/verify_release.py
   ```
   This will check unit tests, JS syntax, DOM contracts, manifests, schemas, version consistency, permissions, host permissions, network calls, remote-code, secrets, ZIP integrity, deterministic hashes, and BUILD_MANIFEST generation.

5. **Tag and Push**
   ```bash
   VERSION=0.3.3
   git tag -a "v${VERSION}" -m "Window Porter v${VERSION}"
   git push origin "v${VERSION}"
   ```

6. **Create GitHub Release**
   The CI workflow automatically performs the build, but if doing it manually:
   ```bash
   VERSION=0.3.3
   python3 scripts/build.py
   gh release create "v${VERSION}" \
     --title "Window Porter v${VERSION}" \
     --notes-file "RELEASE_NOTES_v${VERSION}.md" \
     --prerelease \
     dist/WindowPorter-v${VERSION}-Chromium.zip \
     dist/WindowPorter-v${VERSION}-Firefox-139plus-Full.zip \
     dist/WindowPorter-v${VERSION}-Firefox-Legacy-ESR.zip \
     dist/SHA256SUMS.txt \
     dist/BUILD_MANIFEST.json
   ```
