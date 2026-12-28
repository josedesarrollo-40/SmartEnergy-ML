import { cn } from "@/lib/utils";

/** Marcador de carga con brillo suave (estático con prefers-reduced-motion). */
export function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      aria-hidden
      className={cn(
        "relative overflow-hidden rounded-xl bg-muted/70 before:absolute before:inset-0 before:-translate-x-full before:animate-[se-shimmer_1.6s_infinite] before:bg-gradient-to-r before:from-transparent before:via-foreground/[0.06] before:to-transparent motion-reduce:before:hidden",
        className,
      )}
      {...props}
    />
  );
}
