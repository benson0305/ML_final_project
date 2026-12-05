"""Exercise dataset generation and failure accounting without a camera."""

import csv
import tempfile
import unittest
from pathlib import Path

import cv2
import numpy as np

from mouth_warrior.build_dataset import METADATA_FIELDS, build_dataset
from mouth_warrior.features import FEATURE_NAMES


class FakeExtractor:
    def __init__(self, model):
        pass

    def __enter__(self):
        return self

    def __exit__(self, *args):
        pass

    def extract(self, image):
        return None if image.mean() < 10 else dict.fromkeys(FEATURE_NAMES, 0.25)


class DatasetTest(unittest.TestCase):
    def test_success_failure_accounting_and_output_protection(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            session = root / "raw" / "S01" / "session1"
            (session / "frames").mkdir(parents=True)
            model = root / "model.task"
            model.write_bytes(b"fake model")
            for index, intensity in enumerate((128, 0)):
                ok, data = cv2.imencode(".jpg", np.full((8, 8, 3), intensity, dtype=np.uint8))
                self.assertTrue(ok)
                (session / "frames" / f"{index}.jpg").write_bytes(data.tobytes())
            with (session / "metadata.csv").open("w", encoding="utf-8", newline="") as file:
                writer = csv.DictWriter(file, fieldnames=METADATA_FIELDS)
                writer.writeheader()
                for index in range(3):
                    writer.writerow(dict(subject_id="S01", session_id="session1", timestamp="2026-01-01T00:00:00+00:00",
                                         label="OPEN", frame_index=index, image_path=f"frames/{index}.jpg"))
            summary = build_dataset(root / "raw", root / "output", model, FakeExtractor)
            self.assertEqual((summary["input_rows"], summary["feature_rows"], summary["issues"]), (3, 1, 2))
            with (root / "output" / "features.csv").open(encoding="utf-8", newline="") as file:
                row, = csv.DictReader(file)
            self.assertEqual(row["image_path"], "S01/session1/frames/0.jpg")
            self.assertEqual(row["label"], "OPEN")
            self.assertEqual(float(row[FEATURE_NAMES[0]]), 0.25)
            with self.assertRaises(FileExistsError):
                build_dataset(root / "raw", root / "output", model, FakeExtractor)


if __name__ == "__main__":
    unittest.main()
