"use client";

import { useRef, useState } from "react";
import { AlertCircle, CheckCircle2, FileUp, FileText, RotateCcw } from "lucide-react";
import { cn } from "@/lib/utils";

type Status = "idle" | "uploading" | "success" | "error";

interface UploadButtonProps {
  /**
   * Realiza la subida. Llama a `onProgress(fraction 0..1)` SOLO si dispone de
   * progreso real (p. ej. con `uploadFile` de lib/upload.ts). Si nunca se llama,
   * se muestra una animación indeterminada y no se inventa ningún porcentaje.
   */
  onUpload: (file: File, onProgress: (fraction: number) => void) => Promise<void>;
  /** Tipos aceptados, p. ej. "application/pdf,image/*". */
  accept?: string;
  label?: string;
  successLabel?: string;
  disabled?: boolean;
  className?: string;
}

/**
 * Botón de carga en forma de cápsula: icono de documento, barra de progreso
 * (real o indeterminada), éxito, error y reintento con el mismo archivo.
 */
export function UploadButton({
  onUpload,
  accept,
  label = "Subir archivo",
  successLabel = "Archivo subido",
  disabled,
  className,
}: UploadButtonProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<File | null>(null);
  const [status, setStatus] = useState<Status>("idle");
  const [fileName, setFileName] = useState("");
  const [progress, setProgress] = useState<number | null>(null); // null = indeterminado
  const [error, setError] = useState<string | null>(null);

  async function run(file: File) {
    fileRef.current = file;
    setFileName(file.name);
    setStatus("uploading");
    setProgress(null);
    setError(null);
    try {
      await onUpload(file, (f) => setProgress(Math.min(1, Math.max(0, f))));
      setStatus("success");
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo subir el archivo.");
      setStatus("error");
    }
  }

  function reset() {
    fileRef.current = null;
    setStatus("idle");
    setProgress(null);
    setError(null);
    setFileName("");
  }

  const busy = status === "uploading";
  const pct = progress === null ? null : Math.round(progress * 100);

  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        className="sr-only"
        tabIndex={-1}
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = ""; // permite volver a elegir el mismo archivo
          if (f) void run(f);
        }}
      />

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={disabled || busy}
          onClick={() => (status === "success" ? reset() : inputRef.current?.click())}
          aria-busy={busy}
          className={cn(
            "relative inline-flex h-12 min-w-56 cursor-pointer items-center gap-3 overflow-hidden rounded-full border px-5 text-sm font-medium outline-none transition-[border-color,background-color,box-shadow] duration-200 focus-visible:ring-3 focus-visible:ring-ring/40 disabled:cursor-not-allowed disabled:opacity-60",
            status === "idle" && "bg-card hover:border-primary/50 hover:bg-accent/60 active:bg-accent",
            busy && "border-primary/40 bg-card",
            status === "success" && "border-success/40 bg-success/10 text-success",
            status === "error" && "border-destructive/40 bg-destructive/10 text-destructive",
          )}
        >
          {/* Relleno de progreso real */}
          {busy && pct !== null ? (
            <span
              aria-hidden
              className="absolute inset-y-0 left-0 bg-primary/15 transition-[width] duration-200 ease-out"
              style={{ width: `${pct}%` }}
            />
          ) : null}
          {/* Barra indeterminada: no sugiere un porcentaje */}
          {busy && pct === null ? (
            <span aria-hidden className="absolute inset-x-0 bottom-0 h-0.5 overflow-hidden">
              <span className="block h-full w-1/3 animate-[se-indeterminate_1.2s_ease-in-out_infinite] rounded-full bg-primary motion-reduce:animate-none" />
            </span>
          ) : null}

          <span className="relative flex size-6 shrink-0 items-center justify-center">
            {status === "success" ? (
              <CheckCircle2 className="size-5" aria-hidden />
            ) : status === "error" ? (
              <AlertCircle className="size-5" aria-hidden />
            ) : busy ? (
              <FileText className="size-5 animate-pulse text-primary motion-reduce:animate-none" aria-hidden />
            ) : (
              <FileUp className="size-5 text-primary" aria-hidden />
            )}
          </span>
          <span className="relative min-w-0 flex-1 truncate text-left">
            {status === "idle" && label}
            {busy && (pct === null ? `Subiendo ${fileName}…` : `Subiendo… ${pct}%`)}
            {status === "success" && `${successLabel}: ${fileName}`}
            {status === "error" && "Error al subir"}
          </span>
        </button>

        {status === "error" ? (
          <button
            type="button"
            onClick={() => fileRef.current && void run(fileRef.current)}
            className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-full border bg-card px-4 text-sm font-medium outline-none transition-colors hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/40"
          >
            <RotateCcw className="size-4" aria-hidden /> Reintentar
          </button>
        ) : null}
      </div>

      {/* Anuncio accesible del estado; el progreso numérico solo si es real. */}
      <p role={status === "error" ? "alert" : "status"} aria-live="polite" className="min-h-4 text-xs">
        {status === "error" ? <span className="text-destructive">{error}</span> : null}
        {status === "success" ? <span className="text-muted-foreground">Toca de nuevo para subir otro archivo.</span> : null}
        {busy && pct !== null ? <span className="sr-only">{`Progreso ${pct}%`}</span> : null}
      </p>
    </div>
  );
}
