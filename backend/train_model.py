# pyright: reportOperatorIssue=false, reportAssignmentType=false, reportOptionalSubscript=false, reportAttributeAccessIssue=false, reportArgumentType=false, reportCallIssue=false
"""DroidGuard-ID: pra-pemrosesan dan training (CICMalDroid 2020).

Hanya memproses vektor fitur (CSV); tidak menjalankan sampel malware.
"""
import os
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from imblearn.over_sampling import SMOTE
from sklearn.metrics import (ConfusionMatrixDisplay, accuracy_score,
                             classification_report, f1_score,
                             precision_score, recall_score)
from sklearn.ensemble import ExtraTreesClassifier, RandomForestClassifier
from sklearn.model_selection import StratifiedKFold, train_test_split
from sklearn.utils.class_weight import compute_sample_weight
from xgboost import XGBClassifier

FOLDER = Path(__file__).parent
CSV = FOLDER / "feature_vectors_syscallsbinders_frequency_5_Cat.csv"
NAMA_KELAS = ["Adware", "Banking", "SMS", "Riskware", "Benign"]   # label 1..5
# 5 kali training dengan pembagian data berbeda
SEEDS = [int(s) for s in os.getenv("SEEDS", "42,7,21,99,123").split(",")]


def muat_dan_periksa():
    df = pd.read_csv(CSV)
    print("=== PEMERIKSAAN DATA ===")
    print(f"Ukuran awal            : {df.shape[0]} baris, {df.shape[1]} kolom")

    # Skema
    if "Class" not in df.columns:
        raise ValueError("Kolom 'Class' tidak ditemukan")
    bukan_angka = df.select_dtypes(exclude="number").columns.tolist()
    if bukan_angka:
        raise ValueError(f"Kolom bukan angka: {bukan_angka[:10]}")

    # Nilai hilang, nilai tidak valid, dan label
    X = df.drop(columns="Class")
    hilang = df.isna().any(axis=1)
    tidak_valid = (np.isinf(X) | (X < 0)).any(axis=1)
    label_salah = ~df["Class"].isin([1, 2, 3, 4, 5])
    print(f"Baris nilai hilang     : {hilang.sum()}")
    print(f"Baris nilai tidak valid: {tidak_valid.sum()} (negatif/tak hingga)")
    print(f"Baris label tidak valid: {label_salah.sum()}")
    df = df[~(hilang | tidak_valid | label_salah)]

    # Duplikat berdasarkan fitur; fitur sama tetapi label beda dibuang semua
    fitur = [c for c in df.columns if c != "Class"]
    konflik = df.groupby(fitur)["Class"].transform("nunique") > 1
    print(f"Baris label bertentangan: {konflik.sum()}")
    df = df[~konflik]
    print(f"Duplikat dihapus       : {df.duplicated(subset=fitur).sum()}")
    df = df.drop_duplicates(subset=fitur).reset_index(drop=True)
    print(f"Data bersih            : {len(df)} baris")
    print("Metadata waktu         : tidak ada, split temporal tidak dapat dilakukan")
    return df[fitur], df["Class"].astype(int) - 1


def buat_model(seed):
    return XGBClassifier(
        n_estimators=150, learning_rate=0.1, max_depth=4, min_child_weight=5, reg_lambda=5, subsample=0.9,
        colsample_bytree=0.7, tree_method="hist", eval_metric="mlogloss",
        early_stopping_rounds=30, random_state=seed, n_jobs=-1)


def latih(X_tr, y_tr, X_val, y_val, seimbang, seed):
    """Penyeimbangan kelas hanya diterapkan pada data latih."""
    bobot = None
    if seimbang == "SMOTE":
        X_tr, y_tr = SMOTE(random_state=seed).fit_resample(X_tr, y_tr)
    else:
        bobot = compute_sample_weight("balanced", y_tr)
    model = buat_model(seed)
    model.fit(X_tr, y_tr, sample_weight=bobot,
              eval_set=[(X_val, y_val)], verbose=False)
    return model


def satu_kali_training(X, y, seed):
    print(f"\n=== TRAINING seed {seed} ===")
    # 70% latih, 15% validasi, 15% uji (stratified)
    X_tr, X_sisa, y_tr, y_sisa = train_test_split(
        X, y, test_size=0.30, stratify=y, random_state=seed)
    X_val, X_uji, y_val, y_uji = train_test_split(
        X_sisa, y_sisa, test_size=0.50, stratify=y_sisa, random_state=seed)
    print(f"Latih {len(X_tr)} | Validasi {len(X_val)} | Uji {len(X_uji)}")

    # Semua keputusan pra-pemrosesan diambil dari data latih saja
    konstan = X_tr.columns[X_tr.nunique() <= 1]
    pakai = X_tr.columns.drop(konstan)
    skew = X_tr[pakai].skew()
    kolom_log = skew[skew > 1].index.tolist()
    print(f"Fitur konstan dihapus: {len(konstan)} | fitur di-log: {len(kolom_log)}")

    def transform(data):
        data = data[pakai].astype("float64")
        data[kolom_log] = np.log1p(data[kolom_log])
        return data

    X_tr, X_val, X_uji = transform(X_tr), transform(X_val), transform(X_uji)
    # Tanpa normalisasi: model berbasis pohon tidak memerlukannya

    # Peringkat feature importance (dari data latih)
    awal = latih(X_tr, y_tr, X_val, y_val, "class weight", seed)
    urutan = pd.Series(awal.feature_importances_, index=pakai)
    urutan = urutan.sort_values(ascending=False).index

    # Pilih jumlah fitur dan metode penyeimbangan berdasarkan data validasi
    terbaik = None
    for k in sorted({min(k, len(pakai)) for k in (100, 200, len(pakai))}):
        kolom = list(urutan[:k])
        for seimbang in ("class weight", "SMOTE"):
            m = latih(X_tr[kolom], y_tr, X_val[kolom], y_val, seimbang, seed)
            f1 = f1_score(y_val, m.predict(X_val[kolom]), average="macro")
            print(f"  {k:3d} fitur, {seimbang:12s}: macro F1 validasi {f1:.2%}")
            if terbaik is None or f1 > terbaik["f1"]:
                terbaik = dict(f1=f1, model=m, kolom=kolom, seimbang=seimbang)

    # Data uji baru dipakai di sini, sekali saja
    model, kolom = terbaik["model"], terbaik["kolom"]
    pred = model.predict(X_uji[kolom])
    hasil = {
        "seed": seed,
        "fitur": len(kolom),
        "penyeimbangan": terbaik["seimbang"],
        "pohon": model.best_iteration + 1,
        "akurasi_latih": accuracy_score(y_tr, model.predict(X_tr[kolom])),
        "akurasi_validasi": accuracy_score(y_val, model.predict(X_val[kolom])),
        "akurasi_uji": accuracy_score(y_uji, pred),
        "precision": precision_score(y_uji, pred, average="macro"),
        "recall": recall_score(y_uji, pred, average="macro"),
        "f1": f1_score(y_uji, pred, average="macro"),
    }
    paket = dict(model=model, fitur_masukan=kolom,
                 kolom_log=[c for c in kolom_log if c in kolom],
                 nama_kelas=NAMA_KELAS)
    return hasil, paket, y_uji, pred


def bandingkan_model(X, y):
    """CV 5-lipat pada data latih (70%, seed 42); data uji tidak ikut memilih."""
    X_tr, X_sisa, y_tr, y_sisa = train_test_split(
        X, y, test_size=0.30, stratify=y, random_state=42)
    _, X_uji, _, y_uji = train_test_split(
        X_sisa, y_sisa, test_size=0.50, stratify=y_sisa, random_state=42)
    kandidat = {
        "Random Forest": RandomForestClassifier(n_estimators=300, min_samples_leaf=5, random_state=42, n_jobs=-1),
        "Extra Trees": ExtraTreesClassifier(n_estimators=300, min_samples_leaf=5, random_state=42, n_jobs=-1),
        "XGBoost": XGBClassifier(n_estimators=150, learning_rate=0.1, max_depth=4, min_child_weight=5, reg_lambda=5,
                                 subsample=0.9, colsample_bytree=0.7,
                                 tree_method="hist", random_state=42, n_jobs=-1),
    }
    print("\n=== PERBANDINGAN MODEL ===")
    print(f"Data: {len(pd.read_csv(CSV))} baris -> {len(X)} setelah dibersihkan")
    lipat = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)
    skor = {}
    for nama, model in kandidat.items():
        s = []
        for a, b in lipat.split(X_tr, y_tr):
            model.fit(X_tr.iloc[a], y_tr.iloc[a],
                      sample_weight=compute_sample_weight("balanced", y_tr.iloc[a]))
            s.append(accuracy_score(y_tr.iloc[b], model.predict(X_tr.iloc[b])))
        skor[nama] = np.mean(s)
        print(f"{nama:15s} CV akurasi: {np.mean(s):.2%} +/- {np.std(s):.2%}")

    terbaik = max(skor, key=skor.get)
    model = kandidat[terbaik].fit(
        X_tr, y_tr, sample_weight=compute_sample_weight("balanced", y_tr))
    print(f"\nModel terbaik : {terbaik}")
    print(f"Akurasi train : {accuracy_score(y_tr, model.predict(X_tr)):.2%}")
    print(f"Akurasi test  : {accuracy_score(y_uji, model.predict(X_uji)):.2%}")
    print(f"Macro F1 test : {f1_score(y_uji, model.predict(X_uji), average='macro'):.2%}")


def main():
    X, y = muat_dan_periksa()
    semua = []
    for i, seed in enumerate(SEEDS):
        hasil, paket, y_uji, pred = satu_kali_training(X, y, seed)
        semua.append(hasil)
        print(f"Akurasi uji seed {seed}: {hasil['akurasi_uji']:.2%}")
        if i == 0:   # model pertama disimpan untuk demo
            joblib.dump(paket, FOLDER / "model.joblib")
            print(classification_report(y_uji, pred,
                                        target_names=NAMA_KELAS, digits=4))
            ConfusionMatrixDisplay.from_predictions(
                y_uji, pred, display_labels=NAMA_KELAS, cmap="Blues")
            plt.tight_layout()
            plt.savefig(FOLDER / "confusion_matrix.png", dpi=150)

    tabel = pd.DataFrame(semua)
    tabel.to_csv(FOLDER / "hasil_training.csv", index=False)
    print(f"\n=== HASIL AKHIR ({len(tabel)} kali training) ===")
    for kunci, nama in [("akurasi_latih", "Akurasi latih"),
                        ("akurasi_validasi", "Akurasi validasi"),
                        ("akurasi_uji", "Akurasi uji"),
                        ("precision", "Precision (macro)"),
                        ("recall", "Recall (macro)"),
                        ("f1", "F1-score (macro)")]:
        std = tabel[kunci].std(ddof=0) * 100
        print(f"{nama:18s}: {tabel[kunci].mean():.2%} (+/- {std:.2f}%)")

    bandingkan_model(X, y)


if __name__ == "__main__":
    main()
