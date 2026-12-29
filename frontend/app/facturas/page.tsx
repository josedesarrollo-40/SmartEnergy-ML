"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { FileText, Loader2, Plus, Trash2 } from "lucide-react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Field, Input, Select } from "@/components/ui/input";
import { LoadingOverlay } from "@/components/ui/loading-overlay";
import { ConfirmDialog } from "@/components/ui/modal";
import { PageHeader } from "@/components/ui/page-header";
import { PaginationBar, usePagination } from "@/components/ui/pagination";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { useOnBackendRecovered } from "@/components/backend/backend-status-provider";
import { api, ApiError, type InvoiceCreate } from "@/lib/api";
import { formatCOP, formatDate, formatKwh } from "@/lib/format";
import type { InvoiceComparisonOut, InvoiceOut, PeriodConsumptionOut } from "@/lib/types";

const MONTHS = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
];

export default function FacturasPage() {
  const [invoices, setInvoices] = useState<InvoiceOut[]>([]);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState<string | null>(null);

  const [form, setForm] = useState({
    period_start: "",
    period_end: "",
    billed_kwh: "",
    billed_amount: "",
    issued_date: "",
    notes: "",
  });
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  const [comparison, setComparison] = useState<InvoiceComparisonOut | null>(null);
  const [comparingId, setComparingId] = useState<number | null>(null);
  const [pendingDelete, setPendingDelete] = useState<InvoiceOut | null>(null);

  // Orden estable: período más reciente primero. Se conserva al paginar.
  const sorted = useMemo(
    () =>
      [...invoices].sort((a, b) => b.period_start.localeCompare(a.period_start)),
    [invoices],
  );
  const pager = usePagination(sorted, 10, sorted.length);

  const load = useCallback(async () => {
    setLoading(true);
    setListError(null);
    try {
      setInvoices(await api.listInvoices());
    } catch (e) {
      setListError(e instanceof ApiError ? e.message : "Error al cargar facturas.");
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

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    setSuccess(null);

    const kwh = Number(form.billed_kwh);
    const amount = Number(form.billed_amount);
    if (!form.period_start || !form.period_end) {
      return setFormError("Indica el período (fecha inicial y final).");
    }
    if (form.period_end < form.period_start) {
      return setFormError("La fecha final no puede ser anterior a la inicial.");
    }
    if (form.billed_kwh === "" || Number.isNaN(kwh) || kwh < 0) {
      return setFormError("Indica un consumo facturado válido (kWh ≥ 0).");
    }
    if (form.billed_amount === "" || Number.isNaN(amount) || amount < 0) {
      return setFormError("Indica un valor facturado válido (COP ≥ 0).");
    }

    const payload: InvoiceCreate = {
      period_start: form.period_start,
      period_end: form.period_end,
      billed_kwh: kwh,
      billed_amount: amount,
      issued_date: form.issued_date || null,
      notes: form.notes.trim() || null,
    };

    setSubmitting(true);
    try {
      await api.createInvoice(payload);
      setSuccess("Factura registrada.");
      setForm({
        period_start: "", period_end: "", billed_kwh: "",
        billed_amount: "", issued_date: "", notes: "",
      });
      await load();
    } catch (e) {
      setFormError(e instanceof ApiError ? e.message : "No se pudo registrar.");
    } finally {
      setSubmitting(false);
    }
  }

  async function onDelete(inv: InvoiceOut) {
    setPendingDelete(null);
    setDeletingId(inv.id);
    try {
      await api.deleteInvoice(inv.id);
      if (comparison?.period_start === inv.period_start) setComparison(null);
      await load();
    } catch (e) {
      setListError(e instanceof ApiError ? e.message : "No se pudo eliminar.");
    } finally {
      setDeletingId(null);
    }
  }

  async function onCompare(inv: InvoiceOut) {
    setComparingId(inv.id);
    setComparison(null);
    try {
      setComparison(await api.compareInvoice(inv.id));
    } catch (e) {
      setListError(e instanceof ApiError ? e.message : "No se pudo comparar.");
    } finally {
      setComparingId(null);
    }
  }

  const columns: Column<InvoiceOut>[] = [
    {
      id: "periodo",
      header: "Período",
      primary: true,
      className: "whitespace-nowrap",
      cell: (inv) => `${formatDate(inv.period_start)} – ${formatDate(inv.period_end)}`,
    },
    {
      id: "kwh",
      header: "kWh facturado",
      className: "whitespace-nowrap",
      cell: (inv) => formatKwh(inv.billed_kwh),
    },
    {
      id: "valor",
      header: "Valor",
      className: "whitespace-nowrap",
      cell: (inv) => formatCOP(inv.billed_amount),
    },
    {
      id: "acciones",
      header: "Acciones",
      actions: true,
      cell: (inv) => (
        <>
          <Button
            variant="outline"
            size="sm"
            onClick={() => onCompare(inv)}
            disabled={comparingId === inv.id}
          >
            {comparingId === inv.id ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            ) : (
              "Comparar"
            )}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setPendingDelete(inv)}
            disabled={deletingId === inv.id}
            aria-label="Eliminar factura"
          >
            {deletingId === inv.id ? (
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
        open={loading && invoices.length === 0}
        message="Cargando facturas…"
        error={!loading && listError && invoices.length === 0 ? listError : null}
        onRetry={load}
      />

      <PageHeader title="Facturas" description="Registra las facturas reales y compáralas con el cálculo de SmartEnergy ML." />

      <MonthlySection months={MONTHS} />

      {/* Registrar factura */}
      <form onSubmit={onSubmit} className="mb-8 rounded-2xl border bg-card p-5 shadow-card sm:p-6">
        <h2 className="mb-1 text-lg font-semibold">Registrar factura</h2>
        <p className="mb-4 text-sm text-muted-foreground">
          El período facturado es independiente del mes calendario.
        </p>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Fecha inicial del período">
            <Input type="date" required value={form.period_start}
              onChange={(e) => setForm({ ...form, period_start: e.target.value })}
               />
          </Field>
          <Field label="Fecha final del período">
            <Input type="date" required value={form.period_end}
              onChange={(e) => setForm({ ...form, period_end: e.target.value })}
               />
          </Field>
          <Field label="Consumo facturado (kWh)">
            <Input type="number" step="0.001" min="0" required value={form.billed_kwh}
              onChange={(e) => setForm({ ...form, billed_kwh: e.target.value })}
               />
          </Field>
          <Field label="Valor facturado (COP)">
            <Input type="number" step="0.01" min="0" required value={form.billed_amount}
              onChange={(e) => setForm({ ...form, billed_amount: e.target.value })}
               />
          </Field>
          <Field label="Fecha de emisión (opcional)">
            <Input type="date" value={form.issued_date}
              onChange={(e) => setForm({ ...form, issued_date: e.target.value })}
               />
          </Field>
          <Field label="Observaciones (opcional)">
            <Input type="text" value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
               />
          </Field>
        </div>
        {formError ? <Alert variant="error" className="mt-4">{formError}</Alert> : null}
        {success ? <Alert variant="success" className="mt-4">{success}</Alert> : null}
        <Button type="submit" disabled={submitting} className="mt-4">
          {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
          Registrar factura
        </Button>
      </form>

      {/* Lista */}
      <section>
        <h2 className="mb-3 text-lg font-semibold">Facturas registradas</h2>
        {loading ? (
          <div className="space-y-3" aria-hidden>
            {[0, 1].map((i) => (
              <Skeleton key={i} className="h-16 rounded-2xl border" />
            ))}
          </div>
        ) : null}
        {!loading && listError ? <ErrorState message={listError} onRetry={load} /> : null}
        {!loading && !listError && invoices.length === 0 ? (
          <EmptyState
            icon={FileText}
            title="Aún no hay facturas registradas"
            description="Registra una factura para compararla con el cálculo de SmartEnergy ML."
          />
        ) : null}
        {!loading && invoices.length > 0 ? (
          <DataTable
            caption="Facturas registradas"
            data={pager.rows}
            rowKey={(inv) => inv.id}
            columns={columns}
          />
        ) : null}
        {!loading && invoices.length > 10 ? (
          <PaginationBar
            page={pager.page}
            totalPages={pager.totalPages}
            total={pager.total}
            onPrev={pager.goPrev}
            onNext={pager.goNext}
            unit={["factura", "facturas"]}
          />
        ) : null}

        {comparison ? <ComparisonCard c={comparison} /> : null}
      </section>
      <ConfirmDialog
        open={pendingDelete !== null}
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => pendingDelete && onDelete(pendingDelete)}
        title="Eliminar factura"
        description={
          pendingDelete
            ? `¿Eliminar la factura del período ${formatDate(pendingDelete.period_start)} – ${formatDate(pendingDelete.period_end)}?`
            : undefined
        }
        confirmLabel="Eliminar"
        destructive
      />
    </div>
  );
}

function ComparisonCard({ c }: { c: InvoiceComparisonOut }) {
  return (
    <div className="reveal mt-6 rounded-2xl border bg-card p-5 shadow-card sm:p-6">
      <h3 className="mb-1 text-base font-semibold">
        Comparación · {formatDate(c.period_start)} – {formatDate(c.period_end)}
      </h3>
      {!c.calculated_sufficient ? (
        <Alert variant="warning" className="mb-3">Información insuficiente para calcular este período con las lecturas
          disponibles.</Alert>
      ) : c.calculated_estimated ? (
        <Alert variant="warning" className="mb-3">El cálculo incluye interpolación en los bordes del período (estimado).</Alert>
      ) : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-xl border bg-background/60 p-3">
          <p className="text-xs text-muted-foreground">Consumo</p>
          <p className="text-sm">Calculado: <strong>{formatKwh(c.calculated_kwh)}</strong></p>
          <p className="text-sm">Facturado: <strong>{formatKwh(c.billed_kwh)}</strong></p>
          <p className="text-sm text-muted-foreground">
            Diferencia: {formatKwh(c.kwh_diff)}
            {c.kwh_diff_pct !== null ? ` (${c.kwh_diff_pct}%)` : " (—)"}
          </p>
        </div>
        <div className="rounded-xl border bg-background/60 p-3">
          <p className="text-xs text-muted-foreground">Costo</p>
          <p className="text-sm">Calculado: <strong>{formatCOP(c.calculated_cost)}</strong></p>
          <p className="text-sm">Facturado: <strong>{formatCOP(c.billed_amount)}</strong></p>
          <p className="text-sm text-muted-foreground">
            Diferencia: {formatCOP(c.cost_diff)}
            {c.cost_diff_pct !== null ? ` (${c.cost_diff_pct}%)` : " (—)"}
          </p>
        </div>
      </div>
    </div>
  );
}

function MonthlySection({ months }: { months: string[] }) {
  // Año/mes por defecto se fijan en el cliente (useEffect), no en el prerender.
  const [year, setYear] = useState(2026);
  const [month, setMonth] = useState(1);
  const [result, setResult] = useState<PeriodConsumptionOut | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const now = new Date();
    setYear(now.getFullYear());
    setMonth(now.getMonth() + 1);
  }, []);

  async function query() {
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      setResult(await api.getMonthly(year, month));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Error al consultar el mes.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mb-8 rounded-2xl border bg-card p-5 shadow-card sm:p-6">
      <h2 className="mb-1 text-lg font-semibold">Consumo por mes calendario</h2>
      <p className="mb-4 text-sm text-muted-foreground">
        Del día 1 al último del mes. Es independiente del ciclo real de facturación.
      </p>
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Año">
          <Input type="number" value={year} min={2000} max={2100}
            onChange={(e) => setYear(Number(e.target.value))}
            className="w-28" />
        </Field>
        <Field label="Mes">
          <Select value={month} onChange={(e) => setMonth(Number(e.target.value))}>
            {months.map((m, i) => (
              <option key={i} value={i + 1}>{m}</option>
            ))}
          </Select>
        </Field>
        <Button type="button" onClick={query} disabled={loading}>
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          Consultar
        </Button>
      </div>
      {error ? <Alert variant="error" className="mt-4">{error}</Alert> : null}
      {result ? (
        result.sufficient ? (
          <div className="mt-4 rounded-xl border bg-background/60 p-3 text-sm">
            <p>Consumo calculado: <strong>{formatKwh(result.kwh)}</strong></p>
            <p>Costo calculado: <strong>{formatCOP(result.estimated_cost)}</strong></p>
            {result.estimated ? (
              <p className="mt-1 text-xs text-warning">
                Incluye interpolación: {Math.round(result.estimated_fraction * 100)}% del
                consumo es estimado.
              </p>
            ) : (
              <p className="mt-1 text-xs text-muted-foreground">
                Cálculo sobre lecturas completas (sin interpolación).
              </p>
            )}
          </div>
        ) : (
          <Alert variant="warning" className="mt-4">Información insuficiente: no hay lecturas que cubran ese mes.</Alert>
        )
      ) : null}
    </div>
  );
}
