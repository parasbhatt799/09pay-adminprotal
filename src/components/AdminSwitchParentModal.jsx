import React, { useState, useEffect } from 'react';
import { X, ArrowLeftRight, UserCheck, ShieldCheck, CheckCircle, AlertCircle } from 'lucide-react';
import { reassignUserDistributor, reassignDistributorMD, fetchParentAccountsList } from '../lib/supabase';

export function AdminSwitchParentModal({ isOpen, onClose, targetAccount, allAccounts = [], onSwitchSuccess }) {
  const [selectedParentId, setSelectedParentId] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [parentAccounts, setParentAccounts] = useState(allAccounts);

  const isUser = targetAccount?.role === 'user';
  const isDistributor = targetAccount?.role === 'distributor';

  useEffect(() => {
    if (isOpen) {
      fetchParentAccountsList()
        .then((list) => {
          if (Array.isArray(list) && list.length > 0) {
            setParentAccounts(list);
          } else {
            setParentAccounts(allAccounts);
          }
        })
        .catch(() => setParentAccounts(allAccounts));
    }
  }, [isOpen, allAccounts]);

  // Available options
  const parentOptions = (parentAccounts || allAccounts).filter(a => {
    if (a.id === targetAccount?.id) return false;
    if (isUser) return a.role === 'distributor';
    if (isDistributor) return a.role === 'master_distributor';
    return false;
  });

  useEffect(() => {
    if (isOpen && targetAccount) {
      if (isUser) {
        setSelectedParentId(targetAccount.assigned_ds_id || targetAccount.parent_id || '');
      } else if (isDistributor) {
        setSelectedParentId(targetAccount.assigned_md_id || targetAccount.parent_id || '');
      }
      setErrorMsg('');
    }
  }, [isOpen, targetAccount, isUser, isDistributor]);

  if (!isOpen || !targetAccount) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');

    try {
      setLoading(true);
      if (isUser) {
        await reassignUserDistributor(targetAccount.id, selectedParentId || null);
      } else if (isDistributor) {
        await reassignDistributorMD(targetAccount.id, selectedParentId || null);
      }

      if (onSwitchSuccess) onSwitchSuccess();
      onClose();
    } catch (err) {
      setErrorMsg(err.message || 'Failed to switch assigned parent.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose} style={{ zIndex: 99999 }}>
      <div 
        className="glass-card modal-content"
        onClick={(e) => e.stopPropagation()}
        style={{ maxWidth: '520px', width: '92%', padding: '2rem' }}
      >
        <div className="modal-header" style={{ marginBottom: '1.25rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <div style={{ padding: '10px', background: 'rgba(6, 182, 212, 0.15)', borderRadius: '12px', color: 'var(--accent-cyan)' }}>
              <ArrowLeftRight size={22} />
            </div>
            <div>
              <h3 className="modal-title" style={{ fontSize: '1.25rem', fontWeight: 800 }}>
                {isUser ? 'Switch User Distributor' : 'Switch Distributor MD'}
              </h3>
              <p style={{ margin: 0, fontSize: '0.775rem', color: 'var(--text-muted)' }}>
                Reassign {targetAccount.full_name} ({targetAccount.mobile_number}) to a new parent
              </p>
            </div>
          </div>
          <button className="modal-close" onClick={onClose}>
            <X size={20} />
          </button>
        </div>

        {errorMsg && (
          <div className="alert-toast error" style={{ marginBottom: '1.25rem' }}>
            <AlertCircle size={18} />
            <span>{errorMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label" style={{ fontWeight: 700 }}>
              {isUser ? 'Select New Assigned Distributor (DS)' : 'Select New Assigned Master Distributor (MD)'}
            </label>
            <div className="input-wrapper">
              <UserCheck className="input-icon" size={18} />
              <select
                className="form-input"
                value={selectedParentId}
                onChange={(e) => setSelectedParentId(e.target.value)}
                style={{ cursor: 'pointer', fontWeight: 700 }}
              >
                <option value="">-- Direct Admin (No Assigned {isUser ? 'DS' : 'MD'}) --</option>
                {parentOptions.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.full_name} ({opt.mobile_number}) - Charge: {opt.qr_charge_percent || 0}%
                  </option>
                ))}
              </select>
            </div>
            <p style={{ fontSize: '0.75rem', color: 'var(--text-dim)', marginTop: '0.4rem' }}>
              ⚡ From future transactions onwards, all markup commission for {targetAccount.full_name} will automatically credit to this selected parent!
            </p>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '0.5rem' }}>
            <button
              type="button"
              className="btn-secondary"
              onClick={onClose}
              disabled={loading}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="btn-primary"
              disabled={loading}
              style={{ fontWeight: 800 }}
            >
              {loading ? 'Switching...' : (
                <>
                  <CheckCircle size={16} />
                  Confirm Reassign
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default AdminSwitchParentModal;
