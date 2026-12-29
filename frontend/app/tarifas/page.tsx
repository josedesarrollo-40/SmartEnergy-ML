"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, Save } from "lucide-react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { LoadingOverlay } from "@/components/ui/loading-overlay";
import { PageHeader } from "@/components/ui/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/states";
import { useOnBackendRecovered } from "@/components/backend/backend-status-provider";
import { api, ApiError, type TariffUpdate } from "@/lib/api";
import { formatCOP, formatDate, localTodayISO } from "@/lib/format";
import type { TariffOut } from "@/lib/types";

const todayISO = localTodayISO;

export default function TarifasPage() {
  const [tariff, setTariff] = useState<TariffOut | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [form, setForm] = useState({ price_per_kwh: "", valid_from: "" });
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      setTariff(await api.getTariff());
    } catch (e) {
      setLoadError(e instanceof ApiError ? e.message : "Error al cargar la tarifa.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);
  // Tras una indisponibilidad del backend, recarga solo si quedó un error.
  useOnBackendRecovered(() => {
    if (loadError) load();
  });

  // Fecha de vigencia por defecto = hoy, solo en el cliente.
  useEffect(() => {
    setForm((f) => (f.valid_from ? f : { ...f, valid_from: todayISO() }));
  }, []);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    setSuccess(null);

    const price = Number(form.price_per_kwh);
    if (form.price_per_kwh === "" || Number.isNaN(price)) {
      return setFormError("Indica el precio por kWh.");
    }
    if (price <= 0) return setFormError("El precio debe ser mayor que cero.");
    if (!form.valid_from) return setFormError("Indica la fecha de inicio de vigencia.");

    const payload: TariffUpdate = {
      price_per_kwh: price,
      currency: "COP",
      valid_from: form.valid_from,
    };

    setSaving(true);
    try {
      await api.updateTariff(payload);
      setSuccess("Tarifa guardada. Se registró como una nueva tarifa histórica.");
      setForm({ price_per_kwh: "", valid_from: todayISO() });
      await load();
    } catch (e) {
      setFormError(e instanceof ApiError ? e.message : "No se pudo guardar la tarifa.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto max-w-6xl">
      <LoadingOverlay
        open={loading && !tariff}
        message="Cargando la tarifa…"
        error={!loading && loadError && !tariff ? loadError : null}
        onRetry={load}
      />

      <PageHeader title="Tarifas" description="Consulta la tarifa vigente y registra nuevas tarifas por kWh." />

      {/* Tarifa vigente */}
      <section className="mb-8">
        <h2 className="mb-3 text-lg font-semibold">Tarifa vigente</h2>

        {loading ? (
          <Skeleton className="h-28 rounded-2xl border" />
        ) : null}

        {!loading && loadError ? <ErrorState message={loadError} onRetry={load} /> : null}

        {!loading && !loadError && tariff ? (
          <div className="rounded-2xl border bg-card p-5 shadow-card sm:p-6">
            <div className="flex flex-wrap items-baseline gap-x-6 gap-y-2">
              <div>
                <p className="text-sm text-muted-foreground">Precio por kWh</p>
                <p className="text-3xl font-bold tracking-tight text-primary tabular-nums">{formatCOP(tariff.price_per_kwh)}</p>
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Moneda</p>
                <p className="font-medium">{tariff.currency}</p>
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Vigente desde</p>
                <p className="font-medium">{formatDate(tariff.valid_from)}</p>
              </div>
            </div>

            {!tariff.persisted ? (
              <Alert variant="warning" className="mt-4">
                Esta es la <strong>tarifa predeterminada</strong> (en memoria). Aún
                no hay ninguna tarifa guardada en la base de datos. Guarda una para
                fijarla.
              </Alert>
            ) : null}
          </div>
        ) : null}
      </section>

      {/* Actualizar tarifa */}
      <form onSubmit={onSubmit} className="reveal mb-8 rounded-2xl border bg-card p-5 shadow-card sm:p-6">
        <h2 className="mb-1 text-lg font-semibold">Registrar nueva tarifa</h2>
        <p className="mb-4 text-sm text-muted-foreground">
          Guardar no borra la tarifa anterior: se registra una nueva tarifa histórica
          con su fecha de vigencia.
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Precio por kWh (COP)">
            <Input
              type="number"
              step="0.0001"
              min="0"
              inputMode="decimal"
              value={form.price_per_kwh}
              onChange={(e) => setForm({ ...form, price_per_kwh: e.target.value })}
              placeholder="Ej. 997.92"
              
              required
            />
          </Field>
          <Field label="Vigente desde">
            <Input
              type="date"
              value={form.valid_from}
              onChange={(e) => setForm({ ...form, valid_from: e.target.value })}
              
              required
            />
          </Field>
        </div>

        {formError ? <Alert variant="error" className="mt-4">{formError}</Alert> : null}
        {success ? <Alert variant="success" className="mt-4">{success}</Alert> : null}

        <Button type="submit" disabled={saving} className="mt-4">
          {saving ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
          ) : (
            <Save className="h-4 w-4" aria-hidden />
          )}
          Guardar tarifa
        </Button>
      </form>

      {/* Historial: pendiente de endpoint en el backend */}
      <section>
        <h2 className="mb-3 text-lg font-semibold">Historial de tarifas</h2>
        <div className="rounded-2xl border border-dashed bg-card p-6 text-sm text-muted-foreground">
          El backend aún no expone un endpoint para listar el historial de tarifas
          (solo <code className="rounded bg-muted px-1 py-0.5">GET /api/tariff</code>{" "}
          devuelve la vigente). Esta sección queda preparada para mostrar la tabla
          cuando exista ese contrato.
        </div>
      </section>
    </div>
  );
}
