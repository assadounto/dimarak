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
      <table role="table" className="responsive-table">
        <thead>
          <tr>
            {columns.map((label) => (
              <th key={label} scope="col" aria-label={label || "Actions"}>
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody><LabeledRows columns={columns}>{children}</LabeledRows></tbody>
      </table>
    </div>
  );
}

/** Keep column names next to cell values when rows stack on small screens. */
export function LabeledRows({columns,children}:{columns:string[];children:ReactNode}) {
  return React.Children.map(children,row=>{
    if(!React.isValidElement<{children:ReactNode}>(row)||row.type!=="tr")return row;
    let index=0;
    function cells(nodes:ReactNode):ReactNode {
      return React.Children.map(nodes,cell=>{
        if(!React.isValidElement<{children:ReactNode;"data-column"?:string;role?:string}>(cell))return cell;
        if(cell.type===React.Fragment)return React.cloneElement(cell,{},cells(cell.props.children));
        if(cell.type!=="td")return cell;
        return React.cloneElement(cell,{"data-column":columns[index++]||"",role:"cell"});
      });
    }
    return React.cloneElement(row,{},cells(row.props.children));
  });
}
