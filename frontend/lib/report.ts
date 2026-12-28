import { jsPDF } from "jspdf";

export type Report = { file: string; sample: number; verdict: string; benign: boolean; conf: string; why: string; advice: string;
  behaviours: { text: string; feature: string; count: number }[]; scores: { name: string; p: number }[] };

export function makePdf(r: Report) {
  const d = new jsPDF({ unit: "mm", format: "a4" });
  const color: [number, number, number] = r.benign ? [16, 150, 105] : [200, 45, 45];
  let y = 0;
  const text = (s: string, x: number, size = 10, bold = false, c: [number, number, number] = [30, 41, 59]) => {
    d.setFont("helvetica", bold ? "bold" : "normal"); d.setFontSize(size); d.setTextColor(...c); d.text(s, x, y);
  };
  const room = (h: number) => { if (y + h > 275) { d.addPage(); y = 20; } };
  const para = (s: string) => { for (const line of d.setFontSize(10).splitTextToSize(s, 180) as string[]) { room(5); text(line, 15); y += 5; } };
  const heading = (s: string) => { y += 6; room(20); d.setFillColor(20, 184, 166); d.rect(15, y - 4, 1.5, 5, "F"); text(s, 19, 12, true); y += 7; };

  d.setFillColor(11, 31, 51); d.rect(0, 0, 210, 34, "F");
  d.setFillColor(45, 212, 191); d.rect(0, 34, 210, 1.5, "F");
  y = 16; text("DroidGuard-ID", 15, 22, true, [255, 255, 255]);
  y = 25; text("Laporan Analisis Risiko Aplikasi Android", 15, 11, false, [170, 210, 220]);
  text(new Date().toLocaleDateString("id-ID", { dateStyle: "long" }), 160, 9, false, [170, 210, 220]);

  d.setFillColor(...color); d.roundedRect(15, 43, 180, 28, 3, 3, "F");
  y = 52; text("KATEGORI", 22, 9, false, [255, 255, 255]); text("KEYAKINAN MODEL", 145, 9, false, [255, 255, 255]);
  y = 64; text(r.verdict, 22, 20, true, [255, 255, 255]); text(r.conf, 145, 20, true, [255, 255, 255]);
  y = 80; text(`Berkas: ${r.file.slice(0, 60)}   |   Sampel: ${r.sample}   |   Model: XGBoost v1.0`, 15, 9);
  y = 84;

  heading("Perilaku yang paling mendukung hasil");
  r.behaviours.forEach((b, i) => {
    room(14); d.setFillColor(241, 245, 249); d.roundedRect(15, y - 4, 180, 12, 2, 2, "F");
    text(`${i + 1}. ${b.text}`, 19, 10, true); y += 5; text(`Fitur ${b.feature}, frekuensi ${b.count}`, 23, 8, false, [100, 116, 139]); y += 10;
  });
  heading("Skor tiap kategori");
  r.scores.forEach(s => {
    room(8); text(s.name, 15); d.setFillColor(226, 232, 240); d.rect(45, y - 3, 125, 3.5, "F");
    d.setFillColor(20, 184, 166); if (s.p > 0) d.rect(45, y - 3, 125 * s.p, 3.5, "F");
    text(`${(s.p * 100).toFixed(1)}%`, 176, 9); y += 7;
  });
  heading("Penjelasan"); para(r.why);
  heading("Saran tindakan"); para(r.advice);
  heading("Batasan analisis");
  para("Hasil ini adalah indikasi risiko, bukan jaminan keamanan. Analisis memakai fitur perilaku (CSV), bukan berkas APK. Model dilatih dari CICMalDroid 2020 dan belum tentu mewakili aplikasi lokal atau malware terbaru.");
  return d;
}
