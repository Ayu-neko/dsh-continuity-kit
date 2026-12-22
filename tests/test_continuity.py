"""continuity.py 的单元测试（只用标准库 unittest，不需要装东西）。

运行：python -m unittest discover -s tests -v
"""
import contextlib
import io
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
import continuity  # noqa: E402


def make_cache(d: Path, sid: str, *, surface: int, pressure: int,
               window: int = 1_048_576, last: int = 0) -> None:
    d.mkdir(parents=True, exist_ok=True)
    payload = {
        "record": {
            "rows": {
                "title": {"val": "测试会话 " + sid},
                "contextPressure": {
                    "val": {
                        "surfaceTokens": surface,
                        "pressureTokens": pressure,
                        "contextWindow": window,
                    }
                },
                "contextBreakdown": {
                    "val": {
                        "breakdown": {
                            "systemTokens": 100,
                            "toolsTokens": 200,
                            "messageTokens": 300,
                        }
                    }
                },
                "sessionStats": {"val": {"turns": 1, "steps": 2}},
                "sessionListMetadata": {"val": {"lastPromptAt": last}},
            }
        }
    }
    (d / f"{sid}.json").write_text(json.dumps(payload), encoding="utf-8")


class Tests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name)
        self.cache = self.root / "cache"
        self._env = {k: os.environ.get(k) for k in (
            "DSH_PROFILE_DIR", "DSH_PROFILE", "DSH_HOME", "DSH_CONTINUITY_PROJCACHE")}
        for k in self._env:
            os.environ.pop(k, None)
        make_cache(self.cache, "session-aaa", surface=225_865, pressure=302_348, last=1)
        make_cache(self.cache, "session-bbb", surface=419_000, pressure=419_000, last=2)
        os.environ["DSH_HOME"] = str(self.root / "home")
        os.environ["DSH_CONTINUITY_PROJCACHE"] = str(self.cache)

    def tearDown(self):
        for k, v in self._env.items():
            if v is None:
                os.environ.pop(k, None)
            else:
                os.environ[k] = v
        self.tmp.cleanup()

    def _profile(self, body: str) -> Path:
        d = self.root / "profile"
        d.mkdir(exist_ok=True)
        (d / "cordis.patch.yml").write_text(body, encoding="utf-8")
        return d

    def test_load_sessions(self):
        rows = continuity.load_sessions(self.cache)
        self.assertEqual(len(rows), 2)
        a = next(r for r in rows if r["sid"] == "session-aaa")
        self.assertEqual(a["surface"], 225_865)
        self.assertEqual(a["pressure"], 302_348)
        self.assertEqual(a["window"], 1_048_576)
        self.assertEqual(a["steps"], 2)

    def test_prefix_filter(self):
        self.assertEqual(len(continuity.load_sessions(self.cache, "session-aa")), 1)

    def test_status_math_and_verdict(self):
        r = next(x for x in continuity.load_sessions(self.cache) if x["sid"] == "session-aaa")
        s = continuity.row_status(r)
        self.assertEqual(s["thresholdTokens"], 419_430)
        self.assertAlmostEqual(s["surfacePercent"], 21.5, places=1)
        self.assertAlmostEqual(s["pressurePercent"], 28.8, places=1)
        self.assertEqual(s["verdict"], "健康")
        hot = dict(r, pressure=419_430)
        self.assertEqual(continuity.row_status(hot)["verdict"], "到线了：下一步前会自动压缩；压完看回落")

    def test_status_json_picks_latest(self):
        buf = io.StringIO()
        os.environ["DSH_CONTINUITY_PROJCACHE"] = str(self.cache)
        try:
            with contextlib.redirect_stdout(buf):
                rc = continuity.main(["status", "--json"])
        finally:
            os.environ.pop("DSH_CONTINUITY_PROJCACHE", None)
        self.assertEqual(rc, 0)
        data = json.loads(buf.getvalue())
        self.assertEqual(data["sid"], "session-bbb")

    def test_threshold_ratio_comes_from_profile(self):
        prof = self._profile(
            "- id: other\n  config:\n    thresholdRatio: 0.15\n"
            "- id: compaction-basic\n  disabled: false\n  config:\n"
            "    thresholdRatio: 0.37  # 改过\n"
        )
        os.environ["DSH_PROFILE_DIR"] = str(prof)
        self.assertAlmostEqual(
            continuity.read_threshold_ratio(prof / "cordis.patch.yml"), 0.37)
        buf = io.StringIO()
        with contextlib.redirect_stdout(buf):
            rc = continuity.main(["status", "--json", "session-aaa"])
        self.assertEqual(rc, 0)
        data = json.loads(buf.getvalue())
        self.assertAlmostEqual(data["thresholdRatio"], 0.37)
        self.assertEqual(data["thresholdSource"], "profile")
        self.assertEqual(data["thresholdTokens"], int(1_048_576 * 0.37))

    def test_threshold_ratio_default_when_profile_missing_or_disabled(self):
        prof = self._profile(
            "- id: compaction-basic\n  disabled: true\n  config:\n"
            "    thresholdRatio: 0.55\n"
        )
        os.environ["DSH_PROFILE_DIR"] = str(prof)
        self.assertIsNone(continuity.read_threshold_ratio(prof / "cordis.patch.yml"))
        buf = io.StringIO()
        with contextlib.redirect_stdout(buf):
            continuity.main(["status", "--json", "session-aaa"])
        data = json.loads(buf.getvalue())
        self.assertEqual(data["thresholdRatio"], continuity.DEFAULT_RATIO)
        self.assertEqual(data["thresholdSource"], "default")
        os.environ["DSH_PROFILE_DIR"] = str(self.root / "nope")
        buf = io.StringIO()
        with contextlib.redirect_stdout(buf):
            continuity.main(["status", "--json", "session-aaa"])
        data = json.loads(buf.getvalue())
        self.assertEqual(data["thresholdSource"], "default")

    def test_threshold_ratio_cli_overrides_profile(self):
        prof = self._profile(
            "- id: compaction-basic\n  config:\n    thresholdRatio: 0.37\n"
        )
        os.environ["DSH_PROFILE_DIR"] = str(prof)
        buf = io.StringIO()
        with contextlib.redirect_stdout(buf):
            continuity.main(["status", "--json", "session-aaa", "--ratio", "0.5"])
        data = json.loads(buf.getvalue())
        self.assertEqual(data["thresholdRatio"], 0.5)
        self.assertEqual(data["thresholdSource"], "cli")

    def test_threshold_ratio_from_sole_profile_without_env(self):
        prof = self.root / "home" / "profiles" / "only-one"
        prof.mkdir(parents=True)
        (prof / "cordis.patch.yml").write_text(
            "- id: compaction-basic\n  config:\n    thresholdRatio: 0.45\n",
            encoding="utf-8")
        ratio, source = continuity.resolve_threshold_ratio()
        self.assertAlmostEqual(ratio, 0.45)
        self.assertEqual(source, "profile")
        # 两个 profile 就不猜，回退默认。
        prof2 = self.root / "home" / "profiles" / "another"
        prof2.mkdir()
        (prof2 / "cordis.patch.yml").write_text("", encoding="utf-8")
        self.assertEqual(continuity.resolve_threshold_ratio(),
                         (continuity.DEFAULT_RATIO, "default"))

    def test_diary_creates_and_appends(self):
        buf = io.StringIO()
        with contextlib.redirect_stdout(buf):
            continuity.main(["diary", "学到一件事", "--workspace", str(self.root)])
            continuity.main(["diary", "又一条", "--workspace", str(self.root)])
        files = list((self.root / "memory" / "diary").glob("*.md"))
        self.assertEqual(len(files), 1)
        text = files[0].read_text(encoding="utf-8")
        self.assertIn("学到一件事", text)
        self.assertEqual(text.count("又一条"), 1)

    def test_init_copies_templates_without_overwrite(self):
        target = self.root / "ws"
        buf = io.StringIO()
        with contextlib.redirect_stdout(buf):
            rc = continuity.main(["init", "--workspace", str(target)])
        self.assertEqual(rc, 0)
        for rel in ("CONTINUITY.md", "memory/handoff.md", "memory/todo.md",
                    "continuity/heartbeat/prompt.zh.md", "tools/continuity.py"):
            self.assertTrue((target / rel).exists(), rel)

        todo = target / "memory" / "todo.md"
        todo.write_text("my own todo\n", encoding="utf-8")
        with contextlib.redirect_stdout(io.StringIO()):
            continuity.main(["init", "--workspace", str(target)])
        self.assertEqual(todo.read_text(encoding="utf-8"), "my own todo\n")

    def test_check_runs(self):
        buf = io.StringIO()
        with contextlib.redirect_stdout(buf):
            continuity.main(["check", "--workspace", str(self.root)])
        self.assertIn("workspace", buf.getvalue())


if __name__ == "__main__":
    unittest.main()
