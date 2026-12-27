import { ChevronLeft, ChevronRight } from 'lucide-react';

interface PaginationProps {
  page: number;
  total: number;
  limit?: number;
  onPageChange: (nextPage: number) => void;
}

export function Pagination({ page, total, limit = 10, onPageChange }: PaginationProps) {
  if (total <= limit) return null;

  const totalPages = Math.max(1, Math.ceil(total / limit));
  const start = (page - 1) * limit + 1;
  const end = Math.min(total, page * limit);

  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingTop: 14,
        marginTop: 10,
        borderTop: '1px solid var(--border)',
        flexWrap: 'wrap',
        gap: 10,
      }}
    >
      <span className="tabular" style={{ fontSize: 13, color: 'var(--text-muted)' }}>
        Showing {start}–{end} of {total}
      </span>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
        >
          <ChevronLeft size={14} />
          Previous
        </button>
        <span className="tabular" style={{ fontSize: 13, fontWeight: 500 }}>
          {page} / {totalPages}
        </span>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
        >
          Next
          <ChevronRight size={14} />
        </button>
      </div>
    </div>
  );
}
