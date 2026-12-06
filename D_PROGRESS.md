# 組員 D 進度說明（合併前暫用）

本文件說明組員 D（系統通訊、效能測試與統籌）目前完成的部分，合進 `main` 時整理進根目錄 README 後即可刪除。

---

## 1. 分支內容

`feature/websocket-latency`（從 `main` 開出）已經合入：

* **`feature/data-collection`**：組員 A 的資料收集、特徵萃取與 `datasets/features.csv`。
* **`mouth-action-recognition`**：組員 B 的 Random Forest 模型 `final_rf_model.joblib`。

因此之後只要把這個分支合進 `main`，A、B、D 的內容就會一起進去。根目錄 README 目前是 A、B 兩份直接接在一起，完整版之後由 D 改寫。

---

## 2. 已完成

* **`realtime/`（Python WebSocket 伺服器）**：每一幀把嘴型預測（標籤、信心值、時間戳）以 JSON 送給遊戲，並記錄遊戲回傳的時間，供延遲分析使用。
  * 預測來源有四種：`scripted`（固定順序播放）、`stdin`（終端機輸入）、`replay`（重播 A 的 CSV，可接 B 的模型）、`webcam`（攝影機 → A 的特徵萃取 → B 的模型）。
  * 直接讀取 B 的模型檔，並依 B 的要求做**個人基準線校正**：開始時先收集約 3 秒放鬆表情的平均值，之後每一幀先減去它再預測。
  * 模型檔以白名單方式載入，不會執行檔案中夾帶的程式碼。
* **`game/mouth-link.js`（遊戲端）**：網址加上 `?ws` 才會啟用。收到預測後呼叫 C 預留的 `window.mouthWarrior.action()`，斷線會自動重連，左下角顯示連線與校正狀態。
* **`game/index.html`**：只新增一行，用來載入 `mouth-link.js`。
* **校正策略評估（`analysis/calibration_eval.py`）**：用 B 的最終超參數做留一人交叉驗證（模擬新玩家），比較不同校正方式。
  * 校正 1 秒、3 秒、10 秒的準確率分別為 70.0%、70.3%、70.3%，延長沒有幫助；改用中位數沒有比平均好；遊戲中持續更新基準只多不到 1 個百分點。因此維持 3 秒平均，不需要修改。
  * 用全部 NEUTRAL 當基準（B 的評估方式）為 75.6%，但這會用到測試片段本身的 NEUTRAL，偏樂觀。差距主要來自 S01（3 秒校正 45.4%、全部 NEUTRAL 63.5%），其他三人兩者相差不到 3 個百分點。
  * 結果存在 `analysis/results/calibration_eval.json`。
* 詳細用法與訊息格式請見 [`realtime/README.md`](realtime/README.md)。

---

## 3. 執行方式（Windows PowerShell，於 Repository 根目錄）

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt -r realtime\requirements.txt
# 依 README 的 Phase 1 下載 models\face_landmarker.task
.\.venv\Scripts\python.exe -m realtime.server --source webcam --model final_rf_model.joblib
```

另開一個終端機執行 `cd game; node server.mjs`，再用瀏覽器開啟 http://localhost:5173/?ws 。前 3 秒保持放鬆表情完成校正，之後即可用嘴型操作。

沒有攝影機時，可以改用 B 的模型重播 A 的資料：

```powershell
.\.venv\Scripts\python.exe -m realtime.server --source replay --csv datasets\features.csv --model final_rf_model.joblib
```

---

## 4. 驗證結果

| 項目 | 結果 |
| :--- | :--- |
| 自動測試 | `realtime` 35 項、遊戲端 10 項、A 的 6 項，全部通過 |
| 與 B 的前處理是否一致 | 以 A 的 2,289 筆資料比對，預測結果與 B 筆記本的算法 2,289 筆完全相同 |
| 實際遊戲 | 以無頭 Chrome 開啟遊戲，重播資料經 B 的模型送入遊戲，角色可正常換道、跳躍，沒有錯誤訊息 |
| 單幀模型推論時間 | 約 0.8 ms（在學校伺服器上測得，不代表玩家電腦） |

---

## 5. 尚未完成／需要其他組員

* **延遲測試報告、圖表與優化策略**：紀錄格式已經完成（`realtime/runs/*.jsonl`），筆電實測後分析各段延遲、過濾要連續幾幀等優化，並繪製圖表。
* **完整 README**：合進 `main` 後由 D 撰寫（架構圖、安裝步驟、重現指令）。
* **給組員 C**：
  * **防雜訊過濾**：目前內建的只是讓流程能動的暫時版本（同一個嘴型連續 3 幀才觸發一次），請用 `window.mouthLink.setFilter()` 換成正式的演算法。D 會用實測紀錄提供「連續幾幀」對延遲與誤觸發的影響，作為選參數的依據。
  * **校正入口**：換人玩時需要重新校正，請在遊戲畫面加入口（例如開始遊戲前）並呼叫 `window.mouthLink.calibrate()`；左下角的狀態列只是暫時顯示，可以改成遊戲內的樣式。
