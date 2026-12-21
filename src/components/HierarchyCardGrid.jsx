import React from 'react';
import {
  User,
  Building2,
  LayoutGrid,
  Edit2,
  ArrowLeftRight,
  Power,
  CheckCircle2,
  AlertOctagon
} from 'lucide-react';

const ROLE_STYLES = {
  purple: {
    bg: 'linear-gradient(135deg, rgba(139, 92, 246, 0.25), rgba(99, 102, 241, 0.35))',
    color: '#ddd6fe',
    border: 'rgba(139, 92, 246, 0.5)',
    accent: '#8b5cf6'
  },
  cyan: {
    bg: 'linear-gradient(135deg, rgba(6, 182, 212, 0.2), rgba(59, 130, 246, 0.25))',
    color: '#a5f3fc',
    border: 'rgba(6, 182, 212, 0.45)',
    accent: '#06b6d4'
  },
  emerald: {
    bg: 'linear-gradient(135deg, rgba(16, 185, 129, 0.2), rgba(5, 150, 105, 0.25))',
    color: '#6ee7b7',
    border: 'rgba(16, 185, 129, 0.45)',
    accent: '#10b981'
  },
  rose: {
    bg: 'linear-gradient(135deg, rgba(244, 63, 94, 0.22), rgba(225, 29, 72, 0.28))',
    color: '#fda4af',
    border: 'rgba(244, 63, 94, 0.45)',
    accent: '#f43f5e'
  }
};

export function HierarchyCardGrid({
  cards = [],
  loading = false,
  emptyMessage = 'No accounts found.',
  onEdit,
  onManage,
  onSwitchParent = null,
  onToggleSuspend = null
}) {
  if (loading) {
    return (
      <div className="glass-card" style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-muted)' }}>
        Loading cards...
      </div>
    );
  }

  if (!cards || cards.length === 0) {
    return (
      <div className="glass-card" style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-muted)' }}>
        {emptyMessage}
      </div>
    );
  }

  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 420px), 1fr))',
        gap: '1.35rem'
      }}
    >
      {cards.map((card) => {
        const { account, roleBadge, roleTone = 'purple', subtext, stats = [], rateSummary, primaryBtnLabel = 'Manage Users' } = card;
        const tone = ROLE_STYLES[roleTone] || ROLE_STYLES.purple;
        const isSuspended = String(account?.status || '').toLowerCase() === 'suspended';

        return (
          <div
            key={account.id}
            className="glass-card"
            style={{
              padding: '1.4rem',
              borderRadius: '20px',
              border: '1px solid rgba(255, 255, 255, 0.09)',
              borderBottom: `3px solid ${tone.accent}`,
              background: 'linear-gradient(160deg, rgba(17, 24, 39, 0.92) 0%, rgba(11, 15, 28, 0.96) 100%)',
              display: 'flex',
              flexDirection: 'column',
              gap: '1.05rem',
              opacity: isSuspended ? 0.78 : 1,
              boxShadow: '0 14px 35px rgba(0, 0, 0, 0.35)'
            }}
          >
            {/* Card Header: Icon/Avatar + Name + Role Pill */}
            <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '0.75rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem', minWidth: 0, flex: 1 }}>
                <div
                  style={{
                    width: '48px',
                    height: '48px',
                    borderRadius: '14px',
                    background: 'rgba(99, 102, 241, 0.14)',
                    border: `1px solid ${tone.border}`,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    overflow: 'hidden',
                    flexShrink: 0,
                    color: tone.color
                  }}
                >
                  {account.profile_pic ? (
                    <img
                      src={account.profile_pic}
                      alt={account.full_name}
                      style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                    />
                  ) : (
                    <Building2 size={22} />
                  )}
                </div>

                <div style={{ minWidth: 0, flex: 1 }}>
                  <div
                    style={{
                      fontWeight: 800,
                      fontSize: '1.05rem',
                      color: '#f8fafc',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis'
                    }}
                  >
                    {account.full_name}
                  </div>
                  <div
                    style={{
                      fontSize: '0.76rem',
                      color: 'var(--text-muted)',
                      fontFamily: 'var(--font-mono)',
                      marginTop: '3px',
                      whiteSpace: 'normal',
                      wordBreak: 'break-word'
                    }}
                  >
                    {subtext}
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '4px', flexShrink: 0 }}>
                <span
                  style={{
                    padding: '3px 9px',
                    borderRadius: '9999px',
                    fontSize: '0.64rem',
                    fontWeight: 900,
                    letterSpacing: '0.05em',
                    background: tone.bg,
                    color: tone.color,
                    border: `1px solid ${tone.border}`,
                    boxShadow: `0 2px 10px ${tone.accent}33`
                  }}
                >
                  {roleBadge}
                </span>
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '3px',
                    fontSize: '0.64rem',
                    fontWeight: 800,
                    color: isSuspended ? 'var(--accent-rose)' : 'var(--accent-emerald)'
                  }}
                >
                  {isSuspended ? <AlertOctagon size={10} /> : <CheckCircle2 size={10} />}
                  {isSuspended ? 'SUSPENDED' : 'ACTIVE'}
                </span>
              </div>
            </div>

            {/* Middle 3 Mini Stat Boxes (Matches PAYZESTLLP Card Style) */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                gap: '0.55rem'
              }}
            >
              {stats.map((st, i) => {
                const StatIcon = st.icon;
                return (
                  <div
                    key={i}
                    style={{
                      background: 'rgba(255, 255, 255, 0.035)',
                      border: '1px solid rgba(255, 255, 255, 0.06)',
                      borderRadius: '12px',
                      padding: '0.65rem 0.5rem',
                      textAlign: 'center',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      gap: '4px'
                    }}
                  >
                    <span
                      style={{
                        fontSize: '0.61rem',
                        fontWeight: 800,
                        letterSpacing: '0.04em',
                        color: 'var(--text-muted)',
                        textTransform: 'uppercase',
                        whiteSpace: 'nowrap'
                      }}
                    >
                      {st.label}
                    </span>
                    <div
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '4px',
                        fontSize: '0.92rem',
                        fontWeight: 900,
                        color: st.color || '#f8fafc',
                        fontFamily: 'var(--font-mono)'
                      }}
                    >
                      {StatIcon && <StatIcon size={13} style={{ flexShrink: 0 }} />}
                      <span>{st.value}</span>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Compact Rates / Hierarchy Strip */}
            {rateSummary && (
              <div
                style={{
                  fontSize: '0.72rem',
                  color: 'var(--text-muted)',
                  background: 'rgba(15, 23, 42, 0.55)',
                  border: '1px dashed rgba(255, 255, 255, 0.08)',
                  borderRadius: '10px',
                  padding: '0.45rem 0.7rem',
                  display: 'flex',
                  flexWrap: 'wrap',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '0.4rem'
                }}
              >
                {rateSummary}
              </div>
            )}

            {/* Footer Action Buttons (Profile/Edit + Manage Network/Users) */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', marginTop: 'auto' }}>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => onEdit && onEdit(account)}
                style={{
                  flex: 1,
                  justifyContent: 'center',
                  padding: '0.6rem 0.75rem',
                  borderRadius: '12px',
                  fontSize: '0.8rem',
                  fontWeight: 700,
                  background: 'rgba(255, 255, 255, 0.05)',
                  border: '1px solid rgba(255, 255, 255, 0.12)'
                }}
              >
                <User size={14} />
                <span>Profile</span>
              </button>

              <button
                type="button"
                className="btn-primary"
                onClick={() => onManage && onManage(account)}
                style={{
                  flex: 1.45,
                  justifyContent: 'center',
                  padding: '0.6rem 0.85rem',
                  borderRadius: '12px',
                  fontSize: '0.8rem',
                  fontWeight: 800,
                  background: 'linear-gradient(135deg, #6366f1 0%, #4f46e5 100%)',
                  boxShadow: '0 6px 18px rgba(79, 70, 229, 0.38)'
                }}
              >
                <LayoutGrid size={14} />
                <span>{primaryBtnLabel}</span>
              </button>

              {onSwitchParent && (account.role === 'user' || account.role === 'distributor') && (
                <button
                  type="button"
                  className="btn-icon-sm"
                  onClick={() => onSwitchParent(account)}
                  title="Switch Parent DS/MD"
                  style={{
                    background: 'rgba(139, 92, 246, 0.15)',
                    border: '1px solid rgba(139, 92, 246, 0.35)',
                    color: 'var(--accent-purple)',
                    padding: '0.58rem',
                    borderRadius: '10px',
                    cursor: 'pointer'
                  }}
                >
                  <ArrowLeftRight size={14} />
                </button>
              )}

              {onToggleSuspend && account.role !== 'admin' && (
                <button
                  type="button"
                  className="btn-icon-sm"
                  onClick={() => onToggleSuspend(account)}
                  title={isSuspended ? 'Activate Account' : 'Suspend Account'}
                  style={{
                    background: isSuspended ? 'rgba(16, 185, 129, 0.15)' : 'rgba(245, 158, 11, 0.15)',
                    border: isSuspended ? '1px solid rgba(16, 185, 129, 0.35)' : '1px solid rgba(245, 158, 11, 0.35)',
                    color: isSuspended ? 'var(--accent-emerald)' : 'var(--accent-amber)',
                    padding: '0.58rem',
                    borderRadius: '10px',
                    cursor: 'pointer'
                  }}
                >
                  <Power size={14} />
                </button>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
