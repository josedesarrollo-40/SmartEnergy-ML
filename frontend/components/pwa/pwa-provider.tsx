"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

interface PwaState {
  /** El navegador ofrece instalar (Chrome/Edge/Android). */
  canInstall: boolean;
  /** iOS Safari: no hay prompt, hay que mostrar instrucciones. */
  isIOS: boolean;
  /** Ya corre como app instalada. */
  isStandalone: boolean;
  /** Hay una versión nueva esperando. */
  updateReady: boolean;
  install: () => Promise<void>;
  applyUpdate: () => void;
  dismissUpdate: () => void;
}

const PwaContext = createContext<PwaState | null>(null);

export function usePwa(): PwaState {
  const ctx = useContext(PwaContext);
  if (!ctx) throw new Error("usePwa debe usarse dentro de <PwaProvider>");
  return ctx;
}

const noopSubscribe = () => () => {};
const getIOS = () =>
  /iPad|iPhone|iPod/.test(navigator.userAgent) ||
  (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const getStandalone = () =>
  window.matchMedia("(display-mode: standalone)").matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;

export function PwaProvider({ children }: { children: React.ReactNode }) {
  const isIOS = useSyncExternalStore(noopSubscribe, getIOS, () => false);
  const isStandalone = useSyncExternalStore(noopSubscribe, getStandalone, () => false);
  const [installEvent, setInstallEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [waiting, setWaiting] = useState<ServiceWorker | null>(null);
  const reloading = useRef(false);

  // Prompt de instalación (Chromium).
  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setInstallEvent(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => setInstallEvent(null);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  // Registro del service worker. Solo en producción: en desarrollo interferiría
  // con el hot reload.
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    let cancelled = false;
    let registration: ServiceWorkerRegistration | undefined;

    const watch = (reg: ServiceWorkerRegistration) => {
      // Hay versión nueva instalada y una anterior controlando la página.
      if (reg.waiting && navigator.serviceWorker.controller) setWaiting(reg.waiting);
      reg.addEventListener("updatefound", () => {
        const sw = reg.installing;
        sw?.addEventListener("statechange", () => {
          if (sw.state === "installed" && navigator.serviceWorker.controller) {
            setWaiting(sw);
          }
        });
      });
    };

    navigator.serviceWorker
      .register("/sw.js", { scope: "/", updateViaCache: "none" })
      .then((reg) => {
        if (cancelled) return;
        registration = reg;
        watch(reg);
      })
      .catch(() => {
        /* sin SW la app sigue funcionando como web normal */
      });

    // Cuando el usuario acepta la actualización, el SW nuevo toma el control.
    const onControllerChange = () => {
      if (reloading.current) return;
      reloading.current = true;
      window.location.reload();
    };
    navigator.serviceWorker.addEventListener("controllerchange", onControllerChange);

    // Busca versiones nuevas al volver a la app.
    const onVisible = () => {
      if (document.visibilityState === "visible") registration?.update().catch(() => {});
    };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      cancelled = true;
      navigator.serviceWorker.removeEventListener("controllerchange", onControllerChange);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  const install = useCallback(async () => {
    if (!installEvent) return;
    await installEvent.prompt();
    await installEvent.userChoice;
    setInstallEvent(null);
  }, [installEvent]);

  const applyUpdate = useCallback(() => {
    waiting?.postMessage({ type: "SKIP_WAITING" });
  }, [waiting]);

  const dismissUpdate = useCallback(() => setWaiting(null), []);

  const value = useMemo<PwaState>(
    () => ({
      canInstall: !!installEvent && !isStandalone,
      isIOS,
      isStandalone,
      updateReady: !!waiting,
      install,
      applyUpdate,
      dismissUpdate,
    }),
    [installEvent, isIOS, isStandalone, waiting, install, applyUpdate, dismissUpdate],
  );

  return <PwaContext.Provider value={value}>{children}</PwaContext.Provider>;
}
