import json, sys, os, subprocess, hashlib
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]
def main():
    with open(ROOT/"package.json") as f:
        version = json.load(f)["version"]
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
    for z in sorted((ROOT/"dist").glob("*.zip")):
        manifest["artifacts"].append({
            "filename": z.name,
            "sha256": hashlib.sha256(z.read_bytes()).hexdigest()
        })
    (ROOT/"dist"/"BUILD_MANIFEST.json").write_text(json.dumps(manifest, indent=2))
if __name__ == "__main__":
    main()
