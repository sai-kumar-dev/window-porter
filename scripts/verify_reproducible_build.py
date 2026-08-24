import sys, shutil, subprocess, hashlib, os
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

def build_in_dir(tmpdir: Path, epoch: str, commit: str):
    if tmpdir.exists():
        shutil.rmtree(tmpdir)
    shutil.copytree(ROOT, tmpdir, ignore=shutil.ignore_patterns("dist", ".git", "__pycache__", "*.pyc"))
    env = os.environ.copy()
    env["SOURCE_DATE_EPOCH"] = epoch
    env["WINDOW_PORTER_SOURCE_COMMIT"] = commit
    subprocess.check_call([sys.executable, "scripts/build.py"], cwd=tmpdir, env=env, stdout=subprocess.DEVNULL)

    checksums = {}
    for p in (tmpdir / "dist").glob("*.zip"):
        checksums[p.name] = hashlib.sha256(p.read_bytes()).hexdigest()
    return checksums

def build_in_place(epoch: str, commit: str):
    env = os.environ.copy()
    env["SOURCE_DATE_EPOCH"] = epoch
    env["WINDOW_PORTER_SOURCE_COMMIT"] = commit
    subprocess.check_call([sys.executable, "scripts/build.py"], cwd=ROOT, env=env, stdout=subprocess.DEVNULL)
    checksums = {}
    for p in (ROOT / "dist").glob("*.zip"):
        checksums[p.name] = hashlib.sha256(p.read_bytes()).hexdigest()
    return checksums

def main():
    try:
        epoch = subprocess.check_output(["git", "log", "-1", "--format=%ct"], cwd=ROOT).decode().strip()
    except Exception:
        epoch = "1700000000"

    try:
        commit = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT).decode().strip()
    except Exception:
        commit = "unknown"

    print(f"Canonical SOURCE_DATE_EPOCH: {epoch}")
    print(f"Canonical SOURCE_COMMIT: {commit}")

    tmp_a = ROOT.parent / "build_a_test"
    tmp_b = ROOT.parent / "build_b_test"

    print("Building A (isolated)...")
    hashes_a = build_in_dir(tmp_a, epoch, commit)
    print("Building B (isolated)...")
    hashes_b = build_in_dir(tmp_b, epoch, commit)
    print("Building checkout (in-place)...")
    hashes_c = build_in_place(epoch, commit)

    shutil.rmtree(tmp_a)
    shutil.rmtree(tmp_b)

    all_pass = True
    for name in hashes_c:
        ha = hashes_a.get(name)
        hb = hashes_b.get(name)
        hc = hashes_c.get(name)

        if hc == ha and hc == hb:
            print(f"{name}: PASS — identical ({hc})")
        else:
            print(f"{name}: FAIL")
            print(f"Checkout SHA: {hc}")
            print(f"Build A SHA : {ha}")
            print(f"Build B SHA : {hb}")
            all_pass = False

    if not all_pass:
        sys.exit(1)

if __name__ == "__main__":
    main()
