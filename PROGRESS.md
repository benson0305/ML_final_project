# 開發進度

## 2026-12-06 整合更新

- main 已以 merge commit `97b05d4` 合入 A、B、C、D 的整合內容；使用者確認真人模式可以控制遊戲。
- 合併前重跑 51 項自動測試全部通過（A 6、realtime 35、遊戲連線 10）。
- README 已補上首次設定、兩終端機啟動、?ws、校正與排錯，以及各組後續工作；本次文件修改尚未提交或推送。
- 待完成：遊戲內校正入口、防雜訊實測定案、延遲圖表報告、Notebook 重現路徑與評估設定澄清、多人 Demo 驗證。下方 Phase 紀錄保留當時開發狀態。

## Phase 1：環境、Webcam 與 Face Landmarker

- 已確認 Repository 位於 `ML_final_project`，分支為 `feature/data-collection`，原本只有初始 README。
- 已建立虛擬環境、相依套件清單、官方模型與關鍵點預覽程式。
- 已通過 Python 語法編譯，並檢查模型 SHA-256 為 `64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff`；`.venv`、模型與 `data/` 已由 Git 忽略。
- 套件已安裝；使用者回報 MediaPipe 無法直接開啟模型路徑。改以 Python 讀取模型位元組後，已成功初始化 Face Landmarker 並處理空白測試影格，避免中文路徑造成的問題。
- 使用者已確認真人 Webcam 預覽可看到綠色關鍵點，Phase 1 完成。
- 偵測輸入使用未鏡像影格，顯示時才鏡像。

## Phase 2：資料收集與自動標記

- 已建立單一 subject、單一 label、獨立 session 的收集工具；儲存未鏡像 JPEG 及 metadata CSV。
- 使用者確認資料的 LEFT／RIGHT 依鏡像預覽中嘴部相對臉部中心的方向標記。
- 模擬攝影機測試通過，驗證影格方向、標籤及 metadata；使用者也完成 S01／NEUTRAL 的實際攝影機測試。檢查結果為 47 筆 metadata、47 張影格，路徑均存在，session ID 與時間戳記欄位正常。
- 四位組員與四種標籤共 49 個 session、2,294 張影像；每個受試者及標籤組合至少 3 個 session，影格數與 metadata 筆數一致，影像路徑均存在。Phase 2 的收集與基本檢查完成；完整品質檢查留待 Phase 4。

## Phase 3：共用特徵萃取

- 已建立共用 `mouth_warrior.features`，從未鏡像影格使用 Face Landmarker IMAGE 模式計算 MAR、相對眼距寬高、符合鏡像方向的嘴部偏移及嘴角高度不對稱。
- 自動測試 5 項通過，包含平移、縮放、平面旋轉與方向符號；從 49 個 session 各抽樣 3 張，共 147 張，均成功偵測臉並產生特徵。這不等同完整品質檢查或分類效能驗證。
- Phase 3 的模組與上述驗證完成；未產生訓練 CSV、未評估分類準確率。

## Phase 4：品質檢查與特徵資料集

- 已建立 `python -m mouth_warrior.build_dataset`，以 Phase 3 共用模組逐張處理，輸出特徵 CSV、問題清單及分組統計；每次輸出獨立資料夾，不覆寫原始資料。
- 最終輸出：`data/processed/run_20261121T083355_292349Z/`。2,294 筆輸入中 2,289 筆成功，5 筆因無法偵測臉而列入 issues.csv；5 筆均來自 S04／OPEN 的同一 session，原圖保留。
- 成功筆數：NEUTRAL 611、OPEN 556、LEFT 561、RIGHT 561。五項特徵均為有限數值，影格識別鍵沒有重複；各人各類皆有資料。跨 session 未發現位元組完全相同的影像，不能排除近似影像或其他洩漏。
- 6 項自動測試通過，包含資料集成功及失敗紀錄與避免覆寫。資料依 session／subject 分組的切分與模型評估由組員 B 進行；異常影格與標籤仍需人工檢視。
- Phase 4 匯出與自動品質檢查完成；使用者決定暫不檢視 5 筆未偵測影格，原圖保留且不納入特徵 CSV。尚未進行模型訓練或準確率驗證。

## Phase 5：文件與交付準備

- 已新增 HANDOFF.md，說明組員 B 的特徵順序與分組評估、即時萃取介面、無臉處理、方向約定、重現方式及資料私下交付。
- README 補上資料流與交付文件入口。程式與文件使用 feature/data-collection 分支；使用者已同意將本次特徵 CSV 以 `datasets/features.csv` 分享給組員，原始影像及其他資料維持忽略。
- 6 項自動測試及 pip check 通過；抽取 3 張實際影像重新計算，五項特徵與 CSV 一致。確認原始影像、本機 data 輸出、模型與虛擬環境被 Git 忽略；另將授權的特徵 CSV 複製至 datasets。
- 組員 B、C、D 的模型訓練、通訊、遊戲與端到端整合仍待各組員進行。
