"""Perbandingan model: aturan manual, Logistic Regression, Random Forest, XGBoost."""
import itertools
import tempfile
import time
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from sklearn.ensemble import RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (ConfusionMatrixDisplay, accuracy_score, f1_score,
                             precision_score, recall_score)
from sklearn.model_selection import StratifiedKFold, train_test_split
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

from train_model import FOLDER, NAMA_KELAS, latih, muat_dan_periksa

SEED = 42
BENIGN = NAMA_KELAS.index("Benign")


class AturanManual:
    """Aturan if-else pada panggilan terkait SMS, jaringan, dan berkas."""
    FITUR = ["connect", "socket", "rename", "recvfrom", "write", "open"]

    def _terapkan(self, X, t):
        v = {f: X[f].to_numpy() for f in self.FITUR}
        kirim_sms = X["SMS_SEND____"].to_numpy() > 0
        kondisi = [
            v["connect"] <= t[0],                                  # hampir tanpa koneksi
            kirim_sms | ((v["rename"] <= 0) & (v["socket"] <= t[1])),
            (v["recvfrom"] > t[2]) & (v["write"] > t[3]),          # sangat aktif
            v["open"] > t[4],
        ]
        kelas = [NAMA_KELAS.index(n) for n in ("SMS", "Banking", "Benign", "Riskware")]
        return np.select(kondisi, kelas, default=NAMA_KELAS.index("Adware"))

    def fit(self, X, y):
        # Ambang dipilih dari data latih saja
        kuantil = [np.unique(np.quantile(X[f], [.25, .5, .75]))
                   for f in ("connect", "socket", "recvfrom", "write", "open")]
        self.ambang = max(itertools.product(*kuantil), key=lambda t: f1_score(
            y, self._terapkan(X, t), average="macro"))
        return self

    def predict(self, X):
        return self._terapkan(X, self.ambang)


def siapkan(X_tr, *lain):
    """Hapus fitur konstan dan skala log; ditentukan dari data latih."""
    pakai = X_tr.columns[X_tr.nunique() > 1]
    skew = X_tr[pakai].skew()
    kolom_log = skew[skew > 1].index

    def ubah(d):
        d = d[pakai].astype("float64")
        d[kolom_log] = np.log1p(d[kolom_log])
        return d

    return [ubah(d) for d in (X_tr, *lain)]


def latih_semua(X_tr, y_tr, X_val, y_val):
    """Mengembalikan {nama: (model, fungsi_siapkan_input)}."""
    A, B = siapkan(X_tr, X_val)
    kolom = A.columns
    skew = X_tr[kolom].skew()
    kolom_log = skew[skew > 1].index

    def olah(d):
        d = d[kolom].astype("float64")
        d[kolom_log] = np.log1p(d[kolom_log])
        return d

    mentah = lambda d: d
    lr = make_pipeline(StandardScaler(), LogisticRegression(
        max_iter=2000, class_weight="balanced"))
    rf = RandomForestClassifier(n_estimators=300, class_weight="balanced",
                                random_state=SEED, n_jobs=-1)
    return {
        "Aturan manual": (AturanManual().fit(X_tr, y_tr), mentah),
        "Logistic Regression": (lr.fit(A, y_tr), olah),
        "Random Forest": (rf.fit(A, y_tr), olah),
        "XGBoost": (latih(A, y_tr, B, y_val, "class weight", SEED), olah),
    }


def ukur(y, pred):
    malware = y != BENIGN
    return {
        "Akurasi": accuracy_score(y, pred),
        "Precision": precision_score(y, pred, average="macro", zero_division=0),
        "Recall": recall_score(y, pred, average="macro"),
        "Macro F1": f1_score(y, pred, average="macro"),
        "Recall Banking": np.mean(pred[y == 1] == 1),
        "FNR malware": np.mean(pred[malware] == BENIGN),  # malware dianggap aman
    }


def main():
    X, y = muat_dan_periksa()
    y = y.to_numpy()

    # Data uji sama dengan training seed 42
    X_tr, X_sisa, y_tr, y_sisa = train_test_split(
        X, y, test_size=0.30, stratify=y, random_state=SEED)
    X_val, X_uji, y_val, y_uji = train_test_split(
        X_sisa, y_sisa, test_size=0.50, stratify=y_sisa, random_state=SEED)

    print("\n=== DATA UJI ===")
    baris, per_kelas = [], {}
    model = latih_semua(X_tr, y_tr, X_val, y_val)
    fig, ax = plt.subplots(2, 2, figsize=(12, 10))
    for (nama, (m, olah)), a in zip(model.items(), ax.ravel()):
        pred = m.predict(olah(X_uji))
        satu = X_uji.iloc[[0]]
        mulai = time.perf_counter()
        for _ in range(20):
            m.predict(olah(satu))
        ms = (time.perf_counter() - mulai) / 20 * 1000
        with tempfile.TemporaryDirectory() as d:
            berkas = Path(d) / "m.joblib"
            joblib.dump(getattr(m, "ambang", m), berkas)
            mb = berkas.stat().st_size / 1e6
        baris.append({"Model": nama, **ukur(y_uji, pred),
                      "Inferensi (ms)": ms, "Ukuran (MB)": mb})
        per_kelas[nama] = recall_score(y_uji, pred, average=None)
        ConfusionMatrixDisplay.from_predictions(
            y_uji, pred, display_labels=NAMA_KELAS, cmap="Blues",
            ax=a, colorbar=False)
        a.set_title(nama)
    plt.tight_layout()
    plt.savefig(FOLDER / "perbandingan_confusion.png", dpi=150)

    uji = pd.DataFrame(baris).set_index("Model")
    uji.to_csv(FOLDER / "evaluasi_uji.csv")
    persen = uji.columns[:6]
    tampil = uji.copy().astype(object)
    for c in uji.columns:
        tampil[c] = uji[c].map("{:.2%}".format if c in persen else "{:.2f}".format)
    print(tampil.T.to_string())

    print("\nRecall per kelas:")
    kelas = pd.DataFrame(per_kelas, index=NAMA_KELAS)
    kelas.to_csv(FOLDER / "evaluasi_per_kelas.csv")
    print(kelas.map("{:.2%}".format).to_string())

    # Validasi silang 5-lipat pada data latih + validasi (data uji tidak ikut)
    print("\n=== VALIDASI SILANG 5-LIPAT ===")
    X_cv = pd.concat([X_tr, X_val])
    y_cv = np.concatenate([y_tr, y_val])
    skor = {}
    lipat = StratifiedKFold(n_splits=5, shuffle=True, random_state=SEED)
    for i, (idx_tr, idx_uji) in enumerate(lipat.split(X_cv, y_cv), 1):
        # sebagian data latih lipatan dipakai untuk early stopping XGBoost
        a, b = train_test_split(idx_tr, test_size=0.15,
                                stratify=y_cv[idx_tr], random_state=SEED)
        for nama, (m, olah) in latih_semua(
                X_cv.iloc[a], y_cv[a], X_cv.iloc[b], y_cv[b]).items():
            pred = m.predict(olah(X_cv.iloc[idx_uji]))
            skor.setdefault(nama, []).append(
                f1_score(y_cv[idx_uji], pred, average="macro"))
        print(f"lipatan {i}/5 selesai", flush=True)
    for nama, s in skor.items():
        print(f"{nama:20s}: macro F1 {np.mean(s):.2%} (+/- {np.std(s) * 100:.2f}%)")
    pd.DataFrame(skor).to_csv(FOLDER / "evaluasi_cv.csv", index=False)


if __name__ == "__main__":
    main()
