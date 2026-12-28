import { cn } from "@/lib/utils";

export interface Column<T> {
  id: string;
  header: string;
  cell: (row: T) => React.ReactNode;
  /** Se usa como título de la tarjeta en móvil. */
  primary?: boolean;
  /** Columna de acciones: va alineada a la derecha y, en móvil, al pie de la tarjeta. */
  actions?: boolean;
  className?: string;
}

/**
 * Tabla en pantallas medianas y grandes; lista de tarjetas en móvil.
 * Misma información y mismas acciones en ambos modos.
 */
export function DataTable<T>({
  data,
  columns,
  rowKey,
  caption,
  className,
}: {
  data: T[];
  columns: Column<T>[];
  rowKey: (row: T) => string | number;
  caption?: string;
  className?: string;
}) {
  const primary = columns.find((c) => c.primary);
  const actions = columns.find((c) => c.actions);
  const details = columns.filter((c) => !c.primary && !c.actions);

  return (
    <div className={className}>
      {/* Escritorio / tablet */}
      <div className="hidden overflow-x-auto rounded-2xl border bg-card shadow-card md:block">
        <table className="w-full text-sm">
          {caption ? <caption className="sr-only">{caption}</caption> : null}
          <thead className="border-b bg-muted/40 text-left text-xs tracking-wide text-muted-foreground uppercase">
            <tr>
              {columns.map((c) => (
                <th
                  key={c.id}
                  scope="col"
                  className={cn(
                    "px-4 py-3 font-medium whitespace-nowrap",
                    c.actions && "text-right",
                    c.className,
                  )}
                >
                  {c.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.map((row) => (
              <tr
                key={rowKey(row)}
                className="border-b transition-colors last:border-0 hover:bg-muted/40"
              >
                {columns.map((c) => (
                  <td
                    key={c.id}
                    className={cn("px-4 py-3", c.actions && "text-right", c.className)}
                  >
                    {c.cell(row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Móvil */}
      <ul className="space-y-3 md:hidden">
        {data.map((row, i) => (
          <li
            key={rowKey(row)}
            style={{ "--i": Math.min(i, 8) } as React.CSSProperties}
            className="reveal rounded-2xl border bg-card p-4 shadow-card"
          >
            {primary ? <div className="mb-3 font-semibold">{primary.cell(row)}</div> : null}
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
              {details.map((c) => (
                <div key={c.id} className="min-w-0">
                  <dt className="text-xs text-muted-foreground">{c.header}</dt>
                  <dd className="mt-0.5 break-words">{c.cell(row)}</dd>
                </div>
              ))}
            </dl>
            {actions ? (
              <div className="mt-4 flex flex-wrap items-center justify-end gap-2 border-t pt-3">
                {actions.cell(row)}
              </div>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}
