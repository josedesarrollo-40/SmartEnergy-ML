"use client";

import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatKwh } from "@/lib/format";
import { useReducedMotion } from "@/lib/use-reduced-motion";

export interface IntervalPoint {
  label: string; // etiqueta corta del eje, p. ej. "26 oct → 04 nov"
  start: string; // fecha inicial legible
  end: string; // fecha final legible
  kwh: number;
}

export interface CumulativePoint {
  date: string; // etiqueta de fecha corta
  value: number;
}

const CO = "es-CO";
const nf = new Intl.NumberFormat(CO, { maximumFractionDigits: 2 });

// Colores desde tokens: cambian solos con el tema claro/oscuro.
const AXIS = { fontSize: 11, fill: "var(--chart-axis)" };
const GRID = "var(--chart-grid)";
const MARGIN = { top: 8, right: 8, bottom: 4, left: 0 };
const TOOLTIP_STYLE = {
  background: "var(--popover)",
  color: "var(--popover-foreground)",
  border: "1px solid var(--border)",
  borderRadius: 12,
  boxShadow: "var(--shadow-float)",
  fontSize: 13,
  padding: "8px 12px",
};
const ANIM = { duration: 700, easing: "ease-out" as const };

function IntervalTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: Array<{ payload: IntervalPoint }>;
}) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload;
  return (
    <div style={TOOLTIP_STYLE}>
      <p className="font-semibold">{formatKwh(p.kwh)}</p>
      <p className="text-muted-foreground">Desde: {p.start}</p>
      <p className="text-muted-foreground">Hasta: {p.end}</p>
    </div>
  );
}

export function IntervalChart({
  data,
  height = 280,
}: {
  data: IntervalPoint[];
  height?: number;
}) {
  const reduced = useReducedMotion();
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={MARGIN}>
        <CartesianGrid strokeDasharray="3 3" stroke={GRID} vertical={false} />
        <XAxis
          dataKey="label"
          tick={AXIS}
          tickLine={false}
          axisLine={{ stroke: GRID }}
          interval="preserveStartEnd"
          minTickGap={24}
        />
        <YAxis
          tick={AXIS}
          tickLine={false}
          axisLine={false}
          tickFormatter={(v) => nf.format(v as number)}
          width={48}
        />
        <Tooltip
          content={<IntervalTooltip />}
          cursor={{ fill: "var(--chart-1)", fillOpacity: 0.08 }}
        />
        <Bar
          dataKey="kwh"
          fill="var(--chart-1)"
          radius={[6, 6, 0, 0]}
          maxBarSize={44}
          isAnimationActive={!reduced}
          animationDuration={ANIM.duration}
          animationEasing={ANIM.easing}
        />
      </BarChart>
    </ResponsiveContainer>
  );
}

export interface WeatherConsumptionPoint {
  label: string; // etiqueta del intervalo, p. ej. "26 oct → 04 nov"
  kwh: number | null; // consumo eléctrico del intervalo
  temp: number | null; // temperatura promedio (°C), null si no disponible
}

// Consumo (barras, eje izq.) vs temperatura promedio (línea, eje der.).
// Solo dibuja puntos con datos reales; los intervalos sin clima quedan vacíos.
export function WeatherConsumptionChart({
  data,
}: {
  data: WeatherConsumptionPoint[];
}) {
  const reduced = useReducedMotion();
  return (
    <ResponsiveContainer width="100%" height={300}>
      <ComposedChart data={data} margin={MARGIN}>
        <CartesianGrid strokeDasharray="3 3" stroke={GRID} vertical={false} />
        <XAxis
          dataKey="label"
          tick={AXIS}
          tickLine={false}
          axisLine={{ stroke: GRID }}
          interval="preserveStartEnd"
          minTickGap={24}
        />
        <YAxis
          yAxisId="kwh"
          tick={AXIS}
          tickLine={false}
          axisLine={false}
          tickFormatter={(v) => nf.format(v as number)}
          width={48}
        />
        <YAxis
          yAxisId="temp"
          orientation="right"
          tick={AXIS}
          tickLine={false}
          axisLine={false}
          tickFormatter={(v) => `${nf.format(v as number)}°`}
          width={40}
        />
        <Tooltip
          formatter={(value, name) =>
            name === "Temperatura"
              ? [`${nf.format(value as number)} °C`, name]
              : [formatKwh(value as number), "Consumo"]
          }
          contentStyle={TOOLTIP_STYLE}
          cursor={{ fill: "var(--chart-1)", fillOpacity: 0.08 }}
        />
        <Legend wrapperStyle={{ fontSize: 12, color: "var(--chart-axis)" }} />
        <Bar
          yAxisId="kwh"
          dataKey="kwh"
          name="Consumo"
          fill="var(--chart-1)"
          radius={[6, 6, 0, 0]}
          maxBarSize={44}
          isAnimationActive={!reduced}
          animationDuration={ANIM.duration}
        />
        <Line
          yAxisId="temp"
          type="monotone"
          dataKey="temp"
          name="Temperatura"
          stroke="var(--chart-2)"
          strokeWidth={2.5}
          dot={{ r: 3, fill: "var(--chart-2)", strokeWidth: 0 }}
          activeDot={{ r: 5 }}
          connectNulls={false}
          isAnimationActive={!reduced}
          animationDuration={ANIM.duration}
        />
      </ComposedChart>
    </ResponsiveContainer>
  );
}

export function CumulativeChart({ data }: { data: CumulativePoint[] }) {
  const reduced = useReducedMotion();
  return (
    <ResponsiveContainer width="100%" height={280}>
      <AreaChart data={data} margin={MARGIN}>
        <defs>
          <linearGradient id="se-cumulative" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--chart-1)" stopOpacity={0.35} />
            <stop offset="100%" stopColor="var(--chart-1)" stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid strokeDasharray="3 3" stroke={GRID} vertical={false} />
        <XAxis
          dataKey="date"
          tick={AXIS}
          tickLine={false}
          axisLine={{ stroke: GRID }}
          interval="preserveStartEnd"
          minTickGap={24}
        />
        <YAxis
          tick={AXIS}
          tickLine={false}
          axisLine={false}
          tickFormatter={(v) => nf.format(v as number)}
          width={56}
        />
        <Tooltip
          formatter={(v) => [formatKwh(v as number), "Lectura"]}
          labelFormatter={(l) => `Fecha: ${l}`}
          contentStyle={TOOLTIP_STYLE}
        />
        <Area
          type="monotone"
          dataKey="value"
          stroke="var(--chart-1)"
          strokeWidth={2.5}
          fill="url(#se-cumulative)"
          dot={{ r: 3, fill: "var(--chart-1)", strokeWidth: 0 }}
          activeDot={{ r: 5 }}
          isAnimationActive={!reduced}
          animationDuration={ANIM.duration}
        />
      </AreaChart>
    </ResponsiveContainer>
  );
}
