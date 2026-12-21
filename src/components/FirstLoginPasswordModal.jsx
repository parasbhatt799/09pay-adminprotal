import React, { useState } from 'react';
import { ShieldAlert, Lock, Eye, EyeOff, CheckCircle, AlertCircle, KeyRound, LogOut } from 'lucide-react';
import { updateUserPassword } from '../lib/supabase';

export function FirstLoginPasswordModal({ user, onPasswordChanged, onLogout }) {
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');

    if (!newPassword.trim() || !confirmPassword.trim()) {
      setErrorMsg('Please enter both password fields.');
      return;
    }

    if (newPassword.trim().length < 8) {
      setErrorMsg('Password must be at least 8 digits long.');
      return;
    }

    if (newPassword !== confirmPassword) {
      setErrorMsg('New password and confirmation password do not match.');
      return;
    }

    if (newPassword === user.password) {
      setErrorMsg('New password cannot be the same as your initial default password.');
      return;
    }

    try {
      setLoading(true);
      const res = await updateUserPassword(user.id, newPassword.trim());
      if (res.success) {
        onPasswordChanged(res.user);
      }
    } catch (err) {
      setErrorMsg(err.message || 'Failed to update password. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="modal-overlay" style={{ zIndex: 999999, backdropFilter: 'blur(16px)', background: 'rgba(15, 23, 42, 0.85)' }}>
      <div 
        className="glass-card modal-content"
        style={{ 
          maxWidth: '480px', 
          width: '92%', 
          padding: '2.25rem',
          border: '1px solid rgba(245, 158, 11, 0.3)',
          boxShadow: '0 20px 50px rgba(0, 0, 0, 0.6), 0 0 30px rgba(245, 158, 11, 0.15)'
        }}
      >
        {/* Header Icon */}
        <div style={{ textAlign: 'center', marginBottom: '1.5rem' }}>
          <div 
            style={{ 
              display: 'inline-flex', 
              padding: '16px', 
              background: 'rgba(245, 158, 11, 0.15)', 
              borderRadius: '20px', 
              color: 'var(--accent-amber)',
              marginBottom: '1rem',
              border: '1px solid rgba(245, 158, 11, 0.3)'
            }}
          >
            <KeyRound size={36} />
          </div>
          <h2 style={{ fontSize: '1.5rem', fontWeight: 900, margin: 0, color: '#ffffff' }}>
            Change Initial Password
          </h2>
          <p style={{ margin: '0.4rem 0 0 0', fontSize: '0.85rem', color: 'var(--text-muted)', lineHeight: '1.4' }}>
            Welcome to 09Pay! As this is your first time logging in, you must update your temporary password to secure your account.
          </p>
        </div>

        {errorMsg && (
          <div className="alert-toast error" style={{ marginBottom: '1.25rem' }}>
            <AlertCircle size={18} />
            <span>{errorMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          {/* Mobile Number Display */}
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label">Account Mobile Number</label>
            <div className="input-wrapper">
              <input
                type="text"
                className="form-input"
                value={user?.mobile_number || ''}
                readOnly
                disabled
                style={{ opacity: 0.7, background: 'rgba(0,0,0,0.3)', fontWeight: 700, fontFamily: 'var(--font-mono)' }}
              />
            </div>
          </div>

          {/* New Password */}
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label">Create New Password (Min 8 Digits)</label>
            <div className="input-wrapper" style={{ position: 'relative' }}>
              <Lock className="input-icon" size={18} />
              <input
                type={showPassword ? 'text' : 'password'}
                className="form-input"
                placeholder="Enter new 8-digit password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                required
                style={{ paddingRight: '2.5rem' }}
              />
              <button
                type="button"
                className="btn-icon-sm"
                style={{ position: 'absolute', right: '12px', top: '50%', transform: 'translateY(-50%)' }}
                onClick={() => setShowPassword(!showPassword)}
                title={showPassword ? 'Hide Password' : 'Show Password'}
              >
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </div>

          {/* Confirm Password */}
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label">Confirm New Password</label>
            <div className="input-wrapper">
              <Lock className="input-icon" size={18} />
              <input
                type={showPassword ? 'text' : 'password'}
                className="form-input"
                placeholder="Re-enter new password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
              />
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', marginTop: '0.75rem' }}>
            <button
              type="submit"
              className="btn-primary"
              disabled={loading}
              style={{
                width: '100%',
                padding: '0.85rem',
                fontSize: '0.95rem',
                fontWeight: 800,
                background: 'linear-gradient(135deg, var(--accent-amber) 0%, #d97706 100%)',
                color: '#ffffff',
                border: 'none',
                boxShadow: '0 4px 15px rgba(245, 158, 11, 0.4)'
              }}
            >
              {loading ? 'Updating Password...' : 'Save Password & Continue to KYC'}
            </button>

            {onLogout && (
              <button
                type="button"
                className="btn-secondary"
                onClick={onLogout}
                style={{ width: '100%', padding: '0.6rem', fontSize: '0.8rem', justifyContent: 'center' }}
              >
                <LogOut size={16} />
                Sign Out
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}

export default FirstLoginPasswordModal;
