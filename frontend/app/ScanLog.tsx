"use client";
import { useEffect, useState } from "react";

// Log bergaya terminal yang mengetik sendiri. Klik tombol untuk memutar ulang.
export default function ScanLog({ lines }: { lines: string[] }) {
  const text = lines.join("\n");
  const [n, setN] = useState(0);
  const [run, setRun] = useState(0);

  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return setN(text.length);
    setN(0);
    const timer = setInterval(() => {
      setN(v => {
        if (v >= text.length) clearInterval(timer);
        return v + 2;
      });
    }, 25);
    return () => clearInterval(timer);
  }, [text, run]);

  const percent = Math.min(100, Math.round((n / text.length) * 100));

  return (
    <section className="card">
      <h2>Log Pemindaian {percent}%</h2>
      <div className="bar" style={{ width: `${percent}%` }} />
      <pre style={{ whiteSpace: "pre-wrap", minHeight: `${lines.length * 1.65 + 2}em` }}>
        {text.slice(0, n)}█
      </pre>
      <button onClick={() => setRun(run + 1)}>Pindai ulang</button>
    </section>
  );
}
