"""Exercise session output without a physical webcam or GUI."""

import argparse
import csv
import importlib.util
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import cv2
import numpy as np


spec = importlib.util.spec_from_file_location("collect_data", Path(__file__).resolve().parents[1] / "scripts" / "collect_data.py")
collector = importlib.util.module_from_spec(spec)
spec.loader.exec_module(collector)


class FakeCamera:
    def isOpened(self):
        return True

    def read(self):
        frame = np.zeros((24, 32, 3), dtype=np.uint8)
        frame[:, :16] = 255
        return True, frame

    def release(self):
        pass


class CollectionTest(unittest.TestCase):
    def test_session_writes_raw_frame_and_matching_metadata(self):
        with tempfile.TemporaryDirectory() as directory:
            args = argparse.Namespace(camera=0, subject="S01", label="LEFT", duration=10,
                                      fps=5, output=Path(directory))
            with patch.object(collector.cv2, "VideoCapture", return_value=FakeCamera()), \
                 patch.object(collector.cv2, "imshow"), patch.object(collector.cv2, "destroyAllWindows"), \
                 patch.object(collector.cv2, "waitKey", side_effect=[ord(" "), ord("q")]):
                self.assertEqual(collector.collect(args), 0)
            session, = (Path(directory) / "S01").iterdir()
            with (session / "metadata.csv").open(encoding="utf-8", newline="") as file:
                row, = csv.DictReader(file)
            self.assertEqual((row["subject_id"], row["session_id"], row["label"], row["frame_index"]),
                             ("S01", session.name, "LEFT", "0"))
            self.assertTrue(row["timestamp"].endswith("+00:00"))
            image = cv2.imdecode(np.frombuffer((session / row["image_path"]).read_bytes(), dtype=np.uint8), cv2.IMREAD_COLOR)
            self.assertGreater(image[:, :12].mean(), image[:, 20:].mean())

    def test_subject_rejects_paths(self):
        with self.assertRaises(argparse.ArgumentTypeError):
            collector.subject_id("../someone")


if __name__ == "__main__":
    unittest.main()
