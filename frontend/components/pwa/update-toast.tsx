"use client";

import { RefreshCw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { usePwa } from "@/components/pwa/pwa-provider";

/** Aviso de nueva versión. La actualización solo ocurre si el usuario acepta. */
export function UpdateToast() {
  const { updateReady, applyUpdate, dismissUpdate } = usePwa();
  if (!updateReady) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-[60] mx-auto flex max-w-md animate-in items-center gap-3 rounded-2xl border bg-popover/95 p-3 pl-4 text-popover-foreground shadow-lg backdrop-blur-xl fade-in slide-in-from-bottom-4 motion-reduce:animate-none"
    >
      <p className="flex-1 text-sm">
        <span className="font-semibold">Nueva versión disponible.</span>{" "}
        <span className="text-muted-foreground">Actualiza para usarla.</span>
      </p>
      <Button size="sm" onClick={applyUpdate}>
        <RefreshCw aria-hidden /> Actualizar
      </Button>
      <Button size="icon-sm" variant="ghost" aria-label="Cerrar aviso" onClick={dismissUpdate}>
        <X aria-hidden />
      </Button>
    </div>
  );
}
