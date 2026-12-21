import React from 'react';
import { Calendar } from 'lucide-react';

export const DATE_RANGE_OPTIONS = [
  { value: 'ALL_TIME', label: 'All Time' },
  { value: 'TODAY', label: 'Today' },
  { value: 'YESTERDAY', label: 'Yesterday' },
  { value: 'LAST_7_DAYS', label: 'Last 7 Days' },
  { value: 'LAST_30_DAYS', label: 'Last 30 Days' },
  { value: 'THIS_MONTH', label: 'This Month' },
  { value: 'LAST_MONTH', label: 'Last Month' },
  { value: 'CUSTOM', label: 'Custom Date Range' }
];

/**
 * Compact date range dropdown matching the Admin / DS / MD filter bar style.
 */
export function DateRangeSelect({
  value = 'ALL_TIME',
  onChange,
  options = DATE_RANGE_OPTIONS,
  showIcon = true
}) {
  return (
    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', flexShrink: 0 }}>
      {showIcon && <Calendar size={14} style={{ color: 'var(--accent-cyan)', flexShrink: 0 }} />}
      <select
        className="form-input no-icon"
        value={value}
        onChange={(e) => onChange && onChange(e.target.value)}
        style={{
          width: 'auto',
          padding: '0.45rem 0.75rem',
          fontSize: '0.82rem',
          cursor: 'pointer',
          fontWeight: 700,
          height: 'auto'
        }}
      >
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
    </div>
  );
}

/**
 * Custom From / To date picker bar displayed when dateFilter === 'CUSTOM'.
 */
export function CustomDateRangeBar({
  startDate = '',
  endDate = '',
  onStartChange,
  onEndChange,
  onClear,
  style = {}
}) {
  return (
    <div
      style={{
        padding: '0.7rem 1.25rem',
        borderBottom: '1px solid var(--border-color)',
        background: 'rgba(15, 23, 42, 0.55)',
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: '0.85rem',
        ...style
      }}
    >
      <span
        style={{
          fontSize: '0.78rem',
          fontWeight: 700,
          color: 'var(--accent-cyan)',
          display: 'inline-flex',
          alignItems: 'center',
          gap: '0.4rem'
        }}
      >
        <Calendar size={14} />
        Custom Date Range:
      </span>
      <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.78rem' }}>
        <span style={{ color: 'var(--text-muted)' }}>From:</span>
        <input
          type="date"
          className="form-input no-icon"
          value={startDate}
          onChange={(e) => onStartChange && onStartChange(e.target.value)}
          style={{ padding: '0.3rem 0.6rem', fontSize: '0.78rem', width: 'auto', height: 'auto' }}
        />
      </div>
      <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.78rem' }}>
        <span style={{ color: 'var(--text-muted)' }}>To:</span>
        <input
          type="date"
          className="form-input no-icon"
          value={endDate}
          onChange={(e) => onEndChange && onEndChange(e.target.value)}
          style={{ padding: '0.3rem 0.6rem', fontSize: '0.78rem', width: 'auto', height: 'auto' }}
        />
      </div>
      {(startDate || endDate) && onClear && (
        <button
          type="button"
          onClick={onClear}
          style={{
            padding: '0.28rem 0.65rem',
            borderRadius: '6px',
            border: '1px solid var(--border-color)',
            background: 'rgba(255,255,255,0.04)',
            color: 'var(--text-muted)',
            fontSize: '0.74rem',
            fontWeight: 700,
            cursor: 'pointer'
          }}
        >
          Clear
        </button>
      )}
    </div>
  );
}
