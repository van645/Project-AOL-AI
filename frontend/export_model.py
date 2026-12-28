"""Ubah ../model.joblib menjadi public/model.json. Jalankan dari folder web."""
import json, shutil
from pathlib import Path
import joblib, numpy as np, xgboost as xgb

W = Path(__file__).parent
B = W.parent / "backend"   # folder hasil training
p = joblib.load(B / "model.joblib")
m = p["model"]
b = m.get_booster()[: m.best_iteration + 1]
j = json.loads(b.save_raw("json"))["learner"]["gradient_booster"]["model"]
keys = ["left_children", "right_children", "split_indices", "split_conditions", "default_left", "sum_hessian"]
trees = [[t[k] for k in keys] for t in j["trees"]]
# nilai dasar tiap kelas = margin asli - jumlah daun untuk vektor nol
nol = np.zeros((1, len(p["fitur_masukan"])), dtype="float32")
base = b.predict(xgb.DMatrix(nol, feature_names=p["fitur_masukan"]), output_margin=True)[0].astype(float)
for (L, R, F, C, D, H), k in zip(trees, j["tree_info"]):
    n = 0
    while L[n] != -1:
        n = L[n] if 0 < C[n] else R[n]
    base[k] -= C[n]
json.dump(dict(features=p["fitur_masukan"], logCols=p["kolom_log"], classes=p["nama_kelas"],
               base=base.tolist(), treeClass=j["tree_info"], trees=trees),
          open(W / "public" / "model.json", "w"))
shutil.copy(B / "demo_samples.csv", W / "public" / "demo_samples.csv")
print("Selesai: public/model.json dan public/demo_samples.csv")
