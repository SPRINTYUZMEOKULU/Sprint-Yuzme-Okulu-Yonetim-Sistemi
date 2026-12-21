import tempfile
import time
import unittest
from pathlib import Path
from unittest.mock import patch
import build_clean as b


class Cleanup(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        b.ROOT = Path(temp.name)
        tags = ["new8", "new7", "new6", "live5", "old4", "rollback3"]
        self.state = ("live5", {t: (t, set()) for t in tags}, set())
        self.old = b.ROOT / "sprintos-old4"
        for tag in tags:
            p = b.ROOT / ("sprintos-" + tag)
            (p / ".next/cache/webpack").mkdir(parents=True)
            (p / ".next/BUILD_ID").write_text(tag)
            (p / ".git").touch()
            (p / "node_modules/next").mkdir(parents=True)
            (p / "node_modules/next/package.json").write_text("same")
        for ctx in (patch.object(b, "output", side_effect=lambda *a: a[2]),
                    patch.object(b, "ordinary", side_effect=lambda p, directory=True:
                                 p.resolve() == p and (p.is_dir() if directory else p.is_file()))):
            ctx.start()
            self.addCleanup(ctx.stop)
        self.future = time.time() + b.AGE + 200

    def test_retention(self):
        self.assertEqual(list(b.plan(self.state, self.future)),
                         [self.old / ".next/cache/webpack", self.old / "node_modules"])

    def test_recent(self):
        self.assertEqual(list(b.plan(self.state, time.time())), [])

    def test_mount(self):
        self.state[2].add(self.old / "data")
        self.assertEqual(list(b.plan(self.state, self.future)), [])

    def test_changed_files(self):
        (self.old / "node_modules/next/package.json").write_text("different")
        self.assertEqual(list(b.plan(self.state, self.future)), [self.old / ".next/cache/webpack"])

    def test_symlink(self):
        path = self.old / "node_modules"
        path.rename(self.old / "save")
        path.symlink_to(self.old / "save")
        self.assertNotIn(path, list(b.plan(self.state, self.future)))

    def test_live_mismatch(self):
        (b.ROOT / "sprintos-live5/.next/BUILD_ID").write_text("wrong")
        with self.assertRaises(RuntimeError):
            list(b.plan(self.state, self.future))

    def test_preview_and_apply(self):
        with patch.object(b, "snapshot", return_value=self.state), patch.object(b.time,"time",return_value=self.future):
            b.maintain()
            self.assertTrue((self.old / "node_modules").exists())
            b.maintain(True)
            self.assertFalse((self.old / "node_modules").exists())
            self.assertTrue((self.old / ".next/BUILD_ID").exists())
            self.assertTrue((b.ROOT / "sprintos-live5/node_modules").exists())
            b.maintain(True)

    def test_changed_deployment(self):
        with patch.object(b, "snapshot", side_effect=[self.state, None]), patch.object(b.time,"time",return_value=self.future):
            with self.assertRaises(RuntimeError):
                b.maintain(True)
            self.assertTrue((self.old / ".next/cache/webpack").exists())
