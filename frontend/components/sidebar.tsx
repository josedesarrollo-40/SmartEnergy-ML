"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { LogoMark } from "@/components/logo";
import { navItems } from "@/components/nav-items";
import { cn } from "@/lib/utils";

/**
 * Sidebar de escritorio (md+), contraíble a solo iconos. En móvil la navegación
 * es la barra inferior (components/bottom-nav.tsx).
 */
export function Sidebar({
  collapsed,
  onToggle,
}: {
  collapsed: boolean;
  onToggle: () => void;
}) {
  const pathname = usePathname();

  return (
    <aside
      aria-label="Navegación principal"
      className={cn(
        "fixed inset-y-0 left-0 z-40 hidden flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground transition-[width] duration-300 ease-out-soft md:flex motion-reduce:transition-none",
        collapsed ? "w-[4.75rem]" : "w-64",
      )}
    >
      <Link
        href="/"
        aria-label="SmartEnergy ML, ir al dashboard"
        className="flex h-[4.5rem] items-center gap-3 overflow-hidden px-[1.1rem] outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring"
      >
        <LogoMark className="size-9 shrink-0 drop-shadow-sm" />
        <span
          className={cn(
            "leading-tight whitespace-nowrap transition-opacity duration-200",
            collapsed && "pointer-events-none opacity-0",
          )}
        >
          <span className="block text-base font-semibold tracking-tight">SmartEnergy ML</span>
          <span className="block text-xs text-sidebar-foreground/60">Análisis energético</span>
        </span>
      </Link>

      <nav className="flex flex-1 flex-col gap-1 overflow-y-auto px-3 py-2">
        {navItems.map(({ href, label, icon: Icon }) => {
          const active = pathname === href;
          return (
            <Link
              key={href}
              href={href}
              title={collapsed ? label : undefined}
              aria-label={collapsed ? label : undefined}
              aria-current={active ? "page" : undefined}
              className={cn(
                "group relative flex h-11 items-center gap-3 overflow-hidden rounded-xl px-3.5 text-sm font-medium outline-none transition-colors duration-200 focus-visible:ring-2 focus-visible:ring-sidebar-ring",
                active
                  ? "bg-sidebar-accent text-sidebar-accent-foreground"
                  : "text-sidebar-foreground/70 hover:bg-sidebar-accent/60 hover:text-sidebar-foreground",
              )}
            >
              {/* Indicador de ruta activa */}
              <span
                aria-hidden
                className={cn(
                  "absolute top-2.5 bottom-2.5 left-0 w-1 rounded-r-full bg-sidebar-primary transition-[opacity,transform] duration-300 ease-out-soft",
                  active ? "scale-y-100 opacity-100" : "scale-y-50 opacity-0",
                )}
              />
              <Icon
                className={cn(
                  "size-[1.15rem] shrink-0 transition-transform duration-200 group-hover:scale-110 motion-reduce:transition-none",
                  active && "text-sidebar-primary",
                )}
                aria-hidden
              />
              <span className={cn("whitespace-nowrap", collapsed && "sr-only")}>{label}</span>
            </Link>
          );
        })}
      </nav>

      <div className="border-t border-sidebar-border p-3">
        <button
          type="button"
          onClick={onToggle}
          aria-label={collapsed ? "Expandir menú" : "Contraer menú"}
          aria-expanded={!collapsed}
          className="flex h-10 w-full items-center gap-3 rounded-xl px-3.5 text-sm text-sidebar-foreground/70 outline-none transition-colors hover:bg-sidebar-accent/60 hover:text-sidebar-foreground focus-visible:ring-2 focus-visible:ring-sidebar-ring"
        >
          {collapsed ? (
            <PanelLeftOpen className="size-[1.15rem] shrink-0" aria-hidden />
          ) : (
            <PanelLeftClose className="size-[1.15rem] shrink-0" aria-hidden />
          )}
          <span className={cn("whitespace-nowrap", collapsed && "sr-only")}>Contraer</span>
        </button>
      </div>
    </aside>
  );
}
