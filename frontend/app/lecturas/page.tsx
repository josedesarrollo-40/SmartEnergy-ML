"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Gauge, Loader2, Plus, Trash2 } from "lucide-react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Checkbox, Field, Input } from "@/components/ui/input";
import { LoadingOverlay } from "@/components/ui/loading-overlay";
import { ConfirmDialog } from "@/components/ui/modal";
import { PageHeader } from "@/components/ui/page-header";
import { PaginationBar, usePagination } from "@/components/ui/pagination";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { Skeleton } from "@/components/ui/skeleton";
import { useOnBackendRecovered } from "@/components/backend/backend-status-provider";
import { api, ApiError, type ReadingCreate } from "@/lib/api";
import { formatDate, formatKwh, localTodayISO } from "@/lib/format";
import type { ReadingOut } from "@/lib/types";

const todayISO = localTodayISO;

export default function LecturasPage() {
  const [readings, setReadings] = useState<ReadingOut[]>([]);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState<string | null>(null);

  // reading_date se fija en el cliente (useEffect) para no evaluar new Date()
  // durante el prerender estático de Next.
  const [form, setForm] = useState({
    reading_date: "",
    reading_time: "",
    value_kwh: "",
    note: "",
    observed_now: false,
  });
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [confirmingId, setConfirmingId] = useState<number | null>(null);
  const [onlyPending, setOnlyPending] = useState(false);
  // Confirmaciones (antes window.confirm): la acción se ejecuta al aceptar.
  const [pendingConfirm, setPendingConfirm] = useState<ReadingOut | null>(null);
  const [pendingDelete, setPendingDelete] = useState<ReadingOut | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setListError(null);
    try {
      setReadings(await api.listReadings());
    } catch (e) {
      setListError(e instanceof ApiError ? e.message : "Error al cargar.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);
  // Tras una indisponibilidad del backend, recarga solo si quedó un error.
  useOnBackendRecovered(() => {
    if (listError) load();
  });

  // Fecha por defecto = hoy, solo en el cliente.
  useEffect(() => {
    setForm((f) => (f.reading_date ? f : { ...f, reading_date: todayISO() }));
  }, []);

  // Consumo por intervalo: diferencia con la lectura anterior (orden ascendente,
  // tal como llega del backend). Luego se ordena descendente para el historial.
  const filtered = useMemo(() => {
    const withConsumo = readings.map((r, i) => {
      const prev = i > 0 ? readings[i - 1] : null;
      const consumo =
        prev && r.value_kwh >= prev.value_kwh ? r.value_kwh - prev.value_kwh : null;
      return { reading: r, consumo };
    });
    // Orden descendente por fecha + hora (más reciente primero).
    withConsumo.sort((a, b) => {
      const ka = `${a.reading.reading_date} ${a.reading.reading_time ?? ""}`;
      const kb = `${b.reading.reading_date} ${b.reading.reading_time ?? ""}`;
      return kb.localeCompare(ka);
    });
    return onlyPending
      ? withConsumo.filter((x) => x.reading.date_confidence === "pending")
      : withConsumo;
  }, [readings, onlyPending]);

  // Paginación 10/página; conserva filtro (onlyPending) al cambiar de página.
  const pager = usePagination(filtered, 10, onlyPending);
  const rows = pager.rows;

  async function onConfirm(r: ReadingOut) {
    setPendingConfirm(null);
    setConfirmingId(r.id);
    try {
      await api.confirmReadingDate(r.id);
      await load();
    } catch (e) {
      setListError(e instanceof ApiError ? e.message : "No se pudo confirmar.");
    } finally {
      setConfirmingId(null);
    }
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    setSuccess(null);

    const value = Number(form.value_kwh);
    if (!form.reading_date) return setFormError("Indica la fecha de la lectura.");
    if (form.value_kwh === "" || Number.isNaN(value)) {
      return setFormError("Indica un valor numérico para la lectura.");
    }
    if (value < 0) return setFormError("El valor no puede ser negativo.");

    // observed_now solo tiene efecto (verified) si además hay hora real.
    if (form.observed_now && !form.reading_time) {
      return setFormError(
        "Para marcar la lectura como observada ahora, indica también la hora real.",
      );
    }

    const payload: ReadingCreate = {
      reading_date: form.reading_date,
      reading_time: form.reading_time || null,
      value_kwh: value,
      note: form.note.trim() || null,
      observed_now: form.observed_now && !!form.reading_time,
    };

    setSubmitting(true);
    try {
      await api.createReading(payload);
      setSuccess("Lectura registrada.");
      setForm({
        reading_date: todayISO(),
        reading_time: "",
        value_kwh: "",
        note: "",
        observed_now: false,
      });
      await load();
    } catch (e) {
      setFormError(e instanceof ApiError ? e.message : "No se pudo registrar.");
    } finally {
      setSubmitting(false);
    }
  }

  async function onDelete(r: ReadingOut) {
    setPendingDelete(null);
    setDeletingId(r.id);
    try {
      await api.deleteReading(r.id);
      await load();
    } catch (e) {
      setListError(e instanceof ApiError ? e.message : "No se pudo eliminar.");
    } finally {
      setDeletingId(null);
    }
  }

  const columns: Column<(typeof rows)[number]>[] = [
    {
      id: "fecha",
      header: "Fecha",
      primary: true,
      className: "whitespace-nowrap",
      cell: ({ reading: r }) => formatDate(r.reading_date),
    },
    {
      id: "hora",
      header: "Hora",
      className: "tabular-nums",
      cell: ({ reading: r }) => (r.reading_time ? r.reading_time.slice(0, 5) : "—"),
    },
    {
      id: "lectura",
      header: "Lectura (kWh)",
      cell: ({ reading: r }) => formatKwh(r.value_kwh),
    },
    {
      id: "consumo",
      header: "Consumo",
      cell: ({ consumo }) => (consumo === null ? "—" : formatKwh(consumo)),
    },
    {
      id: "confianza",
      header: "Confianza",
      cell: ({ reading: r }) => <ConfidenceBadge value={r.date_confidence} />,
    },
    {
      id: "nota",
      header: "Nota",
      className: "text-muted-foreground",
      cell: ({ reading: r }) => r.note ?? "—",
    },
    {
      id: "acciones",
      header: "Acción",
      actions: true,
      cell: ({ reading: r }) => (
        <>
          {r.date_confidence === "pending" ? (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setPendingConfirm(r)}
              disabled={confirmingId === r.id}
            >
              {confirmingId === r.id ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
              ) : (
                "Confirmar fecha"
              )}
            </Button>
          ) : null}
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setPendingDelete(r)}
            disabled={deletingId === r.id}
            aria-label="Eliminar lectura"
          >
            {deletingId === r.id ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            ) : (
              <Trash2 className="h-4 w-4 text-destructive" aria-hidden />
            )}
          </Button>
        </>
      ),
    },
  ];

  return (
    <div className="mx-auto max-w-6xl">
      <LoadingOverlay
        open={loading && readings.length === 0}
        message="Cargando lecturas…"
        error={!loading && listError && readings.length === 0 ? listError : null}
        onRetry={load}
      />

      <PageHeader title="Lecturas" description="Registra las lecturas del contador y consulta el historial." />

      {/* Formulario de registro */}
      <form
        onSubmit={onSubmit}
        className="reveal mb-8 rounded-2xl border bg-card p-5 shadow-card sm:p-6"
      >
        <h2 className="mb-4 text-lg font-semibold">Nueva lectura</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Fecha">
            <Input
              type="date"
              value={form.reading_date}
              onChange={(e) => setForm({ ...form, reading_date: e.target.value })}
              
              required
            />
          </Field>
          <Field label="Hora real (opcional)">
            <div className="flex gap-2">
              <Input
                type="time"
                step="1"
                value={form.reading_time}
                onChange={(e) => setForm({ ...form, reading_time: e.target.value })}
                className="w-full"
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-10 shrink-0"
                onClick={() =>
                  setForm({
                    ...form,
                    reading_time: new Date().toTimeString().slice(0, 8),
                  })
                }
              >
                Ahora
              </Button>
            </div>
          </Field>
          <Field label="Lectura del medidor (kWh)">
            <Input
              type="number"
              step="0.001"
              min="0"
              inputMode="decimal"
              value={form.value_kwh}
              onChange={(e) => setForm({ ...form, value_kwh: e.target.value })}
              placeholder="Ej. 1234.5"
              
              required
            />
          </Field>
          <Field label="Nota (opcional)">
            <Input
              type="text"
              value={form.note}
              onChange={(e) => setForm({ ...form, note: e.target.value })}
              placeholder="Opcional"
              
            />
          </Field>
        </div>

        <label className="mt-4 flex items-start gap-2 text-sm">
          <Checkbox
            checked={form.observed_now}
            onChange={(e) => setForm({ ...form, observed_now: e.target.checked })}
            className="mt-0.5"
          />
          <span>
            La observé ahora en el medidor (fecha y hora reales).
            <span className="block text-xs text-muted-foreground">
              Marca la lectura como verificada. Requiere indicar la hora real.
            </span>
          </span>
        </label>

        {/* Confirmación de datos antes de guardar */}
        {form.value_kwh && form.reading_date ? (
          <div className="mt-4 rounded-md border bg-muted/40 p-3 text-sm">
            <p className="font-medium">Vas a registrar:</p>
            <p className="text-muted-foreground">
              {form.reading_date}
              {form.reading_time ? ` ${form.reading_time}` : " (sin hora)"} ·{" "}
              {form.value_kwh} kWh
              {" · "}
              {form.observed_now && form.reading_time
                ? "verificada"
                : "confirmada"}
            </p>
          </div>
        ) : null}

        {formError ? <Alert variant="error" className="mt-4">{formError}</Alert> : null}
        {success ? <Alert variant="success" className="mt-4">{success}</Alert> : null}

        <Button type="submit" disabled={submitting} className="mt-4">
          {submitting ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
          ) : (
            <Plus className="h-4 w-4" aria-hidden />
          )}
          Registrar lectura
        </Button>
      </form>

      {/* Historial */}
      <section>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">Historial</h2>
          <label className="flex items-center gap-2 text-sm text-muted-foreground">
            <Checkbox
              checked={onlyPending}
              onChange={(e) => setOnlyPending(e.target.checked)}
            />
            Solo pendientes
          </label>
        </div>

        {loading ? (
          <div className="space-y-3" aria-hidden>
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-16 rounded-2xl border" />
            ))}
          </div>
        ) : null}
        {!loading && listError ? <ErrorState message={listError} onRetry={load} /> : null}
        {!loading && !listError && readings.length === 0 ? (
          <EmptyState
            icon={Gauge}
            title="Todavía no hay lecturas registradas"
            description="Usa el formulario de arriba para registrar la primera lectura del contador."
          />
        ) : null}
        {!loading && !listError && readings.length > 0 && filtered.length === 0 ? (
          <EmptyState
            icon={Gauge}
            title="No hay lecturas pendientes"
            description="No hay lecturas pendientes con el filtro actual."
          />
        ) : null}
        {!loading && !listError && filtered.length > 0 ? (
          <DataTable
            caption="Historial de lecturas"
            data={rows}
            rowKey={(x) => x.reading.id}
            columns={columns}
          />
        ) : null}
        {/* Paginación */}
        {!loading && !listError && filtered.length > 0 ? (
          <PaginationBar
            page={pager.page}
            totalPages={pager.totalPages}
            total={pager.total}
            onPrev={pager.goPrev}
            onNext={pager.goNext}
          />
        ) : null}
      </section>
      <ConfirmDialog
        open={pendingConfirm !== null}
        onCancel={() => setPendingConfirm(null)}
        onConfirm={() => pendingConfirm && onConfirm(pendingConfirm)}
        title="Confirmar fecha de la lectura"
        description={
          pendingConfirm
            ? `¿Confirmas que la fecha ${formatDate(pendingConfirm.reading_date)} de esta lectura (${formatKwh(pendingConfirm.value_kwh)}) es correcta?`
            : undefined
        }
        confirmLabel="Confirmar fecha"
      />
      <ConfirmDialog
        open={pendingDelete !== null}
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => pendingDelete && onDelete(pendingDelete)}
        title="Eliminar lectura"
        description={
          pendingDelete
            ? `¿Eliminar la lectura del ${formatDate(pendingDelete.reading_date)} (${formatKwh(pendingDelete.value_kwh)})?`
            : undefined
        }
        confirmLabel="Eliminar"
        destructive
      />
    </div>
  );
}

const CONFIDENCE_STYLE: Record<string, string> = {
  verified: "bg-success/15 text-success",
  confirmed: "bg-info/15 text-info",
  inferred: "bg-warning/15 text-warning",
  pending: "bg-muted text-muted-foreground",
};

const CONFIDENCE_LABEL: Record<string, string> = {
  verified: "Verificada",
  confirmed: "Confirmada",
  inferred: "Inferida",
  pending: "Pendiente",
};

function ConfidenceBadge({ value }: { value: string }) {
  const style = CONFIDENCE_STYLE[value] ?? "bg-muted text-muted-foreground";
  return (
    <span
      className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${style}`}
    >
      {CONFIDENCE_LABEL[value] ?? value}
    </span>
  );
}
