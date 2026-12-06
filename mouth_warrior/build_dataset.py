"""Build a traceable feature dataset and quality report from recorded sessions."""

import argparse
import csv
import hashlib
import importlib.metadata
import json
import math
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path

import cv2
import numpy as np

from mouth_warrior.features import FEATURE_NAMES, MouthFeatureExtractor


ROOT = Path(__file__).resolve().parents[1]
METADATA_FIELDS = ("subject_id", "session_id", "timestamp", "label", "frame_index", "image_path")
LABELS = {"NEUTRAL", "OPEN", "LEFT", "RIGHT"}
DATA_FIELDS = (*METADATA_FIELDS, *FEATURE_NAMES)
ISSUE_FIELDS = ("metadata_path", "row_number", "image_path", "reason")


def file_hash(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def build_dataset(raw_root: Path, output: Path, model: Path, extractor_factory=MouthFeatureExtractor) -> dict:
    raw_root = raw_root.resolve()
    if not raw_root.is_dir():
        raise ValueError(f"Raw data directory does not exist: {raw_root}")
    metadata_files = sorted(raw_root.glob("*/*/metadata.csv"))
    if not metadata_files:
        raise ValueError(f"No session metadata found in {raw_root}")
    model_sha256 = file_hash(model)
    output.mkdir(parents=True, exist_ok=False)
    issues = []
    rows_seen = 0
    success = 0
    group_counts = Counter()
    input_counts = Counter()
    group_sessions = defaultdict(set)
    feature_values = defaultdict(lambda: defaultdict(list))
    seen_images = set()
    seen_session_ids = set()
    seen_hashes = {}
    duplicate_hash_sessions = defaultdict(set)
    referenced_images = set()

    def issue(meta, row_number, image_path, reason):
        issues.append(dict(metadata_path=meta, row_number=row_number, image_path=image_path, reason=reason))

    with (output / "features.csv").open("x", encoding="utf-8", newline="") as feature_file:
        writer = csv.DictWriter(feature_file, fieldnames=DATA_FIELDS)
        writer.writeheader()
        with extractor_factory(model) as extractor:
            for metadata in metadata_files:
                metadata_name = metadata.relative_to(raw_root).as_posix()
                subject, session = metadata.parent.parent.name, metadata.parent.name
                if session in seen_session_ids:
                    issue(metadata_name, "", "", "duplicate_session_id")
                    continue
                seen_session_ids.add(session)
                try:
                    with metadata.open(encoding="utf-8-sig", newline="") as source:
                        reader = csv.DictReader(source)
                        if not reader.fieldnames or any(field not in reader.fieldnames for field in METADATA_FIELDS):
                            issue(metadata_name, "", "", "invalid_metadata_header")
                            continue
                        records = list(reader)
                except (OSError, UnicodeError, csv.Error) as exc:
                    issue(metadata_name, "", "", f"metadata_read_error: {exc}")
                    continue
                if not records:
                    issue(metadata_name, "", "", "empty_metadata")
                session_labels = {row.get("label") for row in records}
                session_invalid = len(session_labels) != 1
                seen_indices = set()
                for row_number, row in enumerate(records, start=2):
                    rows_seen += 1
                    relative_image = row.get("image_path") or ""
                    raw_image = f"{subject}/{session}/{relative_image}"
                    label = row.get("label") or ""
                    input_counts[(subject, label)] += 1
                    group_sessions[(subject, label)].add(session)
                    try:
                        timestamp = datetime.fromisoformat(row.get("timestamp") or "")
                        if timestamp.utcoffset() is None:
                            raise ValueError("timestamp must include a timezone")
                        frame_index = int(row.get("frame_index") or "")
                        if frame_index < 0:
                            raise ValueError("negative frame index")
                        if frame_index in seen_indices:
                            raise ValueError("duplicate frame index in session")
                        seen_indices.add(frame_index)
                        if row.get("subject_id") != subject or row.get("session_id") != session:
                            raise ValueError("subject or session does not match directory")
                        if label not in LABELS or session_invalid:
                            raise ValueError("invalid or inconsistent session label")
                        if not relative_image:
                            raise ValueError("empty image path")
                        image_path = (metadata.parent / relative_image).resolve()
                        if not image_path.is_relative_to((metadata.parent / "frames").resolve()):
                            raise ValueError("image path must be inside the session frames directory")
                        if image_path in seen_images:
                            raise ValueError("duplicate image path in metadata")
                        seen_images.add(image_path)
                        referenced_images.add(image_path)
                        image_bytes = image_path.read_bytes()
                        image = cv2.imdecode(np.frombuffer(image_bytes, dtype=np.uint8), cv2.IMREAD_COLOR)
                        if image is None:
                            raise ValueError("image decode failed")
                        digest = hashlib.sha256(image_bytes).hexdigest()
                        if digest in seen_hashes and seen_hashes[digest] != session:
                            duplicate_hash_sessions[digest].update((seen_hashes[digest], session))
                        else:
                            seen_hashes.setdefault(digest, session)
                        features = extractor.extract(image)
                        if features is None:
                            raise ValueError("no face detected")
                        if tuple(features) != FEATURE_NAMES or not all(math.isfinite(v) for v in features.values()):
                            raise ValueError("invalid feature output")
                        writer.writerow({**{field: row[field] for field in METADATA_FIELDS},
                                         "image_path": Path(subject, session, relative_image).as_posix(), **features})
                        success += 1
                        group_counts[(subject, label)] += 1
                        for name, value in features.items():
                            feature_values[label][name].append(value)
                    except (ValueError, OSError, cv2.error) as exc:
                        issue(metadata_name, row_number, raw_image, str(exc))

    for image in sorted(raw_root.glob("*/*/frames/*")):
        if image.is_file() and image.resolve() not in referenced_images:
            issue("", "", image.relative_to(raw_root).as_posix(), "unreferenced_image")
    for session_dir in sorted(raw_root.glob("*/*")):
        if session_dir.is_dir() and not (session_dir / "metadata.csv").is_file():
            issue(session_dir.relative_to(raw_root).as_posix(), "", "", "missing_metadata")
    with (output / "issues.csv").open("x", encoding="utf-8", newline="") as issue_file:
        issue_writer = csv.DictWriter(issue_file, fieldnames=ISSUE_FIELDS)
        issue_writer.writeheader()
        issue_writer.writerows(issues)
    groups = [{"subject_id": subject, "label": label, "input_rows": count,
               "feature_rows": group_counts[(subject, label)], "session_count": len(group_sessions[(subject, label)])}
              for (subject, label), count in sorted(input_counts.items())]
    feature_stats = {label: {name: {"mean": float(np.mean(values)), "std": float(np.std(values)),
                                     "min": float(np.min(values)), "max": float(np.max(values))}
                             for name, values in by_feature.items()}
                     for label, by_feature in sorted(feature_values.items())}
    summary = {"created_utc": datetime.now(timezone.utc).isoformat(),
               "model_sha256": model_sha256, "feature_names": list(FEATURE_NAMES),
               "mediapipe_version": importlib.metadata.version("mediapipe"),
               "metadata_files": len(metadata_files), "input_rows": rows_seen,
               "feature_rows": success, "issues": len(issues),
               "issue_counts": dict(sorted(Counter(item["reason"] for item in issues).items())),
               "exact_image_hashes_shared_across_sessions": len(duplicate_hash_sessions),
               "shared_hash_sessions": {key: sorted(value) for key, value in sorted(duplicate_hash_sessions.items())},
               "groups": groups, "feature_stats_by_label": feature_stats}
    (output / "summary.json").write_text(json.dumps(summary, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return summary


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--raw", type=Path, default=ROOT / "data" / "raw")
    parser.add_argument("--model", type=Path, default=ROOT / "models" / "face_landmarker.task")
    parser.add_argument("--output", type=Path, help="New output directory; must not already exist")
    args = parser.parse_args()
    output = args.output or ROOT / "data" / "processed" / datetime.now(timezone.utc).strftime("run_%Y%m%dT%H%M%S_%fZ")
    try:
        summary = build_dataset(args.raw, output, args.model)
    except (OSError, ValueError, RuntimeError) as exc:
        parser.exit(1, f"Dataset generation failed: {exc}\n")
    print(f"Output: {output}\nInput rows: {summary['input_rows']}\nFeature rows: {summary['feature_rows']}\nIssues: {summary['issues']}\nExact image hashes shared across sessions: {summary['exact_image_hashes_shared_across_sessions']}")
    return 0 if summary["issues"] == 0 else 2


if __name__ == "__main__":
    raise SystemExit(main())
