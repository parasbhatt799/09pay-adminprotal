import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

/**
 * Shared server-side pagination footer for Admin & User history tables.
 */
export function PaginationBar({ page = 1, pageSize = 25, totalCount = 0, loading = false, onPageChange }) {
  if (!totalCount || totalCount <= 0) return null;

  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const startIdx = (page - 1) * pageSize + 1;
  const endIdx = Math.min(page * pageSize, totalCount);

  return (
    <div
      style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        padding: '1rem 1.25rem',
        borderTop: '1px solid var(--border-color)',
        flexWrap: 'wrap',
        gap: '0.75rem'
      }}
    >
      <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
        Showing {startIdx}–{endIdx} of {totalCount} entries
      </span>
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
        <button
          type="button"
          className="btn-secondary"
          disabled={page <= 1 || loading}
          onClick={() => onPageChange && onPageChange(Math.max(1, page - 1))}
          style={{ width: 'auto', padding: '0.4rem 0.75rem', fontSize: '0.8rem' }}
        >
          <ChevronLeft size={14} /> Prev
        </button>
        <span style={{ fontSize: '0.8rem', fontWeight: 700, padding: '0 0.5rem' }}>
          Page {page} / {totalPages}
        </span>
        <button
          type="button"
          className="btn-secondary"
          disabled={page >= totalPages || loading}
          onClick={() => onPageChange && onPageChange(Math.min(totalPages, page + 1))}
          style={{ width: 'auto', padding: '0.4rem 0.75rem', fontSize: '0.8rem' }}
        >
          Next <ChevronRight size={14} />
        </button>
      </div>
    </div>
  );
}
