import { AlertTriangle, CheckCircle2, Info, XCircle } from "lucide-react";
import { cn } from "@/lib/utils";

const variants = {
  error: { icon: XCircle, box: "border-destructive/30 bg-destructive/10", fg: "text-destructive", role: "alert" },
  success: { icon: CheckCircle2, box: "border-success/30 bg-success/10", fg: "text-success", role: "status" },
  warning: { icon: AlertTriangle, box: "border-warning/35 bg-warning/10", fg: "text-warning", role: "status" },
  info: { icon: Info, box: "border-info/30 bg-info/10", fg: "text-info", role: "status" },
} as const;

/** Mensaje en línea (error, éxito, aviso, información). Los errores usan role="alert". */
export function Alert({
  variant = "info",
  title,
  children,
  className,
}: {
  variant?: keyof typeof variants;
  title?: string;
  children?: React.ReactNode;
  className?: string;
}) {
  const v = variants[variant];
  const Icon = v.icon;
  return (
    <div
      role={v.role}
      className={cn("flex items-start gap-3 rounded-xl border p-3.5 text-sm", v.box, className)}
    >
      <Icon className={cn("mt-0.5 size-4 shrink-0", v.fg)} aria-hidden />
      <div className="min-w-0">
        {title ? <p className={cn("font-medium", v.fg)}>{title}</p> : null}
        {children ? <div className="text-muted-foreground [&_strong]:text-foreground">{children}</div> : null}
      </div>
    </div>
  );
}
