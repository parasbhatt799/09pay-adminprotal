import React, { useState, useEffect, useRef } from 'react';
import { LogOut, User, ChevronDown, Clock, Calendar, AlertTriangle } from 'lucide-react';
import { getAmcExpiryDate, fetchAmcStatusFromSuperAdmin, calculateAmcCountdown } from '../lib/amc';

const getHeaderDisplayName = (user) => {
  if (!user) return 'User';
  const first = String(user.first_name || '').trim();
  const middle = String(user.middle_name || '').trim();
  if (first || middle) {
    return [first, middle].filter(Boolean).join(' ');
  }
  const parts = String(user.full_name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return parts.slice(0, 2).join(' ');
  }
  return parts[0] || 'User';
};

const getHeaderRoleMeta = (role) => {
  const r = String(role || 'user').toLowerCase();
  if (r === 'admin') {
    return {
      label: 'Admin',
      color: '#fb7185',
      bg: 'rgba(244, 63, 94, 0.18)',
      border: 'rgba(244, 63, 94, 0.4)'
    };
  }
  if (r === 'master_distributor') {
    return {
      label: 'Master Distributor',
      color: '#c4b5fd',
      bg: 'rgba(139, 92, 246, 0.18)',
      border: 'rgba(139, 92, 246, 0.4)'
    };
  }
  if (r === 'distributor') {
    return {
      label: 'Distributor',
      color: '#fbbf24',
      bg: 'rgba(245, 158, 11, 0.18)',
      border: 'rgba(245, 158, 11, 0.4)'
    };
  }
  return {
    label: 'User',
    color: '#22d3ee',
    bg: 'rgba(6, 182, 212, 0.16)',
    border: 'rgba(6, 182, 212, 0.4)'
  };
};

export function Navbar({ currentUser, onToggleSidebar, onLogout, onOpenProfileModal, onNavigateTab }) {
  const isAdmin = currentUser?.role === 'admin';
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [currentTime, setCurrentTime] = useState(() => new Date());
  
  // AMC Countdown state
  const [amcStatus, setAmcStatus] = useState(() => calculateAmcCountdown(getAmcExpiryDate()));

  const dropdownRef = useRef(null);

  // Poll / sync AMC Expiry from Super Admin & update 1-second live clock + AMC ticker
  useEffect(() => {
    // 1. Initial Super Admin status fetch
    fetchAmcStatusFromSuperAdmin();

    // 2. Ticking interval every 1000ms
    const timer = setInterval(() => {
      setCurrentTime(new Date());
      const currentExpiry = getAmcExpiryDate();
      setAmcStatus(calculateAmcCountdown(currentExpiry));
    }, 1000);

    // 3. Listener for AMC update events
    const handleAmcUpdate = () => {
      setAmcStatus(calculateAmcCountdown(getAmcExpiryDate()));
    };
    window.addEventListener('09pay-amc-updated', handleAmcUpdate);
    window.addEventListener('storage', handleAmcUpdate);

    return () => {
      clearInterval(timer);
      window.removeEventListener('09pay-amc-updated', handleAmcUpdate);
      window.removeEventListener('storage', handleAmcUpdate);
    };
  }, []);

  // Click outside listener for profile dropdown
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setIsDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const formattedHeaderDate = currentTime.toLocaleDateString('en-IN', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  });
  const formattedHeaderTime = currentTime.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true
  });
  const headerDisplayName = getHeaderDisplayName(currentUser);
  const roleMeta = getHeaderRoleMeta(currentUser?.role);
  const headerUserCode = currentUser?.user_code
    ? String(currentUser.user_code).replace(/payverse/gi, '09Pay')
    : '';

  return (
    <header className="navbar">
      <div className="nav-brand">
        <img
          src="/09pay-logo.png?v=2"
          alt="09Pay - Smart Payments. Better Tomorrow."
          style={{
            height: '54px',
            width: 'auto',
            maxWidth: '230px',
            objectFit: 'contain',
            display: 'block'
          }}
        />
      </div>

      <div className="nav-actions" style={{ gap: '1.25rem' }}>
        {/* AMC Expiry & 3-Day Grace Period Live Countdown Card (ADMIN ONLY Header) */}
        {isAdmin && amcStatus?.shouldShowCountdown && (
          <div
            onClick={() => {
              if (onNavigateTab) onNavigateTab('maintenance-pay');
              else window.location.hash = '#maintenance-pay';
            }}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.65rem',
              background: amcStatus.phase === 'grace' 
                ? 'linear-gradient(135deg, rgba(249, 115, 22, 0.22) 0%, rgba(225, 29, 72, 0.15) 100%)'
                : amcStatus.phase === 'expired'
                ? 'linear-gradient(135deg, rgba(244, 63, 94, 0.25) 0%, rgba(159, 18, 57, 0.18) 100%)'
                : 'linear-gradient(135deg, rgba(245, 158, 11, 0.2) 0%, rgba(217, 119, 6, 0.12) 100%)',
              border: amcStatus.phase === 'grace'
                ? '1px solid rgba(249, 115, 22, 0.55)'
                : amcStatus.phase === 'expired'
                ? '1px solid rgba(244, 63, 94, 0.65)'
                : '1px solid rgba(245, 158, 11, 0.45)',
              padding: '0.45rem 0.95rem',
              borderRadius: '12px',
              boxShadow: amcStatus.phase === 'grace'
                ? '0 0 15px rgba(249, 115, 22, 0.3)'
                : amcStatus.phase === 'expired'
                ? '0 0 15px rgba(244, 63, 94, 0.35)'
                : '0 0 12px rgba(245, 158, 11, 0.2)',
              cursor: 'pointer',
              transition: 'all 0.2s ease'
            }}
            title="AMC Expiry Warning - Click to Renew Maintenance Plan"
          >
            <div
              style={{
                width: '32px',
                height: '32px',
                borderRadius: '9px',
                background: amcStatus.phase === 'grace'
                  ? 'rgba(249, 115, 22, 0.3)'
                  : amcStatus.phase === 'expired'
                  ? 'rgba(244, 63, 94, 0.3)'
                  : 'rgba(245, 158, 11, 0.3)',
                color: amcStatus.phase === 'grace' ? '#fb923c' : amcStatus.phase === 'expired' ? '#fb7185' : '#fbbf24',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}
            >
              {amcStatus.phase === 'grace' || amcStatus.phase === 'expired' ? (
                <AlertTriangle size={17} />
              ) : (
                <Clock size={17} />
              )}
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', textAlign: 'left', lineHeight: '1.2' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                <span style={{ fontSize: '0.625rem', fontWeight: 800, color: amcStatus.phase === 'grace' ? '#fdba74' : amcStatus.phase === 'expired' ? '#fca5a5' : '#fde047', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                  {amcStatus.phase === 'grace' ? 'AMC Grace Period' : amcStatus.phase === 'expired' ? 'AMC Expired' : 'AMC Expiry In'}
                </span>
                <span style={{ 
                  fontSize: '0.575rem', 
                  fontWeight: 800, 
                  padding: '1px 5px', 
                  borderRadius: '10px', 
                  background: amcStatus.phase === 'grace' ? 'rgba(249, 115, 22, 0.3)' : 'rgba(245, 158, 11, 0.3)', 
                  color: '#ffffff' 
                }}>
                  {amcStatus.phase === 'grace' ? '3 Days Grace' : 'Renew'}
                </span>
              </div>
              <strong style={{ 
                fontSize: '0.95rem', 
                fontWeight: 900, 
                color: '#ffffff', 
                fontFamily: 'var(--font-mono)',
                letterSpacing: '0.5px'
              }}>
                {amcStatus.formattedTime}
              </strong>
            </div>
          </div>
        )}

        {/* Live Current Date & Time (Left of Profile) */}
        <div
          className="header-datetime-pill"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.6rem',
            padding: '0.4rem 0.85rem',
            borderRadius: '10px',
            background: 'rgba(15, 23, 42, 0.6)',
            border: '1px solid rgba(255, 255, 255, 0.1)',
            fontSize: '0.78rem',
            lineHeight: 1.2,
            whiteSpace: 'nowrap'
          }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', color: 'var(--text-muted)', fontWeight: 600 }}>
            <Calendar size={13} style={{ color: 'var(--accent-cyan)' }} />
            {formattedHeaderDate}
          </span>
          <span style={{ width: '1px', height: '14px', background: 'rgba(255, 255, 255, 0.14)' }} />
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', color: '#ffffff', fontWeight: 800, fontFamily: 'var(--font-mono)' }}>
            <Clock size={13} style={{ color: 'var(--accent-emerald)' }} />
            {formattedHeaderTime}
          </span>
        </div>

        {/* User Profile Dropdown Area in Header */}
        <div ref={dropdownRef} style={{ position: 'relative' }}>
          <div 
            className="user-badge-header"
            onClick={() => setIsDropdownOpen(!isDropdownOpen)}
            title="Click to open menu"
            style={{ 
              cursor: 'pointer', 
              display: 'flex', 
              alignItems: 'center', 
              gap: '0.65rem',
              background: 'transparent',
              border: 'none',
              padding: '0.2rem 0.4rem',
              borderRadius: '10px'
            }}
          >
            <div className="user-avatar-sm" style={{ padding: 0, overflow: 'hidden', background: 'transparent', width: '38px', height: '38px', flexShrink: 0 }}>
              <img 
                src={currentUser?.profile_pic || 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=150&auto=format&fit=crop&q=80'} 
                alt="Profile Avatar" 
                style={{ width: '100%', height: '100%', borderRadius: '50%', objectFit: 'cover', border: '2px solid var(--accent-cyan)' }} 
              />
            </div>
            <div className="user-details-header" style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: '3px', lineHeight: 1.15 }}>
              <span className="user-name-header" style={{ fontSize: '0.9rem', fontWeight: 800 }}>
                {headerDisplayName}
              </span>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                <span
                  style={{
                    fontSize: '0.62rem',
                    fontWeight: 800,
                    textTransform: 'uppercase',
                    letterSpacing: '0.04em',
                    padding: '1.5px 6px',
                    borderRadius: '5px',
                    color: roleMeta.color,
                    background: roleMeta.bg,
                    border: `1px solid ${roleMeta.border}`
                  }}
                >
                  {roleMeta.label}
                </span>
                {headerUserCode && (
                  <span
                    style={{
                      fontSize: '0.68rem',
                      fontWeight: 700,
                      fontFamily: 'var(--font-mono)',
                      color: 'var(--text-muted)'
                    }}
                  >
                    {headerUserCode}
                  </span>
                )}
              </div>
            </div>
            <ChevronDown 
              size={16} 
              style={{ 
                color: 'var(--text-muted)', 
                transform: isDropdownOpen ? 'rotate(180deg)' : 'rotate(0deg)',
                transition: 'transform 0.2s ease'
              }} 
            />
          </div>

          {/* Floating Dropdown Menu */}
          {isDropdownOpen && (
            <div 
              style={{
                position: 'absolute',
                top: 'calc(100% + 10px)',
                right: '0',
                width: '190px',
                background: 'rgba(15, 23, 42, 0.95)',
                backdropFilter: 'blur(16px)',
                border: '1px solid rgba(255, 255, 255, 0.12)',
                borderRadius: '14px',
                padding: '0.4rem',
                boxShadow: '0 12px 35px rgba(0, 0, 0, 0.6)',
                zIndex: 99999,
                display: 'flex',
                flexDirection: 'column',
                gap: '0.25rem'
              }}
            >
              {/* My Profile Option */}
              <button
                onClick={() => {
                  setIsDropdownOpen(false);
                  onOpenProfileModal();
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.65rem',
                  padding: '0.65rem 0.85rem',
                  borderRadius: '10px',
                  background: 'rgba(255, 255, 255, 0.04)',
                  border: '1px solid rgba(255, 255, 255, 0.05)',
                  color: '#ffffff',
                  fontSize: '0.85rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  width: '100%',
                  textAlign: 'left',
                  transition: 'all 0.2s ease'
                }}
              >
                <User size={16} style={{ color: 'var(--accent-cyan)' }} />
                <span>My Profile</span>
              </button>

              {/* Logout Option */}
              {onLogout && (
                <button
                  onClick={() => {
                    setIsDropdownOpen(false);
                    onLogout();
                  }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.65rem',
                    padding: '0.65rem 0.85rem',
                    borderRadius: '10px',
                    background: 'rgba(244, 63, 94, 0.08)',
                    border: '1px solid rgba(244, 63, 94, 0.2)',
                    color: 'var(--accent-rose)',
                    fontSize: '0.85rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                    width: '100%',
                    textAlign: 'left',
                    transition: 'all 0.2s ease'
                  }}
                >
                  <LogOut size={16} style={{ color: 'var(--accent-rose)' }} />
                  <span>Logout</span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </header>
  );
}

