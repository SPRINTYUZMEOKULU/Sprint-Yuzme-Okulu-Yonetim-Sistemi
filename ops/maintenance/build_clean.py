"""SprintOS host build housekeeping. Read-only unless --apply is supplied."""
import argparse
import json
from pathlib import Path
import re
import shutil
import stat
import subprocess
import time

ROOT = Path("/opt")
AGE = 48 * 3600
KEEP = 3
EDGE = "sprintos-dehost-edge"
PREFIX = "sprintos-ui-"


def output(*args):
    return subprocess.check_output(args, text=True, timeout=45, stderr=subprocess.DEVNULL).strip()


def snapshot():
    ids = output("docker", "ps", "-q", "--no-trunc").split()
    if not ids:
        raise RuntimeError("No running services")
    # Use only metadata needed for protection. Never print container environments.
    records = output("docker", "inspect", "--format",
                     "{{json .Name}}\t{{json .Mounts}}\t{{json .NetworkSettings.Ports}}\t{{json .Config.Image}}", *ids)
    mounts = set()
    versions = {}
    for cid, line in zip(ids, records.splitlines(), strict=True):
        name, volumes, ports, image = map(json.loads, line.split("\t"))
        name = name.lstrip("/")
        if "sprintos-build" in name:
            raise RuntimeError("Active build")
        mounts.update(Path(m["Source"]).resolve() for m in volumes if m.get("Source"))
        if name.startswith(PREFIX):
            tag = name[len(PREFIX):]
            if image == "sprintos-ui:" + tag and re.fullmatch("[a-z0-9-]+", tag):
                versions[tag] = (cid, {p["HostPort"] for p in ((ports or {}).get("3000/tcp") or [])})
    conf = output("docker", "exec", EDGE, "nginx", "-T")
    targets = set(re.findall(r":(19[0-9]{3})\b", conf))
    live, = [tag for tag, (_, ports) in versions.items() if ports & targets]
    if len(targets) != 1:
        raise RuntimeError("Ambiguous routing")
    return live, versions, mounts


def ordinary(p, directory=True):
    if p.resolve() != p or not p.exists() or p.is_mount():
        return False
    s = p.lstat()
    return (stat.S_ISDIR if directory else stat.S_ISREG)(s.st_mode) and s.st_uid == 0 and not s.st_mode & 0o022


def verified(p, cid):
    build = p / ".next/BUILD_ID"
    return (ordinary(p) and ordinary(p / ".git", False) and ordinary(p / ".next")
            and ordinary(build, False) and build.stat().st_size < 128
            and re.fullmatch(r"[\w-]+", build.read_text().strip()) is not None
            and output("docker", "exec", cid, "cat", "/app/.next/BUILD_ID") == build.read_text().strip())


def older(path, cutoff):
    return max(path.stat().st_mtime, path.stat().st_ctime) < cutoff


def safe_tree(path, cutoff):
    if not ordinary(path) or not older(path, cutoff):
        return False
    points = [line.split()[4] for line in Path("/proc/self/mountinfo").read_text().splitlines()]
    if any(m.startswith(str(path) + "/") for m in points):
        return False
    for item in path.rglob("*"):
        s = item.lstat()
        if not (stat.S_ISREG(s.st_mode) or stat.S_ISDIR(s.st_mode) or stat.S_ISLNK(s.st_mode)):
            return False
        if max(s.st_mtime, s.st_ctime) >= cutoff:
            return False
    return True


def equal_copy(src, dst):
    if not all(ordinary(x) and (x / "next/package.json").is_file() for x in (src, dst)):
        return False
    return subprocess.run(["diff", "-qr", "--no-dereference", str(src), str(dst)],
                          stdout=subprocess.DEVNULL, timeout=180).returncode == 0


def plan(state, now):
    live, versions, mounts = state
    ref = ROOT / ("sprintos-" + live)
    if not verified(ref, versions[live][0]):
        raise RuntimeError("Live build mismatch")
    keep = set(list(versions)[:KEEP]) | {live, "release", "cutover", "staging", "smoke"}
    for tag, (cid, _) in versions.items():
        p = ROOT / ("sprintos-" + tag)
        if tag.startswith(("backup", "archive", "test", "stage", "restore", "rollback")) or tag in keep or not re.fullmatch(r"[a-z]+[0-9]+", tag):
            continue
        if any(m == p or m in p.parents or p in m.parents for m in mounts):
            continue
        if not verified(p, cid) or not older(p / ".next/BUILD_ID", now - AGE):
            continue
        cache = p / ".next/cache/webpack"
        if safe_tree(cache, now - AGE):
            yield cache
        deps = p / "node_modules"
        if safe_tree(deps, now - AGE) and equal_copy(ref / "node_modules", deps):
            yield deps


def maintain(apply=False):
    initial = snapshot()
    before = shutil.disk_usage(ROOT).free
    count = 0
    for target in plan(initial, time.time()):
        print("remove" if apply else "eligible", target, flush=True)
        if apply:
            if snapshot() != initial or not safe_tree(target, time.time() - AGE):
                raise RuntimeError("Deployment changed")
            if not shutil.rmtree.avoids_symlink_attacks:
                raise RuntimeError("Unsafe platform")
            shutil.rmtree(target)
        count += 1
    print("apply", apply, "paths", count, "delta MiB", (shutil.disk_usage(ROOT).free - before) // 1048576)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--apply", action="store_true")
    maintain(parser.parse_args().apply)
