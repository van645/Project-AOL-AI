"use client";
import { useEffect, useState } from "react";
import { Model, parseCsv, predict, vector } from "../lib/model";
import ScanLog from "./ScanLog";

const ARTI: Record<string, string> = {
  sendto: "Mengirim data lewat jaringan", recvfrom: "Menerima data dari jaringan", connect: "Membuka koneksi ke server",
  open: "Membuka berkas", read: "Membaca data", write: "Menulis data", SMS_SEND____: "Mengirim SMS",
  getDeviceId: "Membaca nomor identitas perangkat", getDisplayInfo: "Membaca info layar", getInTouchMode: "Memeriksa mode sentuh",
  mprotect: "Mengubah perlindungan memori", isSpeakerphoneOn: "Memeriksa status pengeras suara", getPackageInfo: "Membaca info aplikasi terpasang",
  ACCESS_PERSONAL_INFO___: "Mengakses informasi pribadi", NETWORK_ACCESS____: "Mengakses jaringan",
};

const SARAN: Record<string, string> = {
  Benign: "Tidak ada indikasi kuat malware. Ini bukan jaminan aman; pasang hanya dari sumber resmi.",
  Adware: "Kemungkinan menampilkan iklan mengganggu. Sebaiknya jangan dipasang.",
  Banking: "Berisiko mencuri data perbankan. Jangan dipasang. Jika sudah, hubungi bank Anda.",
  SMS: "Berisiko mengirim SMS tanpa izin. Jangan dipasang dan periksa tagihan.",
  Riskware: "Memiliki perilaku berisiko. Pasang hanya jika Anda mempercayai pembuatnya.",
};

const LABEL_KATEGORI: Record<string, string> = {
  Benign: "Aman (Benign)",
  Adware: "Adware",
  Banking: "Malware Perbankan",
  SMS: "Malware SMS",
  Riskware: "Aplikasi Berisiko",
};

export default function Home() {
  const [model, setModel] = useState<Model>();
  const [data, setData] = useState<{ name: string; head: string[]; rows: string[][] }>();
  const [i, setI] = useState(0);
  const [detail, setDetail] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [drag, setDrag] = useState(false);
  const [open3, setOpen3] = useState<number | null>(null);

  useEffect(() => {
    fetch("/model.json").then(r => r.json()).then(setModel)
      .catch(() => setLoadError("Model belum tersedia. Jalankan: python export_model.py"));
  }, []);

  const load = (name: string, text: string) => {
    setData({ name, ...parseCsv(text) });
    setI(0);
    setOpen3(null);
  };
  const open = (f?: File) => f?.text().then(t => load(f.name, t));
  const demo = () => fetch("/demo_samples.csv").then(r => r.text()).then(t => load("demo_samples.csv", t));

  let result, error = loadError;
  if (model && data) {
    try {
      if (!data.rows[i]) throw new Error("Sampel tidak ditemukan");
      const { raw, x } = vector(model, data.head, data.rows[i]);
      const r = predict(model, x), name = model.classes[r.k];
      const top = r.shap.map((v, j) => ({ v, j })).filter(s => s.v > 0).sort((a, b) => b.v - a.v).slice(0, 3)
        .map(s => ({ ...s, feature: model.features[s.j], count: raw[s.j], text: ARTI[model.features[s.j]] ?? `Aktivitas '${model.features[s.j]}'` }));
      const verdict = LABEL_KATEGORI[name] ?? name;
      const why = `Model memperkirakan aplikasi ini termasuk kategori ${LABEL_KATEGORI[name] ?? name}, terutama dipengaruhi oleh: ${top.map(t => `${t.text.toLowerCase()} (${t.count} kali)`).join(", ")}.`;
      result = { ...r, name, top, why, verdict, conf: (r.proba[r.k] * 100).toFixed(1) + "%" };
    } catch (e) { error = (e as Error).message; }
  }

  const template = async () => {
    if (!model) return;
    const { head, rows } = parseCsv(await (await fetch("/demo_samples.csv")).text());
    const csv = [model.features.join(","), model.features.map(f => rows[0][head.indexOf(f)]).join(",")].join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = "contoh_format.csv";
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const go = (n: number) => {
    if (data) {
      setI(Math.min(data.rows.length - 1, Math.max(0, n)));
      setOpen3(null);
    }
  };

  const report = async () => {
    if (!result || !data || !model) return;
    const { makePdf } = await import("../lib/report");
    makePdf({
      file: data.name,
      sample: i + 1,
      verdict: result.verdict,
      benign: result.name === "Benign",
      conf: result.conf,
      why: result.why,
      advice: SARAN[result.name],
      behaviours: result.top,
      scores: model.classes.map((name, k) => ({ name: LABEL_KATEGORI[name] ?? name, p: result.proba[k] })),
    }).save("laporan_droidguard.pdf");
  };

  return (
    <main>
      <header className="hero">
        <h1>🛡️ DroidGuard<span>-ID</span></h1>
        <p>Kenali risiko aplikasi Android dari perilakunya.</p>
        <div className="chips">
          {["Benign", "Adware", "Banking", "SMS", "Riskware"].map(c => (
            <span key={c}>{LABEL_KATEGORI[c]}</span>
          ))}
        </div>
      </header>

      <section className="card">
        <h2>Mulai Analisis</h2>
        <label
          className={`drop ${drag ? "over" : ""}`}
          onDragOver={e => { e.preventDefault(); setDrag(true); }}
          onDragLeave={() => setDrag(false)}
          onDrop={e => { e.preventDefault(); setDrag(false); open(e.dataTransfer.files[0]); }}
        >
          <div className="icon">📄</div>
          <b>{drag ? "Lepaskan berkas di sini" : "Seret berkas CSV ke sini atau klik untuk memilih"}</b>
          <div className="mute">Hanya berkas .csv · diproses langsung di peramban Anda</div>
          <input
            type="file"
            accept=".csv"
            hidden
            onChange={e => { open(e.target.files?.[0]); e.target.value = ""; }}
          />
        </label>

        <button onClick={demo}>▶ Coba Sampel Demo</button>
        <button onClick={template} disabled={!model}>⬇ Unduh Contoh Format</button>

        {data && (
          <span className="pager">
            <button onClick={() => go(i - 1)} disabled={i <= 0} aria-label="Sampel sebelumnya">‹</button>
            <span>Sampel <b>{i + 1}</b> dari {data.rows.length}</span>
            <button onClick={() => go(i + 1)} disabled={i >= data.rows.length - 1} aria-label="Sampel berikutnya">›</button>
          </span>
        )}

        {error && <p className="alert">⚠️ Analisis tidak dapat dilakukan. {error}</p>}

        <details open={!data}>
          <summary>📋 Ketentuan berkas CSV</summary>
          <ul>
            <li>Gunakan format <b>CSV dengan pemisah koma</b> (bukan APK, PDF, atau Excel .xlsx).</li>
            <li>Baris pertama berisi <b>nama kolom</b> yang sama persis dengan dataset CICMalDroid 2020. {model ? model.features.length : ""} kolom wajib harus tersedia; urutan kolom bebas dan kolom tambahan akan diabaikan.</li>
            <li>Setiap baris berikutnya mewakili <b>satu aplikasi</b>.</li>
            <li>Isi kolom berupa <b>frekuensi perilaku</b> (system call, binder call, dan perilaku gabungan): angka 0 atau lebih, tidak boleh kosong atau berupa teks.</li>
          </ul>
          <p className="mute">Contoh sebagian isi berkas:</p>
          <pre>{"sendto,recvfrom,open,SMS_SEND____,...\n12,30,45,0,..."}</pre>
          <p className="mute">Contoh di atas hanya cuplikan. Gunakan tombol “Unduh Contoh Format” untuk mendapatkan format lengkap.</p>
        </details>
      </section>

      {result && data && model && (
        <ScanLog
          key={`log-${data.name}-${i}`}
          lines={[
            `> memuat ${data.name} (sampel ${i + 1}/${data.rows.length})`,
            `> membaca ${model.features.length} fitur perilaku`,
            ...result.top.map(t => `> perilaku berpengaruh: ${t.feature} x${t.count}`),
            `> hasil: ${result.verdict} (${result.conf})`,
          ]}
        />
      )}

      {result && data && (
        <div className="grid" key={`${data.name}-${i}`}>
          <section className="card">
            <h2>Hasil Analisis</h2>
            <div className="result">
              <div
                className="ring"
                style={{ background: `conic-gradient(${result.name === "Benign" ? "#55ddb0" : "#ff858b"} ${result.proba[result.k] * 360}deg, #1e3a52 0)` }}
              >
                <div>{result.conf}</div>
              </div>
              <div>
                <div className={`verdict ${result.name === "Benign" ? "ok" : "bad"}`}>{result.verdict}</div>
                <div className="mute">Tingkat keyakinan model · XGBoost v1.0</div>
              </div>
            </div>
          </section>

          <section className="card">
            <h2>Informasi Berkas</h2>
            <table>
              <tbody>
                <tr><td>Nama berkas</td><td>{data.name}</td></tr>
                <tr><td>Jumlah kolom fitur</td><td>{data.head.filter(h => h !== "Class" && h !== "label_asli").length}</td></tr>
                <tr><td>Status</td><td className="ok">✔ Valid</td></tr>
              </tbody>
            </table>
          </section>

          <section className="card">
            <h2>Perilaku Utama (SHAP)</h2>
            <p className="mute">Pilih salah satu perilaku untuk melihat rinciannya.</p>
            {result.top.map((t, n) => (
              <button className="row" key={t.j} onClick={() => setOpen3(open3 === n ? null : n)} aria-expanded={open3 === n}>
                <b>{n + 1}. {t.text}</b>
                <span className="plus">{open3 === n ? "−" : "+"}</span>
                {open3 === n && (
                  <span className="mute">
                    Fitur: {t.feature} · Frekuensi: {t.count} · Nilai SHAP: {t.v.toFixed(2)}
                  </span>
                )}
              </button>
            ))}
          </section>

          <section className="card">
            <h2>Penjelasan dan Saran</h2>
            <p>{result.why}</p>
            <p><b>Saran:</b> {SARAN[result.name]}</p>
            <button onClick={report}>⬇ Unduh Laporan PDF</button>
            <button onClick={() => setDetail(!detail)}>{detail ? "Tutup Rincian" : "Lihat Rincian Skor"}</button>
          </section>
        </div>
      )}

      {result && detail && model && (
        <section className="card">
          <h2>Skor Setiap Kategori</h2>
          {model.classes.map((c, k) => (
            <div className="score-item" key={c}>
              <div>{LABEL_KATEGORI[c] ?? c} <span className="mute">— {(result.proba[k] * 100).toFixed(1)}%</span></div>
              <div className="bar" style={{ width: `${result.proba[k] * 100}%` }} />
            </div>
          ))}
        </section>
      )}

      <section className="card">
        <h2>Tentang DroidGuard-ID</h2>
        <p>DroidGuard-ID mengelompokkan aplikasi Android ke dalam lima kategori: Aman, Adware, Malware Perbankan, Malware SMS, dan Aplikasi Berisiko. Pengelompokan dilakukan berdasarkan frekuensi system call dan binder call, disertai penjelasan berbahasa Indonesia.</p>
        <p>Banyak berkas APK beredar melalui WhatsApp, Telegram, atau situs pihak ketiga, dan terkadang menyamar sebagai undangan digital atau resi paket.</p>
        <p className="mute">Hasil analisis merupakan indikasi risiko, bukan jaminan keamanan. Berkas yang dianalisis adalah CSV berisi fitur perilaku, bukan berkas APK. Seluruh proses berkas berlangsung di peramban Anda. Model dilatih menggunakan CICMalDroid 2020. Proyek AOL Artificial Intelligence, kelas LA07.</p>
      </section>
    </main>
  );
}