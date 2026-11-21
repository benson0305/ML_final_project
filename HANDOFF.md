# 組員 A 交付與整合說明

本文件涵蓋資料收集與共用特徵萃取。分類模型、遊戲、訊號後處理與 WebSocket 由各組員分別設計與驗證。

## 本次資料

- 本次特徵 CSV 已經使用者同意放入 Repository 的 [datasets/features.csv](datasets/features.csv)。完整輸出在收集者的電腦：`data/processed/run_20261121T083355_292349Z/`，此資料夾由 `.gitignore` 排除。
- `features.csv` 有 2,289 筆有效特徵；`issues.csv` 記錄 5 筆無法偵測臉的影格，皆來自 S04／OPEN 同一 session。`summary.json` 有各組數量、特徵統計、模型雜湊和 MediaPipe 版本。
- 以四人資料收集時確認的方向為準：看鏡像預覽，嘴部相對臉部中心偏畫面左方是 `LEFT`，右方是 `RIGHT`。原始影像及萃取器輸入均未鏡像。
- 使用者決定暫不檢視這 5 筆，原圖保留且不納入特徵 CSV。資料標籤及品質尚未全面人工審核；也尚未以這份資料訓練或評估分類模型。

影像、特徵及 metadata 均可能與參與者相關；本次僅 `datasets/features.csv` 經使用者同意加入 Git。請保護資料，並依小組約定管理與刪除；原始影像和其他報告應透過小組同意的私人方式分享。原始影像不是訓練特徵 CSV 所必需，但可供有權限的組員追溯或檢查問題影格。

## 給組員 B：模型訓練

`features.csv` 為 UTF-8、含表頭，每列代表一張成功處理的影格。請依下列**固定順序**選取模型輸入：

1. `mouth_aspect_ratio`
2. `mouth_width_over_eye_distance`
3. `mouth_height_over_eye_distance`
4. `mouth_offset_screen_x`
5. `mouth_corner_height_asymmetry`

`label` 為目標類別（`NEUTRAL`、`OPEN`、`LEFT`、`RIGHT`）。`subject_id`、`session_id` 用於分組，`timestamp`、`frame_index`、`image_path` 用於追溯，這些欄位不可直接當模型輸入。`image_path` 相對於收集者的 `data/raw/`，單獨取得 CSV 時可能無法開啟原圖；時間戳記含 UTC 時區。

以預先規劃的分組方式切分資料：未見過玩家的泛化評估使用 `subject_id`，同玩家但不同錄製的評估至少使用 `session_id`；同一 session 的影格不可同時進入訓練與測試集。資料只有四位參與者，跨受試者評估需小心解讀。各組標籤與樣本量要在切分後檢查。模型選擇、調參、交叉驗證及評估由 B 負責，測試資料應保留至最終評估；如使用 StandardScaler 等依資料估計的轉換，應在每個訓練 fold 中擬合，並與最終模型一起保存。

`mouth_height_over_eye_distance` 與 MAR、嘴寬在數學上相關，不代表五項特徵互相獨立；是否保留、特徵是否足夠及效能取決於 B 的分組評估。請與即時推論端共用特徵名稱、順序、標準化與標籤對照。

## 給即時推論整合者及組員 C、D

在 Repository 根目錄載入，模型初始化一次並在整個影格迴圈重用。`frame` 必須是 OpenCV 讀到的原始**未鏡像** `uint8` BGR 影像：

```python
from mouth_warrior.features import FEATURE_NAMES, MouthFeatureExtractor

with MouthFeatureExtractor("models/face_landmarker.task") as extractor:
    # Call this block for each unmirrored webcam frame.
    features = extractor.extract(frame)
    if features is not None:
        model_input = [[features[name] for name in FEATURE_NAMES]]
        # Pass model_input to the trained model and its fitted preprocessing.
```

`extract` 回傳依 `FEATURE_NAMES` 順序的字典；找不到臉時回傳 `None`，輸入格式不正確或幾何退化時會拋出 `ValueError`。`None` 表示**沒有有效預測**，不應直接視為 `NEUTRAL`；整合者應避免將無效影格送入模型或當成新動作。斷訊、無臉期間遊戲如何處理與恢復，請由 C、D 協議後實作，目前沒有定義 WebSocket 訊息格式或具體遊戲行為。

這份特徵使用 MediaPipe IMAGE 模式逐張獨立處理；請用相同版本與未鏡像輸入。串接完整推論後，C 負責評估平滑及觸發邏輯，D 負責通訊與端到端延遲。尚未驗證這套流程的即時 FPS 或端到端延遲。

## 版本與重現

在 Windows 64 位元 Python 3.14 環境依 [README.md](README.md) 建立 `.venv`、安裝 `requirements.txt` 並下載官方 Face Landmarker 模型。這批資料使用 MediaPipe `1.2.3`，模型 SHA-256 為 `64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff`；檢查模型：

```powershell
Get-FileHash models\face_landmarker.task -Algorithm SHA256
.\.venv\Scripts\python.exe -m unittest discover -s tests -v
```

若擁有完整授權的原始資料，可執行 `.\.venv\Scripts\python.exe -m mouth_warrior.build_dataset` 產生新的輸出；每次路徑與摘要產生時間不同，檢查 `issues.csv` 才能確認是否有略過影格。模型檔、影像及 `data/` 下的完整輸出不在 Git 中，需要另行取得；程式使用的相依套件主要版本列於 `requirements.txt`，它不是所有間接套件的完整鎖定檔。
