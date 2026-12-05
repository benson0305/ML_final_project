"""Record one labeled webcam session without running face detection."""

import argparse
import csv
import re
import sys
import time
import uuid
from datetime import datetime, timezone
from pathlib import Path

import cv2


LABELS = ("NEUTRAL", "OPEN", "LEFT", "RIGHT")
FIELDS = ("subject_id", "session_id", "timestamp", "label", "frame_index", "image_path")
DEFAULT_OUTPUT = Path(__file__).resolve().parents[1] / "data" / "raw"


def subject_id(value: str) -> str:
    if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_-]{0,39}", value):
        raise argparse.ArgumentTypeError("Use 1-40 ASCII letters, digits, underscores or hyphens, starting with a letter or digit.")
    return value


def positive_float(value: str) -> float:
    try:
        number = float(value)
    except ValueError as exc:
        raise argparse.ArgumentTypeError("Enter a positive number.") from exc
    if not 0 < number <= 3600:
        raise argparse.ArgumentTypeError("Enter a number greater than 0 and at most 3600.")
    return number


def write_frame(session_dir: Path, frame, index: int) -> str:
    """Encode a raw frame and write it using Python's Unicode-aware file API."""
    relative_path = Path("frames") / f"frame_{index:06d}.jpg"
    ok, encoded = cv2.imencode(".jpg", frame, [cv2.IMWRITE_JPEG_QUALITY, 95])
    if not ok:
        raise OSError("Could not encode camera frame as JPEG.")
    (session_dir / relative_path).write_bytes(encoded.tobytes())
    return relative_path.as_posix()


def collect(args: argparse.Namespace) -> int:
    camera = cv2.VideoCapture(args.camera, cv2.CAP_DSHOW if sys.platform == "win32" else cv2.CAP_ANY)
    if not camera.isOpened():
        camera.release()
        print(f"Cannot open camera {args.camera}. Check permissions or try --camera 1.", file=sys.stderr)
        return 1

    session = None
    metadata_file = None
    count = 0
    started = None
    next_capture = None
    try:
        while True:
            ok, frame = camera.read()
            if not ok:
                print("Could not read a camera frame.", file=sys.stderr)
                return 1
            now = time.monotonic()
            if started is not None and now - started >= args.duration:
                break
            if started is not None and now >= next_capture:
                timestamp = datetime.now(timezone.utc).isoformat(timespec="milliseconds")
                image_path = write_frame(session, frame, count)
                writer.writerow({"subject_id": args.subject, "session_id": session.name,
                                 "timestamp": timestamp, "label": args.label,
                                 "frame_index": count, "image_path": image_path})
                metadata_file.flush()
                count += 1
                # Do not write a burst of duplicate frames if the camera is slow.
                next_capture = now + 1.0 / args.fps

            preview = cv2.flip(frame, 1)
            message = (f"{args.label} | SPACE: start | Q: quit" if started is None else
                       f"{args.label} | Recording {count} | Q: stop")
            cv2.putText(preview, message, (10, 30), cv2.FONT_HERSHEY_SIMPLEX,
                        0.65, (0, 255, 0), 2)
            cv2.imshow("Mouth Warrior - data collection (mirrored)", preview)
            key = cv2.waitKey(1) & 0xFF
            if key in (ord("q"), 27):
                break
            if key == ord(" ") and started is None:
                session_id = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S_%fZ_") + uuid.uuid4().hex[:8]
                session = args.output / args.subject / session_id
                (session / "frames").mkdir(parents=True, exist_ok=False)
                metadata_file = (session / "metadata.csv").open("x", newline="", encoding="utf-8")
                writer = csv.DictWriter(metadata_file, fieldnames=FIELDS)
                writer.writeheader()
                metadata_file.flush()
                started = time.monotonic()
                next_capture = started
                print(f"Recording session: {session}", flush=True)
    finally:
        if metadata_file is not None:
            metadata_file.close()
        camera.release()
        cv2.destroyAllWindows()
    print(f"Saved {count} frames" + (f" in {session}" if session else "; recording was not started"))
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--subject", required=True, type=subject_id, help="Anonymous participant ID")
    parser.add_argument("--label", required=True, type=str.upper, choices=LABELS)
    parser.add_argument("--duration", type=positive_float, default=10.0, help="Recording length in seconds (default: 10)")
    parser.add_argument("--fps", type=positive_float, default=5.0, help="Maximum saved frames per second (default: 5)")
    parser.add_argument("--camera", type=int, default=0, help="OpenCV camera index")
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT, help="Private output directory")
    args = parser.parse_args()
    try:
        return collect(args)
    except OSError as exc:
        print(f"Could not save session: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
