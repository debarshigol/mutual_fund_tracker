import { ChevronLeft, ChevronRight } from 'lucide-react';
import { formatMonthLabel, shiftMonth } from '../lib/api';

interface MonthSelectorProps {
  month: string;
  onChange: (nextMonth: string) => void;
}

export function MonthSelector({ month, onChange }: MonthSelectorProps) {
  return (
    <div className="month-selector">
      <button
        type="button"
        className="month-btn"
        onClick={() => onChange(shiftMonth(month, -1))}
        aria-label="Previous month"
      >
        <ChevronLeft size={16} />
      </button>
      <span className="month-label">{formatMonthLabel(month)}</span>
      <button
        type="button"
        className="month-btn"
        onClick={() => onChange(shiftMonth(month, 1))}
        aria-label="Next month"
      >
        <ChevronRight size={16} />
      </button>
    </div>
  );
}
