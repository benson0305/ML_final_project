import os
import pickle
import tempfile
import unittest
from pathlib import Path

from realtime.predictor import FEATURE_NAMES, Calibrator, Classifier, safe_joblib_load
from realtime.protocol import LABELS

try:
    import joblib
    from sklearn.ensemble import RandomForestClassifier
except ImportError:  # the communication-only install has neither
    joblib = None


class FakeModel:
    def __init__(self, classes=("LEFT", "NEUTRAL", "OPEN", "RIGHT"), proba=(0.1, 0.2, 0.6, 0.1)):
        self.classes_ = list(classes)
        self.proba = list(proba)
        self.n_features_in_ = 5
        self.rows = []

    def predict_proba(self, rows):
        self.rows.append(rows)
        return [self.proba]


FEATURES = {name: float(i + 1) for i, name in enumerate(FEATURE_NAMES)}


class ClassifierTest(unittest.TestCase):
    def test_string_classes_and_fixed_feature_order(self):
        model = FakeModel()
        shuffled = dict(reversed(list(FEATURES.items())))
        label, confidence, probs = Classifier(model).predict(shuffled)
        self.assertEqual(model.rows[0], [[1.0, 2.0, 3.0, 4.0, 5.0]])
        self.assertEqual((label, confidence), ("OPEN", 0.6))
        self.assertEqual(set(probs), set(LABELS))

    def test_bundle_index_classes_and_baseline(self):
        # Member B's bundle: classes_ are 0..3 indices into the bundle's class list.
        model = FakeModel(classes=(0, 1, 2, 3), proba=(0.1, 0.1, 0.7, 0.1))
        clf = Classifier(model, ["NEUTRAL", "OPEN", "LEFT", "RIGHT"], needs_baseline=True)
        label, _, _ = clf.predict(FEATURES, baseline=[1.0, 1.0, 1.0, 1.0, 1.0])
        self.assertEqual(label, "LEFT")
        self.assertEqual(model.rows[0], [[0.0, 1.0, 2.0, 3.0, 4.0]])

    def test_baseline_required(self):
        clf = Classifier(FakeModel(classes=(0, 1, 2, 3)), list(LABELS), needs_baseline=True)
        with self.assertRaises(RuntimeError):
            clf.predict(FEATURES)

    def test_rejects_unknown_classes(self):
        with self.assertRaises(ValueError):
            Classifier(FakeModel(classes=("OPEN", "SMILE"), proba=(0.5, 0.5)))

    def test_matches_member_a_feature_names_when_available(self):
        try:
            from mouth_warrior.features import FEATURE_NAMES as A_NAMES
        except ImportError:
            self.skipTest("mouth_warrior (member A) not installed on this branch")
        self.assertEqual(tuple(A_NAMES), FEATURE_NAMES)


class CalibratorTest(unittest.TestCase):
    def test_mean_after_duration_and_min_frames(self):
        cal = Calibrator(seconds=1.0, min_frames=3)
        self.assertEqual(cal.progress(0.0), 0.0)
        p1 = cal.add({n: 1.0 for n in FEATURE_NAMES}, 0.0)
        p2 = cal.add({n: 3.0 for n in FEATURE_NAMES}, 500.0)
        self.assertLess(p1, p2)
        self.assertFalse(cal.ready)
        self.assertLess(cal.add({n: 5.0 for n in FEATURE_NAMES}, 900.0), 1.0)  # not 1 s yet
        self.assertEqual(cal.add({n: 7.0 for n in FEATURE_NAMES}, 1000.0), 1.0)
        self.assertEqual(cal.baseline, [4.0] * 5)
        cal.reset()
        self.assertFalse(cal.ready)

    def test_needs_enough_frames(self):
        cal = Calibrator(seconds=0.1, min_frames=3)
        cal.add(FEATURES, 0.0)
        self.assertLess(cal.add(FEATURES, 5000.0), 1.0)
        self.assertEqual(cal.add(FEATURES, 5001.0), 1.0)


class Evil:
    def __reduce__(self):
        return (os.system, ("echo should-not-run",))


@unittest.skipIf(joblib is None, "scikit-learn / joblib not installed")
class SafeLoadTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)

    def test_loads_member_b_style_bundle(self):
        import numpy as np
        rng = np.random.default_rng(0)
        X = rng.normal(size=(80, 5))
        y = (X[:, 0] > 0).astype(int) + 2 * (X[:, 3] > 0).astype(int)
        rf = RandomForestClassifier(n_estimators=5, max_depth=3, random_state=0).fit(X, y)
        path = Path(self.tmp.name) / "bundle.joblib"
        joblib.dump({"model": rf, "raw_feature_order": list(FEATURE_NAMES),
                     "classes": ["NEUTRAL", "OPEN", "LEFT", "RIGHT"]}, path)
        clf = Classifier.load(path)
        self.assertTrue(clf.needs_baseline)
        self.assertEqual(clf.labels, ["NEUTRAL", "OPEN", "LEFT", "RIGHT"])
        label, confidence, probs = clf.predict(FEATURES, baseline=[0.0] * 5)
        self.assertIn(label, LABELS)
        self.assertAlmostEqual(sum(probs.values()), 1.0)

    def test_refuses_code_execution(self):
        path = Path(self.tmp.name) / "evil.joblib"
        joblib.dump({"model": Evil()}, path)
        with self.assertRaises(pickle.UnpicklingError):
            safe_joblib_load(path)


if __name__ == "__main__":
    unittest.main()
