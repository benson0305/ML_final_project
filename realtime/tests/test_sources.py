import io
import tempfile
import threading
import unittest
from pathlib import Path

from realtime.predictor import FEATURE_NAMES
from realtime.sources import (ReplaySource, ScriptedSource, StdinSource, WebcamSource, parse_pattern,
                              subject_baselines)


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

    def test_calib_token(self):
        self.assertEqual(parse_pattern("CALIB*2,OPEN"), ["CALIB", "CALIB", "OPEN"])

    def test_errors(self):
        for bad in ["", "SMILE*3", "OPEN*0"]:
            with self.subTest(bad=bad), self.assertRaises(ValueError):
                parse_pattern(bad)


class SourceTest(unittest.TestCase):
    def test_scripted_once_in_order(self):
        out = collect(ScriptedSource("NEUTRAL*2,OPEN*3,NONE", fps=1000, loop=False))
        self.assertEqual([p.label for p in out], ["NEUTRAL", "NEUTRAL", "OPEN", "OPEN", "OPEN", None])
        self.assertTrue(all(a.t_capture <= b.t_capture for a, b in zip(out, out[1:])))

    def test_scripted_calibration_progress(self):
        out = collect(ScriptedSource("CALIB*4,NEUTRAL", fps=1000, loop=False))
        self.assertEqual([p.calibration for p in out], [0.0, 0.25, 0.5, 0.75, None])
        self.assertEqual([p.label for p in out], [None, None, None, None, "NEUTRAL"])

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
        tmp.write(",".join(["subject_id", "label", *FEATURE_NAMES]) + "\n")
        for row in rows:
            subject, label, value = row if len(row) == 3 else ("S01", *row)
            tmp.write(",".join([subject, label, *[str(value)] * len(FEATURE_NAMES)]) + "\n")
        tmp.close()
        self.addCleanup(Path(tmp.name).unlink)
        return tmp.name

    def test_replay_ground_truth(self):
        out = collect(ReplaySource(self._csv([("NEUTRAL", 0.1), ("OPEN", 0.2)]), fps=1000, loop=False))
        self.assertEqual([p.label for p in out], ["NEUTRAL", "OPEN"])

    def test_replay_through_model(self):
        class Fake:
            def predict(self, features, baseline=None):
                self.seen = features
                return "LEFT", 0.7, {"LEFT": 0.7}

        model = Fake()
        out = collect(ReplaySource(self._csv([("OPEN", 0.5)]), fps=1000, predictor=model, loop=False))
        self.assertEqual(out[0].label, "LEFT")
        self.assertEqual(list(model.seen), list(FEATURE_NAMES))
        self.assertIsNotNone(out[0].t_inference)

    def test_replay_per_subject_baseline(self):
        class Fake:
            needs_baseline = True
            baselines = []

            def predict(self, features, baseline=None):
                self.baselines.append(baseline)
                return "NEUTRAL", 1.0, None

        rows = [("S01", "NEUTRAL", 1.0), ("S01", "NEUTRAL", 3.0), ("S01", "NEUTRAL", 100.0), ("S01", "OPEN", 9.0),
                ("S02", "OPEN", 5.0), ("S02", "NEUTRAL", 10.0)]
        model = Fake()
        collect(ReplaySource(self._csv(rows), fps=1000, predictor=model, loop=False, calib_frames=2))
        self.assertEqual(model.baselines[0], [2.0] * 5)    # mean of S01's first 2 NEUTRAL rows
        self.assertEqual(model.baselines[-1], [10.0] * 5)  # S02
        with self.assertRaises(ValueError):
            subject_baselines([{"subject_id": "S03", "label": "OPEN", **{n: 0 for n in FEATURE_NAMES}}])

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
            def predict(self, features, baseline=None):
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


    def test_calibrates_then_predicts_with_baseline(self):
        class Cap:
            def read(self):
                return True, object()

            def release(self):
                pass

        class Extractor:
            def extract(self, frame):
                return {name: 2.0 for name in FEATURE_NAMES}

            def close(self):
                pass

        class Model:
            needs_baseline = True
            feature_names = FEATURE_NAMES
            baselines = []

            def predict(self, features, baseline=None):
                self.baselines.append(baseline)
                return "NEUTRAL", 0.9, None

        model = Model()
        # seconds=0 makes calibration count-based: 10 face frames (Calibrator.min_frames).
        source = WebcamSource(model, calib_seconds=0.0, capture_factory=lambda i: Cap(),
                              extractor_factory=lambda p: Extractor())
        out = collect(source, limit=12)
        self.assertEqual([p.label for p in out[:9]], [None] * 9)
        self.assertTrue(all(0 <= p.calibration < 1 for p in out[:9]))
        self.assertEqual(out[9].label, "NEUTRAL")
        self.assertIsNone(out[9].calibration)
        self.assertEqual(model.baselines[0], [2.0] * 5)

        source.request_calibration()
        out = collect(source, limit=3)
        self.assertEqual([p.label for p in out], [None, None, None])  # calibrating again


if __name__ == "__main__":
    unittest.main()
