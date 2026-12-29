// Largest Remainder Method (Hamilton method) in tenths of a percent (0.1%).
// Guarantees part-of-whole distributions always sum to 100.0% (1000 tenths)
// and aggregated KPI cards (e.g. Puas + Sangat Puas) match chart slices to the exact decimal.
export function distributePctTenths(values = []) {
  const total = values.reduce((sum, v) => sum + (Number(v) || 0), 0);
  if (!total) return values.map(() => 0);

  const exact = values.map((rawVal, idx) => {
    const v = Math.max(0, Number(rawVal) || 0);
    if (v === 0) return { idx, v: 0, floored: 0, rem: -1 };
    const raw = (v * 1000) / total;
    const floored = Math.floor(raw + 1e-9);
    return { idx, v, floored, rem: raw - floored };
  });

  const remainder = 1000 - exact.reduce((sum, item) => sum + item.floored, 0);
  const sorted = [...exact]
    .filter((item) => item.v > 0)
    .sort((a, b) => (b.rem - a.rem) || (b.v - a.v) || (a.idx - b.idx));

  for (let i = 0; i < remainder && i < sorted.length; i++) {
    sorted[i].floored += 1;
  }

  const result = new Array(values.length).fill(0);
  exact.forEach((item) => {
    result[item.idx] = item.floored;
  });
  return result;
}

export function formatTenthsPct(tenths, rawValue = 0) {
  if (!tenths) return rawValue > 0 ? '<0,1%' : '0%';
  if (tenths === 1000) return '100%';
  return `${(tenths / 10).toFixed(1).replace('.', ',')}%`;
}
