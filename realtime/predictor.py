"""Wrap member B's trained classifier for real-time use.

Member B's ``final_rf_model.joblib`` is a dict bundle::

    {"model": RandomForestClassifier (trained on class indices 0..3),
     "raw_feature_order": [...5 names...],
     "classes": ["NEUTRAL", "OPEN", "LEFT", "RIGHT"],   # index -> label
     ...}

and expects per-player baseline normalization: record ~3 s of NEUTRAL, take
the mean of the 5 raw features, and subtract it from every frame before
predicting. ``Calibrator`` collects that baseline; ``Classifier.predict``
subtracts it.

A plain scikit-learn estimator whose ``classes_`` are the label strings is also
accepted (no baseline unless ``needs_baseline=True``).
"""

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

# Unpickling can run arbitrary code, so model files are loaded with an allow
# list: any *class* from scikit-learn, plus the numpy/joblib pieces that
# estimators are made of and a few known reconstructor functions.
_ALLOWED_GLOBALS = {
    ("numpy", "ndarray"), ("numpy", "dtype"),
    ("numpy._core.multiarray", "_reconstruct"), ("numpy._core.multiarray", "scalar"),
    ("numpy.core.multiarray", "_reconstruct"), ("numpy.core.multiarray", "scalar"),
    ("numpy.random._pickle", "__randomstate_ctor"), ("numpy.random._pickle", "__bit_generator_ctor"),
    ("numpy.random._pickle", "__generator_ctor"),
    ("joblib.numpy_pickle", "NumpyArrayWrapper"),
    ("sklearn.neighbors._kd_tree", "newObj"), ("sklearn.neighbors._ball_tree", "newObj"),
    ("copyreg", "_reconstructor"), ("collections", "OrderedDict"),
    *(("builtins", n) for n in ("dict", "list", "tuple", "set", "frozenset", "slice", "object",
                                "int", "float", "str", "bytes", "bool", "complex")),
}


def safe_joblib_load(path: str | Path):
    """joblib.load, but refuse any global outside the allow list above."""
    import joblib.numpy_pickle as jnp

    class RestrictedUnpickler(jnp.NumpyUnpickler):
        def find_class(self, module, name):
            if (module, name) in _ALLOWED_GLOBALS:
                return super().find_class(module, name)
            if module == "sklearn" or module.startswith("sklearn."):
                obj = super().find_class(module, name)
                if isinstance(obj, type):
                    return obj
            raise pickle.UnpicklingError(f"Refusing to load {module}.{name} from a model file.")

    path = str(path)
    with open(path, "rb") as f, jnp._validate_fileobject_and_memmap(f, path, None) as (fobj, _):
        return RestrictedUnpickler(path, fobj, ensure_native_byte_order=True).load()


class Classifier:
    """Predict a label from one frame's raw features (dict keyed by feature name)."""

    def __init__(self, model, classes=None, feature_names=FEATURE_NAMES, needs_baseline: bool = False):
        if not hasattr(model, "predict_proba") or not hasattr(model, "classes_"):
            raise TypeError("Model must provide predict_proba and classes_ (scikit-learn API).")
        self.model = model
        model_classes = list(model.classes_)
        if classes is None:  # classes_ are the label strings themselves
            self.labels = [str(c) for c in model_classes]
        else:  # classes_ are indices into the bundle's class list
            self.labels = [str(classes[int(c)]) for c in model_classes]
        unknown = set(self.labels) - set(LABELS)
        if unknown:
            raise ValueError(f"Model classes {sorted(unknown)} are not in {LABELS}.")
        self.feature_names = tuple(str(n) for n in feature_names)
        if len(self.feature_names) != getattr(model, "n_features_in_", len(self.feature_names)):
            raise ValueError("Feature list length does not match the model.")
        self.needs_baseline = needs_baseline

    @classmethod
    def load(cls, path: str | Path, needs_baseline: bool | None = None) -> "Classifier":
        obj = safe_joblib_load(path)
        if isinstance(obj, dict) and "model" in obj:  # member B's bundle
            baseline = True if needs_baseline is None else needs_baseline
            return cls(obj["model"], obj.get("classes"), obj.get("raw_feature_order", FEATURE_NAMES), baseline)
        feature_names = getattr(obj, "feature_names_in_", None)
        return cls(obj, None, FEATURE_NAMES if feature_names is None else feature_names, bool(needs_baseline))

    def vector(self, features: dict[str, float]) -> list[float]:
        return [float(features[name]) for name in self.feature_names]

    def predict(self, features: dict[str, float], baseline: list[float] | None = None
                ) -> tuple[str, float, dict[str, float]]:
        if self.needs_baseline and baseline is None:
            raise RuntimeError("This model needs a NEUTRAL baseline; run calibration first.")
        row = self.vector(features)
        if baseline is not None:
            row = [x - b for x, b in zip(row, baseline)]
        X = [row]
        if hasattr(self.model, "feature_names_in_"):
            # Fitted on a DataFrame: pass one too, so sklearn does not warn every frame.
            import pandas as pd
            X = pd.DataFrame(X, columns=list(self.feature_names))
        proba = self.model.predict_proba(X)[0]
        probs = {label: float(p) for label, p in zip(self.labels, proba)}
        label = max(probs, key=probs.get)
        return label, probs[label], probs


class Calibrator:
    """Collect raw features while the player holds NEUTRAL; the mean is the baseline.

    Done once ``seconds`` have passed since the first face frame and at least
    ``min_frames`` face frames were seen. Frames without a face do not count.
    """

    def __init__(self, feature_names=FEATURE_NAMES, seconds: float = 3.0, min_frames: int = 10):
        self.feature_names = tuple(feature_names)
        self.seconds = seconds
        self.min_frames = min_frames
        self.reset()

    def reset(self) -> None:
        self.samples: list[list[float]] = []
        self.t_start: float | None = None
        self.baseline: list[float] | None = None

    @property
    def ready(self) -> bool:
        return self.baseline is not None

    def add(self, features: dict[str, float], t_ms: float) -> float:
        """Add one NEUTRAL frame; returns progress in [0, 1] (1 = baseline ready)."""
        if self.ready:
            return 1.0
        if self.t_start is None:
            self.t_start = t_ms
        self.samples.append([float(features[n]) for n in self.feature_names])
        if (t_ms - self.t_start) / 1000.0 >= self.seconds and len(self.samples) >= self.min_frames:
            n = len(self.samples)
            self.baseline = [sum(col) / n for col in zip(*self.samples)]
        return self.progress(t_ms)

    def progress(self, t_ms: float) -> float:
        """Progress in [0, 1]; stays below 1 until the baseline is ready."""
        if self.ready:
            return 1.0
        if self.t_start is None:
            return 0.0
        by_time = (t_ms - self.t_start) / 1000.0 / self.seconds if self.seconds > 0 else 1.0
        return max(0.0, min(by_time, len(self.samples) / self.min_frames, 0.99))
