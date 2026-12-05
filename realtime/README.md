# 即時通訊（組員 D）

Python 辨識端透過 WebSocket 把每一幀的嘴型預測送給遊戲，遊戲把每一幀的接收時間回報給 Python，用來量測端到端延遲。

```text
Webcam ─► 特徵萃取（A）─► 模型推論（B）─► realtime.server ══WebSocket══► game/mouth-link.js ─► 過濾（C）─► mouthWarrior.action()
                                              ▲                                   │
                                              └──────── ack（各階段時間戳）◄──────┘
```

## 執行

在 Repository 根目錄（Windows PowerShell）：

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r realtime\requirements.txt
.\.venv\Scripts\python.exe -m realtime.server --source scripted
```

另開一個終端機啟動遊戲，然後用瀏覽器開啟 http://localhost:5173/?ws ：

```powershell
cd game
node server.mjs
```

左下角出現「嘴型連線 ● 已連線」就表示接上了。沒有加 `?ws` 時遊戲完全不會連線，用鍵盤照常玩。

| 網址參數 | 作用 |
|---|---|
| `?ws` | 連到 `ws://127.0.0.1:8765` |
| `?ws=ws://IP:PORT` | 連到其他位置（伺服器要加 `--host 0.0.0.0 --allow-origin http://遊戲網址`） |
| `?wsN=3` | 同一個嘴型要連續幾幀才觸發（預設 3） |
| `?wsHud=0` | 隱藏左下角的連線狀態 |

### 預測來源 `--source`

| 來源 | 用途 | 需要 |
|---|---|---|
| `scripted`（預設） | 依 `--pattern` 固定播放，例如 `NEUTRAL*30,OPEN*8,NONE*5`（`NONE` = 沒偵測到臉）。可重現，適合測延遲 | 只要 `websockets` |
| `stdin` | 在終端機輸入 `j`（跳）、`l`（左）、`r`（右）、`n`（沒臉）再按 Enter | 只要 `websockets` |
| `replay` | 依序播放 `--csv`（A 的 `datasets/features.csv`）。加 `--model` 時改用 B 的模型預測，不用 Webcam 也能看到模型的誤判 | `--model` 時需要 scikit-learn |
| `webcam` | 實際流程：攝影機 → A 的特徵萃取 → 校正 → B 的模型 | A 的 `mouth_warrior` 套件與 requirements、`models/face_landmarker.task`、`--model` |

例如用 B 的模型重播 A 的資料（不需要攝影機）：

```powershell
.\.venv\Scripts\python.exe -m realtime.server --source replay --csv datasets\features.csv --model final_rf_model.joblib
```

其他參數：`--fps`、`--duration 秒數`、`--tag 備註`（會寫進紀錄檔）、`--log-dir`、`--calib-seconds`（webcam 校正秒數，預設 3）、`--calib-frames`（replay 每人用前幾幀 NEUTRAL 當基準，預設 15）；完整說明請執行 `python -m realtime.server --help`。

### 校正（B 的模型需要）

B 的模型輸入是「目前特徵 − 這位玩家放鬆時的平均特徵」。所以 `webcam` 一開始會先收集約 3 秒有偵測到臉的影格當基準，這段時間請玩家放鬆、保持自然表情。校正期間的 `prediction` 沒有 `label`，只有 `calibration` 進度；遊戲左下角會顯示「校正中」。換人玩時呼叫 `window.mouthLink.calibrate()` 重新校正。`replay` 則用每位受試者前 15 幀 NEUTRAL（資料以約 5 fps 錄製，約 3 秒）當基準。

## 訊息格式（v1）

時間一律是 epoch 毫秒（浮點數）。伺服器用自己的時鐘，瀏覽器用 `performance.timeOrigin + performance.now()`。

**伺服器 → 遊戲**

```jsonc
{"type": "hello", "v": 1, "source": "webcam", "labels": ["NEUTRAL", "OPEN", "LEFT", "RIGHT"], "t": 1764858000000.0}
{"type": "prediction", "v": 1, "seq": 42, "label": "OPEN", "confidence": 0.93,
 "probs": {"NEUTRAL": 0.02, "OPEN": 0.93, "LEFT": 0.03, "RIGHT": 0.02}, "calibration": null,
 "t": {"capture": 1764858000000.0, "features": 1764858000012.3, "inference": 1764858000013.1, "sent": 1764858000013.4}}
{"type": "pong", "t0": 1764858000100.0, "ts": 1764858000100.4}
```

- 每一幀都會送一則 `prediction`，**不在 Python 端過濾**；防雜訊由遊戲端（C）負責。
- `label: null` 表示這一幀沒有有效預測（例如沒偵測到臉），**不等於 NEUTRAL**（依 A 的 HANDOFF 約定）。
- `calibration`：校正中為 0～1 的進度（此時 `label` 是 `null`），校正完成後是 `null`。
- `features`、`inference`、`probs` 依來源可能是 `null`。

**遊戲 → 伺服器**

```jsonc
{"type": "ping", "t0": 1764858000100.0}
{"type": "calibrate"}
{"type": "ack", "seq": 42, "label": "OPEN", "recv": 1764858000014.0, "applied": 1764858000014.1, "frame": 1764858000029.8,
 "action": "jump", "accepted": true, "first_seq": 40, "offset": -0.02, "rtt": 0.3, "min_frames": 3}
```

- `offset`（伺服器時鐘 − 瀏覽器時鐘）由 ping/pong 估計，取最近 16 次中來回時間最短的一次。
- `applied`：呼叫 `mouthWarrior.action()` 之後；`frame`：下一個 `requestAnimationFrame`，也就是第一個包含這個動作的畫面已經送出繪製（不含 GPU 與螢幕掃描的時間）。
- `first_seq`：觸發這個動作的那串連續幀的第一幀，用來算過濾器等待了多久。

## 給組員 C：過濾器

`mouth-link.js` 內建的 `createStableLabelFilter` 只是最簡單的防抖動：同一個嘴型連續 `minFrames` 幀才觸發一次，要換成別的嘴型（或回到 NEUTRAL）才能再觸發；`null`（沒臉）會中斷連續計數，但不算回到 NEUTRAL。要換成自己的演算法：

```js
window.mouthLink.setFilter({
  minFrames: 3,                    // 寫進 ack，方便延遲分析
  push(prediction) {               // 每一幀呼叫一次
    return null;                   // 或 {action: 'jump' | 'left' | 'right', firstSeq: <這串的第一幀 seq>}
  },
});
```

嘴型對應：`OPEN` → `jump`、`LEFT` → `left`、`RIGHT` → `right`。`LEFT`／`RIGHT` 依 A 的約定是「鏡像畫面中嘴巴偏左／右」，也就是玩家自己的左右。

## 給組員 B：模型檔

`--model` 直接讀 B 的 `final_rf_model.joblib`（dict：`model`、`raw_feature_order`、`classes`），依 `raw_feature_order` 排列特徵、減去校正得到的基準，再用 `classes` 把 0～3 轉回標籤。也接受一般的 scikit-learn 模型（`classes_` 是標籤字串，不做基準校正）。

模型檔用白名單載入：只允許 scikit-learn 的類別與 numpy／joblib 必要的型別，其他物件（例如會執行指令的 pickle）會被拒絕。換模型時請維持 scikit-learn 版本一致（目前 1.9.1）。

已驗證：用 A 的 2,289 筆資料、以 B 筆記本的方式（每人全部 NEUTRAL 平均當基準）計算，`realtime.predictor` 和直接呼叫 `model.predict` 的結果 2,289 筆完全相同。

## 延遲紀錄

每次執行會在 `realtime/runs/`（不進 Git）寫一個 `<UTC 時間>_<來源>.jsonl`，一行一個事件：`meta`（參數、版本）、`connect`、`prediction`（伺服器端各階段時間）、`ack`（瀏覽器端時間）、`disconnect`。用 `seq` 把 `prediction` 和 `ack` 對起來，再用 `offset` 把瀏覽器時間換到伺服器時鐘，就能算出每一段：

| 階段 | 計算 |
|---|---|
| 特徵萃取 | `features − capture` |
| 模型推論 | `inference − features` |
| 排程與送出 | `sent − inference` |
| 網路與瀏覽器接收 | `recv + offset − sent` |
| 過濾等待 | 觸發幀的 `capture` − `first_seq` 那幀的 `capture` |
| 遊戲套用 | `applied − recv` |
| 等待畫面 | `frame − applied` |

`capture` 是 OpenCV 交出影格的時間；在那之前攝影機曝光、傳輸、驅動緩衝的延遲軟體量不到，需要用外部方法（例如手機慢動作同時拍臉和螢幕）另外量。

## 測試

```powershell
.\.venv\Scripts\python.exe -m unittest discover -s realtime\tests -t .
cd game; node --test tests/
```
