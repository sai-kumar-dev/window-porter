import subprocess, sys, json, re, glob
from pathlib import Path
import zipfile
import hashlib

ROOT = Path(__file__).resolve().parents[1]

def run_step(name, func):
    print(f"Running {name}...")
    try:
        func()
        print(f"[PASS] {name}")
    except Exception as e:
        print(f"[FAIL] {name}\nError: {e}")
        return False
    return True

def check_unit_tests():
    subprocess.check_call(["npm", "test"], cwd=ROOT, stdout=subprocess.DEVNULL)

def check_dom_contract():
    subprocess.check_call(["node", "tests/popup-contract.test.js"], cwd=ROOT, stdout=subprocess.DEVNULL)

def check_js_syntax():
    subprocess.check_call(["node", "--check", "popup.js"], cwd=ROOT, stdout=subprocess.DEVNULL)
    subprocess.check_call(["node", "--check", "core.js"], cwd=ROOT, stdout=subprocess.DEVNULL)
    subprocess.check_call(["node", "--check", "background.js"], cwd=ROOT, stdout=subprocess.DEVNULL)
    subprocess.check_call(["node", "--check", "blocked.js"], cwd=ROOT, stdout=subprocess.DEVNULL)

def check_wps_schema():
    json.loads((ROOT / "schemas/wps-v1.schema.json").read_text(encoding="utf-8"))

def check_manifests():
    manifests = ["manifest.json"] + glob.glob("manifests/*.json")
    for m in manifests:
        json.loads((ROOT / m).read_text(encoding="utf-8"))

def check_manifest_resources():
    manifests = ["manifest.json"] + glob.glob("manifests/*.json")
    for m in manifests:
        data = json.loads((ROOT / m).read_text(encoding="utf-8"))
        refs = []
        if "action" in data and "default_popup" in data["action"]: refs.append(data["action"]["default_popup"])
        if "background" in data:
            if "service_worker" in data["background"]: refs.append(data["background"]["service_worker"])
            if "scripts" in data["background"]: refs.extend(data["background"]["scripts"])
        if "icons" in data: refs.extend(data["icons"].values())
        if "action" in data and "default_icon" in data["action"]:
            if isinstance(data["action"]["default_icon"], str): refs.append(data["action"]["default_icon"])
            else: refs.extend(data["action"]["default_icon"].values())

        for ref in refs:
            if not (ROOT / ref).exists():
                raise ValueError(f"Manifest {m} references missing resource: {ref}")

def check_version_consistency():
    pkg_ver = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))["version"]
    manifests = ["manifest.json"] + glob.glob("manifests/*.json")
    for m in manifests:
        mv = json.loads((ROOT / m).read_text(encoding="utf-8")).get("version")
        if mv != pkg_ver:
            raise ValueError(f"Version mismatch: {m} has {mv}, package.json has {pkg_ver}")

def check_permissions():
    allowed_chromium = {"tabs", "tabGroups", "downloads", "storage", "alarms"}
    allowed_firefox_legacy = {"tabs", "downloads", "storage", "alarms"}

    for m in ["manifest.json", "manifests/chromium.json", "manifests/firefox-full.json"]:
        p = set(json.loads((ROOT / m).read_text(encoding="utf-8")).get("permissions", []))
        if p != allowed_chromium:
            raise ValueError(f"Unexpected permissions in {m}: {p}")

    m = "manifests/firefox-legacy.json"
    p = set(json.loads((ROOT / m).read_text(encoding="utf-8")).get("permissions", []))
    if p != allowed_firefox_legacy:
        raise ValueError(f"Unexpected permissions in {m}: {p}")

def check_host_permissions():
    manifests = ["manifest.json"] + glob.glob("manifests/*.json")
    for m in manifests:
        data = json.loads((ROOT / m).read_text(encoding="utf-8"))
        if "host_permissions" in data or "content_scripts" in data:
            raise ValueError(f"Host permissions or content scripts found in {m}")

def check_network_calls():
    files = []
    for ext in ["*.js", "*.html"]:
        files.extend(ROOT.rglob(ext))

    bad_patterns = [
        r"fetch\(", r"XMLHttpRequest", r"WebSocket", r"EventSource", r"navigator\.sendBeacon"
    ]
    for f in files:
        if "tests" in f.parts or "scripts" in f.parts or "verify_release.py" in f.name: continue
        content = f.read_text(encoding="utf-8", errors="ignore")
        for p in bad_patterns:
            if re.search(p, content):
                raise ValueError(f"Found {p} in {f.name}")

def check_remote_code():
    files = []
    for ext in ["*.js", "*.html"]:
        files.extend(ROOT.rglob(ext))

    bad_patterns = [
        r"\beval\(", r"new\s+Function\(", r"setTimeout\s*\(\s*['\"]", r"setInterval\s*\(\s*['\"]",
        r"<script\s+src=['\"]http", r"import\s*\(\s*['\"]http"
    ]
    for f in files:
        if "tests" in f.parts or "scripts" in f.parts or "verify_release.py" in f.name: continue
        content = f.read_text(encoding="utf-8", errors="ignore")
        for p in bad_patterns:
            if re.search(p, content):
                raise ValueError(f"Found {p} in {f.name}")

def check_secret_scan():
    secret_patterns = [r"-----BEGIN PRIVATE KEY-----", r"-----BEGIN RSA PRIVATE KEY-----", r"-----BEGIN PGP PRIVATE KEY-----", r"-----BEGIN OPENSSH PRIVATE KEY-----"]
    for f in ROOT.rglob("*"):
        if f.is_dir(): continue
        if ".git" in f.parts: continue
        if f.suffix in [".pem", ".key", ".p12", ".pfx"] or f.name.startswith(".env"):
            raise ValueError(f"Secret file found: {f}")
        if f.suffix in [".js", ".txt", ".json", ".md", ".html", ".css"]:
            try:
                content = f.read_text(encoding="utf-8")
                for p in secret_patterns:
                    if re.search(p, content):
                        raise ValueError(f"Secret key material found in {f}")
            except UnicodeDecodeError:
                pass

def check_deterministic_build():
    subprocess.check_call([sys.executable, "scripts/verify_reproducible_build.py"], cwd=ROOT, stdout=subprocess.DEVNULL)

def check_zip_integrity():
    for z in (ROOT / "dist").glob("*.zip"):
        with zipfile.ZipFile(z, 'r') as zf:
            bad = zf.testzip()
            if bad:
                raise ValueError(f"Corrupt ZIP file {z.name}, bad file: {bad}")
            if "manifest.json" not in zf.namelist():
                raise ValueError(f"manifest.json missing in {z.name}")

            manifest_data = json.loads(zf.read("manifest.json").decode("utf-8"))
            refs = []
            if "action" in manifest_data and "default_popup" in manifest_data["action"]: refs.append(manifest_data["action"]["default_popup"])
            if "background" in manifest_data:
                if "service_worker" in manifest_data["background"]: refs.append(manifest_data["background"]["service_worker"])
                if "scripts" in manifest_data["background"]: refs.extend(manifest_data["background"]["scripts"])
            if "icons" in manifest_data: refs.extend(manifest_data["icons"].values())
            if "action" in manifest_data and "default_icon" in manifest_data["action"]:
                if isinstance(manifest_data["action"]["default_icon"], str): refs.append(manifest_data["action"]["default_icon"])
                else: refs.extend(manifest_data["action"]["default_icon"].values())

            for ref in refs:
                if ref not in zf.namelist():
                    raise ValueError(f"Referenced resource {ref} missing in ZIP {z.name}")

def check_release_notes():
    pkg_ver = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))["version"]
    notes_file = ROOT / f"RELEASE_NOTES_v{pkg_ver}.md"
    if not notes_file.exists():
        raise ValueError(f"Release notes file {notes_file.name} is missing")

def check_build_manifest():
    manifest_file = ROOT / "dist" / "BUILD_MANIFEST.json"
    if not manifest_file.exists():
        raise ValueError("BUILD_MANIFEST.json is missing in dist directory")
    manifest = json.loads(manifest_file.read_text(encoding="utf-8"))
    sums_file = ROOT / "dist" / "SHA256SUMS.txt"
    if not sums_file.exists():
        raise ValueError("SHA256SUMS.txt is missing in dist directory")
    sums = sums_file.read_text(encoding="utf-8")
    expected_zips = [
        "WindowPorter-v{VERSION}-Chromium.zip",
        "WindowPorter-v{VERSION}-Firefox-139plus-Full.zip",
        "WindowPorter-v{VERSION}-Firefox-Legacy-ESR.zip"
    ]
    pkg_ver = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))["version"]
    expected_zips = [z.format(VERSION=pkg_ver) for z in expected_zips]

    artifact_names = [a["filename"] for a in manifest.get("artifacts", [])]
    for z in expected_zips:
        if z not in artifact_names:
            raise ValueError(f"Expected ZIP {z} missing from BUILD_MANIFEST.json")
        if z not in sums:
            raise ValueError(f"Expected ZIP {z} missing from SHA256SUMS.txt")

    if manifest.get("version") != pkg_ver:
        raise ValueError("Manifest version does not match package.json version")
    if not manifest.get("sourceCommit") or manifest.get("sourceCommit") == "unknown":
        raise ValueError("BUILD_MANIFEST missing real sourceCommit")
    if not manifest.get("sourceDateEpoch"):
        raise ValueError("BUILD_MANIFEST missing sourceDateEpoch")

    for artifact in manifest.get("artifacts", []):
        filename = artifact["filename"]
        sha256 = artifact["sha256"]
        if not (ROOT / "dist" / filename).exists():
            raise ValueError(f"Artifact {filename} from BUILD_MANIFEST does not exist")
        actual_sha = hashlib.sha256((ROOT / "dist" / filename).read_bytes()).hexdigest()
        if sha256 != actual_sha:
            raise ValueError(f"BUILD_MANIFEST checksum mismatch for {filename}")
        if sha256 not in sums or filename not in sums:
            raise ValueError(f"{filename} checksum not found correctly in SHA256SUMS.txt")

def main():
    steps = [
        ("unit tests", check_unit_tests),
        ("JS syntax", check_js_syntax),
        ("DOM contract", check_dom_contract),
        ("WPS schema", check_wps_schema),
        ("manifests", check_manifests),
        ("manifest resources", check_manifest_resources),
        ("version consistency", check_version_consistency),
        ("current release-notes check", check_release_notes),
        ("permissions", check_permissions),
        ("host permissions", check_host_permissions),
        ("network guard", check_network_calls),
        ("remote-code guard", check_remote_code),
        ("secret guard", check_secret_scan),
        ("deterministic build", check_deterministic_build),
        ("ZIP integrity", check_zip_integrity),
        ("BUILD_MANIFEST", check_build_manifest)
    ]

    all_pass = True
    print("Window Porter Release Verification\n")
    for name, func in steps:
        if not run_step(name, func):
            all_pass = False

    if all_pass:
        print("\nRELEASE VERIFICATION: PASS")
        sys.exit(0)
    else:
        print("\nRELEASE VERIFICATION: FAIL")
        sys.exit(1)

if __name__ == "__main__":
    main()
