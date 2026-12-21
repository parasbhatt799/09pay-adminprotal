import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  FileSpreadsheet,
  Search,
  RefreshCw,
  ArrowUpRight,
  ArrowDownLeft,
  RotateCcw,
  Wallet,
  CheckCircle2,
  XCircle,
  Clock,
  Copy,
  Check,
  Download,
  Filter,
  Link2,
  X
} from 'lucide-react';
import {
  fetchWalletStatementPaginated,
  getWalletStatementSummary,
  supabase
} from '../lib/supabase';
import { UserNavTabs } from './UserNavTabs';
import { PaginationBar } from './PaginationBar';
import { DateRangeSelect, CustomDateRangeBar } from './DateRangeFilterDropdown';
import { getCache, setCache, makeCacheKey } from '../lib/queryCache';

const DEFAULT_WALLET_SUMMARY = {
  total_count: 0,
  credit_count: 0,
  credit_amount: 0,
  debit_count: 0,
  debit_amount: 0,
  refund_count: 0,
  refund_amount: 0,
  failed_count: 0,
  success_count: 0
};

const SERVICE_OPTIONS = [
  { value: 'ALL', label: 'All Services' },
  { value: 'QR_INSTANT', label: 'QR Instant Load' },
  { value: 'QR_T1_HOLD', label: 'QR T+1 Hold' },
  { value: 'QR_T1_SETTLE', label: 'QR T+1 Settled' },
  { value: 'COMMISSION', label: 'QR Commission' },
  { value: 'LIVE_BILL', label: 'Live Bill Pay (BBPS)' },
  { value: 'OFFLINE_BILL', label: 'Offline Bill Pay' },
  { value: 'CC_BILL', label: 'CC Bill Pay' },
  { value: 'BANK_PAYOUT', label: 'Bank Payout' },
  { value: 'PENNY_DROP', label: 'Bank Verify Fee' }
];

const ENTRY_TYPE_OPTIONS = [
  { value: 'ALL', label: 'All Entry Types' },
  { value: 'CREDIT', label: 'Credit (+)' },
  { value: 'DEBIT', label: 'Debit (-)' },
  { value: 'REFUND', label: 'Refund (+)' }
];

const STATUS_OPTIONS = [
  { value: 'ALL', label: 'All Status' },
  { value: 'SUCCESS', label: 'Success' },
  { value: 'FAILED', label: 'Failed' },
  { value: 'REFUNDED', label: 'Refunded' },
  { value: 'PENDING', label: 'Pending' },
  { value: 'HOLDING', label: 'T+1 Holding' },
  { value: 'SETTLED', label: 'T+1 Settled' }
];

const SERVICE_META = {
  QR_INSTANT: { label: 'QR Instant', color: '#10b981', bg: 'rgba(16, 185, 129, 0.14)' },
  QR_T1_HOLD: { label: 'QR T+1 Hold', color: '#f59e0b', bg: 'rgba(245, 158, 11, 0.14)' },
  QR_T1_SETTLE: { label: 'QR T+1 Settled', color: '#34d399', bg: 'rgba(52, 211, 153, 0.14)' },
  COMMISSION: { label: 'Commission', color: '#c084fc', bg: 'rgba(168, 85, 247, 0.15)' },
  LIVE_BILL: { label: 'Bill Pay', color: '#818cf8', bg: 'rgba(99, 102, 241, 0.15)' },
  OFFLINE_BILL: { label: 'Offline Bill', color: '#fbbf24', bg: 'rgba(245, 158, 11, 0.14)' },
  CC_BILL: { label: 'CC Bill Pay', color: '#fb7185', bg: 'rgba(244, 63, 94, 0.14)' },
  BANK_PAYOUT: { label: 'Bank Payout', color: '#38bdf8', bg: 'rgba(56, 189, 248, 0.14)' },
  PENNY_DROP: { label: 'Bank Verify', color: '#a78bfa', bg: 'rgba(139, 92, 246, 0.15)' },
  ADMIN_ADJUST: { label: 'Wallet Adjust', color: '#94a3b8', bg: 'rgba(148, 163, 184, 0.14)' }
};

const STATUS_BADGE_MAP = {
  SUCCESS: { label: 'SUCCESS', cls: 'emerald', Icon: CheckCircle2 },
  SETTLED: { label: 'SETTLED', cls: 'emerald', Icon: CheckCircle2 },
  REFUNDED: { label: 'REFUNDED', cls: 'cyan', Icon: RotateCcw },
  FAILED: { label: 'FAILED', cls: 'rose', Icon: XCircle },
  REJECTED: { label: 'REJECTED', cls: 'rose', Icon: XCircle },
  PENDING: { label: 'PENDING', cls: 'amber', Icon: Clock },
  HOLDING: { label: 'HOLDING', cls: 'amber', Icon: Clock }
};

const formatRs = (val) =>
  `₹${Number(val || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const formatDateTime = (ts) => {
  if (!ts) return '-';
  try {
    return new Date(ts).toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true
    });
  } catch (e) {
    return String(ts);
  }
};

/**
 * Unified Wallet Statement / Passbook Ledger view for Admin, Users, Master Distributors & Distributors.
 * Displays Success, Failed, Pending, T+1 Hold/Settle, Commission & Linked Refund entries on same ID search.
 */
export function WalletStatement({
  currentUser = null,
  isAdmin = false,
  embedded = false,
  activeTab = 'statement',
  onNavigateTab
}) {
  const targetUserId = isAdmin ? null : currentUser?.id;

  const initialCache = getCache(
    makeCacheKey('wallet_statement', {
      isAdmin: Boolean(isAdmin),
      userId: targetUserId ?? null,
      serviceType: 'ALL',
      entryType: 'ALL',
      status: 'ALL',
      search: '',
      dateFilter: 'ALL_TIME',
      customStart: '',
      customEnd: '',
      page: 1
    })
  );

  const [rows, setRows] = useState(() => initialCache?.rows || []);
  const [totalCount, setTotalCount] = useState(() => Number(initialCache?.totalCount || 0));
  const [summary, setSummary] = useState(() => initialCache?.summary || DEFAULT_WALLET_SUMMARY);
  const [loading, setLoading] = useState(() => !initialCache);

  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [serviceFilter, setServiceFilter] = useState('ALL');
  const [entryFilter, setEntryFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [dateFilter, setDateFilter] = useState('ALL_TIME');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 25;

  const [copiedId, setCopiedId] = useState('');

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(searchQuery.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [searchQuery]);

  const loadStatement = useCallback(async (showSpinner = true) => {
    if (!isAdmin && !targetUserId) return;
    const key = makeCacheKey('wallet_statement', {
      isAdmin: Boolean(isAdmin),
      userId: targetUserId ?? null,
      serviceType: serviceFilter,
      entryType: entryFilter,
      status: statusFilter,
      search: debouncedSearch,
      dateFilter,
      customStart,
      customEnd,
      page
    });
    const cached = getCache(key);
    if (cached) {
      setRows(cached.rows || []);
      setTotalCount(Number(cached.totalCount || 0));
      if (cached.summary) setSummary(cached.summary);
      setLoading(false);
    } else if (showSpinner) {
      setLoading(true);
    }
    try {
      const params = {
        userId: targetUserId,
        serviceType: serviceFilter,
        entryType: entryFilter,
        status: statusFilter,
        search: debouncedSearch,
        dateFilter,
        customStart,
        customEnd
      };

      const [pageRes, sumRes] = await Promise.all([
        fetchWalletStatementPaginated({ ...params, page, pageSize }),
        getWalletStatementSummary(params)
      ]);

      const nextRows = pageRes?.rows || [];
      const nextTotal = Number(pageRes?.totalCount || 0);
      setRows(nextRows);
      setTotalCount(nextTotal);
      if (sumRes) setSummary(sumRes);
      setCache(key, { rows: nextRows, totalCount: nextTotal, summary: sumRes || null });
    } catch (e) {
      console.error('WalletStatement load error:', e);
    } finally {
      setLoading(false);
    }
  }, [isAdmin, targetUserId, serviceFilter, entryFilter, statusFilter, debouncedSearch, dateFilter, customStart, customEnd, page]);

  useEffect(() => {
    loadStatement(true);
  }, [loadStatement]);

  useEffect(() => {
    const onRefresh = () => loadStatement(false);
    window.addEventListener('09pay-wallet-statement-updated', onRefresh);
    window.addEventListener('09pay-user-updated', onRefresh);
    window.addEventListener('09pay-payouts-updated', onRefresh);
    window.addEventListener('09pay-cc-bills-updated', onRefresh);
    window.addEventListener('09pay-bill-payments-updated', onRefresh);
    window.addEventListener('09pay-offline-requests-updated', onRefresh);
    window.addEventListener('09pay-qr-requests-updated', onRefresh);

    let channel = null;
    if (supabase) {
      channel = supabase
        .channel(`wallet-statement-rt-${isAdmin ? 'admin' : (targetUserId || 'anon')}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'wallet_statement' }, onRefresh)
        .subscribe();
    }

    return () => {
      window.removeEventListener('09pay-wallet-statement-updated', onRefresh);
      window.removeEventListener('09pay-user-updated', onRefresh);
      window.removeEventListener('09pay-payouts-updated', onRefresh);
      window.removeEventListener('09pay-cc-bills-updated', onRefresh);
      window.removeEventListener('09pay-bill-payments-updated', onRefresh);
      window.removeEventListener('09pay-offline-requests-updated', onRefresh);
      window.removeEventListener('09pay-qr-requests-updated', onRefresh);
      if (channel && supabase) supabase.removeChannel(channel);
    };
  }, [isAdmin, targetUserId, loadStatement]);

  // Detect matched Fail + Refund trail on the same txn_ref_id for instant clarity
  const refCounts = useMemo(() => {
    const map = new Map();
    rows.forEach((r) => {
      const ref = String(r.txn_ref_id || '').trim();
      if (!ref) return;
      if (!map.has(ref)) map.set(ref, []);
      map.get(ref).push(r);
    });
    return map;
  }, [rows]);

  const activeIdTrail = useMemo(() => {
    if (!debouncedSearch) return null;
    for (const [ref, items] of refCounts.entries()) {
      if (items.length >= 2 && ref.toLowerCase().includes(debouncedSearch.toLowerCase())) {
        const debitSum = items
          .filter((i) => String(i.entry_type).toUpperCase() === 'DEBIT')
          .reduce((s, i) => s + Number(i.amount || 0), 0);
        const refundSum = items
          .filter((i) => String(i.entry_type).toUpperCase() === 'REFUND')
          .reduce((s, i) => s + Number(i.amount || 0), 0);
        const creditSum = items
          .filter((i) => String(i.entry_type).toUpperCase() === 'CREDIT')
          .reduce((s, i) => s + Number(i.amount || 0), 0);
        return { ref, count: items.length, debitSum, refundSum, creditSum };
      }
    }
    return null;
  }, [debouncedSearch, refCounts]);

  const handleCopyId = (text, e) => {
    e?.stopPropagation();
    if (!text) return;
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedId(text);
    setTimeout(() => setCopiedId((cur) => (cur === text ? '' : cur)), 1500);
  };

  const handleInspectRefId = (refId) => {
    if (!refId) return;
    if (searchQuery.trim() === refId) {
      setSearchQuery('');
    } else {
      setServiceFilter('ALL');
      setEntryFilter('ALL');
      setStatusFilter('ALL');
      setSearchQuery(refId);
    }
  };

  const handleExportCsv = () => {
    if (!rows || rows.length === 0) return;
    const headers = [
      'Date & Time',
      ...(isAdmin ? ['User Name', 'Mobile'] : []),
      'Txn / Ref ID',
      'UTR / Auth Ref',
      'Service',
      'Entry Type',
      'Status',
      'Base Amount',
      'Charge',
      'Net Impact',
      'Opening Balance',
      'Closing Balance',
      'Remark'
    ];
    const escapeCsv = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const csvRows = [headers.map(escapeCsv).join(',')];
    rows.forEach((r) => {
      const cols = [
        formatDateTime(r.created_at),
        ...(isAdmin ? [r.user_name || '', r.user_mobile || ''] : []),
        r.txn_ref_id || '',
        r.utr_number || '',
        SERVICE_META[r.service_type]?.label || r.service_type || '',
        r.entry_type || '',
        r.txn_status || '',
        Number(r.base_amount || 0).toFixed(2),
        Number(r.charge_amount || 0).toFixed(2),
        Number(r.amount || 0).toFixed(2),
        Number(r.opening_balance || 0).toFixed(2),
        Number(r.closing_balance || 0).toFixed(2),
        r.remark || ''
      ];
      csvRows.push(cols.map(escapeCsv).join(','));
    });
    const blob = new Blob([csvRows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `09pay-wallet-statement-p${page}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const clearAllFilters = () => {
    setSearchQuery('');
    setDebouncedSearch('');
    setServiceFilter('ALL');
    setEntryFilter('ALL');
    setStatusFilter('ALL');
    setDateFilter('ALL_TIME');
    setCustomStart('');
    setCustomEnd('');
    setPage(1);
  };

  const hasActiveFilter = Boolean(
    searchQuery || serviceFilter !== 'ALL' || entryFilter !== 'ALL' || statusFilter !== 'ALL' || dateFilter !== 'ALL_TIME'
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      {!isAdmin && !embedded && (
        <UserNavTabs
          activeTab={activeTab}
          onNavigateTab={onNavigateTab}
        />
      )}

      {/* Header */}
      {!embedded && (
        <div className="page-header" style={{ marginBottom: 0, flexWrap: 'wrap', gap: '1rem' }}>
          <div>
            <h1 className="page-title" style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
              <FileSpreadsheet size={25} style={{ color: '#2dd4bf' }} />
              {isAdmin ? 'Master Wallet Statement (Passbook)' : 'Wallet Statement (Passbook)'}
            </h1>
            <p className="page-subtitle">
              Track every Credit, Debit, Failed &amp; Refund ledger entry with exact Opening / Closing wallet balance
            </p>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn-secondary"
              onClick={handleExportCsv}
              disabled={rows.length === 0}
              style={{ width: 'auto' }}
            >
              <Download size={15} />
              Export CSV
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => loadStatement(true)}
              disabled={loading}
              style={{ width: 'auto' }}
            >
              <RefreshCw size={15} className={loading ? 'spin' : ''} />
              Refresh
            </button>
          </div>
        </div>
      )}

      {/* Summary Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '1.1rem' }}>
        <div className="glass-card stat-card" style={{ borderLeft: '4px solid var(--accent-emerald)' }}>
          <div className="stat-header">
            <span className="stat-label">Total Credited</span>
            <div className="stat-icon emerald"><ArrowDownLeft size={19} /></div>
          </div>
          <div className="stat-value" style={{ color: 'var(--accent-emerald)' }}>
            +{formatRs(summary.credit_amount)}
          </div>
          <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
            {Number(summary.credit_count || 0)} credit entries
          </div>
        </div>

        <div className="glass-card stat-card" style={{ borderLeft: '4px solid var(--accent-rose)' }}>
          <div className="stat-header">
            <span className="stat-label">Total Debited</span>
            <div className="stat-icon rose"><ArrowUpRight size={19} /></div>
          </div>
          <div className="stat-value" style={{ color: 'var(--accent-rose)' }}>
            -{formatRs(summary.debit_amount)}
          </div>
          <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
            {Number(summary.debit_count || 0)} debit entries ({Number(summary.failed_count || 0)} failed)
          </div>
        </div>

        <div className="glass-card stat-card" style={{ borderLeft: '4px solid #38bdf8' }}>
          <div className="stat-header">
            <span className="stat-label">Total Refunded</span>
            <div className="stat-icon cyan"><RotateCcw size={19} /></div>
          </div>
          <div className="stat-value" style={{ color: '#38bdf8' }}>
            +{formatRs(summary.refund_amount)}
          </div>
          <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
            {Number(summary.refund_count || 0)} auto/manual refunds
          </div>
        </div>

        <div className="glass-card stat-card" style={{ borderLeft: '4px solid var(--primary)' }}>
          <div className="stat-header">
            <span className="stat-label">
              {isAdmin ? 'Ledger Entries' : 'Available Wallet'}
            </span>
            <div className="stat-icon purple"><Wallet size={19} /></div>
          </div>
          <div className="stat-value" style={{ color: '#a5b4fc' }}>
            {isAdmin ? Number(summary.total_count || totalCount || 0) : formatRs(currentUser?.wallet_balance)}
          </div>
          <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
            {isAdmin ? `${Number(summary.success_count || 0)} successful txns` : `${Number(summary.total_count || totalCount || 0)} statement rows`}
          </div>
        </div>
      </div>

      {/* Main Statement Table Card */}
      <div className="glass-card table-card">
        <div className="table-controls" style={{ flexWrap: 'wrap', gap: '0.75rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Filter size={17} style={{ color: '#2dd4bf' }} />
              Passbook Entries ({totalCount})
            </h3>
            {embedded && (
              <button
                type="button"
                className="btn-secondary"
                onClick={handleExportCsv}
                disabled={rows.length === 0}
                style={{ width: 'auto', padding: '0.32rem 0.65rem', fontSize: '0.76rem' }}
              >
                <Download size={13} /> CSV
              </button>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', flexWrap: 'wrap' }}>
            <div className="search-box" style={{ width: '255px', maxWidth: '100%', flexShrink: 0 }}>
              <div className="input-wrapper">
                <Search className="input-icon" size={15} />
                <input
                  type="text"
                  className="form-input"
                  placeholder="Search ID, UTR, Name, Mobile..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  style={{ height: '38px', fontSize: '0.82rem' }}
                />
              </div>
            </div>

            <select
              className="form-input no-icon"
              value={serviceFilter}
              onChange={(e) => { setServiceFilter(e.target.value); setPage(1); }}
              style={{ width: 'auto', padding: '0.45rem 0.7rem', fontSize: '0.8rem', fontWeight: 700, height: 'auto', cursor: 'pointer' }}
            >
              {SERVICE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </select>

            <select
              className="form-input no-icon"
              value={entryFilter}
              onChange={(e) => { setEntryFilter(e.target.value); setPage(1); }}
              style={{ width: 'auto', padding: '0.45rem 0.7rem', fontSize: '0.8rem', fontWeight: 700, height: 'auto', cursor: 'pointer' }}
            >
              {ENTRY_TYPE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </select>

            <select
              className="form-input no-icon"
              value={statusFilter}
              onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
              style={{ width: 'auto', padding: '0.45rem 0.7rem', fontSize: '0.8rem', fontWeight: 700, height: 'auto', cursor: 'pointer' }}
            >
              {STATUS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </select>

            <DateRangeSelect
              value={dateFilter}
              onChange={(val) => { setDateFilter(val); setPage(1); }}
            />

            {hasActiveFilter && (
              <button
                type="button"
                className="btn-secondary"
                onClick={clearAllFilters}
                title="Clear all filters"
                style={{ width: 'auto', padding: '0.42rem 0.65rem', fontSize: '0.78rem', color: '#f87171' }}
              >
                <X size={14} /> Reset
              </button>
            )}
          </div>
        </div>

        {dateFilter === 'CUSTOM' && (
          <CustomDateRangeBar
            startDate={customStart}
            endDate={customEnd}
            onStartChange={(val) => { setCustomStart(val); setPage(1); }}
            onEndChange={(val) => { setCustomEnd(val); setPage(1); }}
            onClear={() => { setCustomStart(''); setCustomEnd(''); setDateFilter('ALL_TIME'); setPage(1); }}
          />
        )}

        {/* Paired ID Fail + Refund Highlight Banner */}
        {activeIdTrail && (
          <div
            style={{
              margin: '0 1.25rem 0.85rem 1.25rem',
              padding: '0.7rem 1rem',
              borderRadius: '10px',
              background: 'linear-gradient(135deg, rgba(56, 189, 248, 0.12), rgba(99, 102, 241, 0.12))',
              border: '1px solid rgba(56, 189, 248, 0.35)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '0.75rem',
              fontSize: '0.82rem'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', flexWrap: 'wrap' }}>
              <Link2 size={16} style={{ color: '#38bdf8' }} />
              <span style={{ fontWeight: 700, color: '#e2e8f0' }}>
                Linked Trail for ID <code style={{ color: '#38bdf8', fontWeight: 800 }}>{activeIdTrail.ref}</code> ({activeIdTrail.count} entries):
              </span>
              {activeIdTrail.debitSum > 0 && (
                <span style={{ color: '#fda4af', fontWeight: 700 }}>
                  Debited: -{formatRs(activeIdTrail.debitSum)}
                </span>
              )}
              {activeIdTrail.refundSum > 0 && (
                <span style={{ color: '#38bdf8', fontWeight: 700 }}>
                  • Refunded: +{formatRs(activeIdTrail.refundSum)}
                </span>
              )}
              {activeIdTrail.creditSum > 0 && (
                <span style={{ color: '#34d399', fontWeight: 700 }}>
                  • Credited: +{formatRs(activeIdTrail.creditSum)}
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              style={{
                background: 'rgba(15, 23, 42, 0.65)',
                border: '1px solid rgba(148, 163, 184, 0.3)',
                borderRadius: '6px',
                color: '#cbd5e1',
                padding: '0.25rem 0.6rem',
                fontSize: '0.75rem',
                cursor: 'pointer'
              }}
            >
              Show All Entries
            </button>
          </div>
        )}

        <div className="table-responsive">
          {loading ? (
            <div style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-muted)' }}>
              Loading wallet statement...
            </div>
          ) : rows.length === 0 ? (
            <div style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-muted)' }}>
              <FileSpreadsheet size={34} style={{ opacity: 0.35, marginBottom: '0.6rem' }} />
              <div style={{ fontWeight: 700, marginBottom: '0.25rem' }}>No statement entries found</div>
              <div style={{ fontSize: '0.82rem' }}>
                New Credits, Debits, Failed txns &amp; Refunds appear here automatically.
              </div>
            </div>
          ) : (
            <table className="data-table">
              <thead>
                <tr>
                  <th>Date &amp; Time</th>
                  {isAdmin && <th>User</th>}
                  <th>Txn / Ref ID</th>
                  <th>Service</th>
                  <th>Type</th>
                  <th>Status</th>
                  <th>Opening Bal</th>
                  <th>Amount (+/-)</th>
                  <th>Closing Bal</th>
                  <th>Remark / UTR</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const et = String(row.entry_type || 'DEBIT').toUpperCase();
                  const st = String(row.txn_status || 'SUCCESS').toUpperCase();
                  const svcKey = String(row.service_type || '').toUpperCase();
                  const svc = SERVICE_META[svcKey] || { label: svcKey || 'Other', color: '#94a3b8', bg: 'rgba(148,163,184,0.14)' };
                  const stInfo = STATUS_BADGE_MAP[st] || { label: st, cls: 'amber', Icon: Clock };
                  const StIcon = stInfo.Icon;

                  const isCreditSide = et === 'CREDIT' || et === 'REFUND';
                  const isRefund = et === 'REFUND';
                  const amountColor = isRefund ? '#38bdf8' : isCreditSide ? 'var(--accent-emerald)' : '#fb7185';
                  const isPaired = (refCounts.get(String(row.txn_ref_id || '').trim())?.length || 0) > 1;

                  return (
                    <tr
                      key={row.id}
                      style={{
                        background: isPaired && debouncedSearch
                          ? 'rgba(56, 189, 248, 0.05)'
                          : isRefund
                            ? 'rgba(14, 165, 233, 0.035)'
                            : undefined
                      }}
                    >
                      <td style={{ whiteSpace: 'nowrap', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                        {formatDateTime(row.created_at)}
                      </td>

                      {isAdmin && (
                        <td>
                          <div style={{ fontWeight: 700, fontSize: '0.84rem' }}>{row.user_name || 'User'}</div>
                          <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>{row.user_mobile || '-'}</div>
                        </td>
                      )}

                      <td>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                          <button
                            type="button"
                            onClick={() => handleInspectRefId(row.txn_ref_id)}
                            title={isPaired ? 'Paired Fail + Refund entries exist — click to filter by this ID' : 'Click to filter by this Reference ID'}
                            style={{
                              background: isPaired ? 'rgba(56, 189, 248, 0.14)' : 'rgba(255, 255, 255, 0.05)',
                              border: isPaired ? '1px solid rgba(56, 189, 248, 0.45)' : '1px solid rgba(148, 163, 184, 0.25)',
                              borderRadius: '6px',
                              padding: '0.2rem 0.48rem',
                              color: isPaired ? '#38bdf8' : '#e2e8f0',
                              fontSize: '0.76rem',
                              fontWeight: 700,
                              fontFamily: 'monospace',
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '0.3rem'
                            }}
                          >
                            {isPaired && <Link2 size={11} />}
                            <span>{row.txn_ref_id}</span>
                          </button>
                          <button
                            type="button"
                            onClick={(e) => handleCopyId(row.txn_ref_id, e)}
                            title="Copy Reference ID"
                            style={{
                              background: 'transparent',
                              border: 'none',
                              color: copiedId === row.txn_ref_id ? '#10b981' : '#64748b',
                              cursor: 'pointer',
                              padding: '2px',
                              display: 'inline-flex'
                            }}
                          >
                            {copiedId === row.txn_ref_id ? <Check size={13} /> : <Copy size={13} />}
                          </button>
                        </div>
                      </td>

                      <td>
                        <span
                          style={{
                            display: 'inline-block',
                            padding: '0.22rem 0.55rem',
                            borderRadius: '6px',
                            fontSize: '0.74rem',
                            fontWeight: 700,
                            color: svc.color,
                            background: svc.bg,
                            whiteSpace: 'nowrap'
                          }}
                        >
                          {svc.label}
                        </span>
                      </td>

                      <td>
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.3rem',
                            padding: '0.22rem 0.55rem',
                            borderRadius: '999px',
                            fontSize: '0.72rem',
                            fontWeight: 800,
                            color: isRefund ? '#38bdf8' : isCreditSide ? '#34d399' : '#fda4af',
                            background: isRefund
                              ? 'rgba(56, 189, 248, 0.14)'
                              : isCreditSide
                                ? 'rgba(16, 185, 129, 0.14)'
                                : 'rgba(244, 63, 94, 0.14)',
                            whiteSpace: 'nowrap'
                          }}
                        >
                          {isRefund ? <RotateCcw size={11} /> : isCreditSide ? <ArrowDownLeft size={11} /> : <ArrowUpRight size={11} />}
                          {et}
                        </span>
                      </td>

                      <td>
                        <span className={`badge ${stInfo.cls}`} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                          <StIcon size={12} />
                          {stInfo.label}
                        </span>
                      </td>

                      <td style={{ fontSize: '0.83rem', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                        {formatRs(row.opening_balance)}
                      </td>

                      <td style={{ whiteSpace: 'nowrap' }}>
                        <div style={{ fontWeight: 800, fontSize: '0.88rem', color: amountColor }}>
                          {isCreditSide ? '+' : '-'}{formatRs(row.amount)}
                        </div>
                        {Number(row.charge_amount || 0) > 0 && (
                          <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                            (incl. {formatRs(row.charge_amount)} fee)
                          </div>
                        )}
                      </td>

                      <td style={{ fontWeight: 800, fontSize: '0.85rem', color: '#f8fafc', whiteSpace: 'nowrap' }}>
                        {formatRs(row.closing_balance)}
                      </td>

                      <td style={{ maxWidth: '280px', fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                        <div>{row.remark || '-'}</div>
                        {row.utr_number && (
                          <div style={{ fontSize: '0.71rem', color: '#94a3b8', fontFamily: 'monospace' }}>
                            UTR: {row.utr_number}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        <PaginationBar
          page={page}
          pageSize={pageSize}
          totalCount={totalCount}
          loading={loading}
          onPageChange={(nextPage) => setPage(nextPage)}
        />
      </div>
    </div>
  );
}
