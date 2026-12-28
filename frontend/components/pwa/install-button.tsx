"use client";

import { useState } from "react";
import { Download, Share, SquarePlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { usePwa } from "@/components/pwa/pwa-provider";

/**
 * Botón "Instalar". En Chromium usa el prompt nativo; en iOS Safari muestra las
 * instrucciones de "Añadir a pantalla de inicio". Oculto si ya está instalada.
 */
export function InstallButton({ className }: { className?: string }) {
  const { canInstall, isIOS, isStandalone, install } = usePwa();
  const [help, setHelp] = useState(false);

  if (isStandalone || (!canInstall && !isIOS)) return null;

  return (
    <>
      <Button
        variant="outline"
        size="sm"
        className={className}
        onClick={() => (canInstall ? install() : setHelp(true))}
      >
        <Download aria-hidden /> <span className="hidden sm:inline">Instalar app</span>
        <span className="sm:hidden">Instalar</span>
      </Button>
      <Modal open={help} onOpenChange={setHelp} title="Instalar en tu iPhone">
        <ol className="space-y-3 text-sm text-muted-foreground">
          <li className="flex items-center gap-2">
            <Share className="size-4 shrink-0 text-primary" aria-hidden />
            <span>
              Abre esta página en Safari y toca <b className="text-foreground">Compartir</b>.
            </span>
          </li>
          <li className="flex items-center gap-2">
            <SquarePlus className="size-4 shrink-0 text-primary" aria-hidden />
            <span>
              Elige <b className="text-foreground">Añadir a pantalla de inicio</b>.
            </span>
          </li>
          <li>
            Confirma con <b className="text-foreground">Añadir</b>.
          </li>
        </ol>
      </Modal>
    </>
  );
}
