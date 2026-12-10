"use client";

import { useState, type ReactNode } from "react";
import { tablePageSize } from "@/domain/registers";

export function PaginatedTable({ header, rows }: { header: ReactNode; rows: ReactNode[] }) {
  const [requestedPage, setPage] = useState(1);
  const last = Math.max(1, Math.ceil(rows.length / tablePageSize));
  const page = Math.min(requestedPage, last);
  const start = (page - 1) * tablePageSize;

  return <>
    <div className="table-scroll"><table>
      {header}
      <tbody>{rows.slice(start, start + tablePageSize)}</tbody>
    </table></div>
    {last > 1 && <div className="table-footer">
      <span>Showing {start + 1}–{Math.min(start + tablePageSize, rows.length)} of {rows.length}</span>
      <div className="pagination">
        <button type="button" className="button secondary" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button>
        <span>Page {page} of {last}</span>
        <button type="button" className="button secondary" disabled={page === last} onClick={() => setPage(page + 1)}>Next</button>
      </div>
    </div>}
  </>;
}
