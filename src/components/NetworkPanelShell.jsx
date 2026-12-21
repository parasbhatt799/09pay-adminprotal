import React, { useState } from 'react';
import { Wallet, BarChart3 } from 'lucide-react';

const NETWORK_TAB_THEMES = {
  distributors: {
    iconColor: '#818cf8',
    borderIdle: 'rgba(99, 102, 241, 0.32)',
    borderHover: 'rgba(129, 140, 248, 0.72)',
    bgHover: 'rgba(99, 102, 241, 0.12)',
    activeGrad: 'linear-gradient(135deg, #6366f1 0%, #4f46e5 100%)',
    activeGlow: 'rgba(99, 102, 241, 0.42)'
  },
  users: {
    iconColor: '#818cf8',
    borderIdle: 'rgba(99, 102, 241, 0.32)',
    borderHover: 'rgba(129, 140, 248, 0.72)',
    bgHover: 'rgba(99, 102, 241, 0.12)',
    activeGrad: 'linear-gradient(135deg, #6366f1 0%, #4f46e5 100%)',
    activeGlow: 'rgba(99, 102, 241, 0.42)'
  },
  commission: {
    iconColor: '#c084fc',
    borderIdle: 'rgba(168, 85, 247, 0.34)',
    borderHover: 'rgba(192, 132, 252, 0.75)',
    bgHover: 'rgba(168, 85, 247, 0.12)',
    activeGrad: 'linear-gradient(135deg, #a855f7 0%, #7e22ce 100%)',
    activeGlow: 'rgba(168, 85, 247, 0.40)'
  },
  payout: {
    iconColor: '#38bdf8',
    borderIdle: 'rgba(56, 189, 248, 0.32)',
    borderHover: 'rgba(56, 189, 248, 0.75)',
    bgHover: 'rgba(56, 189, 248, 0.12)',
    activeGrad: 'linear-gradient(135deg, #0ea5e9 0%, #0284c7 100%)',
    activeGlow: 'rgba(56, 189, 248, 0.40)'
  },
  statement: {
    iconColor: '#2dd4bf',
    borderIdle: 'rgba(45, 212, 191, 0.34)',
    borderHover: 'rgba(45, 212, 191, 0.75)',
    bgHover: 'rgba(45, 212, 191, 0.12)',
    activeGrad: 'linear-gradient(135deg, #14b8a6 0%, #0d9488 100%)',
    activeGlow: 'rgba(20, 184, 166, 0.40)'
  }
};

/**
 * Shared User-panel-style 2-column split shell (320px left wallet/stats + right pill tabs & content)
 * for Master Distributor (MD) and Distributor (DS) dashboards.
 */
export function NetworkPanelShell({
  role = 'distributor',
  profile,
  totalEarnings = 0,
  memberCount = 0,
  approvedCount = 0,
  rejectedCount = 0,
  t1Count = 0,
  activeTab,
  onTabChange,
  navTabs = [],
  headerAction = null,
  children
}) {
  const [hoveredKey, setHoveredKey] = useState(null);
  const isMD = role === 'master_distributor';
  const walletBalance = Number(profile?.wallet_balance || 0);
  const instantRate = Number(profile?.qr_charge_percent || 0);
  const t1Rate = Number(profile?.qr_t1_charge_percent || 0);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {/* Welcome Header Banner (Matches User Panel) */}
      <div
        className="page-header"
        style={{
          margin: 0,
          marginBottom: '0.5rem',
          padding: 0,
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '1rem',
          boxSizing: 'border-box',
          textAlign: 'left'
        }}
      >
        <div style={{ textAlign: 'left' }}>
          <h1
            className="page-title"
            style={{
              margin: 0,
              marginBottom: '0.15rem',
              padding: 0,
              fontSize: '1.75rem',
              fontWeight: 800,
              color: '#ffffff',
              textAlign: 'left',
              lineHeight: 1.15
            }}
          >
            Welcome, {profile?.full_name || (isMD ? 'Master Distributor' : 'Distributor')}
          </h1>
          <p
            className="page-subtitle"
            style={{
              margin: 0,
              padding: 0,
              fontSize: '0.875rem',
              fontWeight: 400,
              color: 'var(--text-muted)',
              textAlign: 'left',
              lineHeight: 1.3
            }}
          >
            {isMD
              ? 'Master Distributor Portal • Manage Distributors, additive QR markups, commissions & payouts'
              : 'Distributor Portal • Manage Retailer Users, additive QR markups, commissions & payouts'}
          </p>
        </div>

        {headerAction && <div className="header-actions">{headerAction}</div>}
      </div>

      {/* User-Style 2-Column Split Layout: Left 320px Cards + Right Pill Nav & Content */}
      <div className="network-split-layout">
        {/* LEFT COLUMN: Wallet Card + Commission Card + Quick Stats */}
        <div className="network-left-col">
          {/* Card 1: 09Pay Wallet Balance */}
          <div
            className="glass-card stat-card"
            style={{
              borderLeft: '4px solid var(--accent-emerald)',
              padding: '1.5rem',
              background: 'linear-gradient(135deg, rgba(16, 185, 129, 0.1) 0%, rgba(15, 23, 42, 0.8) 100%)'
            }}
          >
            <div className="stat-header" style={{ marginBottom: '0.75rem' }}>
              <span className="stat-label" style={{ fontSize: '0.85rem', fontWeight: 700, color: 'var(--text-muted)' }}>
                09Pay Wallet Balance
              </span>
              <div className="stat-icon emerald">
                <Wallet size={24} />
              </div>
            </div>
            <div
              className="stat-value"
              style={{
                color: 'var(--accent-emerald)',
                fontSize: '2.2rem',
                fontWeight: 900,
                fontFamily: 'var(--font-mono)',
                letterSpacing: '-0.5px'
              }}
            >
              ₹{walletBalance.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </div>
            <div style={{ fontSize: '0.775rem', color: 'var(--text-muted)', marginTop: '0.6rem', lineHeight: '1.4' }}>
              Available balance for instant Bank Payouts & withdrawals
            </div>
          </div>

          {/* Card 2: Quick Stats */}
          <div className="glass-card" style={{ padding: '1.5rem' }}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: '1rem',
                borderBottom: '1px solid var(--border-color)',
                paddingBottom: '0.75rem'
              }}
            >
              <h4 style={{ fontSize: '0.95rem', fontWeight: 800, margin: 0, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <BarChart3 size={18} style={{ color: 'var(--accent-cyan)' }} />
                Quick Stats
              </h4>
              <span className="role-tag user" style={{ fontSize: '0.65rem', padding: '2px 8px' }}>
                Live
              </span>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.85rem' }}>
                <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>TOTAL EARNED</span>
                <strong style={{ color: 'var(--accent-emerald)', fontFamily: 'var(--font-mono)' }}>
                  ₹{Number(totalEarnings || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </strong>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.85rem' }}>
                <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>INSTANT / T+1 BASE</span>
                <strong style={{ color: 'var(--accent-purple)', fontFamily: 'var(--font-mono)' }}>
                  {instantRate}% / <span style={{ color: '#fbbf24' }}>{t1Rate}%</span>
                </strong>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.85rem' }}>
                <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>
                  {isMD ? 'ASSIGNED DISTRIBUTORS' : 'ASSIGNED RETAILERS'}
                </span>
                <strong style={{ color: 'var(--accent-cyan)', fontFamily: 'var(--font-mono)' }}>
                  {memberCount}
                </strong>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.85rem' }}>
                <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>APPROVED COMMISSIONS</span>
                <strong style={{ color: 'var(--accent-emerald)', fontFamily: 'var(--font-mono)' }}>
                  {approvedCount}
                </strong>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.85rem' }}>
                <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>T+1 QR ENTRIES</span>
                <strong style={{ color: '#fbbf24', fontFamily: 'var(--font-mono)' }}>
                  {t1Count}
                </strong>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.85rem' }}>
                <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>REJECTED REQUESTS</span>
                <strong style={{ color: 'var(--accent-rose)', fontFamily: 'var(--font-mono)' }}>
                  {rejectedCount}
                </strong>
              </div>
            </div>

            <div
              style={{
                marginTop: '1rem',
                paddingTop: '0.6rem',
                borderTop: '1px dashed var(--border-color)',
                fontSize: '0.725rem',
                color: 'var(--text-muted)'
              }}
            >
              {isMD
                ? 'Base rate set by System Admin • Markup credits on approval'
                : 'Base rate set by MD/Admin • Markup credits on approval'}
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN: Pill Navigation Bar + Active Tab Content */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem', minWidth: 0 }}>
          {/* Glassmorphic Floating Pill Navigation Bar (Identical to User Panel) */}
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.5rem',
              background: 'rgba(15, 23, 42, 0.7)',
              backdropFilter: 'blur(12px)',
              padding: '0.4rem',
              borderRadius: '14px',
              border: '1px solid var(--border-color)',
              boxShadow: '0 8px 25px rgba(0, 0, 0, 0.25)',
              maxWidth: 'fit-content',
              flexWrap: 'wrap',
              boxSizing: 'border-box'
            }}
          >
            {navTabs.map((tab) => {
              const IconComp = tab.icon;
              const isActive = activeTab === tab.key;
              const isHovered = hoveredKey === tab.key;
              const theme = NETWORK_TAB_THEMES[tab.key] || NETWORK_TAB_THEMES.users;

              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => onTabChange(tab.key)}
                  onMouseEnter={() => setHoveredKey(tab.key)}
                  onMouseLeave={() => setHoveredKey(null)}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.48rem',
                    padding: '0.58rem 1.12rem',
                    borderRadius: '10px',
                    fontWeight: 700,
                    fontSize: '0.86rem',
                    fontFamily: 'inherit',
                    color: isActive ? '#ffffff' : isHovered ? '#ffffff' : '#e2e8f0',
                    cursor: 'pointer',
                    width: 'auto',
                    whiteSpace: 'nowrap',
                    transition: 'all 0.2s ease',
                    background: isActive
                      ? theme.activeGrad
                      : isHovered
                        ? theme.bgHover
                        : 'rgba(255, 255, 255, 0.02)',
                    border: isActive
                      ? '1px solid rgba(255, 255, 255, 0.35)'
                      : `1px solid ${isHovered ? theme.borderHover : theme.borderIdle}`,
                    boxShadow: isActive
                      ? `0 4px 14px ${theme.activeGlow}`
                      : isHovered
                        ? `0 0 12px ${theme.borderIdle}`
                        : 'none'
                  }}
                >
                  {IconComp && <IconComp size={17} style={{ color: isActive ? '#fff' : theme.iconColor }} />}
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {children}
        </div>
      </div>
    </div>
  );
}
