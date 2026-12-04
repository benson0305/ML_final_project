"""Prediction sources. Each runs in its own thread and calls ``emit`` per frame.

- ScriptedSource: fixed label pattern; deterministic, for demos and latency runs.
- StdinSource: type j / l / r + Enter in the terminal; no camera needed.
- ReplaySource: stream rows of a features CSV, optionally through a model.
- WebcamSource: camera -> member A's extractor -> member B's model.
"""

from __future__ import annotations

import csv
import sys
import threading
import time
from pathlib import Path
from typing import Callable

from .predictor import FEATURE_NAMES
from .protocol import LABELS, Prediction, now_ms

Emit = Callable[[Prediction], None]

DEFAULT_PATTERN = "NEUTRAL*30,OPEN*8,NEUTRAL*30,LEFT*8,NEUTRAL*30,RIGHT*8"


def parse_pattern(pattern: str) -> list[str | None]:
    """Expand 'NEUTRAL*30,OPEN*8,NONE*5' into one label per frame (NONE = no face)."""
    frames: list[str | None] = []
    for part in pattern.split(","):
        part = part.strip()
        if not part:
            continue
        name, _, count = part.partition("*")
        name = name.strip().upper()
        label = None if name == "NONE" else name
        if label is not None and label not in LABELS:
            raise ValueError(f"Unknown label {name!r} in pattern; use {', '.join(LABELS)} or NONE.")
        n = int(count) if count else 1
        if n < 1:
            raise ValueError(f"Repeat count must be positive in {part!r}.")
        frames.extend([label] * n)
    if not frames:
        raise ValueError("Pattern is empty.")
    return frames


class _Pacer:
    """Keep a steady frame rate without drifting; returns False once stopped."""

    def __init__(self, fps: float, stop: threading.Event):
        if fps <= 0:
            raise ValueError("fps must be positive")
        self.period = 1.0 / fps
        self.stop = stop
        self.next = time.perf_counter()

    def wait(self) -> bool:
        self.next += self.period
        while not self.stop.is_set():
            remaining = self.next - time.perf_counter()
            if remaining <= 0:
                break
            # time.sleep is high resolution on Windows (3.11+); Event.wait is not.
            time.sleep(min(remaining, 0.05))
        if time.perf_counter() - self.next > self.period:
            self.next = time.perf_counter()  # fell far behind: do not burst
        return not self.stop.is_set()


class ScriptedSource:
    name = "scripted"

    def __init__(self, pattern: str = DEFAULT_PATTERN, fps: float = 30.0, loop: bool = True):
        self.frames = parse_pattern(pattern)
        self.fps = fps
        self.loop = loop

    def run(self, emit: Emit, stop: threading.Event) -> None:
        pacer = _Pacer(self.fps, stop)
        while not stop.is_set():
            for label in self.frames:
                emit(Prediction(label, confidence=None if label is None else 1.0))
                if not pacer.wait():
                    return
            if not self.loop:
                return


class StdinSource:
    """NEUTRAL at a fixed rate; a typed command holds a label for a few frames."""

    name = "stdin"
    KEYS = {"j": "OPEN", "o": "OPEN", "l": "LEFT", "r": "RIGHT", "n": None}

    def __init__(self, fps: float = 30.0, hold_frames: int = 8, stream=None):
        self.fps = fps
        self.hold_frames = hold_frames
        self.stream = stream if stream is not None else sys.stdin
        self._pending: list[str | None] = []
        self._lock = threading.Lock()

    def _read_commands(self, stop: threading.Event) -> None:
        for line in self.stream:
            for ch in line.strip().lower():
                if ch in self.KEYS:
                    with self._lock:
                        self._pending.extend([self.KEYS[ch]] * self.hold_frames)
            if stop.is_set():
                return

    def run(self, emit: Emit, stop: threading.Event) -> None:
        print("stdin source: type j (jump), l (left), r (right), n (no face) and press Enter.",
              file=sys.stderr)
        threading.Thread(target=self._read_commands, args=(stop,), daemon=True).start()
        pacer = _Pacer(self.fps, stop)
        while not stop.is_set():
            with self._lock:
                label = self._pending.pop(0) if self._pending else "NEUTRAL"
            emit(Prediction(label, confidence=None if label is None else 1.0))
            if not pacer.wait():
                return


class ReplaySource:
    """Stream a features CSV (member A's format) in file order.

    Without a predictor the CSV's ground-truth label is sent, which exercises
    the communication path only. With a predictor the model classifies each
    row, giving realistic mistakes without a webcam.
    """

    name = "replay"

    def __init__(self, csv_path: str | Path, fps: float = 30.0, predictor=None, loop: bool = True):
        with Path(csv_path).open(newline="", encoding="utf-8") as f:
            self.rows = list(csv.DictReader(f))
        if not self.rows:
            raise ValueError(f"{csv_path} has no rows.")
        missing = [n for n in (*FEATURE_NAMES, "label") if n not in self.rows[0]]
        if missing:
            raise ValueError(f"{csv_path} is missing columns {missing}.")
        self.fps = fps
        self.predictor = predictor
        self.loop = loop

    def run(self, emit: Emit, stop: threading.Event) -> None:
        pacer = _Pacer(self.fps, stop)
        while not stop.is_set():
            for row in self.rows:
                t_capture = now_ms()
                if self.predictor is None:
                    emit(Prediction(row["label"], 1.0, None, t_capture))
                else:
                    features = {n: float(row[n]) for n in FEATURE_NAMES}
                    t_features = now_ms()
                    label, confidence, probs = self.predictor.predict(features)
                    emit(Prediction(label, confidence, probs, t_capture, t_features, now_ms()))
                if not pacer.wait():
                    return
            if not self.loop:
                return


def open_camera(index: int):
    import cv2

    backend = cv2.CAP_DSHOW if sys.platform == "win32" else cv2.CAP_ANY
    cap = cv2.VideoCapture(index, backend)
    if not cap.isOpened():
        cap.release()
        raise RuntimeError(f"Cannot open camera {index}. Check permissions or try --camera 1.")
    # Keep at most one buffered frame so we always process the newest one.
    cap.set(cv2.CAP_PROP_BUFFERSIZE, 1)
    return cap


def open_extractor(landmarker_path: str | Path):
    try:
        from mouth_warrior.features import MouthFeatureExtractor
    except ImportError as exc:
        raise RuntimeError(
            "Webcam mode needs member A's mouth_warrior package (branch "
            "feature/data-collection) and its requirements.") from exc
    return MouthFeatureExtractor(landmarker_path)


class WebcamSource:
    """Read frames as fast as the camera delivers them and classify each one.

    ``t_capture`` is when OpenCV returned the frame. Time spent inside the
    camera and driver before that is invisible to software; measure it
    separately (see realtime/README.md).
    """

    name = "webcam"

    def __init__(self, predictor, camera: int = 0, landmarker_path: str | Path = "models/face_landmarker.task",
                 capture_factory=open_camera, extractor_factory=open_extractor):
        self.predictor = predictor
        self.camera = camera
        self.landmarker_path = landmarker_path
        self.capture_factory = capture_factory
        self.extractor_factory = extractor_factory

    def run(self, emit: Emit, stop: threading.Event) -> None:
        cap = self.capture_factory(self.camera)
        try:
            extractor = self.extractor_factory(self.landmarker_path)
            try:
                while not stop.is_set():
                    ok, frame = cap.read()
                    t_capture = now_ms()
                    if not ok:
                        raise RuntimeError("Could not read a camera frame.")
                    features = extractor.extract(frame)
                    t_features = now_ms()
                    if features is None:  # no face: no valid prediction
                        emit(Prediction(None, None, None, t_capture, t_features))
                        continue
                    label, confidence, probs = self.predictor.predict(features)
                    emit(Prediction(label, confidence, probs, t_capture, t_features, now_ms()))
            finally:
                extractor.close()
        finally:
            cap.release()
