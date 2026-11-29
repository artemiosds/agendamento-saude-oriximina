import { useEffect, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
export type OperationalColumn<T> = { key: string; label: string; render: (row: T) => ReactNode };
/** Local pagination: callers supply only their already authorized rows and actions. */
export default function OperationalTable<T>({ rows, columns, rowKey, label, pageSize = 15 }: {
  rows: readonly T[]; columns: OperationalColumn<T>[]; rowKey: (row: T) => string; label: string; pageSize?: number;
}) {
  const [page, setPage] = useState(0);
  useEffect(() => setPage(0), [rows]);
  const pages = Math.max(1, Math.ceil(rows.length / pageSize));
  const current = Math.min(page, pages - 1);
  return <section className="min-w-0 rounded-lg border bg-card" aria-label={label}>
    <div className="max-w-full overflow-x-auto">
      <table className="operational-table w-full min-w-[640px] text-left text-sm">
        <caption className="sr-only">{label}</caption>
        <thead className="bg-muted/40"><tr>{columns.map(column => <th key={column.key} scope="col" className="px-3 py-2 text-xs font-semibold text-muted-foreground">{column.label}</th>)}</tr></thead>
        <tbody>{rows.slice(current * pageSize, (current + 1) * pageSize).map(row => <tr key={rowKey(row)} className="border-t hover:bg-muted/20">{columns.map(column => <td key={column.key} className="px-3 py-2 align-middle">{column.render(row)}</td>)}</tr>)}
          {!rows.length && <tr><td colSpan={columns.length} className="p-5 text-center text-muted-foreground">Nenhum registro encontrado.</td></tr>}
        </tbody>
      </table>
    </div>
    <div className="flex flex-wrap items-center justify-between gap-2 border-t px-3 py-2 text-xs text-muted-foreground">
      <span role="status">{rows.length} registro(s) · Página {current + 1} de {pages}</span>
      {pages > 1 && <div className="flex gap-2"><Button type="button" size="sm" variant="outline" className="h-8" disabled={current === 0} onClick={() => setPage(current - 1)}>Anterior</Button><Button type="button" size="sm" variant="outline" className="h-8" disabled={current + 1 === pages} onClick={() => setPage(current + 1)}>Próxima</Button></div>}
    </div>
  </section>;
}
