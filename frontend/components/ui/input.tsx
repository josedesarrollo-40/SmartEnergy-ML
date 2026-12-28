import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

type InputProps = React.ComponentProps<"input"> & {
  /** Icono a la izquierda del campo. */
  icon?: LucideIcon;
  /** Marca el campo con estilo de error y aria-invalid. */
  invalid?: boolean;
  /** Elemento a la derecha (p. ej. unidad "kWh"). */
  suffix?: React.ReactNode;
};

const control =
  "h-10 w-full rounded-xl border border-input bg-background px-3 text-base md:text-sm transition-[border-color,box-shadow,background-color] duration-200 outline-none placeholder:text-muted-foreground/70 hover:border-foreground/25 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/25 disabled:cursor-not-allowed disabled:bg-muted disabled:opacity-60 aria-invalid:border-destructive aria-invalid:ring-destructive/20";

/** Campo de texto/número/fecha con icono opcional y estados de foco, error y deshabilitado. */
export function Input({ icon: Icon, invalid, suffix, className, ...props }: InputProps) {
  return (
    <div className="relative w-full">
      {Icon ? (
        <Icon
          className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden
        />
      ) : null}
      <input
        aria-invalid={invalid || undefined}
        className={cn(control, Icon && "pl-9", suffix && "pr-12", className)}
        {...props}
      />
      {suffix ? (
        <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-xs text-muted-foreground">
          {suffix}
        </span>
      ) : null}
    </div>
  );
}

/** Etiqueta + control + ayuda/error. El <label> envuelve el control: asociación nativa. */
export function Field({
  label,
  hint,
  error,
  className,
  children,
}: {
  label: string;
  hint?: string;
  error?: string | null;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <label className={cn("flex flex-col gap-1.5 text-sm", className)}>
      <span className="font-medium">{label}</span>
      {children}
      {error ? (
        <span role="alert" className="text-xs text-destructive">
          {error}
        </span>
      ) : hint ? (
        <span className="text-xs text-muted-foreground">{hint}</span>
      ) : null}
    </label>
  );
}

/** Casilla con texto, con el mismo estilo de foco que el resto de controles. */
export function Checkbox({ className, ...props }: Omit<React.ComponentProps<"input">, "type">) {
  return (
    <input
      type="checkbox"
      className={cn(
        "size-4 shrink-0 cursor-pointer rounded border-input accent-primary outline-none focus-visible:ring-3 focus-visible:ring-ring/40 disabled:cursor-not-allowed disabled:opacity-60",
        className,
      )}
      {...props}
    />
  );
}

/** Select nativo (mejor experiencia móvil) con el mismo estilo que Input. */
export function Select({
  invalid,
  className,
  ...props
}: React.ComponentProps<"select"> & { invalid?: boolean }) {
  return (
    <select
      aria-invalid={invalid || undefined}
      className={cn(control, "cursor-pointer pr-8", className)}
      {...props}
    />
  );
}
