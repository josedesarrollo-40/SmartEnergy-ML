"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  BarChart3,
  CloudSun,
  Coins,
  Gauge,
  ListOrdered,
  Loader2,
  RefreshCw,
  TrendingUp,
  Wallet,
} from "lucide-react";

import {
  CumulativeChart,
  IntervalChart,
  WeatherConsumptionChart,
  type CumulativePoint,
  type IntervalPoint,
  type WeatherConsumptionPoint,
} from "@/components/charts/consumption-charts";
import { StatCard } from "@/components/stat-card";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Field, Input } from "@/components/ui/input";
import { LoadingOverlay } from "@/components/ui/loading-overlay";
import { PageHeader } from "@/components/ui/page-header";
import { PaginationBar, usePagination } from "@/components/ui/pagination";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { buildCumulative, buildIntervals } from "@/lib/intervals";
import { useOnBackendRecovered } from "@/components/backend/backend-status-provider";
import { api, ApiError } from "@/lib/api";
import {
  formatCOP,
  formatDate,
  formatDateShort,
  formatKwh,
  monthLabelFrom,
} from "@/lib/format";
import type {
  IntervalWeatherRow,
  PeriodConsumptionOut,
  ReadingOut,
  SummaryOut,
} from "@/lib/types";

export default function AnaliticaPage() {
  const [summary, setSummary] = useState<SummaryOut | null>(null);
  const [readings, setReadings] = useState<ReadingOut[]>([]);
  const [monthToDate, setMonthToDate] = useState<PeriodConsumptionOut | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const [filters, setFilters] = useState({ start: "", end: "" });
  const [applied, setApplied] = useState<{ start: string; end: string } | null>(null);
  // Consumo/costo del rango filtrado: lo calcula el backend con tarifa
  // histórica. Solo se consulta cuando hay un rango completo (start y end).
  const [period, setPeriod] = useState<PeriodConsumptionOut | null>(null);

  const load = useCallback(async (start?: string, end?: string) => {
    setLoading(true);
    setError(null);
    try {
      const [s, r, m] = await Promise.all([
        api.getSummary(),
        api.listReadingsRange(start, end),
        api.getCurrentMonthToDate().catch(() => null),
      ]);
      setSummary(s);
      setReadings(r);
      setMonthToDate(m);
      // El costo del rango lo entrega el backend (respeta la tarifa vigente en
      // cada tramo). Requiere ambos extremos del rango.
      if (start && end) {
        try {
          setPeriod(await api.getPeriod(start, end));
        } catch {
          setPeriod(null);
        }
      } else {
        setPeriod(null);
      }
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Error al cargar la analítica.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load, reloadKey]);
  // Tras una indisponibilidad del backend, recarga solo si quedó un error.
  useOnBackendRecovered(() => {
    if (error) setReloadKey((k) => k + 1);
  });

  const periodKwh =
    monthToDate && monthToDate.sufficient ? monthToDate.kwh : summary?.total_kwh ?? 0;
  const periodHint =
    monthToDate && monthToDate.sufficient
      ? `Del 1 de ${monthLabelFrom(monthToDate.start)} a hoy`
      : "Acumulado del mes en curso";

  // Intervalos de consumo (diferencia entre lecturas consecutivas del conjunto).
  const intervals: IntervalPoint[] = useMemo(() => buildIntervals(readings), [readings]);
  // Lecturas acumuladas (evolución del contador).
  const cumulative: CumulativePoint[] = useMemo(() => buildCumulative(readings), [readings]);

  function applyFilters(e: React.FormEvent) {
    e.preventDefault();
    if (filters.start && filters.end && filters.start > filters.end) {
      setError("La fecha de inicio no puede ser posterior a la final.");
      return;
    }
    setApplied(filters.start || filters.end ? { ...filters } : null);
    load(filters.start || undefined, filters.end || undefined);
  }

  function clearFilters() {
    setFilters({ start: "", end: "" });
    setApplied(null);
    load();
  }

  const hasData = readings.length > 0;

  return (
    <div className="mx-auto max-w-6xl">
      <LoadingOverlay
        open={loading && !summary}
        message="Cargando la analítica…"
        error={!loading && error && !summary ? error : null}
        onRetry={() => setReloadKey((k) => k + 1)}
      />

      <PageHeader title="Analítica" description="Consumo e indicadores a partir de las lecturas reales." />

      {/* Indicadores (del resumen global) */}
      {summary ? (
        <div className="mb-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <StatCard index={0} label="Consumo del periodo" value={formatKwh(periodKwh)} hint={periodHint} icon={Activity} accent="orange" />
          <StatCard index={1} label="Promedio diario" value={`${formatKwh(summary.avg_daily_kwh)}/día`} icon={Gauge} accent="blue" />
          <StatCard index={2} label="Costo estimado" value={formatCOP(summary.estimated_cost)} icon={Coins} accent="amber" />
          <StatCard index={3} label="Lecturas registradas" value={String(readings.length)} icon={ListOrdered} accent="blue" />
          <StatCard
            index={4}
            label="Proyección mensual"
            value={formatKwh(summary.monthly_projection_kwh)}
            hint="Estimación estadística (promedio × 30)"
            icon={TrendingUp}
            accent="violet"
          />
          <StatCard index={5} label="Costo proyectado" value={formatCOP(summary.monthly_projection_cost)} icon={Wallet} accent="amber" />
        </div>
      ) : null}

      {/* Filtros */}
      <form onSubmit={applyFilters} className="mb-6 flex flex-wrap items-end gap-3 rounded-2xl border bg-card p-4 shadow-card">
        <Field label="Desde">
          <Input
            type="date"
            value={filters.start}
            onChange={(e) => setFilters({ ...filters, start: e.target.value })}
            
          />
        </Field>
        <Field label="Hasta">
          <Input
            type="date"
            value={filters.end}
            onChange={(e) => setFilters({ ...filters, end: e.target.value })}
            
          />
        </Field>
        <Button type="submit">Aplicar filtro</Button>
        {applied ? (
          <Button type="button" variant="ghost" onClick={clearFilters}>
            Limpiar
          </Button>
        ) : null}
      </form>

      {/* Costo del rango filtrado, calculado por el backend con tarifa histórica. */}
      {applied && period ? (
        <div className="mb-4 rounded-2xl border bg-card p-5 shadow-card sm:p-6">
          <h2 className="mb-1 text-lg font-semibold">
            Costo del rango seleccionado
          </h2>
          <p className="mb-4 text-sm text-muted-foreground">
            {formatDate(period.start)} – {formatDate(period.end)}. Cada tramo se
            cobra con la tarifa vigente en su fecha (cálculo del backend).
          </p>
          {period.sufficient ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-xl border bg-background/60 p-3">
                <p className="text-xs text-muted-foreground">Consumo</p>
                <p className="text-xl font-bold tabular-nums">
                  {formatKwh(period.kwh)}
                </p>
              </div>
              <div className="rounded-xl border bg-background/60 p-3">
                <p className="text-xs text-muted-foreground">Costo estimado</p>
                <p className="text-xl font-bold tabular-nums">
                  {formatCOP(period.estimated_cost)}
                </p>
              </div>
            </div>
          ) : (
            <Alert variant="warning">Información insuficiente para calcular este rango con las lecturas
              disponibles.</Alert>
          )}
          {period.sufficient && period.estimated ? (
            <p className="mt-3 text-xs text-warning">
              Incluye interpolación en los bordes:{" "}
              {Math.round(period.estimated_fraction * 100)}% del consumo es estimado.
            </p>
          ) : null}
        </div>
      ) : null}

      {applied ? (
        <Alert variant="warning" className="mb-4">El consumo del primer intervalo mostrado en las gráficas se calcula a partir
          de la primera lectura dentro del rango; la lectura anterior al rango no se
          incluye. El costo del rango (arriba) sí lo entrega el backend con las
          tarifas históricas correctas.</Alert>
      ) : null}

      {loading ? (
        <Skeleton className="h-72 rounded-2xl border" />
      ) : null}

      {!loading && error ? <ErrorState message={error} onRetry={() => setReloadKey((k) => k + 1)} /> : null}

      {!loading && !error && !hasData ? (
        <EmptyState
          icon={BarChart3}
          title="No hay lecturas en este rango"
          description="Ajusta el filtro de fechas o registra más lecturas para graficar."
        />
      ) : null}

      {!loading && !error && hasData ? (
        <div className="space-y-8">
          <section className="rounded-2xl border bg-card p-5 shadow-card sm:p-6">
            <h2 className="mb-1 text-lg font-semibold">Consumo por intervalo</h2>
            <p className="mb-4 text-sm text-muted-foreground">
              kWh entre lecturas consecutivas. Cada barra es un intervalo, no un día.
            </p>
            {intervals.length > 0 ? (
              <IntervalChart data={intervals} />
            ) : (
              <p className="py-8 text-center text-sm text-muted-foreground">
                Se necesitan al menos dos lecturas para calcular un intervalo.
              </p>
            )}
          </section>

          <section className="rounded-2xl border bg-card p-5 shadow-card sm:p-6">
            <h2 className="mb-1 text-lg font-semibold">Lecturas acumuladas</h2>
            <p className="mb-4 text-sm text-muted-foreground">
              Evolución del valor del contador en el tiempo.
            </p>
            <CumulativeChart data={cumulative} />
          </section>
        </div>
      ) : null}

      <WeatherSection />
    </div>
  );
}

const WEATHER_STATUS: Record<string, { label: string; style: string }> = {
  available: {
    label: "Disponible",
    style: "bg-success/15 text-success",
  },
  pending: {
    label: "Pendiente",
    style: "bg-warning/15 text-warning",
  },
  failed: {
    label: "Fallido",
    style: "bg-destructive/15 text-destructive",
  },
  unavailable: {
    label: "No disponible",
    style: "bg-muted text-muted-foreground",
  },
};

function WeatherStatusBadge({ value }: { value: string }) {
  const s = WEATHER_STATUS[value] ?? WEATHER_STATUS.unavailable;
  return (
    <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${s.style}`}>
      {s.label}
    </span>
  );
}

function fmtTemp(v: number | null): string {
  return v === null ? "—" : `${v.toFixed(1)} °C`;
}

function fmtHum(v: number | null): string {
  return v === null ? "—" : `${v.toFixed(0)} %`;
}
const weatherColumns: Column<IntervalWeatherRow>[] = [
  {
    id: "intervalo",
    header: "Intervalo",
    primary: true,
    className: "whitespace-nowrap",
    cell: (w) => `${formatDate(w.start_date)} – ${formatDate(w.end_date)}`,
  },
  {
    id: "consumo",
    header: "Consumo",
    className: "whitespace-nowrap",
    cell: (w) => (w.consumption_kwh === null ? "—" : formatKwh(w.consumption_kwh)),
  },
  {
    id: "temp",
    header: "Temp. prom.",
    className: "tabular-nums",
    cell: (w) => fmtTemp(w.temp_avg_c),
  },
  {
    id: "maxmin",
    header: "Máx / mín",
    className: "tabular-nums text-muted-foreground",
    cell: (w) => `${fmtTemp(w.temp_max_c)} / ${fmtTemp(w.temp_min_c)}`,
  },
  {
    id: "humedad",
    header: "Humedad",
    className: "tabular-nums",
    cell: (w) => fmtHum(w.humidity_avg_pct),
  },
  {
    id: "estado",
    header: "Estado",
    cell: (w) => <WeatherStatusBadge value={w.status} />,
  },
];

// Variables climáticas por intervalo (Open-Meteo). Los datos vienen del backend;
// aquí solo se presentan, distinguiendo disponibles de pendientes/fallidos.
function WeatherSection() {
  const [rows, setRows] = useState<IntervalWeatherRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [recovering, setRecovering] = useState(false);
  const [recoverMsg, setRecoverMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setRows(await api.listIntervalWeather());
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Error al cargar el clima.");
    } finally {
      setLoading(false);
    }
  }, []);

  // Solo LECTURA al montar: no dispara llamadas a Open-Meteo.
  useEffect(() => {
    load();
  }, [load]);

  async function onRecover() {
    setRecovering(true);
    setRecoverMsg(null);
    try {
      const r = await api.recoverWeather();
      setRecoverMsg(
        `Revisados ${r.checked} · actualizados ${r.updated} · ` +
          `pendientes ${r.still_pending} · fallidos ${r.failed}.`,
      );
      await load();
    } catch (e) {
      setRecoverMsg(
        e instanceof ApiError ? e.message : "No se pudo recuperar el clima.",
      );
    } finally {
      setRecovering(false);
    }
  }

  // Serie para la gráfica temp vs consumo (orden cronológico ascendente).
  const chart: WeatherConsumptionPoint[] = useMemo(
    () =>
      rows.map((w) => ({
        label: `${formatDateShort(w.start_date)} → ${formatDateShort(w.end_date)}`,
        kwh: w.consumption_kwh,
        temp: w.temp_avg_c,
      })),
    [rows],
  );

  const pendingCount = rows.filter(
    (w) => w.status === "pending" || w.status === "failed",
  ).length;
  const hasAnyWeather = rows.some((w) => w.temp_avg_c !== null);

  // Paginación de la tabla de intervalos (10 por página, como Lecturas).
  const pager = usePagination(rows, 10, rows.length);

  return (
    <section className="mt-8">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="flex size-10 items-center justify-center rounded-xl bg-info/12 text-info">
            <CloudSun className="h-5 w-5" aria-hidden />
          </span>
          <div>
            <h2 className="text-lg font-semibold">Clima por intervalo</h2>
            <p className="text-sm text-muted-foreground">
              Temperatura y humedad del periodo entre lecturas, frente al consumo.
            </p>
          </div>
        </div>
        {pendingCount > 0 ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onRecover}
            disabled={recovering}
          >
            {recovering ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            ) : (
              <RefreshCw className="h-4 w-4" aria-hidden />
            )}
            Recuperar pendientes ({pendingCount})
          </Button>
        ) : null}
      </div>

      {recoverMsg ? (
        <p className="mb-3 text-xs text-muted-foreground">{recoverMsg}</p>
      ) : null}

      {loading ? (
        <Skeleton className="h-48 rounded-2xl border" />
      ) : null}

      {!loading && error ? <ErrorState message={error} onRetry={load} /> : null}

      {!loading && !error && rows.length === 0 ? (
        <EmptyState
          icon={CloudSun}
          title="Aún no hay intervalos con clima"
          description="Se necesitan al menos dos lecturas para formar un intervalo."
        />
      ) : null}

      {!loading && !error && rows.length > 0 ? (
        <div className="space-y-6">
          {hasAnyWeather ? (
            <div className="rounded-2xl border bg-card p-5 shadow-card sm:p-6">
              <h3 className="mb-1 text-base font-semibold">
                Temperatura vs consumo
              </h3>
              <p className="mb-4 text-sm text-muted-foreground">
                Barras: consumo del intervalo (kWh). Línea: temperatura promedio
                (°C). Los intervalos sin datos climáticos no trazan línea.
              </p>
              <WeatherConsumptionChart data={chart} />
            </div>
          ) : (
            <Alert variant="warning">Todavía no hay datos climáticos disponibles para estos intervalos.
              Usa &quot;Recuperar pendientes&quot; para consultarlos.</Alert>
          )}

          <DataTable
            caption="Clima por intervalo"
            data={pager.rows}
            rowKey={(w) => `${w.start_reading_id}-${w.end_reading_id}`}
            columns={weatherColumns}
          />
          {rows.length > 10 ? (
            <PaginationBar
              page={pager.page}
              totalPages={pager.totalPages}
              total={pager.total}
              onPrev={pager.goPrev}
              onNext={pager.goNext}
              unit={["intervalo", "intervalos"]}
            />
          ) : null}
        </div>
      ) : null}

      <p className="mt-3 text-xs text-muted-foreground">
        Fuente: datos meteorológicos de{" "}
        <a
          href="https://open-meteo.com"
          target="_blank"
          rel="noreferrer"
          className="underline hover:text-foreground"
        >
          Open-Meteo.com
        </a>{" "}
        (CC BY 4.0). Ubicación configurada: Ibagué, Tolima.
      </p>
    </section>
  );
}
