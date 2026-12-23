import React from "react";
import type { ReactNode } from "react";

type Props = {
  title: string;
  meta?: ReactNode;
  className?: string;
  children: ReactNode;
};

export function Panel({ title, meta, className, children }: Props) {
  return (
    <section className={className ? "panel " + className : "panel"}>
      <div className="panel-heading">
        <h2>{title}</h2>
        {meta}
      </div>
      {children}
    </section>
  );
}

export function DataTable({ columns, children }: { columns: string[]; children: ReactNode }) {
  return (
    <div className="table-scroll">
      <table>
        <thead>
          <tr>
            {columns.map((label) => (
              <th key={label} scope="col" aria-label={label || "Actions"}>
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}
