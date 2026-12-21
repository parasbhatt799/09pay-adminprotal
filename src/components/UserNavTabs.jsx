import React, { useState, useEffect } from 'react';
import {
  LayoutDashboard,
  QrCode,
  Building2,
  CreditCard,
  Send,
  History,
  Receipt,
  ShieldCheck,
  FileSpreadsheet
} from 'lucide-react';
import {
  getStoredServiceVisibility,
  fetchAllServiceVisibility,
  supabase
} from '../lib/supabase';

/**
 * Shared Bharat BillPay (BBPS) vector emblem used across user navigation & bill payment views.
 */
export function BharatBIcon({ size = 17, color = 'currentColor', style = {} }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="34 43 72 136"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      style={{ display: 'inline-block', verticalAlign: 'middle', flexShrink: 0, marginRight: '-5px', ...style }}
    >
      <path
        fill={color}
        d="M106.02,78.26c0,1.52-0.05,3.01-0.14,4.44c-0.09,1.43-0.4,3.31-0.91,5.65c-0.52,2.33-1.2,4.48-2.04,6.44c-0.84,1.95-2.09,4.01-3.73,6.15c-1.64,2.15-3.59,3.94-5.85,5.37c-2.25,1.43-5.12,2.62-8.59,3.58c-3.48,0.95-7.37,1.43-11.69,1.43H38.77c-2.53,0-4.59-2.09-4.59-4.66V93.53h0.02c5.3,0,11.97,0,18.96-0.01h20.84c2.67,0,4.68-1.34,5.68-3.76c0.99-2.38,0.52-4.73-1.33-6.62C71.8,76.46,65.18,69.76,59.01,63.5c-1.42-1.44-3.19-2.03-5.12-1.71c-2.35,0.4-3.98,1.79-4.73,4.03c-0.77,2.33-0.26,4.49,1.47,6.26c2.53,2.58,5.08,5.16,7.74,7.84l1.45,1.48H34.18l-0.01-32.84c0.01-2.57,2.06-4.65,4.58-4.65h34.3c9.3,0,17.12,3.08,23.45,9.23C102.85,59.3,106.02,67.67,106.02,78.26z"
      />
      <path
        fill={color}
        d="M106.02,148.03c0,1.52-0.05,3.01-0.14,4.44c-0.09,1.43-0.4,3.31-0.91,5.65c-0.52,2.33-1.2,4.48-2.04,6.44c-0.84,1.95-2.09,4.01-3.73,6.15c-1.64,2.15-3.59,3.94-5.85,5.37c-2.25,1.43-5.12,2.62-8.59,3.58c-3.48,0.95-7.37,1.43-11.69,1.43H38.77c-2.53,0-4.59-2.09-4.59-4.66v-6.66l-0.01-51.43c0.01-2.57,2.06-4.65,4.58-4.65h34.3c9.3,0,17.12,3.08,23.45,9.23c2.72,2.65,4.87,5.7,6.42,9.16c-4.83,0-10.81,0-17.13,0.01H62.99c-2.67,0-4.68,1.33-5.69,3.76c-0.98,2.38-0.51,4.74,1.33,6.62c6.5,6.63,13.13,13.36,19.33,19.64c1.17,1.19,2.57,1.8,4.1,1.8c0.34,0,0.67-0.03,1.02-0.09c2.35-0.4,3.98,1.79,4.73-4.04c0.77-2.32,0.26-4.48-1.47-6.25c-2.53-2.59-5.08-5.16-7.75-7.85l-1.44-1.47h28.72C105.97,145.44,106.02,146.72,106.02,148.03z"
      />
    </svg>
  );
}

const HISTORY_TABS = new Set([
  'history-qr',
  'history-bill',
  'history-offline',
  'history-payout',
  'history-verify',
  'history-cc',
  'payment-history',
  'bill-history'
]);

const NAV_TAB_CONFIG = [
  {
    id: 'dashboard',
    label: 'Dashboard & Wallet',
    accent: '#6366f1',
    borderIdle: 'rgba(99, 102, 241, 0.32)',
    borderHover: 'rgba(129, 140, 248, 0.72)',
    bgHover: 'rgba(99, 102, 241, 0.12)',
    activeGrad: 'linear-gradient(135deg, #6366f1 0%, #4f46e5 100%)',
    activeGlow: 'rgba(99, 102, 241, 0.42)',
    renderIcon: (isActive) => <LayoutDashboard size={17} style={{ color: isActive ? '#fff' : '#818cf8' }} />
  },
  {
    id: 'qr-payment',
    label: 'Pay via Active QR',
    accent: '#10b981',
    borderIdle: 'rgba(16, 185, 129, 0.32)',
    borderHover: 'rgba(52, 211, 153, 0.72)',
    bgHover: 'rgba(16, 185, 129, 0.12)',
    activeGrad: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
    activeGlow: 'rgba(16, 185, 129, 0.40)',
    renderIcon: (isActive) => <QrCode size={17} style={{ color: isActive ? '#fff' : '#34d399' }} />
  },
  {
    id: 'bill-payment',
    label: 'Bill Payment',
    accent: '#6366f1',
    borderIdle: 'rgba(99, 102, 241, 0.32)',
    borderHover: 'rgba(96, 165, 250, 0.72)',
    bgHover: 'rgba(99, 102, 241, 0.12)',
    activeGrad: 'linear-gradient(135deg, #6366f1 0%, #2563eb 100%)',
    activeGlow: 'rgba(99, 102, 241, 0.40)',
    renderIcon: (isActive) => <BharatBIcon size={17} color={isActive ? '#fff' : '#60a5fa'} />
  },
  {
    id: 'offline-bill',
    label: 'Offline Bill Pay',
    accent: '#f59e0b',
    borderIdle: 'rgba(245, 158, 11, 0.34)',
    borderHover: 'rgba(251, 191, 36, 0.75)',
    bgHover: 'rgba(245, 158, 11, 0.12)',
    activeGrad: 'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)',
    activeGlow: 'rgba(245, 158, 11, 0.40)',
    renderIcon: (isActive) => <Building2 size={17} style={{ color: isActive ? '#fff' : '#fbbf24' }} />
  },
  {
    id: 'cc-bill',
    label: 'CC Bill Pay',
    accent: '#f43f5e',
    borderIdle: 'rgba(244, 63, 94, 0.34)',
    borderHover: 'rgba(251, 113, 133, 0.75)',
    bgHover: 'rgba(244, 63, 94, 0.12)',
    activeGrad: 'linear-gradient(135deg, #f43f5e 0%, #e11d48 100%)',
    activeGlow: 'rgba(244, 63, 94, 0.40)',
    renderIcon: (isActive) => <CreditCard size={17} style={{ color: isActive ? '#fff' : '#fb7185' }} />
  },
  {
    id: 'payout',
    label: 'Bank Payout',
    accent: '#38bdf8',
    borderIdle: 'rgba(56, 189, 248, 0.32)',
    borderHover: 'rgba(56, 189, 248, 0.75)',
    bgHover: 'rgba(56, 189, 248, 0.12)',
    activeGrad: 'linear-gradient(135deg, #0ea5e9 0%, #0284c7 100%)',
    activeGlow: 'rgba(56, 189, 248, 0.40)',
    renderIcon: (isActive) => <Send size={17} style={{ color: isActive ? '#fff' : '#38bdf8' }} />
  },
  {
    id: 'statement',
    label: 'Statement',
    accent: '#2dd4bf',
    borderIdle: 'rgba(45, 212, 191, 0.34)',
    borderHover: 'rgba(45, 212, 191, 0.75)',
    bgHover: 'rgba(45, 212, 191, 0.12)',
    activeGrad: 'linear-gradient(135deg, #14b8a6 0%, #0d9488 100%)',
    activeGlow: 'rgba(20, 184, 166, 0.40)',
    renderIcon: (isActive) => <FileSpreadsheet size={17} style={{ color: isActive ? '#fff' : '#2dd4bf' }} />
  },
  {
    id: 'history',
    label: 'History',
    accent: '#a855f7',
    borderIdle: 'rgba(168, 85, 247, 0.34)',
    borderHover: 'rgba(192, 132, 252, 0.75)',
    bgHover: 'rgba(168, 85, 247, 0.12)',
    activeGrad: 'linear-gradient(135deg, #a855f7 0%, #7e22ce 100%)',
    activeGlow: 'rgba(168, 85, 247, 0.40)',
    renderIcon: (isActive) => <History size={17} style={{ color: isActive ? '#fff' : '#c084fc' }} />
  }
];

/**
 * Shared User horizontal navigation tabs bar with per-service colored tab borders
 * and active highlights matching the dashboard summary cards (Option 2).
 */
export function UserNavTabs({ activeTab = 'dashboard', onNavigateTab, historyTarget = 'history-qr' }) {
  const [hoveredId, setHoveredId] = useState(null);
  const [serviceVisibility, setServiceVisibility] = useState(() => getStoredServiceVisibility());

  useEffect(() => {
    let active = true;
    const syncSettings = async () => {
      try {
        const flags = await fetchAllServiceVisibility();
        if (active && flags) {
          setServiceVisibility(flags);
        }
      } catch (e) {}
    };

    syncSettings();

    const onLocalUpdate = () => setServiceVisibility(getStoredServiceVisibility());
    const events = [
      '09pay-live-bill-settings-updated',
      '09pay-offline-bill-settings-updated',
      '09pay-cc-bill-settings-updated',
      '09pay-payout-settings-updated',
      'storage'
    ];
    events.forEach((ev) => window.addEventListener(ev, onLocalUpdate));

    let bc = null;
    try {
      bc = new BroadcastChannel('09pay-sync-channel');
      bc.onmessage = (ev) => {
        if (ev?.data?.type && events.includes(ev.data.type)) {
          syncSettings();
        }
      };
    } catch (e) {}

    let channel = null;
    if (supabase) {
      channel = supabase
        .channel(`user-nav-services-${Math.random().toString(36).slice(2, 8)}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'live_bill_settings' }, syncSettings)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'offline_bill_settings' }, syncSettings)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'cc_bill_settings' }, syncSettings)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'payout_settings' }, syncSettings)
        .subscribe();
    }

    return () => {
      active = false;
      events.forEach((ev) => window.removeEventListener(ev, onLocalUpdate));
      if (bc) bc.close();
      if (channel && supabase) supabase.removeChannel(channel);
    };
  }, []);

  const visibleTabs = NAV_TAB_CONFIG.filter((t) => {
    if (t.id === 'bill-payment') return serviceVisibility.liveBill;
    if (t.id === 'offline-bill') return serviceVisibility.offlineBill;
    if (t.id === 'cc-bill') return serviceVisibility.ccBill;
    if (t.id === 'payout') return serviceVisibility.payout;
    return true;
  });

  return (
    <div
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '0.45rem',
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
      {visibleTabs.map((tab) => {
        const isActive = tab.id === 'history' ? HISTORY_TABS.has(activeTab) : activeTab === tab.id;
        const isHovered = hoveredId === tab.id;
        const targetTab = tab.id === 'history' ? historyTarget : tab.id;

        return (
          <button
            key={tab.id}
            type="button"
            onClick={() => onNavigateTab && onNavigateTab(targetTab)}
            onMouseEnter={() => setHoveredId(tab.id)}
            onMouseLeave={() => setHoveredId(null)}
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
                ? tab.activeGrad
                : isHovered
                  ? tab.bgHover
                  : 'rgba(255, 255, 255, 0.02)',
              border: isActive
                ? '1px solid rgba(255, 255, 255, 0.35)'
                : `1px solid ${isHovered ? tab.borderHover : tab.borderIdle}`,
              boxShadow: isActive
                ? `0 4px 14px ${tab.activeGlow}`
                : isHovered
                  ? `0 0 12px ${tab.borderIdle}`
                  : 'none'
            }}
          >
            {tab.renderIcon(isActive)}
            <span>{tab.label}</span>
          </button>
        );
      })}
    </div>
  );
}

const HISTORY_SUBTAB_CONFIG = [
  {
    id: 'history-qr',
    matches: ['history-qr', 'payment-history'],
    label: 'QR Payment History',
    iconColor: '#818cf8',
    activeGrad: 'linear-gradient(135deg, var(--primary) 0%, #4f46e5 100%)',
    Icon: QrCode
  },
  {
    id: 'history-bill',
    matches: ['history-bill', 'bill-history'],
    label: 'Bill Pay History',
    iconColor: '#34d399',
    activeGrad: 'linear-gradient(135deg, var(--accent-emerald) 0%, #059669 100%)',
    Icon: Receipt
  },
  {
    id: 'history-offline',
    matches: ['history-offline'],
    label: 'Offline Bill History',
    iconColor: '#fbbf24',
    activeGrad: 'linear-gradient(135deg, #d97706 0%, #f59e0b 100%)',
    Icon: Building2
  },
  {
    id: 'history-cc',
    matches: ['history-cc'],
    label: 'CC Bill History',
    iconColor: '#fb7185',
    activeGrad: 'linear-gradient(135deg, #e11d48 0%, #f43f5e 100%)',
    Icon: CreditCard
  },
  {
    id: 'history-payout',
    matches: ['history-payout'],
    label: 'Bank Payout History',
    iconColor: '#38bdf8',
    activeGrad: 'linear-gradient(135deg, #0284c7 0%, #38bdf8 100%)',
    Icon: Send
  },
  {
    id: 'history-verify',
    matches: ['history-verify'],
    label: 'Bank Verify History',
    iconColor: '#c084fc',
    activeGrad: 'linear-gradient(135deg, #7c3aed 0%, #a855f7 100%)',
    Icon: ShieldCheck
  }
];

/**
 * Fixed-order History Sub-Tabs Navigation Bar shared across all 6 user history pages
 * so tab positions never shift when switching tabs.
 */
export function UserHistorySubTabs({ activeTab = 'history-qr', onNavigateTab }) {
  return (
    <div
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '0.5rem',
        background: 'rgba(15, 23, 42, 0.7)',
        backdropFilter: 'blur(12px)',
        padding: '5px 8px',
        borderRadius: '12px',
        border: '1px solid var(--border-color)',
        maxWidth: 'fit-content',
        flexWrap: 'wrap',
        marginTop: '-0.5rem'
      }}
    >
      {HISTORY_SUBTAB_CONFIG.map((tab) => {
        const isActive = tab.matches.includes(activeTab);
        const IconComp = tab.Icon;
        return (
          <button
            key={tab.id}
            type="button"
            onClick={() => onNavigateTab && onNavigateTab(tab.id)}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.45rem',
              padding: '0.45rem 1rem',
              borderRadius: '8px',
              fontSize: '0.825rem',
              fontWeight: 700,
              border: 'none',
              cursor: 'pointer',
              transition: 'all 0.2s ease',
              background: isActive ? tab.activeGrad : 'transparent',
              color: isActive ? '#ffffff' : 'var(--text-muted)'
            }}
          >
            <IconComp size={15} style={{ color: isActive ? '#ffffff' : tab.iconColor }} />
            <span>{tab.label}</span>
          </button>
        );
      })}
    </div>
  );
}
