"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LogoMark } from "@/components/logo";
import { navItems } from "@/components/nav-items";
import { InstallButton } from "@/components/pwa/install-button";
import { ThemeToggle } from "@/components/theme/theme-toggle";

/** Barra superior flotante con efecto glass. */
export function Topbar() {
  const pathname = usePathname();
  const current = navItems.find((i) => i.href === pathname);

  return (
    <div className="sticky top-[max(0.75rem,env(safe-area-inset-top))] z-30 px-3 md:px-6">
      <header className="glass flex h-14 items-center justify-between gap-3 rounded-2xl px-3 shadow-card sm:px-4">
        <div className="flex min-w-0 items-center gap-2.5">
          {/* En móvil el sidebar no existe: la marca va aquí. */}
          <Link href="/" aria-label="SmartEnergy ML, ir al dashboard" className="md:hidden">
            <LogoMark className="size-8 shrink-0" />
          </Link>
          <p className="truncate text-sm font-semibold tracking-tight">
            {current?.label ?? "SmartEnergy ML"}
          </p>
          <span className="hidden text-xs text-muted-foreground lg:inline">
            · Consumo eléctrico residencial
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <InstallButton />
          <ThemeToggle />
        </div>
      </header>
    </div>
  );
}
