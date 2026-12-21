import React, { useState, useEffect, useRef } from 'react';
import { CheckCircle2, XCircle, Clock, RefreshCw, Eye, EyeOff, Smartphone, CreditCard, Search, Image as ImageIcon, AlertCircle, Wallet, TrendingUp, ChevronLeft, ChevronRight, Zap } from 'lucide-react';
import {
  fetchPaymentRequestsPaginated,
  fetchQrSummaryStats,
  fetchPaymentProofImage,
  approvePaymentRequest,
  rejectPaymentRequest,
  settleDueT1Payments,
  fetchUsersList,
  fetchCommissionLogs,
  supabase
} from '../lib/supabase';
import InteractiveImageModal from './InteractiveImageModal';
import { RejectionModal } from './RejectionModal';
import { DateRangeSelect, CustomDateRangeBar } from './DateRangeFilterDropdown';
import { getCache, setCache, makeCacheKey } from '../lib/queryCache';

const DEFAULT_QR_SUMMARY = {
  total_count: 0,
  pending_count: 0,
  approved_count: 0,
  rejected_count: 0,
  pending_amount: 0,
  approved_amount: 0,
  instant_count: 0,
  t1_count: 0,
  t1_holding_count: 0,
  t1_holding_amount: 0,
  approved_charge_total: 0
};

export function AdminQRRequests() {
  const initialCache = getCache(
    makeCacheKey('admin_qr_requests', {
      page: 1,
      status: 'all',
      qrType: 'all',
      search: '',
      dateFilter: 'ALL_TIME',
      customStart: '',
      customEnd: ''
    })
  );
  const [requests, setRequests] = useState(() => {
    if (Array.isArray(initialCache?.rows)) return initialCache.rows;
    try {
      const stored = localStorage.getItem('09pay_payment_requests');
      return stored ? JSON.parse(stored) : [];
    } catch (e) {
      return [];
    }
  });
  const [users, setUsers] = useState(() => initialCache?.users || []);
  const [commissionLogs, setCommissionLogs] = useState(() => initialCache?.commissionLogs || []);
  const [expandedReasonId, setExpandedReasonId] = useState(null);
  const [loading, setLoading] = useState(() => !initialCache && requests.length === 0);
  const [processingId, setProcessingId] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all'); // 'all', 'pending', 'approved', 'rejected'
  const [qrTypeFilter, setQrTypeFilter] = useState('all'); // 'all', 'instant', 't1'
  const [dateFilter, setDateFilter] = useState('ALL_TIME');
  const [customStartDate, setCustomStartDate] = useState('');
  const [customEndDate, setCustomEndDate] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 25;
  const [totalCount, setTotalCount] = useState(() => Number(initialCache?.totalCount || 0));
  const [summaryStats, setSummaryStats] = useState(() => initialCache?.summaryStats || DEFAULT_QR_SUMMARY);
  const [previewImage, setPreviewImage] = useState(null);
  const [loadingProofId, setLoadingProofId] = useState(null);
  const [alertMsg, setAlertMsg] = useState(null);
  const [rejectTarget, setRejectTarget] = useState(null);
  const actionLockRef = useRef(new Set());

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(searchQuery);
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [searchQuery]);

  const loadRequests = async (
    showLoading = false,
    targetPage = page,
    targetStatus = statusFilter,
    targetSearch = debouncedSearch,
    targetType = qrTypeFilter,
    refreshAux = false,
    targetDateFilter = dateFilter,
    targetCustomStart = customStartDate,
    targetCustomEnd = customEndDate
  ) => {
    try {
      const key = makeCacheKey('admin_qr_requests', {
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
        if (cached.users?.length) setUsers(cached.users);
        if (cached.commissionLogs?.length) setCommissionLogs(cached.commissionLogs);
        setLoading(false);
      } else if (showLoading && requests.length === 0) {
        setLoading(true);
      }
      await settleDueT1Payments().catch(() => null);
      const [pageRes, statsRes] = await Promise.all([
        fetchPaymentRequestsPaginated({
          userId: null,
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
          userId: null,
          dateFilter: targetDateFilter,
          customStart: targetCustomStart,
          customEnd: targetCustomEnd
        })
      ]);

      const nextRows = Array.isArray(pageRes?.rows) ? pageRes.rows : requests;
      const nextTotal = Number(pageRes?.totalCount || 0);
      if (Array.isArray(pageRes?.rows)) {
        setRequests(pageRes.rows);
        setTotalCount(nextTotal);
      }
      if (statsRes) {
        setSummaryStats(statsRes);
      }

      let nextUsers = users;
      let nextLogs = commissionLogs;
      const shouldFetchAux = users.length === 0 || showLoading || refreshAux;
      if (shouldFetchAux) {
        const [usersRes, logsRes] = await Promise.all([
          fetchUsersList().catch(() => ({ data: [] })),
          fetchCommissionLogs().catch(() => [])
        ]);
        if (usersRes?.data) {
          nextUsers = usersRes.data;
          setUsers(usersRes.data);
        }
        if (logsRes) {
          nextLogs = logsRes;
          setCommissionLogs(logsRes);
        }
      }

      setCache(key, {
        rows: nextRows,
        totalCount: nextTotal,
        summaryStats: statsRes || summaryStats,
        users: nextUsers,
        commissionLogs: nextLogs
      });
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRequests(requests.length === 0, page, statusFilter, debouncedSearch, qrTypeFilter);
  }, [page, statusFilter, debouncedSearch, qrTypeFilter, dateFilter, customStartDate, customEndDate]);

  useEffect(() => {
    const handleUpdate = () => loadRequests(false, page, statusFilter, debouncedSearch, qrTypeFilter);
    window.addEventListener('09pay-qr-requests-updated', handleUpdate);
    window.addEventListener('storage', handleUpdate);

    // 1. BroadcastChannel for instant same-browser cross-tab messaging
    let bc = null;
    try {
      bc = new BroadcastChannel('09pay_realtime_qr');
      bc.onmessage = (event) => {
        if (event.data && event.data.type === 'NEW_QR_REQUEST') {
          loadRequests(false, page, statusFilter, debouncedSearch, qrTypeFilter);
        }
      };
    } catch (e) {}

    // 2. Supabase Realtime Listener across devices
    let channel = null;
    if (supabase) {
      channel = supabase
        .channel('admin-qr-requests-realtime')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'payment_requests' }, () => {
          loadRequests(false, page, statusFilter, debouncedSearch, qrTypeFilter);
        })
        .subscribe();
    }

    // 3. Lightweight 30s background fallback
    const pollTimer = setInterval(() => {
      loadRequests(false, page, statusFilter, debouncedSearch, qrTypeFilter);
    }, 30000);

    return () => {
      window.removeEventListener('09pay-qr-requests-updated', handleUpdate);
      window.removeEventListener('storage', handleUpdate);
      clearInterval(pollTimer);
      if (bc) bc.close();
      if (channel && supabase) supabase.removeChannel(channel);
    };
  }, [page, statusFilter, debouncedSearch, qrTypeFilter, dateFilter, customStartDate, customEndDate]);

  const handleViewProof = async (req) => {
    if (req.proof_image_url) {
      setPreviewImage(req.proof_image_url);
      return;
    }
    try {
      setLoadingProofId(req.id);
      const img = await fetchPaymentProofImage(req.id);
      if (img) {
        setPreviewImage(img);
      } else {
        setAlertMsg({ type: 'error', text: 'Screenshot proof not found for this request.' });
      }
    } catch (e) {
      setAlertMsg({ type: 'error', text: 'Unable to load proof screenshot.' });
    } finally {
      setLoadingProofId(null);
    }
  };

  const handleApprove = async (req) => {
    const reqKey = String(req.id);
    if (processingId === req.id || actionLockRef.current.has(reqKey) || req.status !== 'pending') {
      return;
    }

    const isT1Req = String(req.qr_type || 'instant').toLowerCase() === 't1';
    const confirmMsg = isT1Req
      ? `Approve T+1 QR ₹${req.amount} payment from ${req.user_name}?\nNet amount will be held in user's T+1 Wallet until Next Day 11:00 AM IST.`
      : `Approve ₹${req.amount} payment from ${req.user_name}? Wallet will be credited after deducting QR charge.`;

    if (!window.confirm(confirmMsg)) {
      return;
    }

    if (actionLockRef.current.has(reqKey)) return;
    actionLockRef.current.add(reqKey);

    try {
      setProcessingId(req.id);
      setAlertMsg(null);
      const res = await approvePaymentRequest(req.id);

      if (res.success) {
        setAlertMsg({
          type: 'success',
          text: res.qrType === 't1'
            ? `T+1 Payment Approved! ₹${res.netAmount} credited to ${req.user_name}'s T+1 Wallet (${res.chargePercent}% T+1 fee deducted, auto-credits Next Day 11:00 AM IST).`
            : `Payment Approved! ₹${res.netAmount} credited to ${req.user_name}'s wallet (${res.chargePercent}% charge deducted).`
        });
        loadRequests(false, page, statusFilter, debouncedSearch, qrTypeFilter, true);
      }
    } catch (err) {
      setAlertMsg({ type: 'error', text: err.message || 'Error approving payment' });
      loadRequests();
    } finally {
      actionLockRef.current.delete(reqKey);
      setProcessingId(null);
    }
  };

  const handleConfirmReject = async (req, reasonRemark) => {
    const reqKey = String(req.id);
    if (processingId === req.id || actionLockRef.current.has(reqKey) || req.status !== 'pending') {
      return;
    }
    actionLockRef.current.add(reqKey);

    try {
      setProcessingId(req.id);
      setAlertMsg(null);
      const res = await rejectPaymentRequest(req.id, reasonRemark);

      if (res.success) {
        setAlertMsg({ type: 'success', text: `Payment request from ${req.user_name} rejected (${reasonRemark}).` });
        loadRequests(false, page, statusFilter, debouncedSearch, qrTypeFilter, true);
      }
    } catch (err) {
      setAlertMsg({ type: 'error', text: err.message || 'Error rejecting payment' });
      loadRequests();
    } finally {
      actionLockRef.current.delete(reqKey);
      setProcessingId(null);
    }
  };

  const filteredRequests = requests;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const pendingCount = Number(summaryStats.pending_count || 0);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      {/* Page Header */}
      <div className="page-header" style={{ marginBottom: 0 }}>
        <div>
          <h1 className="page-title">QR Payment Requests</h1>
          <p className="page-subtitle">Verify 12-digit UTR numbers, lazy-loaded screenshots, and approve wallet credits</p>
        </div>
        <button className="btn-secondary" onClick={() => loadRequests(true, page, statusFilter, debouncedSearch, qrTypeFilter)} disabled={loading} style={{ width: 'auto' }}>
          <RefreshCw size={16} className={loading ? 'spin' : ''} />
          Refresh
        </button>
      </div>

      {/* Database-Level Summary Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '1.15rem' }}>
        <div className="glass-card stat-card" style={{ borderLeft: '4px solid var(--accent-emerald)' }}>
          <div className="stat-header">
            <span className="stat-label">Approved QR Volume</span>
            <div className="stat-icon emerald"><CheckCircle2 size={20} /></div>
          </div>
          <div className="stat-value" style={{ color: 'var(--accent-emerald)' }}>
            ₹{Number(summaryStats.approved_amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
          </div>
          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
            {Number(summaryStats.approved_count || 0)} approved
            {Number(summaryStats.t1_holding_amount || 0) > 0 && (
              <span style={{ color: '#fbbf24', fontWeight: 700 }}>
                {' '}• T+1 Hold: ₹{Number(summaryStats.t1_holding_amount || 0).toLocaleString('en-IN')}
              </span>
            )}
          </div>
        </div>

        <div className="glass-card stat-card" style={{ borderLeft: '4px solid var(--accent-amber)' }}>
          <div className="stat-header">
            <span className="stat-label">QR Charges Collected</span>
            <div className="stat-icon amber"><TrendingUp size={20} /></div>
          </div>
          <div className="stat-value" style={{ color: 'var(--accent-amber)' }}>
            ₹{Number(summaryStats.approved_charge_total || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
          </div>
          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
            Calculated at DB level
          </div>
        </div>

        <div className="glass-card stat-card" style={{ borderLeft: '4px solid #38bdf8' }}>
          <div className="stat-header">
            <span className="stat-label">Pending Approval</span>
            <div className="stat-icon cyan"><Clock size={20} /></div>
          </div>
          <div className="stat-value" style={{ color: '#38bdf8' }}>
            {pendingCount}
          </div>
          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
            ₹{Number(summaryStats.pending_amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })} awaiting
          </div>
        </div>

        <div className="glass-card stat-card" style={{ borderLeft: '4px solid var(--accent-rose)' }}>
          <div className="stat-header">
            <span className="stat-label">Rejected Requests</span>
            <div className="stat-icon rose"><XCircle size={20} /></div>
          </div>
          <div className="stat-value" style={{ color: 'var(--accent-rose)' }}>
            {Number(summaryStats.rejected_count || 0)}
          </div>
          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
            Total entries: {Number(summaryStats.total_count || 0)}
          </div>
        </div>
      </div>

      {alertMsg && (
        <div className={`alert-toast ${alertMsg.type}`}>
          {alertMsg.type === 'success' ? <CheckCircle2 size={18} /> : <AlertCircle size={18} />}
          <span>{alertMsg.text}</span>
        </div>
      )}

      {/* Main Requests Table Card */}
      <div className="glass-card table-card">
        <div className="table-controls" style={{ flexWrap: 'wrap' }}>
          {/* Search Box */}
          <div className="search-box">
            <div className="input-wrapper">
              <Search className="input-icon" size={18} />
              <input
                type="text"
                className="form-input"
                placeholder="Search UTR, name, or mobile..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>
          </div>

          {/* QR Type + Status Filter Tabs */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
            <select
              className="form-input no-icon"
              value={qrTypeFilter}
              onChange={(e) => { setQrTypeFilter(e.target.value); setPage(1); }}
              style={{ width: 'auto', padding: '0.45rem 0.75rem', fontSize: '0.82rem', cursor: 'pointer', fontWeight: 700 }}
            >
              <option value="all">All QR Types ({Number(summaryStats.total_count || 0)})</option>
              <option value="instant">Instant QR ({Number(summaryStats.instant_count || 0)})</option>
              <option value="t1">T+1 QR 11 AM ({Number(summaryStats.t1_count || 0)})</option>
            </select>

            <select
              className="form-input no-icon"
              value={statusFilter}
              onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
              style={{ width: 'auto', padding: '0.45rem 0.75rem', fontSize: '0.82rem', cursor: 'pointer', fontWeight: 700, height: 'auto' }}
            >
              <option value="all">All Status ({Number(summaryStats.total_count || 0)})</option>
              <option value="pending">Pending ({pendingCount})</option>
              <option value="approved">Approved ({Number(summaryStats.approved_count || 0)})</option>
              <option value="rejected">Rejected ({Number(summaryStats.rejected_count || 0)})</option>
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

        {/* Requests Table */}
        <div className="table-responsive">
          {loading ? (
            <div style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-muted)' }}>
              Loading Payment Requests...
            </div>
          ) : filteredRequests.length === 0 ? (
            <div style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-muted)' }}>
              No payment requests found.
            </div>
          ) : (
            <table className="custom-table">
              <thead>
                <tr>
                  <th>User Details</th>
                  <th>QR Type</th>
                  <th>Amount (₹)</th>
                  <th>User Charge (₹)</th>
                  <th>DS Charge (%)</th>
                  <th>MD Charge (%)</th>
                  <th>Admin Profit</th>
                  <th>12-Digit UTR Number</th>
                  <th>Card Last 4</th>
                  <th>Screenshot</th>
                  <th>Status</th>
                  <th style={{ minWidth: '180px' }}>Reason</th>
                  <th>Net Credit</th>
                  <th>Date & Time</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredRequests.map((req) => {
                  const isPending = req.status === 'pending';
                  const isApproved = req.status === 'approved';
                  const isRejected = req.status === 'rejected';

                  const amt = Number(req.amount || 0);
                  const net = Number(req.net_amount || 0);
                  const pct = Number(req.charge_percent || 0);
                  const chargeVal = (amt > 0 && net > 0 && net < amt) ? (amt - net) : (amt * pct / 100);

                  // Lookup parent DS and MD for this transaction
                  const userProf = users.find(u => String(u.id) === String(req.user_id) || String(u.mobile_number) === String(req.user_mobile));
                  const commLog = commissionLogs.find(l => String(l.payment_request_id) === String(req.id));

                  const isT1 = String(req.qr_type || 'instant').toLowerCase() === 't1';
                  const isHoldingT1 = isT1 && isApproved && req.settlement_status === 'holding';
                  const dsProf = commLog?.ds_name
                    ? { full_name: commLog.ds_name, qr_charge_percent: commLog.ds_charge_percent, qr_t1_charge_percent: commLog.ds_charge_percent }
                    : users.find(u => String(u.id) === String(userProf?.assigned_ds_id || userProf?.parent_id));

                  const mdProf = commLog?.md_name
                    ? { full_name: commLog.md_name, qr_charge_percent: commLog.md_charge_percent, qr_t1_charge_percent: commLog.md_charge_percent }
                    : users.find(u => String(u.id) === String(userProf?.assigned_md_id || dsProf?.assigned_md_id || dsProf?.parent_id));

                  const dsRate = commLog
                    ? commLog.ds_charge_percent
                    : (dsProf ? Number((isT1 ? dsProf.qr_t1_charge_percent : dsProf.qr_charge_percent) || 0) : null);
                  const mdRate = commLog
                    ? commLog.md_charge_percent
                    : (mdProf ? Number((isT1 ? mdProf.qr_t1_charge_percent : mdProf.qr_charge_percent) || 0) : null);

                  const dsProfitAmt = commLog ? commLog.ds_commission_earned : (dsRate !== null ? (amt * Math.max(0, pct - dsRate) / 100) : 0);
                  const mdProfitAmt = commLog ? commLog.md_commission_earned : (mdRate !== null && dsRate !== null ? (amt * Math.max(0, dsRate - mdRate) / 100) : 0);
                  const adminRate = mdRate !== null ? mdRate : (dsRate !== null ? dsRate : pct);
                  const adminProfitAmt = commLog?.admin_net_retained !== undefined && commLog?.admin_net_retained !== null
                    ? Number(commLog.admin_net_retained)
                    : Math.max(0, Number((chargeVal - Number(dsProfitAmt || 0) - Number(mdProfitAmt || 0)).toFixed(2)));

                  return (
                    <tr key={req.id}>
                      <td>
                        <div className="user-cell">
                          <div className="user-avatar">
                            {req.user_name?.charAt(0)?.toUpperCase() || 'U'}
                          </div>
                          <div>
                            <div style={{ fontWeight: 700 }}>{req.user_name}</div>
                            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                              {req.user_mobile}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td>
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            padding: '3px 9px',
                            borderRadius: '9999px',
                            fontSize: '0.72rem',
                            fontWeight: 800,
                            background: isT1 ? 'rgba(245, 158, 11, 0.16)' : 'rgba(6, 182, 212, 0.16)',
                            color: isT1 ? '#fbbf24' : '#22d3ee',
                            border: isT1 ? '1px solid rgba(245, 158, 11, 0.4)' : '1px solid rgba(6, 182, 212, 0.4)',
                            whiteSpace: 'nowrap'
                          }}
                        >
                          {isT1 ? <Clock size={11} /> : <Zap size={11} />}
                          {isT1 ? 'T+1 QR' : 'INSTANT QR'}
                        </span>
                        {isT1 && isApproved && (
                          <div style={{ fontSize: '0.67rem', marginTop: '3px', fontWeight: 700, color: isHoldingT1 ? '#fbbf24' : 'var(--accent-emerald)' }}>
                            {isHoldingT1 ? 'Holding (11 AM)' : 'Settled'}
                          </div>
                        )}
                      </td>

                      <td style={{ fontWeight: 800, fontSize: '1.05rem', color: 'var(--text-main)' }}>
                        ₹{amt.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </td>

                      <td>
                        <div style={{ fontWeight: 700, color: 'var(--accent-amber)', fontSize: '0.925rem' }}>
                          ₹{chargeVal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                          <span style={{ display: 'block', fontSize: '0.725rem', color: 'var(--text-muted)' }}>
                            ({pct}% charge)
                          </span>
                        </div>
                      </td>

                      {/* DS Charge Column */}
                      <td>
                        {dsProf ? (
                          <div>
                            <strong style={{ color: 'var(--accent-cyan)', fontSize: '0.9rem' }}>
                              {dsRate}%
                            </strong>
                            <div style={{ fontSize: '0.725rem', color: 'var(--accent-emerald)', fontWeight: 800 }}>
                              +₹{Number(dsProfitAmt || 0).toFixed(2)}
                            </div>
                            <div style={{ fontSize: '0.675rem', color: 'var(--text-dim)', marginTop: '2px' }}>
                              DS: {dsProf.full_name}
                            </div>
                          </div>
                        ) : (
                          <span style={{ fontSize: '0.8rem', color: 'var(--text-dim)' }}>-</span>
                        )}
                      </td>

                      {/* MD Charge Column */}
                      <td>
                        {mdProf ? (
                          <div>
                            <strong style={{ color: 'var(--accent-purple)', fontSize: '0.9rem' }}>
                              {mdRate}%
                            </strong>
                            <div style={{ fontSize: '0.725rem', color: 'var(--accent-emerald)', fontWeight: 800 }}>
                              +₹{Number(mdProfitAmt || 0).toFixed(2)}
                            </div>
                            <div style={{ fontSize: '0.675rem', color: 'var(--text-dim)', marginTop: '2px' }}>
                              MD: {mdProf.full_name}
                            </div>
                          </div>
                        ) : (
                          <span style={{ fontSize: '0.8rem', color: 'var(--text-dim)' }}>-</span>
                        )}
                      </td>

                      {/* Admin Profit Column */}
                      <td>
                        {isApproved ? (
                          <div>
                            <strong style={{ color: 'var(--accent-emerald)', fontSize: '0.95rem', fontFamily: 'var(--font-mono)' }}>
                              +₹{Number(adminProfitAmt || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </strong>
                            <span style={{ display: 'block', fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                              ({Number(adminRate || 0)}% retained)
                            </span>
                          </div>
                        ) : (
                          <span style={{ fontSize: '0.8rem', color: 'var(--text-dim)' }}>-</span>
                        )}
                      </td>


                      <td>
                        <span 
                          style={{ 
                            fontFamily: 'var(--font-mono)', 
                            fontWeight: 700, 
                            color: 'var(--accent-cyan)',
                            background: 'rgba(6, 182, 212, 0.12)',
                            padding: '4px 8px',
                            borderRadius: '6px',
                            border: '1px solid rgba(6, 182, 212, 0.3)'
                          }}
                        >
                          {req.utr_number}
                        </span>
                      </td>

                      <td style={{ fontFamily: 'var(--font-mono)' }}>
                        {req.last4_card ? `•••• ${req.last4_card}` : 'N/A'}
                      </td>

                      <td>
                        {req.proof_image_url || req.has_proof ? (
                          <button
                            className="btn-secondary"
                            style={{ padding: '0.35rem 0.75rem', fontSize: '0.75rem' }}
                            disabled={loadingProofId === req.id}
                            onClick={() => handleViewProof(req)}
                          >
                            <ImageIcon size={14} style={{ color: 'var(--accent-purple)' }} />
                            {loadingProofId === req.id ? 'Loading...' : 'View Proof'}
                          </button>
                        ) : (
                          <span style={{ fontSize: '0.8rem', color: 'var(--text-dim)' }}>No Proof</span>
                        )}
                      </td>

                      <td>
                        <span 
                          className={`role-tag ${isApproved ? 'user' : isPending ? 'admin' : 'admin'}`}
                          style={{
                            background: isApproved ? 'rgba(16, 185, 129, 0.2)' : isRejected ? 'rgba(244, 63, 94, 0.2)' : 'rgba(245, 158, 11, 0.2)',
                            color: isApproved ? 'var(--accent-emerald)' : isRejected ? 'var(--accent-rose)' : 'var(--accent-amber)',
                            borderColor: isApproved ? 'rgba(16, 185, 129, 0.4)' : isRejected ? 'rgba(244, 63, 94, 0.4)' : 'rgba(245, 158, 11, 0.4)'
                          }}
                        >
                          {req.status.toUpperCase()}
                        </span>
                      </td>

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

                      <td>
                        {isApproved ? (
                          <div style={{ fontSize: '0.85rem', color: isHoldingT1 ? '#fbbf24' : 'var(--accent-emerald)', fontWeight: 700 }}>
                            ₹{Number(req.net_amount).toFixed(2)}
                            <span style={{ display: 'block', fontSize: '0.7rem', color: 'var(--text-dim)' }}>
                              ({req.charge_percent}% charge{isHoldingT1 ? ' • T+1 Hold' : ''})
                            </span>
                          </div>
                        ) : (
                          <span style={{ color: 'var(--text-dim)', fontSize: '0.85rem' }}>-</span>
                        )}
                      </td>

                      <td style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                        {req.created_at ? new Date(req.created_at).toLocaleString('en-GB') : 'N/A'}
                      </td>

                      <td>
                        {isPending ? (
                          <div style={{ display: 'flex', gap: '0.4rem' }}>
                            <button
                              className="btn-add"
                              style={{ padding: '0.4rem 0.75rem', fontSize: '0.75rem', background: 'linear-gradient(135deg, var(--accent-emerald), #059669)' }}
                              onClick={() => handleApprove(req)}
                              disabled={processingId === req.id}
                            >
                              <CheckCircle2 size={14} />
                              Approve
                            </button>
                            <button
                              className="btn-logout"
                              style={{ padding: '0.4rem 0.75rem', fontSize: '0.75rem' }}
                              onClick={() => setRejectTarget(req)}
                              disabled={processingId === req.id}
                            >
                              <XCircle size={14} />
                              Reject
                            </button>
                          </div>
                        ) : (
                          <span style={{ fontSize: '0.8rem', color: 'var(--text-dim)' }}>Completed</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        {/* Pagination Controls */}
        {totalCount > 0 && (
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '1rem 1.25rem', borderTop: '1px solid var(--border-color)', flexWrap: 'wrap', gap: '0.75rem' }}>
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

      {/* INTERACTIVE PROOF IMAGE LIGHTBOX MODAL */}
      {previewImage && (
        <InteractiveImageModal
          imageUrl={previewImage}
          title="Payment Proof Screenshot"
          onClose={() => setPreviewImage(null)}
        />
      )}

      {/* REJECTION REASON DROPDOWN MODAL */}
      <RejectionModal
        isOpen={Boolean(rejectTarget)}
        onClose={() => setRejectTarget(null)}
        category="qr_request"
        targetItem={rejectTarget}
        title="Reject QR Payment Request"
        onConfirm={handleConfirmReject}
      />
    </div>
  );
}
