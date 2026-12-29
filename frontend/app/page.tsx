"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowRight,
  BarChart3,
  CalendarClock,
  Coins,
  Gauge,
  TrendingUp,
  Wallet,
} from "lucide-react";

import { IntervalChart, type IntervalPoint } from "@/components/charts/consumption-charts";
import { StatCard } from "@/components/stat-card";
import { Card, SectionHeader } from "@/components/ui/card";
import { LoadingOverlay } from "@/components/ui/loading-overlay";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { Skeleton } from "@/components/ui/skeleton";
import { buildIntervals } from "@/lib/intervals";
import { api, ApiError } from "@/lib/api";
import { useOnBackendRecovered } from "@/components/backend/backend-status-provider";
import { formatCOP, formatDate, formatKwh, monthLabelFrom } from "@/lib/format";
import type { DataQualityOut, PeriodConsumptionOut, ReadingOut, SummaryOut } from "@/lib/types";

export default function DashboardPage() {
  const [data, setData] = useState<SummaryOut | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [quality, setQuality] = useState<DataQualityOut | null>(null);
  // Consumo acumulado del mes en curso (día 1 → hoy), calculado al vuelo.
  const [monthToDate, setMonthToDate] = useState<PeriodConsumptionOut | null>(null);
  const [readings, setReadings] = useState<ReadingOut[]>([]);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    setMonthToDate(null);
    api
      .getSummary()
      .then((d) => {
        if (active) setData(d);
      })
      .catch((e) => {
        if (active) setError(e instanceof ApiError ? e.message : "Error inesperado.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    // Consumo del mes en curso (independiente: su error no rompe el dashboard).
    api
      .getCurrentMonthToDate()
      .then((p) => {
        if (active) setMonthToDate(p);
      })
      .catch(() => {
        if (active) setMonthToDate(null);
      });
    // Lecturas para la gráfica de intervalos (independiente: su error no rompe el dashboard).
    api
      .listReadings()
      .then((r) => {
        if (active) setReadings(r);
      })
      .catch(() => {
        if (active) setReadings([]);
      });
    // Calidad de datos (independiente: su error no rompe el dashboard).
    api
      .getDataQuality()
      .then((q) => {
        if (active) setQuality(q);
      })
      .catch(() => {
        if (active) setQuality(null);
      });
    return () => {
      active = false;
    };
  }, [reloadKey]);
  // Tras una indisponibilidad del backend, recarga solo si quedó un error.
  useOnBackendRecovered(() => {
    if (error) setReloadKey((k) => k + 1);
  });

  const hasReadings = data?.last_reading_date != null;
  // Últimos 12 intervalos (mismo cálculo que en Analítica).
  const recentIntervals: IntervalPoint[] = useMemo(
    () => buildIntervals(readings).slice(-12),
    [readings],
  );

  // Valor y pie del indicador "Consumo del periodo": acumulado del mes actual
  // hasta hoy. Si el rango no es suficiente, cae al total como referencia.
  const periodKwh =
    monthToDate && monthToDate.sufficient ? monthToDate.kwh : data?.total_kwh ?? 0;
  const periodHint = monthToDate
    ? monthToDate.sufficient
      ? `Del 1 de ${monthLabelFrom(monthToDate.start)} a hoy`
      : "Sin datos suficientes este mes"
    : undefined;

  return (
    <div className="mx-auto max-w-6xl">
      {/* Modal de carga: cubre la espera inicial del backend (evita página en
          blanco) y ofrece reintentar si falla. */}
      <LoadingOverlay
        open={loading || (!!error && !data)}
        message="Cargando el resumen…"
        error={!loading ? error : null}
        onRetry={() => setReloadKey((k) => k + 1)}
      />

      <PageHeader
        title="Dashboard"
        description="Resumen del consumo eléctrico de la vivienda."
      />

      {loading ? <LoadingGrid /> : null}

      {!loading && error ? (
        <ErrorState
          title="No se pudo cargar el resumen"
          message={error}
          onRetry={() => setReloadKey((k) => k + 1)}
        />
      ) : null}

      {!loading && !error && data && !hasReadings ? (
        <EmptyState
          icon={Gauge}
          title="Aún no hay lecturas registradas"
          description="Registra tu primera lectura del contador para ver el consumo y el costo."
          action={
            <Link
              href="/lecturas"
              className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground shadow-sm transition-colors hover:bg-primary/90 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
            >
              Registrar lectura <ArrowRight className="size-4" aria-hidden />
            </Link>
          }
        />
      ) : null}

      {!loading && !error && data && hasReadings ? (
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          {/* Fila principal: consumo y costos */}
          <StatCard
            featured
            index={0}
            className="col-span-2"
            label="Consumo del periodo"
            value={formatKwh(periodKwh)}
            hint={periodHint}
            icon={Activity}
            accent="orange"
          />
          <StatCard
            index={1}
            label="Costo estimado"
            value={formatCOP(data.estimated_cost)}
            icon={Coins}
            accent="amber"
          />
          <StatCard
            index={2}
            label="Promedio diario"
            value={`${formatKwh(data.avg_daily_kwh)}/día`}
            icon={Gauge}
            accent="blue"
          />
          {/* Fila secundaria: proyección y referencia */}
          <StatCard
            featured
            index={3}
            className="col-span-2"
            label="Proyección mensual"
            value={formatKwh(data.monthly_projection_kwh)}
            hint="Estimación estadística (promedio × 30)"
            icon={TrendingUp}
            accent="violet"
          />
          <StatCard
            index={4}
            label="Costo proyectado"
            value={formatCOP(data.monthly_projection_cost)}
            icon={Wallet}
            accent="amber"
          />
          <StatCard
            index={5}
            className="col-span-2 sm:col-span-1"
            label="Última lectura"
            value={formatDate(data.last_reading_date)}
            hint={
              data.last_reading_value != null
                ? `${formatKwh(data.last_reading_value)} en el contador`
                : undefined
            }
            icon={CalendarClock}
            accent="green"
          />
        </div>
      ) : null}

      {/* Comportamiento del consumo: gráfica de los últimos intervalos. */}
      {!loading && !error && data && hasReadings ? (
        <section className="mt-8">
          <SectionHeader
            title="Comportamiento del consumo"
            description="Consumo entre lecturas consecutivas (últimos intervalos)."
            actions={
              <Link
                href="/analitica"
                className="inline-flex items-center gap-1.5 rounded-lg text-sm font-medium text-primary outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                Ver analítica completa
                <ArrowRight className="size-4" aria-hidden />
              </Link>
            }
          />
          <Card className="reveal p-4 sm:p-5" style={{ "--i": 6 } as React.CSSProperties}>
            {recentIntervals.length > 0 ? (
              <IntervalChart data={recentIntervals} height={260} />
            ) : (
              <div className="flex flex-col items-center gap-2 py-10 text-center">
                <BarChart3 className="size-6 text-muted-foreground" aria-hidden />
                <p className="text-sm text-muted-foreground">
                  Se necesitan al menos dos lecturas para graficar un intervalo.
                </p>
              </div>
            )}
          </Card>
        </section>
      ) : null}

      {/* Calidad de datos */}
      {quality ? <DataQualitySection q={quality} /> : null}
    </div>
  );
}

function LoadingGrid() {
  return (
    <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4" aria-hidden>
      {[2, 1, 1, 2, 1, 1].map((span, i) => (
        <Skeleton
          key={i}
          className={`h-32 rounded-2xl border ${span === 2 ? "col-span-2" : ""}`}
        />
      ))}
    </div>
  );
}

function QualityStat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border bg-background/60 p-3 text-center">
      <p className="text-xl font-bold tabular-nums">{value}</p>
      <p className="mt-0.5 text-xs text-muted-foreground">{label}</p>
    </div>
  );
}

function DataQualitySection({ q }: { q: DataQualityOut }) {
  const c = q.confidence_counts ?? {};
  return (
    <section className="mt-8">
      <SectionHeader
        title="Calidad de datos"
        description="Cuánta de la información es medición real y cuánta es estimada. Los días interpolados y las lecturas pendientes no son mediciones confirmadas."
      />
      <Card className="reveal p-5" style={{ "--i": 7 } as React.CSSProperties}>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          <QualityStat label="Lecturas" value={q.total_readings} />
          <QualityStat label="Días observados" value={q.observed_days} />
          <QualityStat label="Días interpolados" value={q.interpolated_days} />
          <QualityStat label="Con hora real" value={q.time_known_count} />
          <QualityStat label="Intervalos irregulares" value={q.irregular_intervals.length} />
          <QualityStat label="Verificadas" value={c.verified ?? 0} />
          <QualityStat label="Confirmadas" value={c.confirmed ?? 0} />
          <QualityStat label="Inferidas" value={c.inferred ?? 0} />
          <QualityStat label="Pendientes" value={c.pending ?? 0} />
        </div>
        <div className="mt-4 space-y-1 text-xs text-muted-foreground">
          <p>
            <strong>Interpolado:</strong> día sin lectura propia; su consumo se
            reparte desde una lectura posterior. No es una medición directa.
          </p>
          <p>
            <strong>Pendiente / inferida:</strong> la fecha aún no está
            confirmada. Úsalas con cautela para análisis.
          </p>
        </div>
      </Card>
    </section>
  );
}
