# 臉部嘴型動作辨識模型（遊戲控制指令）

本專案利用人臉 5 項嘴部與五官比例特徵，即時辨識玩家的 4 種動作狀態（`NEUTRAL`、`OPEN`、`LEFT`、`RIGHT`），作為遊戲中的即時互動控制指令。

---

## 1. 檔案說明

* **`final_rf_model.joblib`**：最終選定的 Random Forest 模型打包檔，內含模型本體、特徵輸入順序、輸出類別順序與前處理規格。
* **`Final_Project_Report.pdf`**：完整實驗報告（包含 EDA、雙軌交叉驗證、模型比較與超參數調整）。
* **`EDA_and_train.ipynb`**：完整訓練與評估程式碼。
* **`inference_example.py`**：Python 呼叫範例。

---

## 2. 資料預處理原因與做法

### 為什麼需要做「個人基準線校正（Baseline Normalization）」？
在探索性資料分析（EDA）中，我們發現不同玩家在自然放鬆（`NEUTRAL`）狀態下的臉部比例存在明顯的**個體差異（Individual Bias）**（例如部分受試者天生嘴寬較寬，或臉部基準偏移量不同）。若直接將原始特徵輸入模型，新玩家在執行 `LEFT` 或 `RIGHT` 時的特徵數值容易與其他玩家的 `NEUTRAL` 重疊，導致跨玩家（新玩家）辨識率下降。

### 具體做法（兩階段前處理）
1. **建立個人基準線**：在遊戲正式開始前，先錄製玩家約 **2～3 秒的 `NEUTRAL`（自然放鬆）畫面**，計算該玩家在 5 個原始特徵上的平均值（$\mu_{\text{neutral}}$）。
2. **即時扣除基準線**：遊戲進行中，每一幀畫面萃取出 5 個原始特徵 $X_{\text{raw}}$ 後，皆先減去該玩家的個人平均值，轉換為**相對於自身基準的變化量（Delta）**再輸入模型：
   $$X_{\text{norm}} = X_{\text{raw}} - \mu_{\text{neutral}}$$

---

## 3. 模型選擇與實驗結果

為貼近真實遊戲場景，我們設計了雙軌防資料外洩交叉驗證：
* **軌道 A（新玩家測試，4-Fold LOSO）**：每次留出 1 位完全未見過的受試者作為測試集，評估模型對新玩家的泛化能力。
* **軌道 B（舊玩家測試，3-Fold StratifiedGroupKFold）**：以錄製場次（`session_id`）為單位切分，評估同一位玩家在不同次遊玩時的穩定度。

### 實驗一 & 二：軌道 A（新玩家測試 4-Fold LOSO）
| 實驗設定 / 模型 | Accuracy (%) | Macro F1 (%) | 單幀推論延遲 (ms) |
| :--- | :---: | :---: | :---: |
| **未去基準線（Raw Features）** — Random Forest | 65.79 ± 11.03 | 63.55 | 4.14 ms |
| **去基準線（Normalized）** — k-NN (k=5) | 75.76 ± 12.52 | 74.78 | 1.32 ms |
| **去基準線（Normalized）** — Decision Tree | 68.49 ± 15.06 | 67.17 | 0.13 ms |
| **去基準線（Normalized）** — **Random Forest** | **75.70 ± 6.86** | **73.80** | **4.22 ms** |
| **去基準線（Normalized）** — SVM (RBF) | 70.13 ± 15.35 | 68.11 | 0.39 ms |
| **去基準線（Normalized）** — MLP (32,16) | 72.19 ± 9.60 | 70.36 | 0.42 ms |

### 實驗三：軌道 B（舊玩家測試 3-Fold StratifiedGroupKFold，去基準線）
| 模型 | Accuracy (%) | Macro F1 (%) | 單幀推論延遲 (ms) |
| :--- | :---: | :---: | :---: |
| k-NN (k=5) | 75.69 ± 9.39 | 75.85 | 1.21 ms |
| Decision Tree | 77.87 ± 3.18 | 77.81 | 0.11 ms |
| **Random Forest** | **80.56 ± 5.19** | **80.72** | **3.56 ms** |
| SVM (RBF) | 77.53 ± 7.95 | 77.85 | 0.33 ms |
| MLP (32,16) | 76.63 ± 11.96 | 77.19 | 0.37 ms |

### 模型選擇結論
* **去基準線效果**：在軌道 A 中，扣除個人 `NEUTRAL` 基準線後，各模型的準確率與 Macro F1 普遍大幅提升 **8%～10% 以上**，且標準差明顯縮小（Random Forest 標準差從 11.03% 降至 6.86%）。
* **最終模型拍板**：在軌道 A 中，**Random Forest** 與 **k-NN** 表現最佳，但 Random Forest 的穩定度（標準差 6.86% 遠低於 k-NN 的 12.52%）明顯更優；在軌道 B（舊玩家）中，Random Forest 更以 **80.56%** 的準確率與 **80.72%** 的 Macro F1 全面領先其他 4 種模型，且單幀推論延遲僅約 **3.5～4.2 ms**（遠低於 60 FPS 遊戲每幀 16.6 ms 的預算）。因此最終選定 **Random Forest** 並以最佳超參數（`n_estimators=50, max_depth=6, min_samples_leaf=10, max_features='sqrt'`）匯出模型。

---

## 4. 如何使用模型（遊戲端串接指南）

### 環境需求
```bash
pip install joblib numpy scikit-learn
```

## 5. 備註
`ipynb` 中使用的 `csv` 檔案位置請根據檔案實際位置做調整。
