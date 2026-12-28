import type { LucideIcon } from "lucide-react";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

interface StatCardProps {
  label: string;
  value: string;
  hint?: string;
  icon: LucideIcon;
  accent?: "orange" | "blue" | "green" | "amber" | "violet";
  /** Tarjeta destacada: valor más grande y fondo con acento de marca. */
  featured?: boolean;
  /** Posición para escalonar la animación de entrada. */
  index?: number;
  className?: string;
}

const accents: Record<NonNullable<StatCardProps["accent"]>, string> = {
  orange: "bg-primary/12 text-primary",
  blue: "bg-info/12 text-info",
  green: "bg-success/12 text-success",
  amber: "bg-warning/15 text-warning",
  violet: "bg-chart-5/12 text-chart-5",
};

/** Tarjeta KPI. Solo presenta el valor recibido; no calcula nada. */
export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  accent = "orange",
  featured,
  index = 0,
  className,
}: StatCardProps) {
  return (
    <Card
      interactive
      style={{ "--i": index } as React.CSSProperties}
      className={cn(
        "reveal relative overflow-hidden p-5",
        featured && "bg-gradient-to-br from-primary/[0.09] via-card to-card p-6",
        className,
      )}
    >
      {featured ? (
        <span
          aria-hidden
          className="pointer-events-none absolute -top-16 -right-16 size-48 rounded-full bg-primary/10 blur-3xl"
        />
      ) : null}
      <div className="relative flex items-center justify-between gap-3">
        <span className="text-sm font-medium text-muted-foreground">{label}</span>
        <span
          className={cn(
            "flex size-10 shrink-0 items-center justify-center rounded-xl",
            accents[accent],
          )}
        >
          <Icon className="size-5" aria-hidden />
        </span>
      </div>
      <p
        className={cn(
          "relative mt-3 font-bold tracking-tight tabular-nums",
          featured ? "text-3xl sm:text-4xl" : "text-2xl",
        )}
      >
        {value}
      </p>
      {hint ? <p className="relative mt-1.5 text-xs text-muted-foreground">{hint}</p> : null}
    </Card>
  );
}
