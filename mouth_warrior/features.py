"""Extract consistent, dimensionless mouth features from unmirrored BGR images."""

from pathlib import Path

import cv2
import mediapipe as mp
import numpy as np
from mediapipe.tasks import python
from mediapipe.tasks.python import vision


FEATURE_NAMES = (
    "mouth_aspect_ratio",
    "mouth_width_over_eye_distance",
    "mouth_height_over_eye_distance",
    "mouth_offset_screen_x",
    "mouth_corner_height_asymmetry",
)


def features_from_landmarks(landmarks, image_width: int, image_height: int) -> dict[str, float]:
    """Convert normalized Face Landmarker coordinates into face-relative features.

    Input landmarks must come from the original, unmirrored image. Horizontal
    signs match the mirrored preview: negative is screen left, positive right.
    """
    if image_width <= 0 or image_height <= 0:
        raise ValueError("Image dimensions must be positive.")
    if len(landmarks) <= 291:
        raise ValueError("At least 292 face landmarks are required.")
    indices = (33, 263, 1, 61, 291, 13, 14)
    points = {i: np.array([landmarks[i].x * image_width, landmarks[i].y * image_height], dtype=float)
              for i in indices}
    if not all(np.isfinite(point).all() for point in points.values()):
        raise ValueError("Landmark coordinates must be finite.")

    eye_a, eye_b = sorted((points[33], points[263]), key=lambda p: p[0])
    eye_vector = eye_b - eye_a
    eye_distance = float(np.linalg.norm(eye_vector))
    if eye_distance < 1e-6:
        raise ValueError("Eye reference points are too close together.")
    x_axis = eye_vector / eye_distance
    y_axis = np.array([-x_axis[1], x_axis[0]])

    def face_coordinates(point):
        delta = (point - points[1]) / eye_distance
        return np.array([np.dot(delta, x_axis), np.dot(delta, y_axis)])

    corner_a, corner_b = face_coordinates(points[61]), face_coordinates(points[291])
    # Sorting in unmirrored coordinates fixes the sign after preview mirroring.
    raw_left, raw_right = sorted((corner_a, corner_b), key=lambda p: p[0])
    width = float(np.linalg.norm(corner_b - corner_a))
    if width < 1e-6:
        raise ValueError("Mouth corners are too close together.")
    upper, lower = face_coordinates(points[13]), face_coordinates(points[14])
    height = float(np.linalg.norm(lower - upper))
    mouth_midpoint = (corner_a + corner_b) / 2
    values = (height / width, width, height, -float(mouth_midpoint[0]),
              float(raw_right[1] - raw_left[1]) / width)
    return dict(zip(FEATURE_NAMES, values))


class MouthFeatureExtractor:
    """Use one IMAGE-mode pipeline for independently processed BGR frames."""

    def __init__(self, model_path: str | Path):
        model_bytes = Path(model_path).read_bytes()
        options = vision.FaceLandmarkerOptions(
            base_options=python.BaseOptions(model_asset_buffer=model_bytes),
            running_mode=vision.RunningMode.IMAGE,
            num_faces=1,
        )
        self._landmarker = vision.FaceLandmarker.create_from_options(options)

    def extract(self, frame: np.ndarray) -> dict[str, float] | None:
        """Return ordered features, or None if no face is detected."""
        if not isinstance(frame, np.ndarray) or frame.ndim != 3 or frame.shape[2] != 3 or frame.dtype != np.uint8 or not frame.size:
            raise ValueError("Frame must be a non-empty uint8 BGR image with three channels.")
        rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
        result = self._landmarker.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb))
        if not result.face_landmarks:
            return None
        height, width = frame.shape[:2]
        return features_from_landmarks(result.face_landmarks[0], width, height)

    def close(self):
        self._landmarker.close()

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc_value, traceback):
        self.close()
