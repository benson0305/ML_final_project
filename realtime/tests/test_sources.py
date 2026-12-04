import io
import tempfile
import threading
import unittest
from pathlib import Path

from realtime.predictor import FEATURE_NAMES
from realtime.sources import ReplaySource, ScriptedSource, StdinSource, WebcamSource, parse_pattern


def collect(source, limit=None, timeout=5.0):
    """Run a source in a thread and return what it emits (stops after ``limit``)."""
    out, stop = [], threading.Event()

    def emit(p):
        out.append(p)
        if limit is not None and len(out) >= limit:
            stop.set()

    t = threading.Thread(target=source.run, args=(emit, stop))
    t.start()
    t.join(timeout)
    stop.set()
    t.join(1)
    return out


class PatternTest(unittest.TestCase):
    def test_expand(self):
        self.assertEqual(parse_pattern("NEUTRAL*2, open*1,NONE*2,LEFT"),
                         ["NEUTRAL", "NEUTRAL", "OPEN", None, None, "LEFT"])

    def test_errors(self):
        for bad in ["", "SMILE*3", "OPEN*0"]:
            with self.subTest(bad=bad), self.assertRaises(ValueError):
                parse_pattern(bad)


class SourceTest(unittest.TestCase):
    def test_scripted_once_in_order(self):
        out = collect(ScriptedSource("NEUTRAL*2,OPEN*3,NONE", fps=1000, loop=False))
        self.assertEqual([p.label for p in out], ["NEUTRAL", "NEUTRAL", "OPEN", "OPEN", "OPEN", None])
        self.assertTrue(all(a.t_capture <= b.t_capture for a, b in zip(out, out[1:])))

    def test_scripted_paces_frames(self):
        out = collect(ScriptedSource("NEUTRAL*11", fps=100, loop=False))
        span = out[-1].t_capture - out[0].t_capture
        self.assertGreater(span, 80)   # 10 intervals of 10 ms
        self.assertLess(span, 400)

    def test_stdin_holds_command(self):
        source = StdinSource(fps=500, hold_frames=3, stream=io.StringIO("j\n"))
        out = collect(source, limit=60)
        labels = [p.label for p in out]
        self.assertEqual(labels.count("OPEN"), 3)
        self.assertEqual(set(labels), {"NEUTRAL", "OPEN"})

    def _csv(self, rows):
        tmp = tempfile.NamedTemporaryFile("w", suffix=".csv", delete=False, newline="", encoding="utf-8")
        tmp.write(",".join(["label", *FEATURE_NAMES]) + "\n")
        for label, value in rows:
            tmp.write(",".join([label, *[str(value)] * len(FEATURE_NAMES)]) + "\n")
        tmp.close()
        self.addCleanup(Path(tmp.name).unlink)
        return tmp.name

    def test_replay_ground_truth(self):
        out = collect(ReplaySource(self._csv([("NEUTRAL", 0.1), ("OPEN", 0.2)]), fps=1000, loop=False))
        self.assertEqual([p.label for p in out], ["NEUTRAL", "OPEN"])

    def test_replay_through_model(self):
        class Fake:
            def predict(self, features):
                self.seen = features
                return "LEFT", 0.7, {"LEFT": 0.7}

        model = Fake()
        out = collect(ReplaySource(self._csv([("OPEN", 0.5)]), fps=1000, predictor=model, loop=False))
        self.assertEqual(out[0].label, "LEFT")
        self.assertEqual(list(model.seen), list(FEATURE_NAMES))
        self.assertIsNotNone(out[0].t_inference)

    def test_replay_requires_feature_columns(self):
        path = self._csv([])
        Path(path).write_text("label,x\nOPEN,1\n", encoding="utf-8")
        with self.assertRaises(ValueError):
            ReplaySource(path)


class WebcamSourceTest(unittest.TestCase):
    def test_pipeline_with_fakes(self):
        events = []

        class Cap:
            def read(self):
                return True, object()

            def release(self):
                events.append("release")

        class Extractor:
            n = 0

            def extract(self, frame):
                self.n += 1
                return None if self.n == 2 else {name: 0.0 for name in FEATURE_NAMES}

            def close(self):
                events.append("close")

        class Model:
            def predict(self, features):
                return "OPEN", 0.8, {"OPEN": 0.8}

        source = WebcamSource(Model(), capture_factory=lambda i: Cap(), extractor_factory=lambda p: Extractor())
        out = collect(source, limit=3)
        self.assertEqual([p.label for p in out[:3]], ["OPEN", None, "OPEN"])  # no face -> None
        self.assertIsNone(out[1].t_inference)
        self.assertTrue(out[0].t_capture <= out[0].t_features <= out[0].t_inference)
        self.assertEqual(events, ["close", "release"])

    def test_camera_failure_raises_and_releases(self):
        released = []

        class Cap:
            def read(self):
                return False, None

            def release(self):
                released.append(True)

        class Extractor:
            def close(self):
                pass

        source = WebcamSource(None, capture_factory=lambda i: Cap(), extractor_factory=lambda p: Extractor())
        with self.assertRaises(RuntimeError):
            source.run(lambda p: None, threading.Event())
        self.assertEqual(released, [True])


if __name__ == "__main__":
    unittest.main()
