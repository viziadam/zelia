import type { ReactNode } from 'react';

export type Column = { label: string; align?: 'right' };

/** A plain table: header cells are real column headers, numbers are right-aligned. */
export function ReportTable({
  columns,
  rows,
  footer,
  testId,
}: {
  columns: Column[];
  rows: ReactNode[][];
  footer?: ReactNode[];
  testId?: string;
}) {
  const cell = (c: Column, i: number) =>
    `px-4 py-2.5 ${columns[i]?.align === 'right' ? 'text-right tabular-nums' : ''}`;
  return (
    <div className="overflow-x-auto rounded-lg border border-border-subtle bg-surface">
      <table className="w-full min-w-[32rem] text-left text-body-sm" data-testid={testId}>
        <thead className="bg-surface-sand text-caption text-text-muted uppercase">
          <tr>
            {columns.map((c, i) => (
              <th key={i} scope="col" className={cell(c, i)}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, ri) => (
            <tr key={ri} className="border-t border-border-subtle">
              {r.map((v, i) => (
                <td key={i} className={cell(columns[i]!, i)}>
                  {v}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        {footer ? (
          <tfoot>
            <tr className="border-t border-border-control font-semibold">
              {footer.map((v, i) => (
                <td key={i} className={cell(columns[i]!, i)}>
                  {v}
                </td>
              ))}
            </tr>
          </tfoot>
        ) : null}
      </table>
    </div>
  );
}
