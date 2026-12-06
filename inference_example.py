import joblib
import numpy as np

# 1. 遊戲啟動時載入模型打包檔
bundle = joblib.load('final_rf_model.joblib')
model = bundle['model']
feature_order = bundle['raw_feature_order']  # 確認特徵順序
classes = bundle['classes']                  # 順序為 ['NEUTRAL', 'OPEN', 'LEFT', 'RIGHT']

# 2. [階段一：校正] 玩家開始前錄製約 2~3 秒 NEUTRAL 狀態，計算每個特徵的平均值
# 假設 neutral_frames 為 shape=(N, 5) 的 numpy array
neutral_baseline = np.mean(neutral_frames, axis=0)  # shape=(5,)

# 3. [階段二：即時推論] 遊戲中每一幀取得 5 個原始特徵 current_raw_features (shape=(5,))
normalized_features = (current_raw_features - neutral_baseline).reshape(1, -1)

# 預測動作類別（model.predict 回傳 0~3 的索引，再透過 classes 轉為對應動作字串）
pred_idx = model.predict(normalized_features)[0]
predicted_action = classes[pred_idx]

# （選用）取得各類別預測機率，可用於設定觸發門檻值（例如機率 > 0.6 才觸發動作）
probs = dict(zip(classes, model.predict_proba(normalized_features)[0]))
print(f"偵測動作: {predicted_action} | 信心度分布: {probs}")