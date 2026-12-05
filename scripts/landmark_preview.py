"""Preview webcam frames and MediaPipe face landmarks without saving images."""

import argparse
import sys
import time
from pathlib import Path

import cv2
import mediapipe as mp
from mediapipe.tasks import python
from mediapipe.tasks.python import vision


DEFAULT_MODEL = Path(__file__).resolve().parents[1] / "models" / "face_landmarker.task"


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--camera", type=int, default=0, help="OpenCV camera index")
    parser.add_argument("--model", type=Path, default=DEFAULT_MODEL, help="Face Landmarker model path")
    args = parser.parse_args()

    if not args.model.is_file():
        print(f"Model not found: {args.model}. See README.md for download instructions.", file=sys.stderr)
        return 1

    try:
        model_bytes = args.model.read_bytes()
    except OSError as exc:
        print(f"Cannot read model {args.model}: {exc}", file=sys.stderr)
        return 1

    options = vision.FaceLandmarkerOptions(
        base_options=python.BaseOptions(model_asset_buffer=model_bytes),
        running_mode=vision.RunningMode.VIDEO,
        num_faces=1,
    )
    camera = cv2.VideoCapture(args.camera, cv2.CAP_DSHOW if sys.platform == "win32" else cv2.CAP_ANY)
    if not camera.isOpened():
        camera.release()
        print(f"Cannot open camera {args.camera}. Check permissions or try --camera 1.", file=sys.stderr)
        return 1

    try:
        with vision.FaceLandmarker.create_from_options(options) as landmarker:
            last_timestamp = -1
            while True:
                ok, frame = camera.read()
                if not ok:
                    print("Could not read a camera frame.", file=sys.stderr)
                    return 1
                rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
                image = mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb)
                timestamp = max(time.monotonic_ns() // 1_000_000, last_timestamp + 1)
                last_timestamp = timestamp
                result = landmarker.detect_for_video(image, timestamp)
                height, width = frame.shape[:2]
                for face in result.face_landmarks:
                    for point in face:
                        x, y = int(point.x * width), int(point.y * height)
                        if 0 <= x < width and 0 <= y < height:
                            cv2.circle(frame, (x, y), 1, (0, 255, 0), -1)
                # Mirror the preview only; detection always receives the original frame.
                frame = cv2.flip(frame, 1)
                status = "Face detected" if result.face_landmarks else "No face detected"
                cv2.putText(frame, f"{status} | Q or Esc: quit", (10, 30),
                            cv2.FONT_HERSHEY_SIMPLEX, 0.7, (0, 255, 0), 2)
                cv2.imshow("Mouth Warrior - landmark preview", frame)
                if cv2.waitKey(1) & 0xFF in (ord("q"), 27):
                    break
    finally:
        camera.release()
        cv2.destroyAllWindows()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
