"use client";

import { createContext, useContext, useEffect, useRef, useSyncExternalStore } from "react";
import type { BackendSnapshot } from "@/lib/backend/core";
import { backend } from "@/lib/backend/instance";
import { BackendWaitScreen } from "@/components/backend/backend-wait-screen";

const ONLINE: BackendSnapshot = { status: "online", since: null, attempts: 0, generation: 0 };
const Ctx = createContext<BackendSnapshot>(ONLINE);

/** Estado global de disponibilidad del backend. */
export function useBackendStatus(): BackendSnapshot {
  return useContext(Ctx);
}

/**
 * Ejecuta `cb` cada vez que el backend vuelve a estar disponible tras una
 * indisponibilidad. Útil para recargar datos que quedaron en error. El callback
 * decide si hace falta (p. ej. solo si la página muestra un error).
 */
export function useOnBackendRecovered(cb: () => void): void {
  const { generation } = useBackendStatus();
  const last = useRef(generation);
  const latest = useRef(cb);
  useEffect(() => {
    latest.current = cb;
  });
  useEffect(() => {
    if (generation !== last.current) {
      last.current = generation;
      latest.current();
    }
  }, [generation]);
}

/**
 * Provee el estado del backend y muestra la pantalla de espera por encima de
 * la app SIN desmontarla: la ruta actual y los formularios se conservan.
 */
export function BackendStatusProvider({ children }: { children: React.ReactNode }) {
  const snap = useSyncExternalStore(
    backend.monitor.subscribe,
    backend.monitor.getSnapshot,
    () => ONLINE,
  );

  // Volver a primer plano (iOS/PWA), restaurar desde bfcache o recuperar la red.
  useEffect(() => backend.attachLifecycle({ document, window }), []);

  return (
    <Ctx.Provider value={snap}>
      {children}
      <BackendWaitScreen snapshot={snap} onRetry={() => backend.monitor.retryNow()} />
    </Ctx.Provider>
  );
}
