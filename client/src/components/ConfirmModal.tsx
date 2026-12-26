interface ConfirmModalProps {
  open: boolean;
  message: string;
  confirmLabel: string;
  confirmVariant?: 'primary' | 'approve' | 'reject';
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmModal({
  open,
  message,
  confirmLabel,
  confirmVariant = 'primary',
  loading = false,
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  if (!open) return null;

  const btnClass =
    confirmVariant === 'approve'
      ? 'btn btn-approve'
      : confirmVariant === 'reject'
      ? 'btn btn-reject'
      : 'btn btn-primary';

  return (
    <div
      className="modal-backdrop"
      onClick={() => {
        if (!loading) onCancel();
      }}
    >
      <div
        className="modal-card"
        style={{ maxWidth: 400 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ fontSize: 15, fontWeight: 600 }}>Confirm Action</div>
        <div style={{ fontSize: 14, color: 'var(--text-muted)' }}>{message}</div>
        <div className="modal-footer">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={onCancel}
            disabled={loading}
          >
            Cancel
          </button>
          <button
            type="button"
            className={btnClass}
            onClick={onConfirm}
            disabled={loading}
          >
            {loading ? 'Processing...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
