import React, { useState, useEffect, useRef } from 'react';
import {
  History,
  CheckCircle2,
  XCircle,
  Clock,
  Wallet,
  Search,
  RefreshCw,
  LayoutDashboard,
  QrCode,
  BarChart3,
  Receipt,
  Building2,
  Send,
  ShieldCheck,
  Eye,
  EyeOff,
  Calendar,
  ChevronDown,
  Check,
  CreditCard
} from 'lucide-react';
import {
  fetchOfflineBillsPaginated,
  fetchOfflineBillSummaryStats,
  fetchUserProfile,
  supabase
} from '../lib/supabase';
import { UserNavTabs, UserHistorySubTabs } from './UserNavTabs';
import { PaginationBar } from './PaginationBar';
import { DateRangeSelect, CustomDateRangeBar } from './DateRangeFilterDropdown';
import { getCache, setCache, makeCacheKey } from '../lib/queryCache';

const DEFAULT_USER_OFFLINE_SUMMARY = {
  total_count: 0,
  pending_count: 0,
  approved_count: 0,
  rejected_count: 0,
  pending_amount: 0,
  approved_amount: 0,
  rejected_amount: 0,
  approved_charge_total: 0
};

export function UserOfflineBillHistory({ currentUser, activeTab = 'history-offline', onNavigateTab, onLogout }) {
  const initialCache = currentUser?.id
    ? getCache(
        makeCacheKey('user_offline_bills', {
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
  const [requests, setRequests] = useState(() => initialCache?.rows || []);
  const [profile, setProfile] = useState(currentUser);
  const [loading, setLoading] = useState(() => !initialCache);
  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [expandedReasonId, setExpandedReasonId] = useState(null);
  const [page, setPage] = useState(1);
  const pageSize = 20;
  const [totalCount, setTotalCount] = useState(() => Number(initialCache?.totalCount || 0));
  const [summaryStats, setSummaryStats] = useState(() => initialCache?.summaryStats || DEFAULT_USER_OFFLINE_SUMMARY);

  // Date Filter State
  const [dateFilter, setDateFilter] = useState('ALL_TIME');
  const [customStartDate, setCustomStartDate] = useState('');
  const [customEndDate, setCustomEndDate] = useState('');

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(searchTerm);
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [searchTerm]);

  useEffect(() => {
    setPage(1);
  }, [statusFilter, dateFilter, customStartDate, customEndDate]);

  const loadData = async (showLoading = false) => {
    try {
      if (currentUser?.id) {
        const key = makeCacheKey('user_offline_bills', {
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
          setRequests(cached.rows || []);
          setTotalCount(Number(cached.totalCount || 0));
          if (cached.summaryStats) setSummaryStats(cached.summaryStats);
          setLoading(false);
        } else if (showLoading) {
          setLoading(true);
        }
        const [prof, pageRes, statsRes] = await Promise.all([
          fetchUserProfile(currentUser.id).catch(() => null),
          fetchOfflineBillsPaginated({
            userId: currentUser.id,
            status: statusFilter === 'ALL' ? 'all' : statusFilter.toLowerCase(),
            search: debouncedSearch,
            dateFilter,
            customStart: customStartDate,
            customEnd: customEndDate,
            page,
            pageSize
          }),
          fetchOfflineBillSummaryStats({
            userId: currentUser.id,
            dateFilter,
            customStart: customStartDate,
            customEnd: customEndDate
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
      console.error('Error loading offline bill history:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData(requests.length === 0);
  }, [currentUser?.id, page, statusFilter, debouncedSearch, dateFilter, customStartDate, customEndDate]);

  useEffect(() => {
    const handleUpdate = () => loadData(false);
    window.addEventListener('09pay-offline-requests-updated', handleUpdate);
    window.addEventListener('09pay-user-updated', handleUpdate);

    let bc = null;
    try {
      bc = new BroadcastChannel('09pay_realtime_offline');
      bc.onmessage = () => handleUpdate();
    } catch (e) {}

    let channel = null;
    if (supabase && currentUser?.id) {
      channel = supabase
        .channel(`user-offline-history-rt-${currentUser.id}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'offline_bill_requests' }, handleUpdate)
        .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'profiles' }, (payload) => {
          if (payload.new && payload.new.id === currentUser.id) {
            setProfile(payload.new);
          }
        })
        .subscribe();
    }

    return () => {
      window.removeEventListener('09pay-offline-requests-updated', handleUpdate);
      window.removeEventListener('09pay-user-updated', handleUpdate);
      if (bc) bc.close();
      if (channel && supabase) supabase.removeChannel(channel);
    };
  }, [currentUser?.id, page, statusFilter, debouncedSearch, dateFilter, customStartDate, customEndDate]);

  const filteredRequests = requests;
  const walletBalance = Number(profile?.wallet_balance || 0);
  const approvedCount = Number(summaryStats.approved_count || 0);
  const pendingCount = Number(summaryStats.pending_count || 0);
  const rejectedCount = Number(summaryStats.rejected_count || 0);

  const approvedTotal = Number(summaryStats.approved_amount || 0);
  const chargesTotal = Number(summaryStats.approved_charge_total || 0);
  const pendingTotal = Number(summaryStats.pending_amount || 0);
  const rejectedTotal = Number(summaryStats.rejected_amount || 0);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {/* Page Header */}
      <div
        className="page-header"
        style={{
          margin: 0,
          marginBottom: '1.25rem',
          padding: 0,
          display: 'flex',
          justifyContent: 'space-between',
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
            Offline Bill Request History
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
            Complete history of all your offline credit card / bill requests and approval statuses
          </p>
        </div>
      </div>

      {/* Split Layout: Left 320px + Right Nav & Content */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '320px 1fr',
          gap: '1.75rem',
          alignItems: 'start'
        }}
      >
        {/* Left Column */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem', width: '320px', flexShrink: 0 }}>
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

          <div className="glass-card" style={{ padding: '1.5rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', borderBottom: '1px solid var(--border-color)', paddingBottom: '0.75rem' }}>
              <h4 style={{ fontSize: '0.95rem', fontWeight: 800, margin: 0, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <BarChart3 size={18} style={{ color: 'var(--accent-cyan)' }} />
                Offline Payment Stats
              </h4>
              <span className="role-tag user" style={{ fontSize: '0.65rem', padding: '2px 8px' }}>Live</span>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.85rem' }}>
                <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>APPROVED OFFLINE BILLS</span>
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
                <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>TOTAL REQUESTS</span>
                <strong style={{ color: '#38bdf8', fontFamily: 'var(--font-mono)' }}>
                  {requests.length}
                </strong>
              </div>
            </div>
          </div>
        </div>

        {/* Right Column */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem', minWidth: 0 }}>
          {/* Main Navigation Tabs */}
          <UserNavTabs activeTab={activeTab} onNavigateTab={onNavigateTab} historyTarget="history-offline" />

          {/* History Sub-Tabs Navigation Bar */}
          <UserHistorySubTabs activeTab={activeTab} onNavigateTab={onNavigateTab} />

          {/* 4 Summary Cards */}
          <div className="grid-cards" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '1rem' }}>
            <div className="glass-card stat-card" style={{ borderLeft: '4px solid var(--accent-emerald)', padding: '1.25rem' }}>
              <div className="stat-header">
                <span className="stat-label">Approved</span>
                <div className="stat-icon emerald"><CheckCircle2 size={18} /></div>
              </div>
              <div className="stat-value" style={{ color: 'var(--accent-emerald)', fontSize: '1.4rem' }}>
                ₹{approvedTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                {approvedCount} Approved Requests
              </div>
            </div>

            <div className="glass-card stat-card" style={{ borderLeft: '4px solid var(--accent-cyan)', padding: '1.25rem' }}>
              <div className="stat-header">
                <span className="stat-label">Charges Paid</span>
                <div className="stat-icon cyan"><Wallet size={18} /></div>
              </div>
              <div className="stat-value" style={{ color: 'var(--accent-cyan)', fontSize: '1.4rem' }}>
                ₹{chargesTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                Slab / Custom fees
              </div>
            </div>

            <div className="glass-card stat-card" style={{ borderLeft: '4px solid var(--accent-amber)', padding: '1.25rem' }}>
              <div className="stat-header">
                <span className="stat-label">Pending</span>
                <div className="stat-icon amber"><Clock size={18} /></div>
              </div>
              <div className="stat-value" style={{ color: 'var(--accent-amber)', fontSize: '1.4rem' }}>
                ₹{pendingTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                {pendingCount} Pending Requests
              </div>
            </div>

            <div className="glass-card stat-card" style={{ borderLeft: '4px solid var(--accent-rose)', padding: '1.25rem' }}>
              <div className="stat-header">
                <span className="stat-label">Rejected</span>
                <div className="stat-icon rose"><XCircle size={18} /></div>
              </div>
              <div className="stat-value" style={{ color: 'var(--accent-rose)', fontSize: '1.4rem' }}>
                ₹{rejectedTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                {rejectedCount} Rejected Requests
              </div>
            </div>
          </div>

          {/* Offline Bill Request History Table */}
          <div className="glass-card table-card">
            <div className="table-controls">
              <div>
                <h3 style={{ fontSize: '1.15rem', fontWeight: 800, margin: 0, display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                  <Building2 size={20} style={{ color: 'var(--primary)' }} />
                  Offline Bill Request History ({totalCount})
                </h3>
              </div>

              <div style={{ display: 'flex', gap: '0.65rem', alignItems: 'center', flexWrap: 'wrap' }}>
                <div className="search-box" style={{ width: '205px', maxWidth: '100%', flexShrink: 0 }}>
                  <div className="input-wrapper">
                    <Search className="input-icon" size={16} />
                    <input
                      type="text"
                      className="form-input"
                      placeholder="Search bank, card, ID..."
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      style={{ paddingLeft: '2.2rem', fontSize: '0.82rem', height: 'auto' }}
                    />
                  </div>
                </div>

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

                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => loadData(true)}
                  disabled={loading}
                  style={{ width: 'auto', padding: '0.45rem 0.75rem', height: 'auto', flexShrink: 0 }}
                >
                  <RefreshCw size={14} className={loading ? 'spin' : ''} />
                </button>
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
                    <th>BANK NAME</th>
                    <th>CARD NUMBER</th>
                    <th>CUSTOMER NAME</th>
                    <th>AMOUNT (₹)</th>
                    <th>CHARGE (₹)</th>
                    <th>NET PAY (₹)</th>
                    <th>STATUS</th>
                    <th style={{ minWidth: '180px' }}>REASON</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <tr>
                      <td colSpan="9" style={{ textAlign: 'center', padding: '3rem 1rem', color: 'var(--text-muted)' }}>
                        Loading offline bill history...
                      </td>
                    </tr>
                  ) : filteredRequests.length === 0 ? (
                    <tr>
                      <td colSpan="9" style={{ textAlign: 'center', padding: '3rem 1rem', color: 'var(--text-muted)' }}>
                        <Building2 size={36} style={{ marginBottom: '0.5rem', opacity: 0.4 }} />
                        <p style={{ margin: 0 }}>No offline bill payment records found.</p>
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
                          <strong style={{ color: 'var(--text-main)' }}>{req.bank_name}</strong>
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
                                  gap: '4px'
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
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            <PaginationBar page={page} pageSize={pageSize} totalCount={totalCount} loading={loading} onPageChange={setPage} />
          </div>
        </div>
      </div>
    </div>
  );
}
