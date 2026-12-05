"""Check geometric normalization and the shared direction convention."""

import unittest
from types import SimpleNamespace

import numpy as np

from mouth_warrior.features import FEATURE_NAMES, features_from_landmarks


def landmarks(scale=1.0, angle=0.0, shift=(0.0, 0.0)):
    coordinates = {33: (200, 150), 263: (400, 150), 1: (300, 240),
                   61: (260, 300), 291: (360, 310), 13: (310, 295), 14: (310, 315)}
    rotation = np.array([[np.cos(angle), -np.sin(angle)], [np.sin(angle), np.cos(angle)]])
    result = [SimpleNamespace(x=0.0, y=0.0) for _ in range(292)]
    for index, point in coordinates.items():
        x, y = scale * rotation @ np.array(point) + np.array(shift)
        result[index] = SimpleNamespace(x=x / 1000, y=y / 1000)
    return result


class FeaturesTest(unittest.TestCase):
    def test_invariant_to_translation_scale_and_roll(self):
        original = features_from_landmarks(landmarks(), 1000, 1000)
        transformed = features_from_landmarks(landmarks(scale=1.3, angle=0.3, shift=(30, -20)), 1000, 1000)
        self.assertEqual(tuple(original), FEATURE_NAMES)
        np.testing.assert_allclose(list(original.values()), list(transformed.values()), atol=1e-12)

    def test_mirrored_preview_sign(self):
        result = features_from_landmarks(landmarks(), 1000, 1000)
        self.assertLess(result["mouth_offset_screen_x"], 0)
        self.assertGreater(result["mouth_aspect_ratio"], 0)

    def test_degenerate_face_is_rejected(self):
        points = landmarks()
        points[263] = points[33]
        with self.assertRaises(ValueError):
            features_from_landmarks(points, 1000, 1000)


if __name__ == "__main__":
    unittest.main()
