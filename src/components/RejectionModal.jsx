import React, { useState, useEffect } from 'react';
import { X, AlertCircle, CheckCircle } from 'lucide-react';
import { fetchRejectionReasons } from '../lib/supabase';

export function RejectionModal({ isOpen, onClose, category, targetItem, onConfirm, title = "Reject Request" }) {
  const [reasons, setReasons] = useState([]);
  const [selectedReason, setSelectedReason] = useState('');
  const [customRemark, setCustomRemark] = useState('');
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setLoading(true);
      fetchRejectionReasons(category)
        .then((data) => {
          const activeList = (data || []).filter(r => r.is_active);
          setReasons(activeList);
          if (activeList.length > 0) {
            setSelectedReason(activeList[0].reason_text);
          } else {
            setSelectedReason('custom');
          }
        })
        .finally(() => setLoading(false));
      setCustomRemark('');
    }
  }, [isOpen, category]);

  if (!isOpen || !targetItem) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    const finalRemark = selectedReason === 'custom' 
      ? customRemark.trim() 
      : selectedReason;

    if (!finalRemark) {
      alert('Please select or enter a rejection reason.');
      return;
    }

    try {
      setSubmitting(true);
      await onConfirm(targetItem, finalRemark);
      onClose();
    } catch (err) {
      alert(err.message || 'Failed to reject request');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose} style={{ zIndex: 99999 }}>
      <div 
        className="glass-card modal-content" 
        onClick={(e) => e.stopPropagation()}
        style={{ maxWidth: '500px', width: '90%', padding: '1.75rem' }}
      >
        <div className="modal-header" style={{ marginBottom: '1.25rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
            <div style={{ padding: '8px', background: 'rgba(244, 63, 94, 0.15)', borderRadius: '10px', color: 'var(--accent-rose)' }}>
              <AlertCircle size={22} />
            </div>
            <div>
              <h3 className="modal-title" style={{ fontSize: '1.25rem', fontWeight: 800 }}>{title}</h3>
              <p style={{ margin: 0, fontSize: '0.775rem', color: 'var(--text-muted)' }}>
                Select a predefined rejection reason for {targetItem.user_name || 'user'}
              </p>
            </div>
          </div>
          <button className="modal-close" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          <div className="form-group">
            <label className="form-label" style={{ fontWeight: 700, fontSize: '0.825rem' }}>
              Rejection Reason Preset
            </label>
            {loading ? (
              <div style={{ padding: '0.75rem', fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                Loading reasons...
              </div>
            ) : (
              <select
                className="form-input"
                value={selectedReason}
                onChange={(e) => setSelectedReason(e.target.value)}
                style={{ background: 'rgba(15, 23, 42, 0.8)', cursor: 'pointer', fontWeight: 700 }}
              >
                {reasons.map((r) => (
                  <option key={r.id} value={r.reason_text} style={{ background: '#0f172a', color: '#ffffff' }}>
                    {r.reason_text}
                  </option>
                ))}
                <option value="custom" style={{ background: '#0f172a', color: 'var(--accent-cyan)' }}>
                  ✏️ Write Custom Reason...
                </option>
              </select>
            )}
          </div>

          {(selectedReason === 'custom' || reasons.length === 0) && (
            <div className="form-group">
              <label className="form-label" style={{ fontWeight: 700, fontSize: '0.825rem' }}>
                Custom Rejection Remark
              </label>
              <textarea
                className="form-input"
                rows={3}
                placeholder="Enter specific reason for rejection..."
                value={customRemark}
                onChange={(e) => setCustomRemark(e.target.value)}
                required
                style={{ resize: 'vertical' }}
              />
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '0.5rem' }}>
            <button
              type="button"
              className="btn-secondary"
              onClick={onClose}
              disabled={submitting}
              style={{ padding: '0.6rem 1.25rem' }}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="btn-danger"
              disabled={submitting}
              style={{ padding: '0.6rem 1.25rem', background: 'var(--accent-rose)', color: '#ffffff', border: 'none', borderRadius: '10px', fontWeight: 800 }}
            >
              {submitting ? 'Rejecting...' : 'Confirm Rejection'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
