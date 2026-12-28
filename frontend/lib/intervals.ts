// Derivación de series para las gráficas a partir de las lecturas del contador.
// Misma lógica que usaba la página de analítica, extraída para reutilizarla en
// el dashboard sin duplicarla. No calcula costos (eso lo hace el backend).
import type { CumulativePoint, IntervalPoint } from "@/components/charts/consumption-charts";
import { formatDate, formatDateShort } from "@/lib/format";
import type { ReadingOut } from "@/lib/types";

// Diferencia entre lecturas consecutivas (orden tal como llega del backend).
export function buildIntervals(readings: ReadingOut[]): IntervalPoint[] {
  const out: IntervalPoint[] = [];
  for (let i = 1; i < readings.length; i++) {
    const prev = readings[i - 1];
    const cur = readings[i];
    if (cur.value_kwh < prev.value_kwh) continue; // incoherente, se omite
    out.push({
      label: `${formatDateShort(prev.reading_date)} → ${formatDateShort(cur.reading_date)}`,
      start: formatDate(prev.reading_date),
      end: formatDate(cur.reading_date),
      kwh: Number((cur.value_kwh - prev.value_kwh).toFixed(3)),
    });
  }
  return out;
}

export function buildCumulative(readings: ReadingOut[]): CumulativePoint[] {
  return readings.map((r) => ({
    date: formatDateShort(r.reading_date),
    value: r.value_kwh,
  }));
}
