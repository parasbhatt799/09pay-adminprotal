import React, { useState, useEffect } from 'react';
import { 
  Receipt, 
  CheckCircle2, 
  XCircle, 
  Clock, 
  Wallet, 
  Search, 
  Copy, 
  Check, 
  Eye, 
  X, 
  LayoutDashboard, 
  QrCode, 
  History, 
  FileText,
  Building2,
  Calendar,
  CreditCard,
  Phone,
  Printer,
  BarChart3,
  Send,
  ShieldCheck,
  RefreshCw
} from 'lucide-react';
import {
  fetchUserProfile,
  fetchLiveBillsPaginated,
  fetchLiveBillSummaryStats,
  finalizeLiveBillAtomic,
  refundLiveBillAtomic,
  supabase
} from '../lib/supabase';
import { checkUsePayTxnStatus } from '../lib/usepay';
import { UserNavTabs, UserHistorySubTabs } from './UserNavTabs';
import { PaginationBar } from './PaginationBar';
import { DateRangeSelect, CustomDateRangeBar } from './DateRangeFilterDropdown';
import { getCache, setCache, makeCacheKey } from '../lib/queryCache';

const DEFAULT_USER_BILL_SUMMARY = {
  total_count: 0,
  success_count: 0,
  pending_count: 0,
  failed_count: 0,
  total_volume: 0,
  success_amount: 0,
  pending_amount: 0,
  failed_amount: 0
};

export function UserBillHistory({ currentUser, activeTab = 'bill-history', onNavigateTab, onLogout }) {
  const initialCache = currentUser?.id
    ? getCache(
        makeCacheKey('user_live_bills', {
          userId: currentUser.id,
          page: 1,
          status: 'ALL',
          search: '',
          dateFilter: 'ALL_TIME',
          customStart: '',
          customEnd: ''
        })
      )
    : null;
  const [profile, setProfile] = useState(currentUser);
  const [billLogs, setBillLogs] = useState(() => initialCache?.rows || []);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [dateFilter, setDateFilter] = useState('ALL_TIME');
  const [customStartDate, setCustomStartDate] = useState('');
  const [customEndDate, setCustomEndDate] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 20;
  const [totalCount, setTotalCount] = useState(() => Number(initialCache?.totalCount || 0));
  const [loading, setLoading] = useState(() => !initialCache);
  const [summaryStats, setSummaryStats] = useState(() => initialCache?.summaryStats || DEFAULT_USER_BILL_SUMMARY);
  const [selectedReceipt, setSelectedReceipt] = useState(null);
  const [copiedTxn, setCopiedTxn] = useState(null);
  const [checkingId, setCheckingId] = useState(null);
  const [statusNotice, setStatusNotice] = useState('');

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(searchTerm);
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [searchTerm]);

  // Load User Data & Paginated Bill History Logs
  const loadData = async (showLoading = false) => {
    try {
      if (currentUser?.id) {
        const key = makeCacheKey('user_live_bills', {
          userId: currentUser.id,
          page,
          status: statusFilter,
          search: debouncedSearch,
          dateFilter,
          customStart: customStartDate,
          customEnd: customEndDate
        });
        const cached = getCache(key);
        if (cached) {
          setBillLogs(cached.rows || []);
          setTotalCount(Number(cached.totalCount || 0));
          if (cached.summaryStats) setSummaryStats(cached.summaryStats);
          setLoading(false);
        } else if (showLoading) {
          setLoading(true);
        }
        const [userRes, pageRes, statsRes] = await Promise.all([
          fetchUserProfile(currentUser.id).catch(() => null),
          fetchLiveBillsPaginated({
            userId: currentUser.id,
            status: statusFilter === 'ALL' ? 'all' : statusFilter.toLowerCase(),
            search: debouncedSearch,
            dateFilter,
            customStart: customStartDate,
            customEnd: customEndDate,
            page,
            pageSize
          }),
          fetchLiveBillSummaryStats({
            userId: currentUser.id,
            dateFilter,
            customStart: customStartDate,
            customEnd: customEndDate
          })
        ]);
        if (userRes) setProfile(userRes);
        const nextRows = pageRes?.rows || [];
        const nextTotal = Number(pageRes?.totalCount || 0);
        setBillLogs(nextRows);
        setTotalCount(nextTotal);
        if (statsRes) setSummaryStats(statsRes);
        setCache(key, { rows: nextRows, totalCount: nextTotal, summaryStats: statsRes || null });
      }
    } catch (err) {
      console.error('Error fetching profile in bill history:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData(billLogs.length === 0);
  }, [currentUser?.id, page, statusFilter, debouncedSearch, dateFilter, customStartDate, customEndDate]);

  useEffect(() => {
    const handleRefresh = () => loadData(false);
    window.addEventListener('09pay-bill-payments-updated', handleRefresh);

    let channel = null;
    if (supabase && currentUser?.id) {
      channel = supabase
        .channel(`user-bill-history-${currentUser.id}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'bill_payments' }, handleRefresh)
        .subscribe();
    }

    return () => {
      window.removeEventListener('09pay-bill-payments-updated', handleRefresh);
      if (channel && supabase) supabase.removeChannel(channel);
    };
  }, [currentUser?.id, page, statusFilter, debouncedSearch, dateFilter, customStartDate, customEndDate]);

  const handleCheckPendingStatus = async (log) => {
    const queryId = log.transaction_id || log.client_transaction_id;
    const clientTxnId = log.client_transaction_id || log.transaction_id;
    if (!queryId || checkingId === clientTxnId) return;

    try {
      setCheckingId(clientTxnId);
      setStatusNotice('');
      const res = await checkUsePayTxnStatus(queryId);
      const rawSt = String(
        res?.data?.bbps_status || res?.data?.current_status || res?.status || ''
      ).toLowerCase();

      if (rawSt === 'success') {
        await finalizeLiveBillAtomic({
          clientTransactionId: clientTxnId,
          transactionId: res?.data?.transaction_id || log.transaction_id,
          status: 'SUCCESS',
          approvalRef: res?.data?.approval_ref || log.approval_ref || '',
          gatewayResponse: res
        });
        setStatusNotice(`Bill ${clientTxnId} confirmed SUCCESS!`);
      } else if (rawSt === 'failed' || rawSt === 'error') {
        const refRes = await refundLiveBillAtomic({
          clientTransactionId: clientTxnId,
          failureReason: res?.message || 'Bill payment failed at gateway (Refunded)'
        });
        if (refRes?.success) {
          setStatusNotice(`Bill ${clientTxnId} FAILED — ₹${Number(refRes.refunded_amount || 0).toFixed(2)} refunded to your wallet.`);
        } else {
          setStatusNotice(refRes?.error || 'Bill already refunded.');
        }
      } else {
        setStatusNotice(`Bill ${clientTxnId} is still PENDING.`);
      }
      loadData();
    } catch (err) {
      setStatusNotice(err.message || 'Unable to check bill status.');
    } finally {
      setCheckingId(null);
    }
  };

  // Copy transaction ID to clipboard
  const handleCopy = (text, id) => {
    navigator.clipboard.writeText(text);
    setCopiedTxn(id);
    setTimeout(() => setCopiedTxn(null), 2000);
  };

  const filteredLogs = billLogs;
  const successTotal = Number(summaryStats.success_amount || 0);
  const pendingTotal = Number(summaryStats.pending_amount || 0);
  const failedTotal = Number(summaryStats.failed_amount || 0);
  const totalBillVolume = Number(summaryStats.total_volume || 0);
  const successCount = Number(summaryStats.success_count || 0);
  const pendingCount = Number(summaryStats.pending_count || 0);
  const failedCount = Number(summaryStats.failed_count || 0);
  const totalEntriesCount = Number(summaryStats.total_count || 0);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {/* Page Header with Bharat Connect Logo (100% Identical Header Styling) */}
      <div 
        className="page-header" 
        style={{ 
          margin: 0,
          marginBottom: '1.25rem', 
          padding: 0,
          display: 'flex', 
          justify: 'space-between', 
          alignItems: 'flex-start', 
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
            Bill Pay History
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
            Complete transaction logs for all electricity, mobile, DTH, credit card & utility bill payments
          </p>
        </div>

        {/* Bharat Connect Logo */}
        <div style={{ display: 'flex', alignItems: 'center' }}>
          <img 
            src="/bharat_connect_logo.svg" 
            alt="Bharat Connect Logo" 
            style={{ 
              height: '44px', 
              objectFit: 'contain'
            }} 
          />
        </div>
      </div>

      {/* RapiPay Style Split Layout: Left Wallet Card & Quick Stats + Right Side Navigation Tabs & History Table */}
      <div 
        style={{ 
          display: 'grid', 
          gridTemplateColumns: '320px 1fr', 
          gap: '1.75rem', 
          alignItems: 'start' 
        }}
      >
        {/* Left Column: Wallet Card & Quick Stats */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem', width: '320px', flexShrink: 0 }}>
          {/* Wallet Balance Card */}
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
            <div className="stat-value" style={{ color: 'var(--accent-emerald)', fontSize: '2.2rem', fontWeight: 900, fontFamily: 'var(--font-mono)', letterSpacing: '-0.5px' }}>
              ₹{Number(profile?.wallet_balance || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </div>
            <div style={{ fontSize: '0.775rem', color: 'var(--text-muted)', marginTop: '0.6rem', lineHeight: '1.4' }}>
              Available balance credited automatically upon admin approval
            </div>
          </div>

          {/* Quick Stats Card */}
          <div className="glass-card" style={{ padding: '1.5rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', borderBottom: '1px solid var(--border-color)', paddingBottom: '0.75rem' }}>
              <h4 style={{ fontSize: '0.95rem', fontWeight: 800, margin: 0, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <BarChart3 size={18} style={{ color: 'var(--accent-cyan)' }} />
                Quick Stats
              </h4>
              <span className="role-tag user" style={{ fontSize: '0.65rem', padding: '2px 8px' }}>Live</span>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.85rem' }}>
                <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>APPROVED PAYMENTS</span>
                <strong style={{ color: 'var(--accent-emerald)', fontFamily: 'var(--font-mono)' }}>
                  ₹{Number(successTotal || 0).toLocaleString('en-IN')}
                </strong>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.85rem' }}>
                <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>PENDING REQUESTS</span>
                <strong style={{ color: 'var(--accent-amber)', fontFamily: 'var(--font-mono)' }}>
                  ₹{Number(pendingTotal || 0).toLocaleString('en-IN')}
                </strong>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.85rem' }}>
                <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>ASSIGNED QR CHARGE</span>
                <strong style={{ color: 'var(--accent-purple)', fontFamily: 'var(--font-mono)' }}>
                  {profile?.qr_charge_percent || 1}%
                </strong>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.85rem' }}>
                <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>NET WALLET CREDITED</span>
                <strong style={{ color: 'var(--accent-cyan)', fontFamily: 'var(--font-mono)' }}>
                  ₹{Number(successTotal || 0).toLocaleString('en-IN')}
                </strong>
              </div>
            </div>

            <div style={{ marginTop: '1rem', paddingTop: '0.6rem', borderTop: '1px dashed var(--border-color)', fontSize: '0.725rem', color: 'var(--text-muted)' }}>
              Note: Data reflects your actual account transactions
            </div>
          </div>
        </div>

        {/* Right Column: Navigation Tabs & Bill History Table */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem', minWidth: 0 }}>
          {/* Navigation Tabs Header Container */}
          <UserNavTabs activeTab={activeTab} onNavigateTab={onNavigateTab} historyTarget="history-qr" />

          {/* History Sub-Tabs Navigation Bar */}
          <UserHistorySubTabs activeTab={activeTab} onNavigateTab={onNavigateTab} />

          {/* 4 Summary Metric Cards (Matching QR Payment History Style) */}
          <div className="grid-cards" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '1rem' }}>
            {/* Successful Bills Card */}
            <div className="glass-card stat-card" style={{ borderLeft: '4px solid var(--accent-emerald)', padding: '1.25rem' }}>
              <div className="stat-header">
                <span className="stat-label">Successful</span>
                <div className="stat-icon emerald">
                  <CheckCircle2 size={18} />
                </div>
              </div>
              <div className="stat-value" style={{ color: 'var(--accent-emerald)', fontSize: '1.4rem' }}>
                ₹{successTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                {successCount} Successful Payments
              </div>
            </div>

            {/* Total Volume Card */}
            <div className="glass-card stat-card" style={{ borderLeft: '4px solid var(--accent-cyan)', padding: '1.25rem' }}>
              <div className="stat-header">
                <span className="stat-label">Total Volume</span>
                <div className="stat-icon cyan">
                  <Wallet size={18} />
                </div>
              </div>
              <div className="stat-value" style={{ color: 'var(--accent-cyan)', fontSize: '1.4rem' }}>
                ₹{totalBillVolume.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                {totalEntriesCount} Total Bill Entries
              </div>
            </div>

            {/* Pending Bills Card */}
            <div className="glass-card stat-card" style={{ padding: '1.25rem' }}>
              <div className="stat-header">
                <span className="stat-label">Pending</span>
                <div className="stat-icon amber">
                  <Clock size={18} />
                </div>
              </div>
              <div className="stat-value" style={{ color: 'var(--accent-amber)', fontSize: '1.4rem' }}>
                ₹{pendingTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                {pendingCount} Pending Transactions
              </div>
            </div>

            {/* Failed Bills Card */}
            <div className="glass-card stat-card" style={{ padding: '1.25rem' }}>
              <div className="stat-header">
                <span className="stat-label">Failed</span>
                <div className="stat-icon amber">
                  <XCircle size={18} />
                </div>
              </div>
              <div className="stat-value" style={{ color: 'var(--accent-rose)', fontSize: '1.4rem' }}>
                ₹{failedTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                {failedCount} Failed
              </div>
            </div>
          </div>

          {/* Table Container Card */}
          {statusNotice && (
            <div className="alert-toast success">
              <CheckCircle2 size={18} />
              <span>{statusNotice}</span>
            </div>
          )}

          <div className="glass-card" style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            {/* Search & Filter Header Bar */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <h2 style={{ fontSize: '1.15rem', fontWeight: 800, margin: 0, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <Receipt size={20} color="var(--accent-emerald)" />
                  Bill Payment Logs ({totalCount})
                </h2>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
                {/* Search Bar */}
                <div className="input-wrapper" style={{ width: '215px', maxWidth: '100%', flexShrink: 0 }}>
                  <Search className="input-icon" size={16} />
                  <input
                    type="text"
                    className="form-input"
                    placeholder="Search Txn ID, Biller, No..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    style={{ fontSize: '0.82rem', padding: '0.45rem 0.75rem 0.45rem 2.2rem', height: 'auto' }}
                  />
                </div>

                {/* Status Filter Dropdown */}
                <select
                  className="form-input no-icon"
                  value={statusFilter}
                  onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
                  style={{ width: 'auto', padding: '0.45rem 0.75rem', fontSize: '0.82rem', cursor: 'pointer', fontWeight: 700, height: 'auto', flexShrink: 0 }}
                >
                  <option value="ALL">All Status</option>
                  <option value="SUCCESS">Success</option>
                  <option value="PENDING">Pending</option>
                  <option value="FAILED">Failed</option>
                </select>

                {/* Date Range Dropdown */}
                <DateRangeSelect
                  value={dateFilter}
                  onChange={(val) => { setDateFilter(val); setPage(1); }}
                />
              </div>
            </div>

            {dateFilter === 'CUSTOM' && (
              <CustomDateRangeBar
                startDate={customStartDate}
                endDate={customEndDate}
                onStartChange={(val) => { setCustomStartDate(val); setPage(1); }}
                onEndChange={(val) => { setCustomEndDate(val); setPage(1); }}
                onClear={() => { setCustomStartDate(''); setCustomEndDate(''); setPage(1); }}
                style={{ padding: '0.65rem 0.9rem', borderRadius: '10px', border: '1px solid var(--border-color)' }}
              />
            )}

            {/* Transactions Table */}
            <div style={{ overflowX: 'auto' }}>
              <table className="data-table" style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--border-color)', background: 'rgba(255, 255, 255, 0.02)' }}>
                    <th style={{ padding: '0.85rem 1rem', fontSize: '0.75rem', textTransform: 'uppercase', color: 'var(--text-muted)' }}>Date & Time</th>
                    <th style={{ padding: '0.85rem 1rem', fontSize: '0.75rem', textTransform: 'uppercase', color: 'var(--text-muted)' }}>Category & Biller</th>
                    <th style={{ padding: '0.85rem 1rem', fontSize: '0.75rem', textTransform: 'uppercase', color: 'var(--text-muted)' }}>Consumer No</th>
                    <th style={{ padding: '0.85rem 1rem', fontSize: '0.75rem', textTransform: 'uppercase', color: 'var(--text-muted)' }}>Transaction ID</th>
                    <th style={{ padding: '0.85rem 1rem', fontSize: '0.75rem', textTransform: 'uppercase', color: 'var(--text-muted)' }}>Amount (₹)</th>
                    <th style={{ padding: '0.85rem 1rem', fontSize: '0.75rem', textTransform: 'uppercase', color: 'var(--text-muted)' }}>Status</th>
                    <th style={{ padding: '0.85rem 1rem', fontSize: '0.75rem', textTransform: 'uppercase', color: 'var(--text-muted)', textAlign: 'center' }}>Receipt</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredLogs.length === 0 ? (
                    <tr>
                      <td colSpan={7} style={{ textAlign: 'center', padding: '3.5rem 1rem', color: 'var(--text-muted)' }}>
                        <Receipt size={44} style={{ opacity: 0.3, marginBottom: '0.75rem', color: 'var(--accent-emerald)' }} />
                        <div style={{ fontSize: '1rem', fontWeight: 700, color: '#fff', marginBottom: '0.25rem' }}>
                          No Bill Payment Records Found
                        </div>
                        <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                          Your live utility & bill payment transactions will automatically appear here upon payment completion.
                        </div>
                      </td>
                    </tr>
                  ) : (
                    filteredLogs.map((log) => {
                      const isSuccess = log.status.toUpperCase() === 'SUCCESS';
                      const isPending = log.status.toUpperCase() === 'PENDING';

                      return (
                        <tr key={log.id} style={{ borderBottom: '1px solid rgba(255, 255, 255, 0.05)', transition: 'background 0.2s ease' }}>
                          {/* Date & Time */}
                          <td style={{ padding: '0.85rem 1rem', fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                            {log.created_at}
                          </td>

                          {/* Category & Biller */}
                          <td style={{ padding: '0.85rem 1rem' }}>
                            <div style={{ display: 'flex', flexDirection: 'column' }}>
                              <strong style={{ fontSize: '0.9rem', color: '#fff' }}>{log.biller_name}</strong>
                              <span style={{ fontSize: '0.75rem', color: 'var(--accent-emerald)', fontWeight: 600 }}>
                                {log.category || 'BBPS Utility'}
                              </span>
                            </div>
                          </td>

                          {/* Consumer No */}
                          <td style={{ padding: '0.85rem 1rem', fontSize: '0.85rem', fontFamily: 'var(--font-mono)', color: '#fff' }}>
                            {log.consumer_number || log.customer_mobile || 'N/A'}
                          </td>

                          {/* Transaction ID */}
                          <td style={{ padding: '0.85rem 1rem' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                              <span style={{ fontSize: '0.85rem', fontFamily: 'var(--font-mono)', color: 'var(--primary-light)' }}>
                                {log.transaction_id}
                              </span>
                              <button
                                onClick={() => handleCopy(log.transaction_id, log.id)}
                                title="Copy Txn ID"
                                style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: '2px' }}
                              >
                                {copiedTxn === log.id ? <Check size={14} color="#10b981" /> : <Copy size={14} />}
                              </button>
                            </div>
                          </td>

                          {/* Amount */}
                          <td style={{ padding: '0.85rem 1rem', fontSize: '0.95rem', fontWeight: 800, color: '#fff', fontFamily: 'var(--font-mono)' }}>
                            ₹{Number(log.amount).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                          </td>

                          {/* Status Badge */}
                          <td style={{ padding: '0.85rem 1rem' }}>
                            <span 
                              className={`role-tag ${isSuccess ? 'user' : isPending ? 'admin' : 'admin'}`}
                              style={{
                                textTransform: 'uppercase',
                                padding: '4px 10px',
                                fontSize: '0.75rem',
                                fontWeight: 700,
                                background: isSuccess 
                                  ? 'rgba(16, 185, 129, 0.15)' 
                                  : isPending 
                                  ? 'rgba(245, 158, 11, 0.15)' 
                                  : 'rgba(244, 63, 94, 0.15)',
                                color: isSuccess 
                                  ? 'var(--accent-emerald)' 
                                  : isPending 
                                  ? '#f59e0b' 
                                  : 'var(--accent-rose)',
                                borderColor: isSuccess 
                                  ? 'rgba(16, 185, 129, 0.3)' 
                                  : isPending 
                                  ? 'rgba(245, 158, 11, 0.3)' 
                                  : 'rgba(244, 63, 94, 0.3)'
                              }}
                            >
                              {log.status}
                            </span>
                            {String(log.status || '').toUpperCase() === 'FAILED' && log.refunded && (
                              <div style={{ fontSize: '0.68rem', color: 'var(--accent-emerald)', marginTop: '3px', fontWeight: 700 }}>
                                Wallet Refunded
                              </div>
                            )}
                          </td>

                          {/* View Receipt / Check Status Button */}
                          <td style={{ padding: '0.85rem 1rem', textAlign: 'center' }}>
                            <div style={{ display: 'inline-flex', gap: '0.4rem', alignItems: 'center' }}>
                              {isPending && (
                                <button
                                  type="button"
                                  disabled={checkingId === (log.client_transaction_id || log.transaction_id)}
                                  onClick={() => handleCheckPendingStatus(log)}
                                  className="btn-secondary"
                                  style={{ padding: '0.35rem 0.65rem', fontSize: '0.75rem', gap: '0.3rem', width: 'auto' }}
                                >
                                  <RefreshCw size={13} className={checkingId === (log.client_transaction_id || log.transaction_id) ? 'spin' : ''} />
                                  <span>Status</span>
                                </button>
                              )}
                              <button
                                onClick={() => setSelectedReceipt(log)}
                                className="btn-secondary"
                                style={{ padding: '0.35rem 0.75rem', fontSize: '0.78rem', gap: '0.3rem' }}
                              >
                                <Eye size={14} />
                                <span>Receipt</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
            <PaginationBar page={page} pageSize={pageSize} totalCount={totalCount} loading={loading} onPageChange={setPage} />
          </div>
        </div>
      </div>

      {/* Full Detailed BBPS Bill Receipt Modal */}
      {selectedReceipt && (
        <div className="modal-overlay">
          <div className="glass-card modal-content" style={{ maxWidth: '500px', width: '100%', padding: '1.75rem', position: 'relative' }}>
            <button
              onClick={() => setSelectedReceipt(null)}
              style={{
                position: 'absolute',
                top: '1.25rem',
                right: '1.25rem',
                background: 'rgba(255, 255, 255, 0.05)',
                border: '1px solid var(--border-color)',
                color: 'var(--text-muted)',
                borderRadius: '8px',
                padding: '6px',
                cursor: 'pointer'
              }}
            >
              <X size={18} />
            </button>

            {/* Receipt Header */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '1.25rem' }}>
              <img src="/bharat_connect_logo.svg" alt="Bharat Connect" style={{ height: '36px' }} />
              <div>
                <h3 style={{ margin: 0, fontSize: '1.1rem', color: '#fff' }}>BBPS Payment Receipt</h3>
                <span style={{ fontSize: '0.75rem', color: 'var(--accent-emerald)', fontWeight: 700 }}>
                  Official B2B Gateway Confirmation
                </span>
              </div>
            </div>

            <div 
              style={{ 
                background: 'rgba(15, 23, 42, 0.8)', 
                border: '1px solid var(--border-color)', 
                borderRadius: '12px', 
                padding: '1.25rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.85rem',
                fontSize: '0.85rem'
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px dashed var(--border-color)', paddingBottom: '0.65rem' }}>
                <span style={{ color: 'var(--text-muted)' }}>Status:</span>
                <strong style={{ 
                  color: selectedReceipt.status === 'SUCCESS' ? 'var(--accent-emerald)' : selectedReceipt.status === 'PENDING' ? '#f59e0b' : 'var(--accent-rose)' 
                }}>
                  {selectedReceipt.status}
                </strong>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--text-muted)' }}>Biller Name:</span>
                <strong style={{ color: '#fff', textAlign: 'right', maxWidth: '240px' }}>{selectedReceipt.biller_name}</strong>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--text-muted)' }}>Category:</span>
                <span style={{ color: 'var(--accent-emerald)', fontWeight: 700 }}>{selectedReceipt.category}</span>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--text-muted)' }}>Consumer / Ref No:</span>
                <span style={{ fontFamily: 'var(--font-mono)', color: '#fff' }}>{selectedReceipt.consumer_number || 'N/A'}</span>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--text-muted)' }}>Transaction ID:</span>
                <span style={{ fontFamily: 'var(--font-mono)', color: 'var(--primary-light)', fontWeight: 700 }}>{selectedReceipt.transaction_id}</span>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--text-muted)' }}>Approval Ref No:</span>
                <span style={{ fontFamily: 'var(--font-mono)', color: '#fff' }}>{selectedReceipt.approval_ref || 'N/A'}</span>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--text-muted)' }}>Payment Mode:</span>
                <span style={{ color: '#fff' }}>{String(selectedReceipt.payment_mode || '09Pay Wallet').replace(/payverse/gi, '09Pay')}</span>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--text-muted)' }}>Date & Time:</span>
                <span style={{ color: 'var(--text-muted)' }}>{selectedReceipt.created_at}</span>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid var(--border-color)', paddingTop: '0.85rem', marginTop: '0.35rem' }}>
                <span style={{ fontSize: '1rem', fontWeight: 800, color: '#fff' }}>Amount Paid:</span>
                <strong style={{ fontSize: '1.25rem', fontWeight: 900, color: 'var(--accent-emerald)', fontFamily: 'var(--font-mono)' }}>
                  ₹{Number(selectedReceipt.amount).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </strong>
              </div>
            </div>

            <div style={{ marginTop: '1.25rem', display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
              <button onClick={() => window.print()} className="btn-secondary" style={{ gap: '0.4rem' }}>
                <Printer size={15} />
                <span>Print</span>
              </button>
              <button onClick={() => setSelectedReceipt(null)} className="btn-primary">
                Close Receipt
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
