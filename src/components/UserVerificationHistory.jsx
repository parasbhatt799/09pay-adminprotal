import React, { useState, useEffect } from 'react';
import {
  History,
  CheckCircle2,
  XCircle,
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
  CreditCard
} from 'lucide-react';
import {
  fetchVerificationsPaginated,
  fetchVerificationSummaryStats,
  fetchUserProfile,
  supabase
} from '../lib/supabase';
import { UserNavTabs, UserHistorySubTabs } from './UserNavTabs';
import { PaginationBar } from './PaginationBar';
import { DateRangeSelect, CustomDateRangeBar } from './DateRangeFilterDropdown';
import { getCache, setCache, makeCacheKey } from '../lib/queryCache';

const DEFAULT_USER_VERIFY_SUMMARY = {
  total_count: 0,
  success_count: 0,
  failed_count: 0,
  user_fee_total: 0
};

export function UserVerificationHistory({ currentUser, activeTab = 'history-verify', onNavigateTab, onLogout }) {
  const initialCache = currentUser?.id
    ? getCache(
        makeCacheKey('user_verifications', {
          userId: currentUser.id,
          page: 1,
          status: 'all',
          search: '',
          dateFilter: 'ALL_TIME',
          customStart: '',
          customEnd: ''
        })
      )
    : null;
  const [verifications, setVerifications] = useState(() => initialCache?.rows || []);
  const [profile, setProfile] = useState(currentUser);
  const [loading, setLoading] = useState(() => !initialCache);
  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [dateFilter, setDateFilter] = useState('ALL_TIME');
  const [customStartDate, setCustomStartDate] = useState('');
  const [customEndDate, setCustomEndDate] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 20;
  const [totalCount, setTotalCount] = useState(() => Number(initialCache?.totalCount || 0));
  const [summaryStats, setSummaryStats] = useState(() => initialCache?.summaryStats || DEFAULT_USER_VERIFY_SUMMARY);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(searchTerm);
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [searchTerm]);

  const loadData = async (showLoading = false) => {
    try {
      if (currentUser?.id) {
        const key = makeCacheKey('user_verifications', {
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
          setVerifications(cached.rows || []);
          setTotalCount(Number(cached.totalCount || 0));
          if (cached.summaryStats) setSummaryStats(cached.summaryStats);
          setLoading(false);
        } else if (showLoading) {
          setLoading(true);
        }
        const [prof, pageRes, statsRes] = await Promise.all([
          fetchUserProfile(currentUser.id).catch(() => null),
          fetchVerificationsPaginated({
            userId: currentUser.id,
            status: statusFilter,
            search: debouncedSearch,
            dateFilter,
            customStart: customStartDate,
            customEnd: customEndDate,
            page,
            pageSize
          }),
          fetchVerificationSummaryStats({
            userId: currentUser.id,
            dateFilter,
            customStart: customStartDate,
            customEnd: customEndDate
          })
        ]);
        if (prof) setProfile(prof);
        const nextRows = pageRes?.rows || [];
        const nextTotal = Number(pageRes?.totalCount || 0);
        setVerifications(nextRows);
        setTotalCount(nextTotal);
        if (statsRes) setSummaryStats(statsRes);
        setCache(key, { rows: nextRows, totalCount: nextTotal, summaryStats: statsRes || null });
      }
    } catch (err) {
      console.error('Error loading bank verification history:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData(verifications.length === 0);
  }, [currentUser?.id, page, statusFilter, debouncedSearch, dateFilter, customStartDate, customEndDate]);

  useEffect(() => {
    const handleUpdate = () => loadData(false);
    window.addEventListener('09pay-verifications-updated', handleUpdate);
    window.addEventListener('09pay-user-updated', handleUpdate);

    let channel = null;
    if (supabase && currentUser?.id) {
      channel = supabase
        .channel(`user-verify-history-rt-${currentUser.id}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'payout_verifications' }, handleUpdate)
        .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'profiles' }, (payload) => {
          if (payload.new && payload.new.id === currentUser.id) {
            setProfile(payload.new);
          }
        })
        .subscribe();
    }

    return () => {
      window.removeEventListener('09pay-verifications-updated', handleUpdate);
      window.removeEventListener('09pay-user-updated', handleUpdate);
      if (channel && supabase) supabase.removeChannel(channel);
    };
  }, [currentUser?.id, page, statusFilter, debouncedSearch, dateFilter, customStartDate, customEndDate]);

  const walletBalance = Number(profile?.wallet_balance || 0);
  const verifiedCount = Number(summaryStats.success_count || 0);
  const failedCount = Number(summaryStats.failed_count || 0);
  const totalAttempts = Number(summaryStats.total_count || 0);
  const totalFeesPaid = Number(summaryStats.user_fee_total || 0);

  const filtered = verifications;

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
            Bank Verification History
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
            Complete history of your Penny Drop bank account verifications and fee deductions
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
              Available balance for instant bank payouts & verification
            </div>
          </div>

          <div className="glass-card" style={{ padding: '1.5rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', borderBottom: '1px solid var(--border-color)', paddingBottom: '0.75rem' }}>
              <h4 style={{ fontSize: '0.95rem', fontWeight: 800, margin: 0, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <BarChart3 size={18} style={{ color: 'var(--accent-cyan)' }} />
                Verification Stats
              </h4>
              <span className="role-tag user" style={{ fontSize: '0.65rem', padding: '2px 8px' }}>Live</span>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.85rem' }}>
                <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>VERIFIED ACCOUNTS</span>
                <strong style={{ color: 'var(--accent-emerald)', fontFamily: 'var(--font-mono)' }}>
                  {verifiedCount}
                </strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.85rem' }}>
                <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>FAILED ATTEMPTS</span>
                <strong style={{ color: 'var(--accent-rose)', fontFamily: 'var(--font-mono)' }}>
                  {failedCount}
                </strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.85rem' }}>
                <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>TOTAL VERIFY FEES</span>
                <strong style={{ color: '#38bdf8', fontFamily: 'var(--font-mono)' }}>
                  ₹{totalFeesPaid.toFixed(2)}
                </strong>
              </div>
            </div>
          </div>
        </div>

        {/* Right Column */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem', minWidth: 0 }}>
          {/* Main Navigation Tabs */}
          <UserNavTabs activeTab={activeTab} onNavigateTab={onNavigateTab} historyTarget="history-verify" />

          {/* History Sub-Tabs Navigation Bar */}
          <UserHistorySubTabs activeTab={activeTab} onNavigateTab={onNavigateTab} />

          {/* 4 Summary Cards */}
          <div className="grid-cards" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '1rem' }}>
            <div className="glass-card stat-card" style={{ borderLeft: '4px solid var(--accent-emerald)', padding: '1.25rem' }}>
              <div className="stat-header">
                <span className="stat-label">Verified</span>
                <div className="stat-icon emerald"><CheckCircle2 size={18} /></div>
              </div>
              <div className="stat-value" style={{ color: 'var(--accent-emerald)', fontSize: '1.4rem' }}>
                {verifiedCount}
              </div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                Successful Penny Drops
              </div>
            </div>

            <div className="glass-card stat-card" style={{ borderLeft: '4px solid #38bdf8', padding: '1.25rem' }}>
              <div className="stat-header">
                <span className="stat-label">Total Fees</span>
                <div className="stat-icon cyan"><Wallet size={18} /></div>
              </div>
              <div className="stat-value" style={{ color: '#38bdf8', fontSize: '1.4rem' }}>
                ₹{totalFeesPaid.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                Charged only on success
              </div>
            </div>

            <div className="glass-card stat-card" style={{ borderLeft: '4px solid var(--accent-rose)', padding: '1.25rem' }}>
              <div className="stat-header">
                <span className="stat-label">Failed</span>
                <div className="stat-icon rose"><XCircle size={18} /></div>
              </div>
              <div className="stat-value" style={{ color: 'var(--accent-rose)', fontSize: '1.4rem' }}>
                {failedCount}
              </div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                ₹0.00 fee charged
              </div>
            </div>

            <div className="glass-card stat-card" style={{ borderLeft: '4px solid var(--accent-purple)', padding: '1.25rem' }}>
              <div className="stat-header">
                <span className="stat-label">Total Attempts</span>
                <div className="stat-icon purple"><ShieldCheck size={18} /></div>
              </div>
              <div className="stat-value" style={{ color: 'var(--accent-purple)', fontSize: '1.4rem' }}>
                {totalAttempts}
              </div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                All verification checks
              </div>
            </div>
          </div>

          {/* Verification History Table */}
          <div className="glass-card table-card">
            <div style={{ padding: '1.25rem 1.5rem', borderBottom: '1px solid var(--border-color)', display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '1rem' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <ShieldCheck size={18} style={{ color: '#a855f7' }} />
                  Bank Verification Logs ({totalCount})
                </h3>
                <p style={{ margin: '0.25rem 0 0 0', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                  History of Penny Drop account checks, verified bank holder names & fees
                </p>
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.65rem', alignItems: 'center' }}>
                <div className="input-wrapper" style={{ width: '215px', maxWidth: '100%', flexShrink: 0 }}>
                  <Search className="input-icon" size={16} />
                  <input
                    type="text"
                    className="form-input"
                    placeholder="Search Name, A/C, IFSC, UTR..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    style={{ fontSize: '0.82rem', padding: '0.45rem 0.75rem 0.45rem 2.2rem', height: 'auto' }}
                  />
                </div>

                <select
                  className="form-input no-icon"
                  value={statusFilter}
                  onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
                  style={{ width: 'auto', fontSize: '0.82rem', padding: '0.45rem 0.75rem', fontWeight: 700, cursor: 'pointer', height: 'auto', flexShrink: 0 }}
                >
                  <option value="all">All Status</option>
                  <option value="success">Verified</option>
                  <option value="failed">Failed</option>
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
                  style={{ width: 'auto', padding: '0.45rem 0.75rem', fontSize: '0.82rem', height: 'auto', flexShrink: 0 }}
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
              {loading ? (
                <div style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                  Loading bank verification history...
                </div>
              ) : filtered.length === 0 ? (
                <div style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                  No bank verification records found.
                </div>
              ) : (
                <table className="custom-table">
                  <thead>
                    <tr>
                      <th>Date & Ref ID</th>
                      <th>Account & IFSC</th>
                      <th>Name at Bank</th>
                      <th>UTR</th>
                      <th>Fee Deducted</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((v) => (
                      <tr key={v.client_reference_id || v.id}>
                        <td>
                          <div style={{ fontSize: '0.8rem', fontWeight: 600 }}>
                            {v.created_at ? new Date(v.created_at).toLocaleString('en-IN') : ''}
                          </div>
                          <div style={{ fontSize: '0.72rem', fontFamily: 'var(--font-mono)', color: 'var(--text-muted)' }}>
                            {v.client_reference_id || v.reference_id || '—'}
                          </div>
                        </td>

                        <td>
                          <div style={{ fontFamily: 'var(--font-mono)', fontWeight: 700, color: 'var(--accent-cyan)' }}>
                            {v.account_number}
                          </div>
                          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                            {v.ifsc_code}{v.bank_name ? ` • ${v.bank_name}` : ''}
                          </div>
                        </td>

                        <td>
                          <div style={{ fontWeight: 700, color: '#fff' }}>
                            {v.name_at_bank || '—'}
                          </div>
                          <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                            {v.account_status || (v.status === 'success' ? 'ACTIVE' : 'FAILED')}
                          </div>
                        </td>

                        <td>
                          <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.78rem', color: v.utr ? 'var(--accent-emerald)' : 'var(--text-dim)' }}>
                            {v.utr || '—'}
                          </span>
                        </td>

                        <td>
                          <strong style={{ fontFamily: 'var(--font-mono)', color: Number(v.user_charge_deducted || 0) > 0 ? 'var(--accent-amber)' : 'var(--text-muted)' }}>
                            ₹{Number(v.user_charge_deducted || 0).toFixed(2)}
                          </strong>
                        </td>

                        <td>
                          {v.status === 'success' ? (
                            <span className="status-badge approved"><CheckCircle2 size={13} /> VERIFIED</span>
                          ) : (
                            <span className="status-badge rejected"><XCircle size={13} /> FAILED</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
            <PaginationBar page={page} pageSize={pageSize} totalCount={totalCount} loading={loading} onPageChange={setPage} />
          </div>
        </div>
      </div>
    </div>
  );
}
