import React, { useState, useEffect } from 'react';
import { History, CheckCircle2, Clock, XCircle, Wallet, Search, RefreshCw, Eye, EyeOff, X, LayoutDashboard, QrCode, LogOut, BarChart3, Receipt, FileText, Building2, Send, ShieldCheck, CreditCard, ChevronLeft, ChevronRight, Zap } from 'lucide-react';
import {
  fetchPaymentRequestsPaginated,
  fetchQrSummaryStats,
  fetchPaymentProofImage,
  fetchUserProfile,
  settleDueT1Payments,
  supabase
} from '../lib/supabase';
import { UserNavTabs, UserHistorySubTabs } from './UserNavTabs';
import InteractiveImageModal from './InteractiveImageModal';
import { T1CountdownClock } from './T1CountdownClock';
import { DateRangeSelect, CustomDateRangeBar } from './DateRangeFilterDropdown';
import { getCache, setCache, makeCacheKey } from '../lib/queryCache';

const DEFAULT_USER_QR_SUMMARY = {
  total_count: 0,
  pending_count: 0,
  approved_count: 0,
  rejected_count: 0,
  pending_amount: 0,
  approved_amount: 0,
  rejected_amount: 0,
  net_credited_total: 0
};

export function UserPaymentHistory({ currentUser, activeTab = 'payment-history', onNavigateTab, onLogout }) {
  const initialCache = currentUser?.id
    ? getCache(
        makeCacheKey('user_qr_history', {
          userId: currentUser.id,
          page: 1,
          status: 'all',
          qrType: 'all',
          search: '',
          dateFilter: 'ALL_TIME',
          customStart: '',
          customEnd: ''
        })
      )
    : null;
  const [requests, setRequests] = useState(() => {
    if (Array.isArray(initialCache?.rows)) return initialCache.rows;
    try {
      const stored = localStorage.getItem('09pay_payment_requests');
      const list = stored ? JSON.parse(stored) : [];
      return list.filter(r => String(r.user_id) === String(currentUser?.id));
    } catch (e) {
      return [];
    }
  });
  const [profile, setProfile] = useState(currentUser);
  const [expandedReasonId, setExpandedReasonId] = useState(null);
  const [loading, setLoading] = useState(() => !initialCache && requests.length === 0);
  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [qrTypeFilter, setQrTypeFilter] = useState('all');
  const [dateFilter, setDateFilter] = useState('ALL_TIME');
  const [customStartDate, setCustomStartDate] = useState('');
  const [customEndDate, setCustomEndDate] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 20;
  const [totalCount, setTotalCount] = useState(() => Number(initialCache?.totalCount || 0));
  const [summaryStats, setSummaryStats] = useState(() => initialCache?.summaryStats || DEFAULT_USER_QR_SUMMARY);
  const [selectedProofImg, setSelectedProofImg] = useState(null);
  const [loadingProofId, setLoadingProofId] = useState(null);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(searchTerm);
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [searchTerm]);

  const loadData = async (
    showLoading = false,
    targetPage = page,
    targetStatus = statusFilter,
    targetSearch = debouncedSearch,
    targetType = qrTypeFilter,
    targetDateFilter = dateFilter,
    targetCustomStart = customStartDate,
    targetCustomEnd = customEndDate
  ) => {
    try {
      if (currentUser?.id) {
        const key = makeCacheKey('user_qr_history', {
          userId: currentUser.id,
          page: targetPage,
          status: targetStatus,
          qrType: targetType,
          search: targetSearch,
          dateFilter: targetDateFilter,
          customStart: targetCustomStart,
          customEnd: targetCustomEnd
        });
        const cached = getCache(key);
        if (cached) {
          setRequests(cached.rows || []);
          setTotalCount(Number(cached.totalCount || 0));
          if (cached.summaryStats) setSummaryStats(cached.summaryStats);
          setLoading(false);
        } else if (showLoading) {
          setLoading(true);
        }
        await settleDueT1Payments(currentUser.id).catch(() => null);
        const [prof, pageRes, statsRes] = await Promise.all([
          fetchUserProfile(currentUser.id),
          fetchPaymentRequestsPaginated({
            userId: currentUser.id,
            status: targetStatus,
            qrType: targetType,
            search: targetSearch,
            dateFilter: targetDateFilter,
            customStart: targetCustomStart,
            customEnd: targetCustomEnd,
            page: targetPage,
            pageSize
          }),
          fetchQrSummaryStats({
            userId: currentUser.id,
            dateFilter: targetDateFilter,
            customStart: targetCustomStart,
            customEnd: targetCustomEnd
          })
        ]);
        if (prof) setProfile(prof);
        const nextRows = pageRes?.rows || [];
        const nextTotal = Number(pageRes?.totalCount || 0);
        setRequests(nextRows);
        setTotalCount(nextTotal);
        if (statsRes) setSummaryStats(statsRes);
        setCache(key, { rows: nextRows, totalCount: nextTotal, summaryStats: statsRes || null });
      }
    } catch (err) {
      console.error('Error fetching user payment history:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData(requests.length === 0, page, statusFilter, debouncedSearch, qrTypeFilter);
  }, [currentUser?.id, page, statusFilter, debouncedSearch, qrTypeFilter, dateFilter, customStartDate, customEndDate]);

  useEffect(() => {
    const handleUpdate = () => loadData(false, page, statusFilter, debouncedSearch, qrTypeFilter);
    window.addEventListener('09pay-qr-requests-updated', handleUpdate);
    window.addEventListener('09pay-user-updated', handleUpdate);
    window.addEventListener('storage', handleUpdate);

    // 1. BroadcastChannel for instant cross-tab realtime
    let bc = null;
    try {
      bc = new BroadcastChannel('09pay_realtime_qr');
      bc.onmessage = () => handleUpdate();
    } catch (e) {}

    // 2. Supabase Realtime WebSocket Listener
    let channel = null;
    if (supabase) {
      channel = supabase
        .channel('user-payment-history-realtime')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'payment_requests' }, handleUpdate)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'profiles' }, handleUpdate)
        .subscribe();
    }

    // 3. Lightweight 30-second silent background fallback
    const pollTimer = setInterval(handleUpdate, 30000);

    return () => {
      window.removeEventListener('09pay-qr-requests-updated', handleUpdate);
      window.removeEventListener('09pay-user-updated', handleUpdate);
      window.removeEventListener('storage', handleUpdate);
      clearInterval(pollTimer);
      if (bc) bc.close();
      if (channel && supabase) supabase.removeChannel(channel);
    };
  }, [currentUser?.id, page, statusFilter, debouncedSearch, qrTypeFilter, dateFilter, customStartDate, customEndDate]);

  const handleViewProof = async (req) => {
    if (req.proof_image_url) {
      setSelectedProofImg(req.proof_image_url);
      return;
    }
    try {
      setLoadingProofId(req.id);
      const img = await fetchPaymentProofImage(req.id);
      if (img) setSelectedProofImg(img);
    } finally {
      setLoadingProofId(null);
    }
  };

  const walletBalance = Number(profile?.wallet_balance || 0);
  const t1WalletBalance = Number(profile?.t1_wallet_balance || 0);

  // Analytics from Database Summary RPC
  const approvedTotal = Number(summaryStats.approved_amount || 0);
  const pendingTotal = Number(summaryStats.pending_amount || 0);
  const rejectedTotal = Number(summaryStats.rejected_amount || 0);
  const netCreditedTotal = Number(summaryStats.net_credited_total || 0);
  const approvedCount = Number(summaryStats.approved_count || 0);
  const pendingCount = Number(summaryStats.pending_count || 0);
  const rejectedCount = Number(summaryStats.rejected_count || 0);

  const filteredRequests = requests;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));

  const chargePercent = Number(profile?.qr_charge_percent || 0);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {/* Page Header (100% Identical Header Styling) */}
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
            QR Payment History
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
            Complete history of all your submitted QR payments and wallet credit logs
          </p>
        </div>
      </div>

      {/* RapiPay Style Split Layout: Left Wallet Card & Quick Stats + Right Side Navigation Tabs & Payment History Table */}
      <div 
        style={{ 
          display: 'grid', 
          gridTemplateColumns: '320px 1fr', 
          gap: '1.75rem', 
          alignItems: 'start' 
        }}
      >
        {/* Left Column: 09Pay Wallet Balance Card & Quick Stats */}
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
              ₹{walletBalance.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </div>
            <div style={{ fontSize: '0.775rem', color: 'var(--text-muted)', marginTop: '0.6rem', lineHeight: '1.4' }}>
              Available balance credited automatically upon admin approval
            </div>
          </div>

          {/* T+1 Settlement Holding Wallet Card */}
          <div
            className="glass-card stat-card"
            style={{
              borderLeft: '4px solid #f59e0b',
              padding: '1.25rem 1.5rem',
              background: 'linear-gradient(135deg, rgba(245, 158, 11, 0.12) 0%, rgba(15, 23, 42, 0.82) 100%)'
            }}
          >
            <div className="stat-header" style={{ marginBottom: '0.45rem' }}>
              <span className="stat-label" style={{ fontSize: '0.82rem', fontWeight: 700, color: '#fbbf24' }}>
                T+1 Settlement Wallet
              </span>
              <div className="stat-icon amber" style={{ width: 34, height: 34 }}>
                <Clock size={18} />
              </div>
            </div>
            <div className="stat-value" style={{ color: '#fbbf24', fontSize: '1.65rem', fontWeight: 900, fontFamily: 'var(--font-mono)', letterSpacing: '-0.5px' }}>
              ₹{t1WalletBalance.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '0.55rem', paddingTop: '0.5rem', borderTop: '1px dashed rgba(245, 158, 11, 0.25)', fontSize: '0.74rem' }}>
              <span style={{ color: 'var(--text-muted)' }}>Next 11:00 AM IST Release</span>
              <T1CountdownClock
                userId={currentUser?.id}
                t1WalletBalance={t1WalletBalance}
                onSettled={() => loadData(false, page, statusFilter, debouncedSearch, qrTypeFilter)}
              />
            </div>
          </div>

          {/* Quick Stats Card (RapiPay Style) */}
          <div className="glass-card" style={{ padding: '1.5rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', borderBottom: '1px solid var(--border-color)', paddingBottom: '0.75rem' }}>
              <h4 style={{ fontSize: '0.95rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <BarChart3 size={18} style={{ color: 'var(--accent-cyan)' }} />
                Quick Stats
              </h4>
              <span className="role-tag user" style={{ fontSize: '0.65rem', padding: '2px 8px' }}>Live</span>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.85rem' }}>
                <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>APPROVED PAYMENTS</span>
                <strong style={{ color: 'var(--accent-emerald)', fontFamily: 'var(--font-mono)' }}>
                  ₹{approvedTotal.toLocaleString('en-IN')}
                </strong>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.85rem' }}>
                <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>PENDING REQUESTS</span>
                <strong style={{ color: 'var(--accent-amber)', fontFamily: 'var(--font-mono)' }}>
                  ₹{pendingTotal.toLocaleString('en-IN')}
                </strong>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.85rem' }}>
                <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>ASSIGNED QR CHARGE</span>
                <strong style={{ color: 'var(--accent-purple)', fontFamily: 'var(--font-mono)' }}>
                  {chargePercent}%
                </strong>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.85rem' }}>
                <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>NET WALLET CREDITED</span>
                <strong style={{ color: 'var(--accent-cyan)', fontFamily: 'var(--font-mono)' }}>
                  ₹{netCreditedTotal.toLocaleString('en-IN')}
                </strong>
              </div>
            </div>

            <div style={{ marginTop: '1rem', paddingTop: '0.6rem', borderTop: '1px dashed var(--border-color)', fontSize: '0.725rem', color: 'var(--text-muted)' }}>
              Note: Data reflects your actual account transactions
            </div>
          </div>
        </div>

        {/* Right Side: Navigation Tabs Bar + Payment History Table & Summary */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          {/* Navigation Tabs Bar */}
          <UserNavTabs activeTab={activeTab} onNavigateTab={onNavigateTab} historyTarget="history-qr" />

          {/* History Sub-Tabs Navigation Bar */}
          <UserHistorySubTabs activeTab={activeTab} onNavigateTab={onNavigateTab} />

          {/* Summary Cards */}
          <div className="grid-cards" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '1rem' }}>
            {/* Approved Total */}
            <div className="glass-card stat-card" style={{ borderLeft: '4px solid var(--accent-emerald)', padding: '1.25rem' }}>
              <div className="stat-header">
                <span className="stat-label">Approved</span>
                <div className="stat-icon emerald">
                  <CheckCircle2 size={18} />
                </div>
              </div>
              <div className="stat-value" style={{ color: 'var(--accent-emerald)', fontSize: '1.4rem' }}>
                ₹{approvedTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                {approvedCount} Approved Transactions
              </div>
            </div>

            {/* Total Net Credited */}
            <div className="glass-card stat-card" style={{ borderLeft: '4px solid var(--accent-cyan)', padding: '1.25rem' }}>
              <div className="stat-header">
                <span className="stat-label">Net Credited</span>
                <div className="stat-icon cyan">
                  <Wallet size={18} />
                </div>
              </div>
              <div className="stat-value" style={{ color: 'var(--accent-cyan)', fontSize: '1.4rem' }}>
                ₹{netCreditedTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                After fee deduction
              </div>
            </div>

            {/* Pending Total */}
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

            {/* Rejected Total */}
            <div className="glass-card stat-card" style={{ padding: '1.25rem' }}>
              <div className="stat-header">
                <span className="stat-label">Rejected</span>
                <div className="stat-icon rose">
                  <XCircle size={18} />
                </div>
              </div>
              <div className="stat-value" style={{ color: 'var(--accent-rose)', fontSize: '1.4rem' }}>
                ₹{rejectedTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                {rejectedCount} Rejected
              </div>
            </div>
          </div>

          {/* Main Payment History Table Card */}
          <div className="glass-card table-card">
            <div className="table-controls" style={{ padding: '1.5rem 2rem 1rem 2rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
              <div>
                <h3 style={{ fontSize: '1.2rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                  <History size={20} style={{ color: 'var(--accent-cyan)' }} />
                  Payment Requests & Wallet Logs ({totalCount})
                </h3>
                <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginTop: '4px' }}>
                  Detailed history of all your submitted UTR references and wallet credit status
                </p>
              </div>

              {/* Search & Dropdown Filters (Single Row Side-by-Side) */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
                <div className="input-wrapper" style={{ width: '200px', maxWidth: '100%', flexShrink: 0 }}>
                  <Search className="input-icon" size={16} />
                  <input
                    type="text"
                    className="form-input"
                    placeholder="Search UTR..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    style={{ fontSize: '0.82rem', padding: '0.45rem 0.75rem 0.45rem 2.2rem', height: 'auto' }}
                  />
                </div>

                <select
                  className="form-input no-icon"
                  value={qrTypeFilter}
                  onChange={(e) => { setQrTypeFilter(e.target.value); setPage(1); }}
                  style={{ width: 'auto', padding: '0.45rem 0.75rem', fontSize: '0.82rem', cursor: 'pointer', fontWeight: 700, height: 'auto', flexShrink: 0 }}
                >
                  <option value="all">All QR Types</option>
                  <option value="instant">Instant QR</option>
                  <option value="t1">T+1 QR (11 AM)</option>
                </select>

                <select
                  className="form-input no-icon"
                  value={statusFilter}
                  onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
                  style={{ width: 'auto', padding: '0.45rem 0.75rem', fontSize: '0.82rem', cursor: 'pointer', fontWeight: 700, height: 'auto', flexShrink: 0 }}
                >
                  <option value="all">All Status</option>
                  <option value="approved">Approved</option>
                  <option value="pending">Pending</option>
                  <option value="rejected">Rejected</option>
                </select>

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
              />
            )}

            <div className="table-responsive">
              {loading ? (
                <div style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                  Loading your payment history...
                </div>
              ) : filteredRequests.length === 0 ? (
                <div style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                  No payment request records found.
                </div>
              ) : (
                <table className="custom-table">
                  <thead>
                    <tr>
                      <th>UTR / Ref Number</th>
                      <th>QR Type</th>
                      <th>Submitted Amount (₹)</th>
                      <th>Charge (₹)</th>
                      <th>Status</th>
                      <th style={{ minWidth: '180px' }}>Reason</th>
                      <th>Net Credited (₹)</th>
                      <th>Fee Deducted</th>
                      <th>Date & Time</th>
                      <th>Screenshot</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredRequests.map((req) => {
                      const isApproved = req.status === 'approved';
                      const isRejected = req.status === 'rejected';

                      const amt = Number(req.amount || 0);
                      const net = Number(req.net_amount || 0);
                      const isT1 = String(req.qr_type || 'instant').toLowerCase() === 't1';
                      const isHoldingT1 = isT1 && isApproved && req.settlement_status === 'holding';
                      const pct = Number(req.charge_percent ?? (isT1 ? profile?.qr_t1_charge_percent : profile?.qr_charge_percent) ?? 0);
                      const chargeVal = (amt > 0 && net > 0 && net < amt) ? (amt - net) : (amt * pct / 100);

                      return (
                        <tr key={req.id}>
                          {/* UTR Number */}
                          <td style={{ fontFamily: 'var(--font-mono)', fontWeight: 700, color: 'var(--accent-cyan)' }}>
                            {req.utr_number}
                          </td>

                          {/* QR Type + Settlement Tag */}
                          <td>
                            <span
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                                padding: '3px 9px',
                                borderRadius: '9999px',
                                fontSize: '0.7rem',
                                fontWeight: 800,
                                background: isT1 ? 'rgba(245, 158, 11, 0.16)' : 'rgba(6, 182, 212, 0.16)',
                                color: isT1 ? '#fbbf24' : '#22d3ee',
                                border: isT1 ? '1px solid rgba(245, 158, 11, 0.4)' : '1px solid rgba(6, 182, 212, 0.4)',
                                whiteSpace: 'nowrap'
                              }}
                            >
                              {isT1 ? <Clock size={10} /> : <Zap size={10} />}
                              {isT1 ? 'T+1 QR' : 'INSTANT QR'}
                            </span>
                            {isT1 && isApproved && (
                              <div style={{ fontSize: '0.67rem', marginTop: '3px', fontWeight: 700, color: isHoldingT1 ? '#fbbf24' : 'var(--accent-emerald)' }}>
                                {isHoldingT1 ? 'T+1 Wallet Hold (11 AM)' : 'Settled to Main Wallet'}
                              </div>
                            )}
                          </td>

                          {/* Submitted Amount */}
                          <td style={{ fontWeight: 800, fontSize: '1.05rem' }}>
                            ₹{amt.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                          </td>

                          {/* Charge Amount */}
                          <td>
                            <div style={{ fontWeight: 700, color: 'var(--accent-amber)', fontSize: '0.9rem' }}>
                              ₹{chargeVal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                            </div>
                          </td>

                          {/* Status */}
                          <td>
                            <span 
                              className="role-tag"
                              style={{
                                background: isApproved ? 'rgba(16, 185, 129, 0.2)' : isRejected ? 'rgba(244, 63, 94, 0.2)' : 'rgba(245, 158, 11, 0.2)',
                                color: isApproved ? 'var(--accent-emerald)' : isRejected ? 'var(--accent-rose)' : 'var(--accent-amber)',
                                borderColor: isApproved ? 'rgba(16, 185, 129, 0.4)' : isRejected ? 'rgba(244, 63, 94, 0.4)' : 'rgba(245, 158, 11, 0.4)'
                              }}
                            >
                              {req.status.toUpperCase()}
                            </span>
                          </td>

                          {/* Reason */}
                          <td>
                            {isRejected && req.remark ? (
                              expandedReasonId === req.id ? (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                                  <button 
                                    type="button" 
                                    onClick={() => setExpandedReasonId(null)}
                                    style={{ 
                                      background: 'rgba(239, 68, 68, 0.2)', 
                                      color: '#f87171', 
                                      border: '1px solid rgba(239, 68, 68, 0.4)', 
                                      borderRadius: '6px', 
                                      padding: '2px 8px', 
                                      fontSize: '0.725rem', 
                                      fontWeight: 700, 
                                      cursor: 'pointer',
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: '4px',
                                      width: 'fit-content'
                                    }}
                                  >
                                    <EyeOff size={11} /> Hide Reason
                                  </button>
                                  <div style={{ fontSize: '0.75rem', color: '#f87171', background: 'rgba(239, 68, 68, 0.12)', border: '1px solid rgba(239, 68, 68, 0.35)', padding: '6px 10px', borderRadius: '8px', marginTop: '4px', minWidth: '220px', maxWidth: '320px', whiteSpace: 'normal', wordBreak: 'break-word', lineHeight: '1.4', fontWeight: 600, boxSizing: 'border-box' }}>
                                    {req.remark}
                                  </div>
                                </div>
                              ) : (
                                <button 
                                  type="button" 
                                  onClick={() => setExpandedReasonId(req.id)}
                                  style={{ 
                                    background: 'rgba(239, 68, 68, 0.15)', 
                                    color: '#f87171', 
                                    border: '1px solid rgba(239, 68, 68, 0.35)', 
                                    borderRadius: '6px', 
                                    padding: '3px 9px', 
                                    fontSize: '0.725rem', 
                                    fontWeight: 700, 
                                    cursor: 'pointer',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '4px',
                                    transition: 'all 0.2s ease'
                                  }}
                                  title="Click to view rejection reason"
                                >
                                  <Eye size={12} /> View Reason
                                </button>
                              )
                            ) : (
                              <span style={{ color: 'var(--text-dim)', fontSize: '0.8rem' }}>-</span>
                            )}
                          </td>

                          {/* Net Wallet Credited */}
                          <td style={{ fontWeight: 800, color: isHoldingT1 ? '#fbbf24' : isApproved ? 'var(--accent-emerald)' : 'var(--text-dim)' }}>
                            {isApproved ? `+₹${Number(req.net_amount).toLocaleString('en-IN', { minimumFractionDigits: 2 })}` : '-'}
                            {isHoldingT1 && (
                              <span style={{ display: 'block', fontSize: '0.66rem', color: 'var(--text-muted)' }}>In T+1 Wallet</span>
                            )}
                          </td>

                          {/* Fee Deducted */}
                          <td style={{ color: isT1 ? '#fbbf24' : 'var(--accent-purple)', fontWeight: 600 }}>
                            {pct}%
                          </td>

                          {/* Date & Time */}
                          <td style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                            {req.created_at ? new Date(req.created_at).toLocaleString('en-GB') : 'N/A'}
                          </td>

                          {/* Proof Image */}
                          <td>
                            {req.proof_image_url || req.has_proof ? (
                              <button
                                className="btn-secondary"
                                style={{ padding: '0.35rem 0.75rem', fontSize: '0.75rem' }}
                                disabled={loadingProofId === req.id}
                                onClick={() => handleViewProof(req)}
                              >
                                <Eye size={14} style={{ color: 'var(--accent-cyan)' }} />
                                <span>{loadingProofId === req.id ? 'Loading...' : 'View Proof'}</span>
                              </button>
                            ) : (
                              <span style={{ color: 'var(--text-dim)', fontSize: '0.75rem' }}>No Photo</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>

            {totalCount > 0 && (
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '1rem 1.5rem', borderTop: '1px solid var(--border-color)', flexWrap: 'wrap', gap: '0.75rem' }}>
                <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                  Showing {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, totalCount)} of {totalCount} entries
                </span>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <button
                    type="button"
                    className="btn-secondary"
                    disabled={page <= 1 || loading}
                    onClick={() => setPage(p => Math.max(1, p - 1))}
                    style={{ width: 'auto', padding: '0.4rem 0.75rem', fontSize: '0.8rem' }}
                  >
                    <ChevronLeft size={14} /> Prev
                  </button>
                  <span style={{ fontSize: '0.8rem', fontWeight: 700, padding: '0 0.5rem' }}>
                    Page {page} / {totalPages}
                  </span>
                  <button
                    type="button"
                    className="btn-secondary"
                    disabled={page >= totalPages || loading}
                    onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                    style={{ width: 'auto', padding: '0.4rem 0.75rem', fontSize: '0.8rem' }}
                  >
                    Next <ChevronRight size={14} />
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* INTERACTIVE PROOF IMAGE LIGHTBOX MODAL */}
      {selectedProofImg && (
        <InteractiveImageModal
          imageUrl={selectedProofImg}
          title="Payment Proof Screenshot"
          onClose={() => setSelectedProofImg(null)}
        />
      )}
    </div>
  );
}
