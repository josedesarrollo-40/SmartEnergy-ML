"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, Loader2, RefreshCw, WifiOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LogoMark } from "@/components/logo";
import type { BackendSnapshot } from "@/lib/backend/core";

// Evita un parpadeo por microcortes: la pantalla aparece si la espera dura más.
const SHOW_AFTER_MS = 1200;

/** Pantalla global de espera mientras el backend inicia, no responde o no hay red. */
export function BackendWaitScreen({
  snapshot,
  onRetry,
}: {
  snapshot: BackendSnapshot;
  onRetry: () => void;
}) {
  const { status, since } = snapshot;
  const active = status !== "online";
  // Se derivan de la espera actual (`since`) para no llamar a setState en el cuerpo del efecto.
  const [shownFor, setShownFor] = useState<number | null>(null);
  const [tickNow, setTickNow] = useState(0);
  const visible = active && shownFor === since;
  const elapsed = active && since != null && tickNow > 0 ? Math.max(0, Math.floor((tickNow - since) / 1000)) : 0;

  useEffect(() => {
    if (!active || since == null) return;
    const show = setTimeout(() => setShownFor(since), Math.max(0, SHOW_AFTER_MS - (Date.now() - since)));
    const tick = setInterval(() => setTickNow(Date.now()), 1000);
    return () => {
      clearTimeout(show);
      clearInterval(tick);
    };
  }, [active, since]);

  useEffect(() => {
    if (!visible) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [visible]);

  if (!active || !visible) return null;

  const gaveUp = status === "unreachable";
  const offline = status === "offline";
  const title = offline
    ? "Sin conexión a internet"
    : gaveUp
      ? "El servidor no responde"
      : "El servidor se está iniciando";
  const detail = offline
    ? "Cuando vuelva la red se reanudará automáticamente. Tus datos no se pierden."
    : gaveUp
      ? "Sigue sin responder tras varios intentos. Comprueba tu conexión e inténtalo de nuevo."
      : "Es normal tras un rato sin uso y puede tardar cerca de un minuto. Seguirás en esta pantalla y todo se reanudará solo.";

  return (
    <div
      role={gaveUp ? "alertdialog" : "status"}
      aria-live="polite"
      aria-busy={!gaveUp}
      aria-label={title}
      className="fixed inset-0 z-[90] flex items-center justify-center p-4"
    >
      <div aria-hidden className="absolute inset-0 bg-background/80 backdrop-blur-md" />
      <div className="relative w-full max-w-sm rounded-2xl border bg-card p-6 text-center shadow-float">
        {gaveUp || offline ? (
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-destructive/10 text-destructive">
            {offline ? (
              <WifiOff className="h-6 w-6" aria-hidden />
            ) : (
              <AlertTriangle className="h-6 w-6" aria-hidden />
            )}
          </span>
        ) : (
          <span className="relative mx-auto flex h-14 w-14 items-center justify-center">
            <Loader2
              className="absolute h-14 w-14 animate-spin text-primary/70 motion-reduce:animate-none"
              aria-hidden
            />
            <LogoMark className="h-7 w-7" />
          </span>
        )}
        <p className="mt-4 font-semibold text-foreground">{title}</p>
        <p className="mt-1 text-sm text-muted-foreground">{detail}</p>
        {!gaveUp ? (
          <p className="mt-3 text-xs text-muted-foreground tabular-nums">
            Esperando {elapsed} s · comprobando disponibilidad…
          </p>
        ) : null}
        <Button variant={gaveUp ? "default" : "outline"} size="sm" className="mt-5" onClick={onRetry}>
          <RefreshCw aria-hidden /> {gaveUp ? "Reintentar" : "Reintentar ahora"}
        </Button>
      </div>
    </div>
  );
}
