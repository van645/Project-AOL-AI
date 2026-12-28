export type Model = { features: string[]; logCols: string[]; classes: string[]; base: number[]; treeClass: number[];
  trees: [number[], number[], number[], number[], number[], number[]][] };

export function parseCsv(text: string) {
  const [head, ...rows] = text.trim().split(/\r?\n/).map(l => l.split(",").map(c => c.trim().replace(/^"|"$/g, "")));
  return { head, rows };
}
export function vector(m: Model, head: string[], row: string[]) {
  const missing = m.features.filter(f => !head.includes(f));
  if (missing.length) throw new Error(`${missing.length} kolom tidak ditemukan, contoh: ${missing.slice(0, 3).join(", ")}`);
  const raw = m.features.map(f => { const s = row[head.indexOf(f)]; return s ? Number(s) : NaN; });
  if (raw.some(v => !Number.isFinite(v) || v < 0)) throw new Error("Ada nilai kosong, bukan angka, atau negatif");
  const logs = new Set(m.logCols);
  return { raw, x: raw.map((v, i) => Math.fround(logs.has(m.features[i]) ? Math.log1p(v) : v)) };
}
const fact = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];
export function predict(m: Model, x: number[]) {
  const margin = [...m.base];
  m.trees.forEach(([L, R, F, C], t) => {
    let n = 0;
    while (L[n] !== -1) n = x[F[n]] < Math.fround(C[n]) ? L[n] : R[n];
    margin[m.treeClass[t]] += C[n];
  });
  const top = Math.max(...margin), e = margin.map(v => Math.exp(v - top)), sum = e.reduce((a, b) => a + b);
  const proba = e.map(v => v / sum), k = proba.indexOf(Math.max(...proba));
  const shap = new Array<number>(x.length).fill(0);
  m.trees.forEach(([L, R, F, C, , H], t) => {
    if (m.treeClass[t] !== k) return;
    // SHAP path-dependent: o = x mengikuti jalur, z = porsi data latih di jalur itu
    const walk = (n: number, path: Map<number, [number, number]>) => {
      if (L[n] === -1) {
        const items = [...path], d = items.length;
        items.forEach(([f, [o, z]], i) => {
          for (let S = 0; S < 1 << d; S++) {
            if (S & (1 << i)) continue;
            let size = 0, p = 1;
            items.forEach(([, [oj, zj]], j) => { if (j === i) return; if (S & (1 << j)) { size++; p *= oj; } else p *= zj; });
            shap[f] += (fact[size] * fact[d - size - 1] / fact[d]) * p * (o - z) * C[n];
          }
        });
        return;
      }
      const f = F[n], hot = x[f] < Math.fround(C[n]) ? L[n] : R[n];
      for (const child of [L[n], R[n]]) {
        const [o, z] = path.get(f) ?? [1, 1];
        walk(child, new Map(path).set(f, [o * (child === hot ? 1 : 0), z * H[child] / H[n]]));
      }
    };
    walk(0, new Map());
  });
  return { proba, k, shap };
}
