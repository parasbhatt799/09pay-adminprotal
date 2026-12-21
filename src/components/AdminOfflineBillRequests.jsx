import React, { useState, useEffect, useRef } from 'react';
import { 
  Building2, 
  CheckCircle2, 
  XCircle, 
  Clock, 
  Search, 
  RefreshCw, 
  CreditCard, 
  User, 
  AlertCircle,
  Sparkles,
  BarChart3,
  Eye,
  EyeOff
} from 'lucide-react';
import {
  fetchOfflineBillsPaginated,
  fetchOfflineBillSummaryStats,
  approveOfflineBillRequest,
  rejectOfflineBillRequest,
  getOfflineBillServiceEnabled,
  fetchOfflineBillSettings,
  saveOfflineBillSettings,
  supabase
} from '../lib/supabase';
import { RejectionModal } from './RejectionModal';
import { PaginationBar } from './PaginationBar';
import { DateRangeSelect, CustomDateRangeBar } from './DateRangeFilterDropdown';
import { ServiceTogglePill, ServiceToggleToast, useServiceToast } from './ServiceTogglePill';
import { getCache, setCache, makeCacheKey } from '../lib/queryCache';

const DEFAULT_OFFLINE_SUMMARY = {
  total_count: 0,
  pending_count: 0,
  approved_count: 0,
  rejected_count: 0
};

export function AdminOfflineBillRequests() {
  const initialCache = getCache(
    makeCacheKey('admin_offline_bills', {
      page: 1,
      status: 'ALL',
      search: '',
      dateFilter: 'ALL_TIME',
      customStart: '',
      customEnd: ''
    })
  );
  const [requests, setRequests] = useState(() => initialCache?.rows || []);
  const [loading, setLoading] = useState(() => !initialCache);
  const [actionLoadingId, setActionLoadingId] = useState(null);
  const [expandedReasonId, setExpandedReasonId] = useState(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [dateFilter, setDateFilter] = useState('ALL_TIME');
  const [customStartDate, setCustomStartDate] = useState('');
  const [customEndDate, setCustomEndDate] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 25;
  const [totalCount, setTotalCount] = useState(() => Number(initialCache?.totalCount || 0));
  const [summaryStats, setSummaryStats] = useState(() => initialCache?.summaryStats || DEFAULT_OFFLINE_SUMMARY);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [rejectTarget, setRejectTarget] = useState(null);
  const [isOfflineServiceOn, setIsOfflineServiceOn] = useState(() => getOfflineBillServiceEnabled());
  const [togglingService, setTogglingService] = useState(false);
  const { toast: serviceToast, showToast: showServiceToast, clearToast: clearServiceToast } = useServiceToast(2500);
  const actionLockRef = useRef(new Set());

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(searchTerm);
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [searchTerm]);

  const loadRequests = async (
    showLoading = false,
    targetPage = page,
    targetStatus = statusFilter,
    targetSearch = debouncedSearch,
    targetDateFilter = dateFilter,
    targetCustomStart = customStartDate,
    targetCustomEnd = customEndDate
  ) => {
    try {
      const key = makeCacheKey('admin_offline_bills', {
        page: targetPage,
        status: targetStatus,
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
        if (cached.settings) setIsOfflineServiceOn(cached.settings.is_offline_bill_enabled !== false);
        setLoading(false);
      } else if (showLoading) {
        setLoading(true);
      }
      setErrorMsg('');
      const [pageRes, statsRes, settingsRes] = await Promise.all([
        fetchOfflineBillsPaginated({
          userId: null,
          status: targetStatus === 'ALL' ? 'all' : targetStatus.toLowerCase(),
          search: targetSearch,
          dateFilter: targetDateFilter,
          customStart: targetCustomStart,
          customEnd: targetCustomEnd,
          page: targetPage,
          pageSize
        }),
        fetchOfflineBillSummaryStats({
          userId: null,
          dateFilter: targetDateFilter,
          customStart: targetCustomStart,
          customEnd: targetCustomEnd
        }),
        fetchOfflineBillSettings().catch(() => null)
      ]);
      const nextRows = pageRes?.rows || [];
      const nextTotal = Number(pageRes?.totalCount || 0);
      setRequests(nextRows);
      setTotalCount(nextTotal);
      if (statsRes) setSummaryStats(statsRes);
      if (settingsRes) setIsOfflineServiceOn(settingsRes.is_offline_bill_enabled !== false);
      setCache(key, {
        rows: nextRows,
        totalCount: nextTotal,
        summaryStats: statsRes || null,
        settings: settingsRes || null
      });
    } catch (err) {
      setErrorMsg(err.message || 'Failed to fetch offline bill requests.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRequests(requests.length === 0, page, statusFilter, debouncedSearch);
  }, [page, statusFilter, debouncedSearch, dateFilter, customStartDate, customEndDate]);

  useEffect(() => {
    const handleUpdate = () => loadRequests(false, page, statusFilter, debouncedSearch);
    window.addEventListener('09pay-offline-requests-updated', handleUpdate);
    window.addEventListener('storage', handleUpdate);

    let bc = null;
    try {
      bc = new BroadcastChannel('09pay_realtime_offline');
      bc.onmessage = (event) => {
        if (event.data && event.data.type === 'NEW_OFFLINE_REQUEST') {
          handleUpdate();
        }
      };
    } catch (e) {}

    let channel = null;
    if (supabase) {
      channel = supabase
        .channel('admin-offline-requests-realtime')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'offline_bill_requests' }, handleUpdate)
        .subscribe();
    }

    const pollTimer = setInterval(handleUpdate, 30000);

    return () => {
      window.removeEventListener('09pay-offline-requests-updated', handleUpdate);
      window.removeEventListener('storage', handleUpdate);
      clearInterval(pollTimer);
      if (bc) bc.close();
      if (channel && supabase) supabase.removeChannel(channel);
    };
  }, [page, statusFilter, debouncedSearch, dateFilter, customStartDate, customEndDate]);

  const handleApprove = async (id) => {
    const key = String(id);
    if (actionLoadingId === id || actionLockRef.current.has(key)) return;
    actionLockRef.current.add(key);

    try {
      setActionLoadingId(id);
      setErrorMsg('');
      setSuccessMsg('');
      await approveOfflineBillRequest(id);
      setSuccessMsg('Offline bill request approved successfully!');
      loadRequests();
    } catch (err) {
      setErrorMsg(err.message || 'Failed to approve request.');
      loadRequests();
    } finally {
      actionLockRef.current.delete(key);
      setActionLoadingId(null);
    }
  };

  const handleConfirmReject = async (req, reasonRemark) => {
    const key = String(req.id);
    if (actionLoadingId === req.id || actionLockRef.current.has(key) || req.status !== 'pending') return;
    actionLockRef.current.add(key);

    try {
      setActionLoadingId(req.id);
      setErrorMsg('');
      setSuccessMsg('');
      const res = await rejectOfflineBillRequest(req.id, reasonRemark);
      const refundNote = res?.refundedAmount ? ` ₹${Number(res.refundedAmount).toFixed(2)} refunded to user wallet.` : '';
      setSuccessMsg(`Offline bill request rejected (${reasonRemark}).${refundNote}`);
      loadRequests();
    } catch (err) {
      setErrorMsg(err.message || 'Failed to reject request.');
      loadRequests();
    } finally {
      actionLockRef.current.delete(key);
      setActionLoadingId(null);
    }
  };

  const handleToggleOfflineService = async () => {
    if (togglingService) return;
    const nextState = !isOfflineServiceOn;
    setIsOfflineServiceOn(nextState);
    setTogglingService(true);
    setErrorMsg('');
    try {
      await saveOfflineBillSettings({ isOfflineBillEnabled: nextState });
      showServiceToast(
        nextState
          ? 'Offline Bill Pay service is now ON!'
          : 'Offline Bill Pay service is now OFF!',
        nextState ? 'success' : 'off'
      );
    } catch (err) {
      showServiceToast(err.message || 'Failed to update Offline Bill Pay service status.', 'error');
    } finally {
      setTogglingService(false);
    }
  };

  const filteredRequests = requests;
  const pendingCount = Number(summaryStats.pending_count || 0);
  const approvedCount = Number(summaryStats.approved_count || 0);
  const rejectedCount = Number(summaryStats.rejected_count || 0);

  return (
    <div className="dashboard-content" style={{ display: 'flex', flexDirection: 'column', gap: '1.75rem' }}>
      {/* Top Banner */}
      <div 
        className="glass-card" 
        style={{ 
          padding: '1.75rem 2rem', 
          display: 'flex', 
          justifyContent: 'space-between', 
          alignItems: 'center', 
          flexWrap: 'wrap', 
          gap: '1.25rem',
          background: 'linear-gradient(135deg, rgba(15, 23, 42, 0.9) 0%, rgba(30, 41, 59, 0.8) 100%)',
          borderLeft: '4px solid var(--primary)'
        }}
      >
        <div>
          <h2 style={{ fontSize: '1.6rem', fontWeight: 900, color: 'var(--text-main)', margin: '0 0 0.35rem 0', display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
            <Building2 size={26} style={{ color: 'var(--primary)' }} />
            Offline Bill Requests
          </h2>
          <p style={{ margin: 0, fontSize: '0.875rem', color: 'var(--text-muted)' }}>
            Review, approve or reject offline bill payment requests submitted by users
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          <ServiceTogglePill
            enabled={isOfflineServiceOn}
            loading={togglingService}
            onToggle={handleToggleOfflineService}
            label="Offline Bill"
            title={isOfflineServiceOn ? 'Click to turn Offline Bill Pay OFF for users' : 'Click to turn Offline Bill Pay ON for users'}
          />

          <button 
            className="btn-secondary" 
            onClick={() => loadRequests(true, page, statusFilter, debouncedSearch)} 
            disabled={loading}
            style={{ width: 'auto', fontSize: '0.85rem', padding: '0.55rem 1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}
          >
            <RefreshCw size={16} className={loading ? 'spin' : ''} />
            <span>Refresh List</span>
          </button>
        </div>
      </div>

      <ServiceToggleToast toast={serviceToast} onClose={clearServiceToast} />

      {errorMsg && (
        <div className="alert-toast error">
          <AlertCircle size={18} />
          <span>{errorMsg}</span>
        </div>
      )}

      {successMsg && (
        <div className="alert-toast success">
          <CheckCircle2 size={18} />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Summary Cards */}
      <div className="grid-cards" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1.25rem' }}>
        <div className="glass-card stat-card" style={{ borderLeft: '4px solid var(--accent-amber)', padding: '1.25rem' }}>
          <div className="stat-header">
            <span className="stat-label">Pending Approval</span>
            <div className="stat-icon amber"><Clock size={20} /></div>
          </div>
          <div className="stat-value" style={{ color: 'var(--accent-amber)', fontSize: '1.8rem', fontWeight: 900 }}>
            {pendingCount}
          </div>
          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Requires action</div>
        </div>

        <div className="glass-card stat-card" style={{ borderLeft: '4px solid var(--accent-emerald)', padding: '1.25rem' }}>
          <div className="stat-header">
            <span className="stat-label">Approved Requests</span>
            <div className="stat-icon emerald"><CheckCircle2 size={20} /></div>
          </div>
          <div className="stat-value" style={{ color: 'var(--accent-emerald)', fontSize: '1.8rem', fontWeight: 900 }}>
            {approvedCount}
          </div>
          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Processed successfully</div>
        </div>

        <div className="glass-card stat-card" style={{ borderLeft: '4px solid var(--accent-rose)', padding: '1.25rem' }}>
          <div className="stat-header">
            <span className="stat-label">Rejected Requests</span>
            <div className="stat-icon rose"><XCircle size={20} /></div>
          </div>
          <div className="stat-value" style={{ color: 'var(--accent-rose)', fontSize: '1.8rem', fontWeight: 900 }}>
            {rejectedCount}
          </div>
          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Declined requests</div>
        </div>
      </div>

      {/* Main Table */}
      <div className="glass-card table-card">
        <div className="table-controls">
          <div>
            <h3 style={{ fontSize: '1.15rem', fontWeight: 800, margin: 0, display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
              <Building2 size={20} style={{ color: 'var(--primary)' }} />
              All Offline Requests ({totalCount})
            </h3>
          </div>

          <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center', flexWrap: 'wrap' }}>
            <select
              className="form-input no-icon"
              value={statusFilter}
              onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
              style={{ width: 'auto', padding: '0.45rem 0.75rem', fontSize: '0.82rem', cursor: 'pointer', fontWeight: 700, height: 'auto', flexShrink: 0 }}
            >
              <option value="ALL">All Status</option>
              <option value="PENDING">Pending</option>
              <option value="APPROVED">Approved</option>
              <option value="REJECTED">Rejected</option>
            </select>

            <DateRangeSelect
              value={dateFilter}
              onChange={(val) => { setDateFilter(val); setPage(1); }}
            />

            <div className="search-box" style={{ width: '250px', maxWidth: '100%', flexShrink: 0 }}>
              <div className="input-wrapper">
                <Search className="input-icon" size={16} />
                <input
                  type="text"
                  className="form-input"
                  placeholder="Search user, bank, card..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                />
              </div>
            </div>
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
          <table className="custom-table">
            <thead>
              <tr>
                <th>DATE & TIME</th>
                <th>USER DETAILS</th>
                <th>BANK NAME</th>
                <th>CARD NUMBER</th>
                <th>CUSTOMER NAME</th>
                <th>AMOUNT (₹)</th>
                <th>CHARGE (₹)</th>
                <th>NET PAY (₹)</th>
                <th>STATUS</th>
                <th style={{ minWidth: '180px' }}>REASON</th>
                <th>ACTIONS</th>
              </tr>
            </thead>
            <tbody>
              {filteredRequests.length === 0 ? (
                <tr>
                  <td colSpan="11" style={{ textAlign: 'center', padding: '3rem 1rem', color: 'var(--text-muted)' }}>
                    <Building2 size={36} style={{ marginBottom: '0.5rem', opacity: 0.4 }} />
                    <p style={{ margin: 0 }}>No offline bill payment requests found.</p>
                  </td>
                </tr>
              ) : (
                filteredRequests.map((req) => (
                  <tr key={req.id}>
                    <td>
                      {new Date(req.created_at || Date.now()).toLocaleString('en-IN', {
                        day: '2-digit',
                        month: 'short',
                        year: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit'
                      })}
                    </td>
                    <td>
                      <div>
                        <strong style={{ color: 'var(--text-main)', display: 'block' }}>{req.user_name || 'User'}</strong>
                        <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{req.user_mobile || 'N/A'}</span>
                      </div>
                    </td>
                    <td>
                      <strong style={{ color: 'var(--accent-cyan)' }}>{req.bank_name}</strong>
                    </td>
                    <td>
                      <code style={{ background: 'rgba(255,255,255,0.05)', padding: '2px 6px', borderRadius: '4px', fontSize: '0.8rem' }}>
                        {req.card_number}
                      </code>
                    </td>
                    <td>{req.customer_name}</td>
                    <td style={{ fontFamily: 'var(--font-mono)', fontWeight: 700 }}>
                      ₹{Number(req.amount).toLocaleString('en-IN')}
                    </td>
                    <td style={{ fontFamily: 'var(--font-mono)', color: 'var(--accent-amber)' }}>
                      ₹{Number(req.charge_amount || 0).toLocaleString('en-IN')}
                    </td>
                    <td style={{ fontFamily: 'var(--font-mono)', fontWeight: 800, color: 'var(--accent-emerald)' }}>
                      ₹{Number(req.net_amount || req.amount).toLocaleString('en-IN')}
                    </td>
                    <td>
                      <span className={`status-badge ${req.status}`}>
                        {req.status === 'approved' && <CheckCircle2 size={12} />}
                        {req.status === 'rejected' && <XCircle size={12} />}
                        {req.status === 'pending' && <Clock size={12} />}
                        {req.status?.toUpperCase()}
                      </span>
                    </td>
                    <td>
                      {req.status === 'rejected' && req.remark ? (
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
                      {req.status === 'pending' ? (
                        <div style={{ display: 'flex', gap: '0.4rem' }}>
                          <button
                            className="btn-primary"
                            onClick={() => handleApprove(req.id)}
                            disabled={actionLoadingId === req.id}
                            style={{ padding: '0.35rem 0.65rem', fontSize: '0.75rem', background: 'var(--accent-emerald)', border: 'none' }}
                          >
                            Approve
                          </button>
                          <button
                            className="btn-secondary"
                            onClick={() => setRejectTarget(req)}
                            disabled={actionLoadingId === req.id}
                            style={{ padding: '0.35rem 0.65rem', fontSize: '0.75rem', color: 'var(--accent-rose)', border: '1px solid var(--accent-rose)' }}
                          >
                            Reject
                          </button>
                        </div>
                      ) : (
                        <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Done</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <PaginationBar page={page} pageSize={pageSize} totalCount={totalCount} loading={loading} onPageChange={setPage} />
      </div>

      {/* REJECTION REASON DROPDOWN MODAL */}
      <RejectionModal
        isOpen={Boolean(rejectTarget)}
        onClose={() => setRejectTarget(null)}
        category="bill_payment"
        targetItem={rejectTarget}
        title="Reject Bill Payment Request"
        onConfirm={handleConfirmReject}
      />
    </div>
  );
}
