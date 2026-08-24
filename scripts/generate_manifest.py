import json, os, subprocess, hashlib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

def generate_build_manifest():
    with open(ROOT/"package.json") as f:
        version = json.load(f)["version"]

    if "WINDOW_PORTER_SOURCE_COMMIT" in os.environ:
        commit = os.environ["WINDOW_PORTER_SOURCE_COMMIT"]
    else:
        try:
            commit = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, stderr=subprocess.DEVNULL).decode().strip()
        except Exception:
            commit = "unknown"

    if "SOURCE_DATE_EPOCH" in os.environ:
        epoch = os.environ["SOURCE_DATE_EPOCH"]
    else:
        try:
            epoch = subprocess.check_output(["git", "log", "-1", "--format=%ct"], cwd=ROOT, stderr=subprocess.DEVNULL).decode().strip()
        except Exception:
            epoch = "1700000000"

    manifest = {
        "project": "window-porter",
        "version": version,
        "sourceCommit": commit,
        "sourceDateEpoch": int(epoch),
        "artifacts": []
    }

    # Generate SHA256SUMS as well
    sums_lines = []
    for z in sorted((ROOT/"dist").glob("*.zip")):
        h = hashlib.sha256(z.read_bytes()).hexdigest()
        manifest["artifacts"].append({
            "filename": z.name,
            "sha256": h
        })
        sums_lines.append(f"{h}  {z.name}")

    (ROOT/"dist"/"SHA256SUMS.txt").write_text("\n".join(sums_lines) + "\n")
    (ROOT/"dist"/"BUILD_MANIFEST.json").write_text(json.dumps(manifest, indent=2))

if __name__ == "__main__":
    generate_build_manifest()
