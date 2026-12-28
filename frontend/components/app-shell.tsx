"use client";

import { useCallback, useSyncExternalStore } from "react";
import { BottomNav } from "@/components/bottom-nav";
import { Sidebar } from "@/components/sidebar";
import { Topbar } from "@/components/topbar";
import { cn } from "@/lib/utils";

const KEY = "smartenergy-sidebar";
const EVENT = "smartenergy-sidebar-change";

function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}
function read(): boolean {
  try {
    return localStorage.getItem(KEY) === "collapsed";
  } catch {
    return false;
  }
}

/** Estructura de la app: sidebar (escritorio), topbar flotante y barra inferior (móvil). */
export function AppShell({ children }: { children: React.ReactNode }) {
  const collapsed = useSyncExternalStore(subscribe, read, () => false);
  const toggle = useCallback(() => {
    try {
      localStorage.setItem(KEY, read() ? "expanded" : "collapsed");
    } catch {
      /* sin almacenamiento: no se recuerda la preferencia */
    }
    window.dispatchEvent(new Event(EVENT));
  }, []);

  return (
    <div className="min-h-dvh">
      <a
        href="#contenido"
        className="sr-only z-[80] rounded-lg bg-primary px-3 py-2 text-primary-foreground focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Saltar al contenido
      </a>
      <Sidebar collapsed={collapsed} onToggle={toggle} />
      <div
        className={cn(
          "flex min-h-dvh min-w-0 flex-col transition-[padding] duration-300 ease-out-soft motion-reduce:transition-none",
          collapsed ? "md:pl-[4.75rem]" : "md:pl-64",
        )}
      >
        <Topbar />
        <main
          id="contenido"
          className="w-full min-w-0 flex-1 px-4 pt-6 pb-[calc(5.5rem+env(safe-area-inset-bottom))] sm:px-6 md:px-8 md:pb-10"
        >
          {children}
        </main>
      </div>
      <BottomNav />
    </div>
  );
}
