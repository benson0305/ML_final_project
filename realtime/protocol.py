"""WebSocket message format shared by the Python server and the game client.

All timestamps are milliseconds since the Unix epoch as floats. Server times use
the server clock (``now_ms``); client times use the browser clock. The client
estimates ``offset = server_clock - client_clock`` with ping/pong and reports it
in every ack, so the analysis can put both sides on the server clock.
"""

from __future__ import annotations

import json
import math
import time
from dataclasses import dataclass, field

PROTOCOL_VERSION = 1
LABELS = ("NEUTRAL", "OPEN", "LEFT", "RIGHT")

# Anchor a high-resolution monotonic counter to the wall clock once, so that
# timestamps are both comparable across processes and fine-grained on Windows.
_EPOCH_NS = time.time_ns()
_PERF_NS = time.perf_counter_ns()


def now_ms() -> float:
    """Return the current server time in epoch milliseconds."""
    return (_EPOCH_NS + (time.perf_counter_ns() - _PERF_NS)) / 1e6


@dataclass
class Prediction:
    """One classified webcam frame (or one simulated frame).

    ``label`` is None when there is no valid prediction, for example when no
    face was detected. That is different from NEUTRAL and must not be treated
    as a new action.
    """

    label: str | None
    confidence: float | None = None
    probs: dict[str, float] | None = None
    t_capture: float = field(default_factory=now_ms)
    t_features: float | None = None
    t_inference: float | None = None
    # Progress in [0, 1) while collecting the player's NEUTRAL baseline, else None.
    calibration: float | None = None

    def __post_init__(self):
        if self.label is not None and self.label not in LABELS:
            raise ValueError(f"Unknown label {self.label!r}; expected one of {LABELS} or None.")


def _finite_or_none(value):
    if value is None:
        return None
    value = float(value)
    return value if math.isfinite(value) else None


def hello_message(source: str) -> str:
    return json.dumps({"type": "hello", "v": PROTOCOL_VERSION, "source": source,
                       "labels": list(LABELS), "t": now_ms()})


def prediction_message(seq: int, prediction: Prediction, t_sent: float) -> str:
    probs = None
    if prediction.probs is not None:
        probs = {k: _finite_or_none(v) for k, v in prediction.probs.items()}
    return json.dumps({
        "type": "prediction",
        "v": PROTOCOL_VERSION,
        "seq": seq,
        "label": prediction.label,
        "confidence": _finite_or_none(prediction.confidence),
        "probs": probs,
        "calibration": _finite_or_none(prediction.calibration),
        "t": {
            "capture": prediction.t_capture,
            "features": prediction.t_features,
            "inference": prediction.t_inference,
            "sent": t_sent,
        },
    })


def pong_message(t0: float, t_server: float) -> str:
    return json.dumps({"type": "pong", "t0": t0, "ts": t_server})


class ProtocolError(ValueError):
    """A client message that does not follow the protocol."""


def _number(msg: dict, key: str, required: bool = True):
    value = msg.get(key)
    if value is None and not required:
        return None
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value):
        raise ProtocolError(f"'{key}' must be a finite number")
    return float(value)


def parse_client_message(text: str | bytes) -> dict:
    """Validate a message from the game. Returns the decoded dict."""
    try:
        msg = json.loads(text)
    except (TypeError, ValueError) as exc:
        raise ProtocolError(f"invalid JSON: {exc}") from None
    if not isinstance(msg, dict):
        raise ProtocolError("message must be a JSON object")
    kind = msg.get("type")
    if kind == "ping":
        _number(msg, "t0")
    elif kind == "ack":
        if not isinstance(msg.get("seq"), int) or isinstance(msg.get("seq"), bool):
            raise ProtocolError("'seq' must be an integer")
        for key in ("recv", "applied", "frame", "offset", "rtt"):
            _number(msg, key, required=key == "recv")
        action = msg.get("action")
        if action not in (None, "left", "right", "jump"):
            raise ProtocolError("'action' must be left, right, jump or null")
    elif kind in ("hello", "calibrate"):
        pass
    else:
        raise ProtocolError(f"unknown message type {kind!r}")
    return msg
