"""WebSocket server: broadcast mouth predictions to the game and log latency.

Run from the repository root, for example:

    python -m realtime.server --source scripted
    python -m realtime.server --source stdin
    python -m realtime.server --source replay --csv datasets/features.csv
    python -m realtime.server --source replay --csv datasets/features.csv --model final_rf_model.joblib
    python -m realtime.server --source webcam --model final_rf_model.joblib

Then open the game with ?ws, e.g. http://localhost:5173/?ws
"""

from __future__ import annotations

import argparse
import asyncio
import hashlib
import json
import platform
import re
import sys
import threading
from datetime import datetime, timezone
from pathlib import Path

import websockets
from websockets.asyncio.server import broadcast, serve

from .protocol import (PROTOCOL_VERSION, Prediction, ProtocolError, hello_message, now_ms,
                       parse_client_message, pong_message, prediction_message)

DEFAULT_PORT = 8765
# Browsers send an Origin header; only accept pages served from this machine by
# default so other websites cannot read the predictions. None = non-browser clients.
LOCAL_ORIGINS = (None, re.compile(r"^https?://(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$"))


class JsonlLog:
    """Append one JSON object per line. Called only from the event loop thread."""

    def __init__(self, path: Path | None):
        self.path = path
        self._file = None
        if path is not None:
            path.parent.mkdir(parents=True, exist_ok=True)
            self._file = path.open("a", encoding="utf-8")

    def write(self, record: dict) -> None:
        if self._file is not None:
            self._file.write(json.dumps(record, ensure_ascii=False) + "\n")
            self._file.flush()

    def close(self) -> None:
        if self._file is not None:
            self._file.close()
            self._file = None


class Hub:
    """Track connected game clients, broadcast predictions, record acks."""

    def __init__(self, source_name: str, log: JsonlLog, on_calibrate=None):
        self.source_name = source_name
        self.log = log
        self.on_calibrate = on_calibrate
        self.clients: set = set()
        self.seq = 0
        self.acks = 0

    def publish(self, prediction: Prediction) -> None:
        seq = self.seq
        self.seq += 1
        t_sent = now_ms()
        broadcast(self.clients, prediction_message(seq, prediction, t_sent))
        self.log.write({
            "ev": "prediction", "seq": seq, "label": prediction.label,
            "confidence": prediction.confidence, "calibration": prediction.calibration,
            "clients": len(self.clients),
            "t": {"capture": prediction.t_capture, "features": prediction.t_features,
                  "inference": prediction.t_inference, "sent": t_sent},
        })

    async def handler(self, ws) -> None:
        self.clients.add(ws)
        headers = ws.request.headers if ws.request else {}
        self.log.write({"ev": "connect", "t": now_ms(), "remote": str(ws.remote_address),
                        "origin": headers.get("Origin"), "user_agent": headers.get("User-Agent")})
        try:
            await ws.send(hello_message(self.source_name))
            async for raw in ws:
                t_recv = now_ms()
                try:
                    msg = parse_client_message(raw)
                except ProtocolError as exc:
                    self.log.write({"ev": "bad_message", "t": t_recv, "error": str(exc)})
                    continue
                if msg["type"] == "ping":
                    await ws.send(pong_message(msg["t0"], now_ms()))
                elif msg["type"] == "ack":
                    self.acks += 1
                    self.log.write({"ev": "ack", "server_recv": t_recv, **msg})
                elif msg["type"] == "calibrate":
                    self.log.write({"ev": "calibrate", "t": t_recv})
                    if self.on_calibrate is not None:
                        self.on_calibrate()
                else:
                    self.log.write({"ev": "client_hello", "t": t_recv, **msg})
        except websockets.ConnectionClosed:
            pass
        finally:
            self.clients.discard(ws)
            self.log.write({"ev": "disconnect", "t": now_ms(), "remote": str(ws.remote_address)})


async def run(source, host: str = "127.0.0.1", port: int = DEFAULT_PORT, log_path: Path | None = None,
              duration: float | None = None, origins=LOCAL_ORIGINS, meta: dict | None = None,
              ready: asyncio.Future | None = None) -> Hub:
    """Serve until the source ends, ``duration`` passes, or the task is cancelled."""
    loop = asyncio.get_running_loop()
    log = JsonlLog(log_path)
    hub = Hub(source.name, log, getattr(source, "request_calibration", None))
    stop = threading.Event()
    source_done = loop.create_future()

    def to_loop(callback, *args) -> None:
        try:
            loop.call_soon_threadsafe(callback, *args)
        except RuntimeError:  # loop already closed during shutdown
            pass

    def emit(prediction: Prediction) -> None:
        if not stop.is_set():
            to_loop(hub.publish, prediction)

    def finish(exc: BaseException | None) -> None:
        if not source_done.done():
            source_done.set_result(None) if exc is None else source_done.set_exception(exc)

    def run_source() -> None:
        try:
            source.run(emit, stop)
        except BaseException as exc:  # report errors from the worker thread
            to_loop(finish, exc)
        else:
            to_loop(finish, None)

    try:
        # compression=None: messages are ~300 bytes; deflate only adds CPU time.
        async with serve(hub.handler, host, port, compression=None, origins=origins) as server:
            bound = server.sockets[0].getsockname()
            log.write({"ev": "meta", "t": now_ms(), "protocol": PROTOCOL_VERSION, "source": source.name,
                       "host": host, "port": bound[1], "python": sys.version.split()[0],
                       "platform": platform.platform(), "websockets": websockets.__version__,
                       **(meta or {})})
            print(f"Mouth Warrior link: ws://{host}:{bound[1]}  (source: {source.name})", file=sys.stderr)
            if ready is not None:
                ready.set_result(bound[1])
            threading.Thread(target=run_source, name="prediction-source", daemon=True).start()
            try:
                await asyncio.wait_for(asyncio.shield(source_done), timeout=duration)
            except asyncio.TimeoutError:
                pass
    finally:
        stop.set()
        log.close()
    return hub


def load_model(path: str):
    from .predictor import Classifier

    model = Classifier.load(path)
    digest = hashlib.sha256(Path(path).read_bytes()).hexdigest()
    info = {"path": str(path), "sha256": digest, "labels": model.labels,
            "features": list(model.feature_names), "needs_baseline": model.needs_baseline}
    return model, info


def build_source(args):
    from . import sources

    predictor, info = (load_model(args.model) if args.model else (None, None))
    if args.source == "scripted":
        source = sources.ScriptedSource(args.pattern, args.fps)
    elif args.source == "stdin":
        source = sources.StdinSource(args.fps, args.hold)
    elif args.source == "replay":
        source = sources.ReplaySource(args.csv, args.fps, predictor, calib_frames=args.calib_frames)
    elif predictor is None:
        raise SystemExit("--source webcam needs --model (member B's trained model file).")
    else:
        source = sources.WebcamSource(predictor, args.camera, args.landmarker, args.calib_seconds)
    return source, info


def main(argv=None) -> int:
    from .sources import DEFAULT_PATTERN

    parser = argparse.ArgumentParser(description="Mouth Warrior WebSocket server.")
    parser.add_argument("--source", choices=["scripted", "stdin", "replay", "webcam"], default="scripted")
    parser.add_argument("--host", default="127.0.0.1", help="use 0.0.0.0 to accept other machines")
    parser.add_argument("--port", type=int, default=DEFAULT_PORT)
    parser.add_argument("--fps", type=float, default=30.0, help="frame rate of scripted/stdin/replay sources")
    parser.add_argument("--pattern", default=DEFAULT_PATTERN, help="scripted labels, e.g. NEUTRAL*30,OPEN*8,NONE*5")
    parser.add_argument("--hold", type=int, default=8, help="stdin: frames each command is held")
    parser.add_argument("--csv", default="datasets/features.csv", help="replay: features CSV")
    parser.add_argument("--model", help="member B's model bundle, e.g. final_rf_model.joblib")
    parser.add_argument("--calib-seconds", type=float, default=3.0,
                        help="webcam: seconds of relaxed NEUTRAL face used as the player's baseline")
    parser.add_argument("--calib-frames", type=int, default=15,
                        help="replay: first N NEUTRAL rows per subject used as the baseline")
    parser.add_argument("--camera", type=int, default=0)
    parser.add_argument("--landmarker", default="models/face_landmarker.task")
    parser.add_argument("--log-dir", default=str(Path(__file__).resolve().parent / "runs"),
                        help="where to write the JSONL log (default realtime/runs); '' disables")
    parser.add_argument("--tag", default="", help="free text saved in the log, e.g. 'laptop wifi N=3'")
    parser.add_argument("--duration", type=float, help="stop after this many seconds")
    parser.add_argument("--allow-origin", action="append", default=[],
                        help="extra browser origin allowed to connect, e.g. http://192.168.0.5:5173")
    args = parser.parse_args(argv)

    source, model_info = build_source(args)
    log_path = None
    if args.log_dir:
        stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
        log_path = Path(args.log_dir) / f"{stamp}_{source.name}.jsonl"
        print(f"Logging to {log_path}", file=sys.stderr)
    meta = {"args": vars(args), "model": model_info}
    try:
        asyncio.run(run(source, args.host, args.port, log_path, args.duration,
                        LOCAL_ORIGINS + tuple(args.allow_origin), meta))
    except KeyboardInterrupt:
        pass
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
