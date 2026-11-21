# Project working agreements

- Work inside this repository and respect the responsibilities of other team members.
- Implement one phase at a time; validate it and update PROGRESS.md before proceeding.
- Never push or merge to main without the user's consent.
- Do not commit raw face images, virtual environments, model binaries, or datasets without the user's explicit consent; the user has authorized `datasets/features.csv`.
- Use the MediaPipe Face Landmarker Tasks API and share the eventual feature pipeline between training and inference.
- Preserve subject, session, timestamp and label metadata; split evaluation data by recording/session or subject, not adjacent frames.
- Explicitly define mirror and left/right conventions before collecting data.
- Communicate with the user in Traditional Chinese; write code and code comments in English.
