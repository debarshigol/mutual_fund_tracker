interface StatusBadgeProps {
  status: 'pending' | 'approved' | 'rejected';
}

const LABELS: Record<StatusBadgeProps['status'], string> = {
  pending: 'Pending',
  approved: 'Approved',
  rejected: 'Rejected',
};

export function StatusBadge({ status }: StatusBadgeProps) {
  return (
    <span className={`badge badge-${status}`}>
      {status === 'pending' && (
        <svg className="badge-icon" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
          <path d="M7.13 2.5a1 1 0 0 1 1.74 0l5.42 9.5A1 1 0 0 1 13.42 13.5H2.58a1 1 0 0 1-.87-1.5l5.42-9.5ZM8 6a.65.65 0 0 0-.65.65v2.7a.65.65 0 0 0 1.3 0v-2.7A.65.65 0 0 0 8 6Zm0 5.65a.75.75 0 1 0 0-1.5.75.75 0 0 0 0 1.5Z" />
        </svg>
      )}
      {status === 'approved' && (
        <svg className="badge-icon" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
          <path d="M8 1.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13Zm3.03 5.28-3.6 3.6a.65.65 0 0 1-.92 0l-1.54-1.54a.65.65 0 1 1 .92-.92l1.08 1.08 3.14-3.14a.65.65 0 1 1 .92.92Z" />
        </svg>
      )}
      {status === 'rejected' && (
        <svg className="badge-icon" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
          <path d="M8 1.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13Zm2.28 4.22a.65.65 0 0 1 0 .92L8.92 8l1.36 1.36a.65.65 0 1 1-.92.92L8 8.92l-1.36 1.36a.65.65 0 1 1-.92-.92L7.08 8 5.72 6.64a.65.65 0 1 1 .92-.92L8 7.08l1.36-1.36a.65.65 0 0 1 .92 0Z" />
        </svg>
      )}
      {LABELS[status]}
    </span>
  );
}
