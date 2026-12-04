import json
import unittest

from realtime.predictor import FEATURE_NAMES, SklearnPredictor
from realtime.protocol import (LABELS, Prediction, ProtocolError, now_ms, parse_client_message,
                               prediction_message)


class ProtocolTest(unittest.TestCase):
    def test_prediction_message_round_trip(self):
        p = Prediction("OPEN", 0.9, {"OPEN": 0.9, "NEUTRAL": float("nan")}, t_capture=1.0, t_features=2.0,
                       t_inference=3.0)
        msg = json.loads(prediction_message(7, p, 4.0))
        self.assertEqual(msg["type"], "prediction")
        self.assertEqual(msg["seq"], 7)
        self.assertEqual(msg["label"], "OPEN")
        self.assertEqual(msg["t"], {"capture": 1.0, "features": 2.0, "inference": 3.0, "sent": 4.0})
        self.assertIsNone(msg["probs"]["NEUTRAL"])  # NaN is not valid JSON

    def test_no_face_is_not_neutral(self):
        msg = json.loads(prediction_message(0, Prediction(None), 0.0))
        self.assertIsNone(msg["label"])

    def test_unknown_label_rejected(self):
        with self.assertRaises(ValueError):
            Prediction("SMILE")

    def test_now_ms_is_monotonic_epoch(self):
        a, b = now_ms(), now_ms()
        self.assertLessEqual(a, b)
        self.assertGreater(a, 1.7e12)  # epoch milliseconds, not seconds

    def test_parse_valid_client_messages(self):
        self.assertEqual(parse_client_message('{"type":"ping","t0":1.5}')["t0"], 1.5)
        ack = parse_client_message(json.dumps({"type": "ack", "seq": 3, "recv": 10.0, "applied": None,
                                               "frame": None, "action": None, "offset": None, "rtt": None}))
        self.assertEqual(ack["seq"], 3)

    def test_parse_rejects_bad_messages(self):
        for bad in ["not json", "[]", '{"type":"nope"}', '{"type":"ping"}', '{"type":"ping","t0":"x"}',
                    '{"type":"ack","seq":1.5,"recv":1}', '{"type":"ack","seq":1}',
                    '{"type":"ack","seq":1,"recv":1,"action":"fly"}']:
            with self.subTest(bad=bad), self.assertRaises(ProtocolError):
                parse_client_message(bad)


class FakeModel:
    classes_ = ["LEFT", "NEUTRAL", "OPEN", "RIGHT"]

    def __init__(self):
        self.rows = []

    def predict_proba(self, rows):
        self.rows.append(rows)
        return [[0.1, 0.2, 0.6, 0.1]]


class PredictorTest(unittest.TestCase):
    def test_uses_fixed_feature_order_and_returns_top_class(self):
        model = FakeModel()
        features = {name: float(i) for i, name in enumerate(reversed(FEATURE_NAMES))}
        label, confidence, probs = SklearnPredictor(model).predict(features)
        self.assertEqual(model.rows[0], [[features[n] for n in FEATURE_NAMES]])
        self.assertEqual((label, confidence), ("OPEN", 0.6))
        self.assertEqual(set(probs), set(LABELS))

    def test_rejects_unknown_classes(self):
        model = FakeModel()
        model.classes_ = ["OPEN", "SMILE"]
        with self.assertRaises(ValueError):
            SklearnPredictor(model)

    def test_matches_member_a_feature_names_when_available(self):
        try:
            from mouth_warrior.features import FEATURE_NAMES as A_NAMES
        except ImportError:
            self.skipTest("mouth_warrior (member A) not installed on this branch")
        self.assertEqual(tuple(A_NAMES), FEATURE_NAMES)


if __name__ == "__main__":
    unittest.main()
