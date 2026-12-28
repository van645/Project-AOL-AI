"""Membuat demo_samples.csv dari data uji (seed 42)."""
import pandas as pd
from sklearn.model_selection import train_test_split
from train_model import FOLDER, NAMA_KELAS, muat_dan_periksa

X, y = muat_dan_periksa()
# Pembagian yang sama persis dengan training seed 42
_, X_sisa, _, y_sisa = train_test_split(X, y, test_size=0.30, stratify=y, random_state=42)
_, X_uji, _, y_uji = train_test_split(X_sisa, y_sisa, test_size=0.50, stratify=y_sisa, random_state=42)

contoh = y_uji.groupby(y_uji).sample(5, random_state=1)   # 5 sampel per kelas
demo = X_uji.loc[contoh.index].copy()
demo["label_asli"] = [NAMA_KELAS[i] for i in contoh]
demo.to_csv(FOLDER / "demo_samples.csv", index=False)
print(f"demo_samples.csv dibuat: {len(demo)} sampel")
