"""Wrap member B's trained classifier for real-time use."""

from __future__ import annotations

import pickle
from pathlib import Path

from .protocol import LABELS

# Same order as mouth_warrior.features.FEATURE_NAMES (member A). Kept here so the
# replay source does not need MediaPipe; tests check that the two stay equal.
FEATURE_NAMES = (
    "mouth_aspect_ratio",
    "mouth_width_over_eye_distance",
    "mouth_height_over_eye_distance",
    "mouth_offset_screen_x",
    "mouth_corner_height_asymmetry",
)


class SklearnPredictor:
    """Load a scikit-learn style model (.pkl / .joblib) with predict_proba.

    Save the preprocessing and classifier together (for example a Pipeline with
    StandardScaler) so inference applies exactly what training fitted. Class
    labels must be the strings NEUTRAL, OPEN, LEFT and RIGHT.

    Only load model files from teammates you trust: unpickling runs code.
    """

    def __init__(self, model, feature_names=None):
        if not hasattr(model, "predict_proba") or not hasattr(model, "classes_"):
            raise TypeError("Model must provide predict_proba and classes_ (scikit-learn API).")
        self.model = model
        self.classes = [str(c) for c in model.classes_]
        unknown = set(self.classes) - set(LABELS)
        if unknown:
            raise ValueError(f"Model classes {sorted(unknown)} are not in {LABELS}.")
        if feature_names is None:
            # feature_names_in_ is a numpy array, so avoid truthiness tests.
            feature_names = getattr(model, "feature_names_in_", None)
        if feature_names is None:
            feature_names = FEATURE_NAMES
        self.feature_names = tuple(str(n) for n in feature_names)

    @classmethod
    def load(cls, path: str | Path) -> "SklearnPredictor":
        path = Path(path)
        try:
            import joblib
        except ImportError:
            with path.open("rb") as f:
                model = pickle.load(f)
        else:
            model = joblib.load(path)
        return cls(model)

    def predict(self, features: dict[str, float]) -> tuple[str, float, dict[str, float]]:
        row = [[features[name] for name in self.feature_names]]
        if hasattr(self.model, "feature_names_in_"):
            # Fitted on a DataFrame: pass one too, so sklearn does not warn.
            import pandas as pd
            row = pd.DataFrame(row, columns=list(self.feature_names))
        proba = self.model.predict_proba(row)[0]
        probs = {label: float(p) for label, p in zip(self.classes, proba)}
        label = max(probs, key=probs.get)
        return label, probs[label], probs
