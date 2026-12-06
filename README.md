# 嘴巴勇士 Mouth Warrior

使用 Webcam 辨識嘴型，控制瀏覽器跑酷遊戲。`main` 已整合資料與特徵萃取、Random Forest 分類模型、WebSocket 通訊及 JavaScript／Three.js 遊戲；2026-12-06 已由使用者確認 Windows 真人模式可控制遊戲。

## 快速開始：玩遊戲

需要 Windows、64 位元 Python 3.14、Node.js，以及 Chrome 或 Edge。以下指令在 Repository 根目錄執行，不是外層的 `final project` 資料夾。已安裝且測試成功的電腦可直接跳到「每次啟動」。

### 首次設定

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt -r realtime\requirements.txt
New-Item -ItemType Directory -Force models
Invoke-WebRequest -Uri 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task' -OutFile 'models/face_landmarker.task'
```

`final_rf_model.joblib` 是已隨 Repository 提供的嘴型分類模型；`models/face_landmarker.task` 則是另外下載的臉部關鍵點模型，兩者用途不同。不要同時開啟其他使用攝影機的預覽程式。

### 每次啟動：保留兩個終端機運作

終端機 1（Repository 根目錄）：

```powershell
.\.venv\Scripts\python.exe -m realtime.server --source webcam --model final_rf_model.joblib
```

攝影機啟動後立即保持自然嘴型約 3 秒，等待個人基準線校正完成。伺服器顯示 `ws://127.0.0.1:8765` 後持續執行是正常現象，不是卡住。

終端機 2（從 Repository 根目錄開始）：

```powershell
cd game
node server.mjs
```

開啟 **http://localhost:5173/?ws**，確認左下角顯示「嘴型連線 ● 已連線」，再選擇遊戲模式開始。網址必須保留 `?ws`；沒有此參數時只啟用一般遊戲，不會連上嘴型辨識端。

| 嘴型 | 動作 |
| --- | --- |
| NEUTRAL：自然嘴型 | 不觸發動作 |
| OPEN：張嘴 | 跳躍 |
| LEFT：嘴部偏向鏡像畫面左方 | 向左換道 |
| RIGHT：嘴部偏向鏡像畫面右方 | 向右換道 |

目前預設連續 3 幀同一嘴型才觸發一次；持續維持同一嘴型不會不斷觸發。重複同一動作時先回到自然嘴型。沒有臉時不產生有效預測。

換人玩時需要重新校正。目前可停止並重啟 Python 伺服器，再保持自然嘴型約 3 秒；只重新整理遊戲頁面不會重新校正。遊戲內校正按鈕尚待加入。結束遊玩時，在兩個終端機各按 `Ctrl+C`。

### 排查問題與無攝影機測試

- 沒有左下角狀態：檢查網址是否含 `?ws`。
- 顯示未連線：確認 Python 伺服器仍在執行，沒有錯誤訊息。
- 攝影機無法開啟：關閉其他攝影機程式、檢查 Windows 權限，或在 Python 指令最後加 `--camera 1`。
- 預測不準：先確認光線、嘴型方向及自然嘴型校正；換人或位置大幅改變時重新校正。
- 只測試通訊：把 Python 指令改成 `.\.venv\Scripts\python.exe -m realtime.server --source scripted`；這是自動播放模擬標籤，不會讀攝影機。
- 不用攝影機測模型：執行 `.\.venv\Scripts\python.exe -m realtime.server --source replay --csv datasets\features.csv --model final_rf_model.joblib`。這是重播既有資料，不是新的泛化評估。

詳細玩法見 [遊戲指南](game/README.md)，通訊與延遲紀錄見 [即時通訊說明](realtime/README.md)，資料與特徵定義見 [交接文件](HANDOFF.md)。

## 整合狀態與剩餘工作

目前已完成核心真人操作鏈路；合併前重跑 A 的 6 項、Python 即時模組 35 項、遊戲連線模組 10 項測試，全部通過。這不代表完整遊戲、所有使用者或各種環境都已驗證。

| 待辦 | 建議負責人 | 完成方式 |
| --- | --- | --- |
| 校正操作入口 | C 與 D | 開始／換人時可重新校正，顯示進度並避免校正中觸發動作 |
| 防雜訊參數定案 | C 與 D | 實測連續幀數對誤觸發及延遲的影響；現有方案若足夠，可保留並記錄理由 |
| 延遲報告與圖表 | D | 分析 realtime/runs 紀錄；區分傳輸、推論、過濾及畫面等待，另說明攝影機延遲限制 |
| 訓練重現 | B | 修正 Notebook 的個人資料路徑，從專案 datasets/features.csv 可重新執行，補齊訓練相依套件 |
| 評估設定說明 | B 與 D | 區分使用全部測試 NEUTRAL 與獨立短時間校正的結果；校正片段與測試計分資料應分開 |
| 最終 Demo 與交付 | 全組 | 多位玩家實測、無臉／斷線／換人測試、簡報與報告、確認 Three.js 實作符合課程要求 |

左下角的「傳輸 ms」不是從做出嘴型到畫面動作的完整延遲。原始 5 張無臉影格已依使用者決定排除，保留紀錄，不是目前必須補錄的項目。

## 開發與資料流程

```text
Webcam -> 影像與 metadata -> 共用特徵萃取 -> 特徵 CSV -> 組員 B 模型
Webcam -> 共用特徵萃取 -> 組員 B 模型 -> 組員 D 通訊 -> 組員 C 遊戲與後處理
```

下方保留資料收集、特徵定義與模型實驗的開發說明；只想玩遊戲請使用上方快速開始。

## Phase 1：環境與攝影機測試（Windows PowerShell）

在 Repository 根目錄執行。使用 64 位元 Python 3.14；選擇 VS Code 的 `.venv\Scripts\python.exe` 作為 Python interpreter。

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
New-Item -ItemType Directory -Force models
Invoke-WebRequest -Uri 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task' -OutFile 'models/face_landmarker.task'
.\.venv\Scripts\python.exe scripts\landmark_preview.py
```

畫面出現臉部綠色關鍵點即表示辨識正常；按 `Q` 或 `Esc` 離開。若預設攝影機無法開啟，可以試 `--camera 1`；若沒有畫面，檢查 Windows 攝影機隱私權設定及其他佔用攝影機的程式。

程式使用 OpenCV 讀取 BGR 影格，轉成 RGB 後交給 MediaPipe Face Landmarker 的 VIDEO 模式，並以遞增的毫秒時間戳記處理連續畫面。預覽畫面左右鏡像，但偵測使用原始未鏡像影格；不執行分類，也不儲存影像。

模型由 Python 先讀成位元組，再交給 MediaPipe，避免部分 Windows 環境下 MediaPipe 無法直接開啟包含中文的檔案路徑。

模型下載自 [Google Face Landmarker 官方模型](https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task)，不納入 Git。參考 [MediaPipe Face Landmarker 文件](https://ai.google.dev/edge/mediapipe/solutions/vision/face_landmarker/python)。

## Phase 2：收集影像

本批資料的方向約定已確認：看著**鏡像預覽畫面**，嘴部相對臉部中心移到畫面左側標為 `LEFT`，移到右側標為 `RIGHT`。`NEUTRAL` 是自然嘴型，`OPEN` 是張嘴。盡量保持頭部位置固定，避免用轉頭取代嘴部動作。畫面只是鏡像顯示，儲存的原始影格沒有鏡像；後續特徵萃取與即時推論必須沿用同一個方向約定。

在 Repository 根目錄執行，例如先用匿名代號 S01 測試：

```powershell
.\.venv\Scripts\python.exe scripts\collect_data.py --subject S01 --label NEUTRAL --duration 10 --fps 5
```

視窗開啟後先準備好嘴型，按空白鍵開始；時間到自動結束，或按 `Q`／`Esc` 提前停止。每次執行只收集一個標籤，分別將 `--label` 改成 `OPEN`、`LEFT`、`RIGHT`；每位組員使用不同匿名 `--subject`，例如 S01 至 S04。`--duration` 是秒數，`--fps` 是每秒儲存影格的上限，實際張數會受到攝影機速度影響；可用 `--camera 1` 指定其他攝影機。每次收集請準備好嘴型後才開始，避免過渡動作被自動標為目標類別。

每次按空白鍵開始都建立新的 session，資料放在 `data/raw/<subject_id>/<session_id>/`。`frames/` 是未鏡像的 JPEG；`metadata.csv` 每列記錄 `subject_id`、唯一 `session_id`、UTC `timestamp`、`label`、`frame_index` 與相對於 session 的 `image_path`。提前停止的資料也會保留，請檢查並刪除不適合使用的 session。預覽不做臉部偵測或品質過濾，請確保臉部在畫面內。

請為每個人及每種嘴型分多次獨立錄製，並適度變換時間、環境或距離；不要把同一 session 的影格分散到訓練與測試集。評估未見過的人時應依 subject 分組；評估已見過的人時至少依 session 分組，同時檢查各組標籤分布。不同 session 仍可能高度相似，分組本身不保證消除所有洩漏。

可執行不需攝影機的模擬測試：` .\.venv\Scripts\python.exe -m unittest discover -s tests -v`。

## Phase 3：共用特徵萃取

`mouth_warrior/features.py` 提供 `MouthFeatureExtractor`：模型初始化一次，對每個**未鏡像、uint8 BGR** 影格呼叫 `extract(frame)`；離線資料與即時推論都必須使用這個介面，並以相同方式處理無法偵測的影格。這裡使用 MediaPipe 的 IMAGE 模式逐張獨立偵測，即使在即時推論中也不會依賴前一幀的追蹤狀態。輸出為依 `FEATURE_NAMES` 排序的字典，找不到臉時回傳 `None`；影格格式不正確或幾何退化時會拋出 `ValueError`。模型路徑可含中文，模組會先用 Python 讀取模型位元組。

從 Repository 根目錄執行 Python，以下範例使用攝影機的單張影格；實際串接時必須在迴圈中重用 extractor：

```python
from mouth_warrior.features import MouthFeatureExtractor

with MouthFeatureExtractor("models/face_landmarker.task") as extractor:
    features = extractor.extract(frame)  # frame is an unmirrored OpenCV BGR image
    if features is not None:
        print(features)
```

特徵先將 MediaPipe 的標準化座標乘上影格寬高，回到像素座標；以兩眼外角連線建立水平軸、兩眼距離作尺度，並以鼻尖作位置參考。這能抵消平移、等比例縮放與畫面平面內的旋轉，減少頭部傾斜的影響；無法完全消除轉頭、透視、遮擋或個人差異。

| 欄位 | 定義 |
| --- | --- |
| `mouth_aspect_ratio` | 上下內唇距離除以左右嘴角距離（MAR） |
| `mouth_width_over_eye_distance` | 左右嘴角距離除以兩眼外角距離 |
| `mouth_height_over_eye_distance` | 上下內唇距離除以兩眼外角距離 |
| `mouth_offset_screen_x` | 嘴角中點相對鼻尖的水平位移，除以眼距；負值是鏡像畫面左方，正值是右方 |
| `mouth_corner_height_asymmetry` | 鏡像畫面左嘴角高度座標減右嘴角高度座標，再除以嘴寬；向下為正 |

這些是幾何正規化後的無單位特徵；萃取器本身未使用資料集統計量。目前 B 的分類模型會再扣除玩家的 NEUTRAL 基準線，由即時模組負責校正。若另用 StandardScaler 等訓練轉換，只能用訓練集擬合，並與模型一起保存供推論使用。

執行測試：`.\.venv\Scripts\python.exe -m unittest discover -s tests -v`。

## Phase 4：資料品質檢查與特徵 CSV

在 Repository 根目錄執行：

```powershell
.\.venv\Scripts\python.exe -m mouth_warrior.build_dataset
```

程式讀取 `data/raw/<subject_id>/<session_id>/metadata.csv` 的每一列，使用 Phase 3 相同的 `MouthFeatureExtractor` 處理原始影像；不覆寫原始資料。每次執行都在 `data/processed/run_<UTC 時間>/` 建立新的輸出：

- `features.csv`：成功擷取的特徵，包含原有六個 metadata 欄位與 Phase 3 的五個特徵。`image_path` 相對於 `data/raw/`，方便追溯，不是模型輸入特徵。
- `issues.csv`：讀取失敗、無臉、metadata 不符、未被參照的影像等問題及來源。遇到無法處理的影格會記錄並略過，原圖不會被刪除。
- `summary.json`：每個人、每種嘴型的影格和 session 數、各類別的特徵統計、問題數、跨 session 位元組完全相同影像的 SHA-256 檢查，以及模型雜湊與 MediaPipe 版本。

檢查到問題時，程式仍會輸出報告並以代碼 2 結束；查看 `issues.csv` 後決定是否重新收集。它不會自動判斷標籤是否正確，也不能保證品質、近似影像或所有資料洩漏問題都已排除。使用者已同意將本次 [features.csv](datasets/features.csv) 放入 Repository 供組員使用；原始影像及其他報告仍留在本機，不應上傳。

交給組員 B 時，請使用 `FEATURE_NAMES` 指定的五個特徵欄位作為輸入，`label` 作為目標；`subject_id`、`session_id`、`timestamp`、`frame_index` 與 `image_path` 僅用於分組與追溯。不要把同一個 session 的影格分到訓練與測試集；若要評估未見過的玩家，應按 `subject_id` 分組。切分方式、資料比例、交叉驗證與模型評估由組員 B 決定。任何依資料估計的標準化參數都必須只使用訓練集擬合。

## 交付與整合

請閱讀 [HANDOFF.md](HANDOFF.md) 取得 A 階段的資料與特徵介面；目前完整即時流程以 [realtime/README.md](realtime/README.md) 為準，main 已完成核心整合。

原始影像與本機輸出放在 `data/`，不提交 Git；使用 `--output` 改位置時需自行確保不被 Git 追蹤。除經使用者明確同意的 `datasets/features.csv` 外，不要提交其他資料。完整進度請見 [PROGRESS.md](PROGRESS.md)。

---

## 臉部嘴型動作辨識模型（遊戲控制指令）

本專案利用人臉 5 項嘴部與五官比例特徵，即時辨識玩家的 4 種動作狀態（`NEUTRAL`、`OPEN`、`LEFT`、`RIGHT`），作為遊戲中的即時互動控制指令。

---

### 1. 檔案說明

* **`final_rf_model.joblib`**：最終選定的 Random Forest 模型打包檔，內含模型本體、特徵輸入順序、輸出類別順序與前處理規格。
* **`Final_Project_Report.pdf`**：完整實驗報告（包含 EDA、雙軌交叉驗證、模型比較與超參數調整）。
* **`EDA_and_train.ipynb`**：完整訓練與評估程式碼。
* **`inference_example.py`**：Python 呼叫範例。

---

### 2. 資料預處理原因與做法

#### 為什麼需要做「個人基準線校正（Baseline Normalization）」？
在探索性資料分析（EDA）中，我們發現不同玩家在自然放鬆（`NEUTRAL`）狀態下的臉部比例存在明顯的**個體差異（Individual Bias）**（例如部分受試者天生嘴寬較寬，或臉部基準偏移量不同）。若直接將原始特徵輸入模型，新玩家在執行 `LEFT` 或 `RIGHT` 時的特徵數值容易與其他玩家的 `NEUTRAL` 重疊，導致跨玩家（新玩家）辨識率下降。

#### 具體做法（兩階段前處理）
1. **建立個人基準線**：在遊戲正式開始前，先錄製玩家約 **2～3 秒的 `NEUTRAL`（自然放鬆）畫面**，計算該玩家在 5 個原始特徵上的平均值（$\mu_{\text{neutral}}$）。
2. **即時扣除基準線**：遊戲進行中，每一幀畫面萃取出 5 個原始特徵 $X_{\text{raw}}$ 後，皆先減去該玩家的個人平均值，轉換為**相對於自身基準的變化量（Delta）**再輸入模型：
   $$X_{\text{norm}} = X_{\text{raw}} - \mu_{\text{neutral}}$$

---

### 3. 模型選擇與實驗結果

以下保留 B 原始實驗結果。注意：Notebook 的個人基準使用測試資料自身的全部 NEUTRAL，不能視為獨立校正後的無洩漏部署評估。D 的短時間校正比較見 [校正評估結果](analysis/results/calibration_eval.json)；不同校正設定的數字不應混用，模型推論時間也不是完整遊戲延遲。

實驗採用兩種分組交叉驗證：
* **軌道 A（新玩家測試，4-Fold LOSO）**：每次留出 1 位完全未見過的受試者作為測試集，評估模型對新玩家的泛化能力。
* **軌道 B（舊玩家測試，3-Fold StratifiedGroupKFold）**：以錄製場次（`session_id`）為單位切分，評估同一位玩家在不同次遊玩時的穩定度。

#### 實驗一 & 二：軌道 A（新玩家測試 4-Fold LOSO）
| 實驗設定 / 模型 | Accuracy (%) | Macro F1 (%) | 單幀推論延遲 (ms) |
| :--- | :---: | :---: | :---: |
| **未去基準線（Raw Features）** — Random Forest | 65.79 ± 11.03 | 63.55 | 4.14 ms |
| **去基準線（Normalized）** — k-NN (k=5) | 75.76 ± 12.52 | 74.78 | 1.32 ms |
| **去基準線（Normalized）** — Decision Tree | 68.49 ± 15.06 | 67.17 | 0.13 ms |
| **去基準線（Normalized）** — **Random Forest** | **75.70 ± 6.86** | **73.80** | **4.22 ms** |
| **去基準線（Normalized）** — SVM (RBF) | 70.13 ± 15.35 | 68.11 | 0.39 ms |
| **去基準線（Normalized）** — MLP (32,16) | 72.19 ± 9.60 | 70.36 | 0.42 ms |

#### 實驗三：軌道 B（舊玩家測試 3-Fold StratifiedGroupKFold，去基準線）
| 模型 | Accuracy (%) | Macro F1 (%) | 單幀推論延遲 (ms) |
| :--- | :---: | :---: | :---: |
| k-NN (k=5) | 75.69 ± 9.39 | 75.85 | 1.21 ms |
| Decision Tree | 77.87 ± 3.18 | 77.81 | 0.11 ms |
| **Random Forest** | **80.56 ± 5.19** | **80.72** | **3.56 ms** |
| SVM (RBF) | 77.53 ± 7.95 | 77.85 | 0.33 ms |
| MLP (32,16) | 76.63 ± 11.96 | 77.19 | 0.37 ms |

#### 模型選擇結論
* **去基準線效果**：在軌道 A 中，扣除個人 `NEUTRAL` 基準線後，各模型的準確率與 Macro F1 普遍大幅提升 **8%～10% 以上**，且標準差明顯縮小（Random Forest 標準差從 11.03% 降至 6.86%）。
* **最終模型拍板**：在軌道 A 中，**Random Forest** 與 **k-NN** 表現最佳，但 Random Forest 的穩定度（標準差 6.86% 遠低於 k-NN 的 12.52%）明顯更優；在軌道 B（舊玩家）中，Random Forest 更以 **80.56%** 的準確率與 **80.72%** 的 Macro F1 全面領先其他 4 種模型，且單幀推論延遲僅約 **3.5～4.2 ms**（遠低於 60 FPS 遊戲每幀 16.6 ms 的預算）。因此最終選定 **Random Forest** 並以最佳超參數（`n_estimators=50, max_depth=6, min_samples_leaf=10, max_features='sqrt'`）匯出模型。

---

### 4. 如何使用模型（遊戲端串接指南）

#### 環境需求
```bash
.\.venv\Scripts\python.exe -m pip install -r requirements.txt -r realtime\requirements.txt
```

### 5. 備註
`ipynb` 中使用的 `csv` 檔案位置請根據檔案實際位置做調整。
