import React, { useState, useRef, useEffect, useCallback } from 'react';
import { CheckCircle2, AlertCircle, X } from 'lucide-react';

/**
 * Hook for auto-dismissing top-right floating toast notifications (default 2.5s).
 */
export function useServiceToast(durationMs = 2500) {
  const [toast, setToast] = useState(null);
  const timerRef = useRef(null);

  const clearToast = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setToast(null);
  }, []);

  const showToast = useCallback((message, variant = 'success') => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
    }
    setToast({ id: Date.now(), message, variant });
    timerRef.current = setTimeout(() => {
      setToast(null);
      timerRef.current = null;
    }, durationMs);
  }, [durationMs]);

  useEffect(() => clearToast, [clearToast]);

  return { toast, showToast, clearToast };
}

/**
 * Floating top-right toast banner for service ON/OFF status updates.
 */
export function ServiceToggleToast({ toast, onClose }) {
  if (!toast?.message) return null;

  const isOff = toast.variant === 'off';
  const isError = toast.variant === 'error';
  const accentColor = isError ? '#f87171' : isOff ? '#fbbf24' : '#34d399';
  const borderColor = isError
    ? 'rgba(239, 68, 68, 0.45)'
    : isOff
      ? 'rgba(245, 158, 11, 0.45)'
      : 'rgba(16, 185, 129, 0.45)';
  const bgGradient = isError
    ? 'linear-gradient(135deg, rgba(127, 29, 29, 0.96), rgba(30, 15, 25, 0.96))'
    : isOff
      ? 'linear-gradient(135deg, rgba(120, 53, 15, 0.96), rgba(24, 18, 16, 0.96))'
      : 'linear-gradient(135deg, rgba(6, 78, 59, 0.96), rgba(15, 23, 42, 0.96))';

  return (
    <div
      role="status"
      aria-live="polite"
      style={{
        position: 'fixed',
        top: '85px',
        right: '25px',
        zIndex: 99999,
        maxWidth: '400px',
        width: 'max-content',
        padding: '0.65rem 1.05rem',
        borderRadius: '12px',
        background: bgGradient,
        border: `1px solid ${borderColor}`,
        boxShadow: '0 10px 25px rgba(0, 0, 0, 0.5), 0 0 15px rgba(0, 0, 0, 0.25)',
        backdropFilter: 'blur(12px)',
        display: 'flex',
        alignItems: 'center',
        gap: '0.65rem',
        color: '#ffffff',
        fontSize: '0.825rem',
        fontWeight: 700,
        pointerEvents: 'auto'
      }}
    >
      {isError || isOff ? (
        <AlertCircle size={18} style={{ color: accentColor, flexShrink: 0 }} />
      ) : (
        <CheckCircle2 size={18} style={{ color: accentColor, flexShrink: 0 }} />
      )}
      <span style={{ lineHeight: 1.35, color: '#f8fafc' }}>{toast.message}</span>
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          aria-label="Close notification"
          style={{
            background: 'transparent',
            border: 'none',
            color: '#94a3b8',
            cursor: 'pointer',
            padding: '2px',
            display: 'inline-flex',
            alignItems: 'center',
            marginLeft: '0.2rem',
            flexShrink: 0
          }}
        >
          <X size={15} />
        </button>
      )}
    </div>
  );
}

/**
 * Reusable Admin header ON/OFF pill toggle switch for controlling user-facing services.
 */
export function ServiceTogglePill({ enabled = true, loading = false, onToggle, label = 'Service', title }) {
  return (
    <div
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '0.5rem',
        background: 'rgba(0, 0, 0, 0.28)',
        padding: '0.45rem 0.85rem',
        borderRadius: '999px',
        border: enabled ? '1px solid rgba(16, 185, 129, 0.4)' : '1px solid rgba(244, 63, 94, 0.45)',
        flexShrink: 0
      }}
    >
      <span
        style={{
          fontSize: '0.78rem',
          fontWeight: 700,
          color: enabled ? '#10b981' : '#f87171',
          whiteSpace: 'nowrap'
        }}
      >
        {label}: <strong>{enabled ? 'ON' : 'OFF'}</strong>
      </span>
      <button
        type="button"
        onClick={onToggle}
        disabled={loading}
        title={title || (enabled ? 'Click to turn service OFF for users' : 'Click to turn service ON for users')}
        style={{
          width: '36px',
          height: '20px',
          borderRadius: '20px',
          background: enabled ? '#10b981' : 'rgba(239, 68, 68, 0.45)',
          border: 'none',
          padding: '2px',
          display: 'inline-flex',
          alignItems: 'center',
          cursor: loading ? 'wait' : 'pointer',
          transition: 'all 0.2s ease',
          boxShadow: enabled ? '0 0 10px rgba(16, 185, 129, 0.45)' : 'none',
          flexShrink: 0
        }}
      >
        <div
          style={{
            width: '16px',
            height: '16px',
            borderRadius: '50%',
            background: '#ffffff',
            boxShadow: '0 1px 3px rgba(0, 0, 0, 0.4)',
            transform: enabled ? 'translateX(16px)' : 'translateX(0px)',
            transition: 'transform 0.2s ease'
          }}
        />
      </button>
    </div>
  );
}
