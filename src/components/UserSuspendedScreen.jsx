import React, { useState, useEffect } from 'react';
import { 
  ShieldAlert, 
  RefreshCw, 
  PhoneCall, 
  Lock, 
  LogOut, 
  AlertTriangle,
  Clock,
  UserCheck,
  X,
  Smartphone
} from 'lucide-react';
import { getSystemStatus, supabase, authenticateUser } from '../lib/supabase';

export function UserSuspendedScreen({ onStatusRestored, onLogout, currentUser, onAdminLogin }) {
  const [checking, setChecking] = useState(false);
  const [showAdminLoginModal, setShowAdminLoginModal] = useState(false);
  const [mobileNumber, setMobileNumber] = useState('9876543210');
  const [password, setPassword] = useState('12345678');
  const [loginError, setLoginError] = useState('');
  const [loginLoading, setLoginLoading] = useState(false);

  const [statusMsg, setStatusMsg] = useState(
    getSystemStatus().message || 'This application portal is currently undergoing scheduled system maintenance or service suspension.'
  );

  const checkStatus = async () => {
    try {
      setChecking(true);
      const res = await fetch(`/system_status.json?t=${Date.now()}`);
      if (res.ok) {
        const data = await res.json();
        if (data) {
          if (data.message) setStatusMsg(data.message);
          if (data.is_active !== false && data.status !== 'suspended') {
            if (onStatusRestored) onStatusRestored();
            return;
          }
        }
      }
    } catch (e) {
    } finally {
      setTimeout(() => setChecking(false), 600);
    }
  };

  useEffect(() => {
    const timer = setInterval(() => {
      const current = getSystemStatus();
      if (current.is_active && onStatusRestored) {
        onStatusRestored();
      }
    }, 2000);

    const handleStatusChange = () => {
      const current = getSystemStatus();
      if (current.is_active && onStatusRestored) {
        onStatusRestored();
      }
    };

    window.addEventListener('09pay-system-status-changed', handleStatusChange);

    let channel = null;
    if (supabase) {
      channel = supabase
        .channel('user-suspended-guard-realtime')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'tenant_panel_status' }, () => {
          handleStatusChange();
        })
        .subscribe();
    }

    return () => {
      clearInterval(timer);
      window.removeEventListener('09pay-system-status-changed', handleStatusChange);
      if (channel && supabase) supabase.removeChannel(channel);
    };
  }, [onStatusRestored]);

  const handleAdminLoginSubmit = async (e) => {
    e.preventDefault();
    setLoginError('');

    if (!mobileNumber.trim() || !password.trim()) {
      setLoginError('Please enter both Mobile Number and Password.');
      return;
    }

    try {
      setLoginLoading(true);
      const res = await authenticateUser({
        mobileNumber: mobileNumber.trim(),
        password: password.trim(),
        role: 'admin'
      });

      if (res.user && res.user.role === 'admin') {
        if (onAdminLogin) onAdminLogin(res.user);
      } else {
        setLoginError('Access denied: Only Admin accounts can access the AMC Renewal Portal.');
      }
    } catch (err) {
      setLoginError(err.message || 'Login failed. Invalid admin credentials.');
    } finally {
      setLoginLoading(false);
    }
  };

  return (
    <div 
      style={{
        minHeight: '100vh',
        width: '100%',
        background: '#0a0e1a',
        color: '#f8fafc',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1.5rem',
        position: 'relative',
        overflow: 'hidden',
        fontFamily: 'Inter, system-ui, sans-serif'
      }}
    >
      {/* Background Glow Blobs */}
      <div 
        style={{
          position: 'absolute',
          top: '-15%',
          left: '50%',
          transform: 'translateX(-50%)',
          width: '600px',
          height: '400px',
          background: 'radial-gradient(circle, rgba(244, 63, 94, 0.15) 0%, rgba(245, 158, 11, 0.08) 50%, rgba(0,0,0,0) 70%)',
          filter: 'blur(60px)',
          pointerEvents: 'none'
        }}
      />

      {/* Main Suspended Notice Container */}
      <div 
        style={{
          maxWidth: '560px',
          width: '100%',
          background: 'rgba(15, 23, 42, 0.85)',
          backdropFilter: 'blur(20px)',
          border: '1px solid rgba(244, 63, 94, 0.3)',
          borderRadius: '24px',
          padding: '2.5rem 2rem',
          boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.7), 0 0 30px rgba(244, 63, 94, 0.15)',
          textAlign: 'center',
          position: 'relative',
          zIndex: 10,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center'
        }}
      >
        {/* Animated Icon Badge */}
        <div 
          style={{
            width: '80px',
            height: '80px',
            borderRadius: '24px',
            background: 'linear-gradient(135deg, rgba(244, 63, 94, 0.2) 0%, rgba(225, 29, 72, 0.1) 100%)',
            border: '1px solid rgba(244, 63, 94, 0.4)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            marginBottom: '1.5rem',
            boxShadow: '0 10px 25px rgba(244, 63, 94, 0.25)'
          }}
        >
          <ShieldAlert size={42} style={{ color: '#fb7185' }} />
        </div>

        {/* Status Tag */}
        <div 
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.4rem',
            padding: '0.35rem 0.9rem',
            borderRadius: '20px',
            background: 'rgba(244, 63, 94, 0.15)',
            border: '1px solid rgba(244, 63, 94, 0.3)',
            color: '#fda4af',
            fontSize: '0.75rem',
            fontWeight: 800,
            textTransform: 'uppercase',
            letterSpacing: '0.08em',
            marginBottom: '1rem'
          }}
        >
          <Lock size={13} />
          <span>System Maintenance & Suspension</span>
        </div>

        {/* Heading */}
        <h1 
          style={{
            fontSize: '1.75rem',
            fontWeight: 900,
            color: '#ffffff',
            marginBottom: '0.75rem',
            lineHeight: 1.2,
            letterSpacing: '-0.02em'
          }}
        >
          Portal Temporarily Suspended
        </h1>

        {/* Subtitle Message in English */}
        <p style={{ fontSize: '0.925rem', color: '#cbd5e1', lineHeight: '1.6', marginBottom: '1.5rem' }}>
          The portal is currently offline due to system maintenance or service suspension. Please contact your system administrator for further information.
        </p>

        {/* Message Banner */}
        <div 
          style={{
            width: '100%',
            background: 'rgba(30, 41, 59, 0.7)',
            border: '1px dashed rgba(244, 63, 94, 0.35)',
            borderRadius: '14px',
            padding: '1rem 1.25rem',
            marginBottom: '2rem',
            textAlign: 'left',
            display: 'flex',
            alignItems: 'flex-start',
            gap: '0.75rem'
          }}
        >
          <AlertTriangle size={20} style={{ color: '#fbbf24', flexShrink: 0, marginTop: '2px' }} />
          <div>
            <span style={{ fontSize: '0.75rem', fontWeight: 800, color: '#94a3b8', textTransform: 'uppercase', display: 'block', marginBottom: '0.2rem' }}>
              Notice Message
            </span>
            <p style={{ fontSize: '0.85rem', color: '#f8fafc', margin: 0, lineHeight: 1.4 }}>
              {statusMsg}
            </p>
          </div>
        </div>

        {/* Action Buttons */}
        <div style={{ display: 'flex', gap: '0.85rem', width: '100%', justifyContent: 'center', flexWrap: 'wrap' }}>
          <button
            onClick={checkStatus}
            disabled={checking}
            style={{
              flex: 1,
              minWidth: '160px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '0.5rem',
              padding: '0.75rem 1.25rem',
              borderRadius: '12px',
              background: 'linear-gradient(135deg, #2563eb, #3b82f6)',
              color: '#ffffff',
              border: 'none',
              fontSize: '0.875rem',
              fontWeight: 800,
              cursor: checking ? 'not-allowed' : 'pointer',
              boxShadow: '0 4px 15px rgba(37, 99, 235, 0.3)',
              transition: 'all 0.2s ease'
            }}
          >
            <RefreshCw size={16} className={checking ? 'spin' : ''} />
            <span>{checking ? 'Checking Status...' : 'Check Status'}</span>
          </button>

          {currentUser && onLogout && (
            <button
              onClick={onLogout}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.5rem',
                padding: '0.75rem 1.25rem',
                borderRadius: '12px',
                background: 'rgba(244, 63, 94, 0.12)',
                color: '#fb7185',
                border: '1px solid rgba(244, 63, 94, 0.3)',
                fontSize: '0.875rem',
                fontWeight: 800,
                cursor: 'pointer',
                transition: 'all 0.2s ease'
              }}
            >
              <LogOut size={16} />
              <span>Logout</span>
            </button>
          )}

          {!currentUser && (
            <button
              onClick={() => setShowAdminLoginModal(true)}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.5rem',
                padding: '0.75rem 1.25rem',
                borderRadius: '12px',
                background: 'rgba(16, 185, 129, 0.15)',
                color: 'var(--accent-emerald)',
                border: '1px solid rgba(16, 185, 129, 0.35)',
                fontSize: '0.875rem',
                fontWeight: 800,
                cursor: 'pointer',
                transition: 'all 0.2s ease'
              }}
            >
              <UserCheck size={16} />
              <span>Admin Access</span>
            </button>
          )}
        </div>

        {/* Footer Support Info */}
        <div style={{ marginTop: '2rem', borderTop: '1px solid rgba(255,255,255,0.08)', paddingTop: '1.25rem', width: '100%', fontSize: '0.775rem', color: '#64748b' }}>
          <span>Need help? Contact system administrator</span>
        </div>
      </div>

      {/* Admin Login Modal (For Admin to unlock AMC payment portal when logged out) */}
      {showAdminLoginModal && (
        <div 
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0, 0, 0, 0.75)',
            backdropFilter: 'blur(10px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 99999,
            padding: '1rem'
          }}
        >
          <div 
            style={{
              width: '100%',
              maxWidth: '400px',
              background: '#0f172a',
              border: '1px solid rgba(16, 185, 129, 0.4)',
              borderRadius: '20px',
              padding: '1.75rem',
              boxShadow: '0 20px 40px rgba(0,0,0,0.8)',
              position: 'relative'
            }}
          >
            <button
              onClick={() => setShowAdminLoginModal(false)}
              style={{
                position: 'absolute',
                top: '1rem',
                right: '1rem',
                background: 'transparent',
                border: 'none',
                color: '#94a3b8',
                cursor: 'pointer',
                padding: '4px'
              }}
            >
              <X size={20} />
            </button>

            <div style={{ textAlign: 'center', marginBottom: '1.25rem' }}>
              <div 
                style={{
                  width: '50px',
                  height: '50px',
                  borderRadius: '16px',
                  background: 'rgba(16, 185, 129, 0.2)',
                  color: 'var(--accent-emerald)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginBottom: '0.75rem'
                }}
              >
                <UserCheck size={26} />
              </div>
              <h2 style={{ fontSize: '1.25rem', fontWeight: 800, color: '#ffffff', margin: 0 }}>Admin Authentication</h2>
              <p style={{ fontSize: '0.8rem', color: '#94a3b8', marginTop: '0.25rem' }}>Sign in to access AMC Renewal & Payment Portal</p>
            </div>

            {loginError && (
              <div style={{ background: 'rgba(244, 63, 94, 0.15)', border: '1px solid rgba(244, 63, 94, 0.3)', color: '#fb7185', padding: '0.65rem', borderRadius: '10px', fontSize: '0.8rem', marginBottom: '1rem' }}>
                {loginError}
              </div>
            )}

            <form onSubmit={handleAdminLoginSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div>
                <label style={{ fontSize: '0.75rem', fontWeight: 700, color: '#94a3b8', display: 'block', marginBottom: '0.35rem' }}>
                  Admin Mobile Number
                </label>
                <div style={{ position: 'relative' }}>
                  <Smartphone size={16} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: '#64748b' }} />
                  <input
                    type="text"
                    value={mobileNumber}
                    onChange={(e) => setMobileNumber(e.target.value)}
                    placeholder="9876543210"
                    style={{
                      width: '100%',
                      padding: '0.65rem 0.85rem 0.65rem 2.4rem',
                      background: 'rgba(30, 41, 59, 0.7)',
                      border: '1px solid rgba(255, 255, 255, 0.12)',
                      borderRadius: '10px',
                      color: '#ffffff',
                      fontSize: '0.875rem',
                      outline: 'none'
                    }}
                  />
                </div>
              </div>

              <div>
                <label style={{ fontSize: '0.75rem', fontWeight: 700, color: '#94a3b8', display: 'block', marginBottom: '0.35rem' }}>
                  Admin Password
                </label>
                <div style={{ position: 'relative' }}>
                  <Lock size={16} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: '#64748b' }} />
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    style={{
                      width: '100%',
                      padding: '0.65rem 0.85rem 0.65rem 2.4rem',
                      background: 'rgba(30, 41, 59, 0.7)',
                      border: '1px solid rgba(255, 255, 255, 0.12)',
                      borderRadius: '10px',
                      color: '#ffffff',
                      fontSize: '0.875rem',
                      outline: 'none'
                    }}
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loginLoading}
                style={{
                  padding: '0.75rem',
                  borderRadius: '10px',
                  background: 'linear-gradient(135deg, var(--accent-emerald), #059669)',
                  color: '#ffffff',
                  border: 'none',
                  fontSize: '0.875rem',
                  fontWeight: 800,
                  cursor: loginLoading ? 'not-allowed' : 'pointer',
                  marginTop: '0.5rem',
                  boxShadow: '0 4px 15px rgba(16, 185, 129, 0.3)'
                }}
              >
                {loginLoading ? 'Authenticating...' : 'Sign In as Admin'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
