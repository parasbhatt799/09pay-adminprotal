import React, { useState, useEffect, useRef } from 'react';
import { Shield, Smartphone, Menu, Wallet, RefreshCw, LogOut, User, ChevronDown, Clock, AlertTriangle } from 'lucide-react';
import { fetchUsePayBalance } from '../lib/usepay';
import { getAmcExpiryDate, fetchAmcStatusFromSuperAdmin, calculateAmcCountdown } from '../lib/amc';

export function Navbar({ currentUser, onToggleSidebar, onLogout, onOpenProfileModal }) {
  const isAdmin = currentUser?.role === 'admin';
  const initial = currentUser?.full_name?.charAt(0)?.toUpperCase() || 'U';

  const [balanceData, setBalanceData] = useState(null);
  const [loadingBalance, setLoadingBalance] = useState(false);
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  
  // AMC Countdown state
  const [amcStatus, setAmcStatus] = useState(() => calculateAmcCountdown(getAmcExpiryDate()));

  const dropdownRef = useRef(null);

  // Poll / sync AMC Expiry from Super Admin & update 1-second live ticker
  useEffect(() => {
    // 1. Initial Super Admin status fetch
    fetchAmcStatusFromSuperAdmin();

    // 2. Ticking interval every 1000ms
    const timer = setInterval(() => {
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

  const loadBalance = async () => {
    try {
      setLoadingBalance(true);
      const res = await fetchUsePayBalance();
      if (res && res.status === 'success' && res.data) {
        setBalanceData(res.data);
      }
    } catch (err) {
      console.error('Error fetching header balance:', err);
    } finally {
      setLoadingBalance(false);
    }
  };

  useEffect(() => {
    if (isAdmin) {
      loadBalance();
      const pollTimer = setInterval(() => {
        loadBalance();
      }, 10000);
      return () => clearInterval(pollTimer);
    }
  }, [isAdmin]);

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

  const balanceAmount = balanceData?.bbps_wallet_balance !== undefined
    ? Number(balanceData.bbps_wallet_balance)
    : (balanceData?.balance !== undefined ? Number(balanceData.balance) : null);
  const payoutBalanceAmount = balanceData?.payout_wallet_balance !== undefined
    ? Number(balanceData.payout_wallet_balance)
    : null;
  const companyName = balanceData?.company_name || '';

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
        {/* Live B2B API Wallet Balance Display in Header (ADMIN ONLY) */}
        {isAdmin && (
          <div 
            className="header-wallet-card"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.65rem',
              background: 'linear-gradient(135deg, rgba(16, 185, 129, 0.15) 0%, rgba(6, 182, 212, 0.08) 100%)',
              border: '1px solid rgba(16, 185, 129, 0.35)',
              padding: '0.45rem 0.95rem',
              borderRadius: '12px',
              boxShadow: '0 4px 15px rgba(16, 185, 129, 0.15)',
              transition: 'all 0.2s ease'
            }}
            title={companyName ? `Agent: ${companyName}` : 'B2B API Balance'}
          >
            <div 
              style={{
                width: '32px',
                height: '32px',
                borderRadius: '9px',
                background: 'rgba(16, 185, 129, 0.25)',
                color: 'var(--accent-emerald)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                boxShadow: '0 2px 8px rgba(16, 185, 129, 0.3)'
              }}
            >
              <Wallet size={17} />
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', textAlign: 'left', lineHeight: '1.2' }}>
              <span style={{ fontSize: '0.62rem', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                BBPS Wallet
              </span>
              <strong style={{ fontSize: '0.95rem', fontWeight: 900, color: 'var(--accent-emerald)', fontFamily: 'var(--font-mono)' }}>
                ₹{balanceAmount !== null ? balanceAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 }) : '1,430.00'}
              </strong>
            </div>

            {payoutBalanceAmount !== null && (
              <div style={{ display: 'flex', flexDirection: 'column', textAlign: 'left', lineHeight: '1.2', paddingLeft: '0.65rem', borderLeft: '1px solid rgba(16, 185, 129, 0.3)' }}>
                <span style={{ fontSize: '0.62rem', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                  Payout Wallet
                </span>
                <strong style={{ fontSize: '0.95rem', fontWeight: 900, color: '#38bdf8', fontFamily: 'var(--font-mono)' }}>
                  ₹{payoutBalanceAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </strong>
              </div>
            )}

            <button
              onClick={loadBalance}
              title="Refresh API Wallet Balance"
              style={{
                background: 'rgba(255, 255, 255, 0.06)',
                border: '1px solid var(--border-color)',
                color: 'var(--text-muted)',
                cursor: 'pointer',
                padding: '5px',
                borderRadius: '8px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                transition: 'all 0.2s ease',
                marginLeft: '2px'
              }}
            >
              <RefreshCw size={13} className={loadingBalance ? 'spin' : ''} />
            </button>
          </div>
        )}

        {/* AMC Expiry & 3-Day Grace Period Live Countdown Card (ADMIN ONLY Header next to Wallet) */}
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
            <div className="user-details-header">
              <span className="user-name-header" style={{ fontSize: '0.925rem', fontWeight: 800 }}>{currentUser?.full_name || 'User'}</span>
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

