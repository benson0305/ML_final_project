"""How should the game calibrate a player's NEUTRAL baseline? (member D)

Member B's model expects ``features - player's NEUTRAL mean``. B evaluated it
with the mean of *all* of the test player's NEUTRAL frames, but in the game we
only have a short calibration at the start. This script measures, for unseen
players (leave-one-subject-out, B's final hyperparameters and training
preprocessing), how accuracy depends on the calibration strategy.

For each held-out subject and each of their NEUTRAL sessions used as the
calibration recording, the baseline comes from the first K frames of that
session and the model is scored on all of the subject's *other* sessions.

Run from the repository root:

    python analysis/calibration_eval.py --csv datasets/features.csv --out analysis/results/calibration_eval.json
"""

from __future__ import annotations

import argparse
import json
import platform
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import pandas as pd
import sklearn
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import accuracy_score, f1_score

FEATURES = [
    "mouth_aspect_ratio",
    "mouth_width_over_eye_distance",
    "mouth_height_over_eye_distance",
    "mouth_offset_screen_x",
    "mouth_corner_height_asymmetry",
]
CLASSES = ["NEUTRAL", "OPEN", "LEFT", "RIGHT"]
# Member B's final model (EDA_and_train.ipynb, last cell).
RF_PARAMS = dict(n_estimators=50, max_depth=6, min_samples_leaf=10, max_features="sqrt", random_state=42)
CALIB_SECONDS = [1, 2, 3, 5, 10]
# Online update: after calibration, move the baseline toward frames the model
# calls NEUTRAL with at least `tau` confidence: b <- (1 - alpha) b + alpha x.
ADAPTIVE = [dict(alpha=0.02, tau=0.7), dict(alpha=0.05, tau=0.7), dict(alpha=0.05, tau=0.9)]


def subject_neutral_means(df: pd.DataFrame) -> pd.DataFrame:
    return df[df.label == "NEUTRAL"].groupby("subject_id")[FEATURES].mean()


def train_like_b(train: pd.DataFrame, use_baseline: bool = True) -> RandomForestClassifier:
    X = train[FEATURES].to_numpy()
    if use_baseline:  # each training subject minus their full NEUTRAL mean
        X = X - subject_neutral_means(train).loc[train.subject_id].to_numpy()
    y = train.label.map({c: i for i, c in enumerate(CLASSES)}).to_numpy()
    return RandomForestClassifier(**RF_PARAMS).fit(X, y)


def score(y_true, y_pred) -> dict:
    return {"accuracy": float(accuracy_score(y_true, y_pred)),
            "macro_f1": float(f1_score(y_true, y_pred, labels=CLASSES, average="macro", zero_division=0))}


def predict_static(model, X: np.ndarray, baseline: np.ndarray | None) -> list[str]:
    Xn = X if baseline is None else X - baseline
    return [CLASSES[i] for i in model.predict(Xn)]


def predict_adaptive(model, X: np.ndarray, baseline: np.ndarray, alpha: float, tau: float) -> list[str]:
    b = baseline.copy()
    out = []
    for x in X:  # frames in recording order
        p = model.predict_proba((x - b)[None, :])[0]
        k = int(np.argmax(p))
        out.append(CLASSES[k])
        if CLASSES[k] == "NEUTRAL" and p[k] >= tau:
            b = (1 - alpha) * b + alpha * x
    return out


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--csv", default="datasets/features.csv")
    ap.add_argument("--out", default="analysis/results/calibration_eval.json")
    args = ap.parse_args(argv)

    df = pd.read_csv(args.csv, parse_dates=["timestamp"]).sort_values(["timestamp", "frame_index"])
    sess = df.groupby("session_id").agg(n=("frame_index", "size"), t0=("timestamp", "min"), t1=("timestamp", "max"))
    fps = float(((sess.n - 1) / (sess.t1 - sess.t0).dt.total_seconds()).median())

    rows = []  # one row per (subject, calibration session, strategy)
    for subject in sorted(df.subject_id.unique()):
        train, test_all = df[df.subject_id != subject], df[df.subject_id == subject]
        model = train_like_b(train)
        raw_model = train_like_b(train, use_baseline=False)
        oracle = test_all.loc[test_all.label == "NEUTRAL", FEATURES].mean().to_numpy()
        for calib_session in sorted(test_all.loc[test_all.label == "NEUTRAL", "session_id"].unique()):
            calib = test_all[test_all.session_id == calib_session][FEATURES].to_numpy()
            test = test_all[test_all.session_id != calib_session]
            X, y = test[FEATURES].to_numpy(), test.label.to_numpy()

            def add(strategy, pred, **extra):
                rows.append({"subject": subject, "calib_session": calib_session, "strategy": strategy,
                             "n_test": int(len(y)), **extra, **score(y, pred)})

            add("no_baseline (raw features)", [CLASSES[i] for i in raw_model.predict(X)])
            add("all NEUTRAL frames (B's evaluation)", predict_static(model, X, oracle))
            for sec in CALIB_SECONDS:
                k = max(1, min(len(calib), round(sec * fps)))
                add(f"mean of first {sec} s", predict_static(model, X, calib[:k].mean(axis=0)), seconds=sec, frames=k)
                add(f"median of first {sec} s", predict_static(model, X, np.median(calib[:k], axis=0)),
                    seconds=sec, frames=k)
            k3 = round(3 * fps)
            for cfg in ADAPTIVE:
                add(f"3 s mean + online update (alpha={cfg['alpha']}, tau={cfg['tau']})",
                    predict_adaptive(model, X, calib[:k3].mean(axis=0), **cfg), seconds=3, frames=k3, **cfg)

    res = pd.DataFrame(rows)
    # Average over calibration sessions within a subject first, so each subject counts once.
    per_subject = res.groupby(["strategy", "subject"], sort=False)[["accuracy", "macro_f1"]].mean()
    summary = (per_subject.groupby("strategy", sort=False)
               .agg(accuracy_mean=("accuracy", "mean"), accuracy_std=("accuracy", "std"),
                    macro_f1_mean=("macro_f1", "mean"), macro_f1_std=("macro_f1", "std"))
               .reset_index())

    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps({
        "created_utc": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "csv": str(args.csv), "dataset_fps": fps, "rf_params": RF_PARAMS,
        "protocol": "leave-one-subject-out; calibrate on first K frames of one NEUTRAL session of the "
                    "held-out subject; score on all their other sessions; mean over calibration sessions "
                    "per subject, then mean/std over subjects (sample std, n=4)",
        "versions": {"python": platform.python_version(), "sklearn": sklearn.__version__,
                     "numpy": np.__version__, "pandas": pd.__version__},
        "summary": summary.to_dict(orient="records"),
        "per_subject": per_subject.reset_index().to_dict(orient="records"),
        "runs": rows,
    }, ensure_ascii=False, indent=1), encoding="utf-8")

    pd.set_option("display.width", 160)
    print(f"dataset fps ~ {fps:.2f}; results -> {out}")
    print((summary.set_index("strategy") * 100).round(1).to_string())
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
