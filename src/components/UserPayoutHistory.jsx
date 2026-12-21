import React, { useState, useEffect, useRef } from 'react';
import {
  History,
  CheckCircle2,
  Clock,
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
  AlertCircle,
  ShieldCheck,
  CreditCard
} from 'lucide-react';
import {
  fetchPayoutsPaginated,
  fetchPayoutSummaryStats,
  fetchUserProfile,
  finalizePayoutAtomic,
  refundPayoutAtomic,
  supabase
} from '../lib/supabase';
import { checkUsePayPayoutStatus } from '../lib/usepay';
import { UserNavTabs, UserHistorySubTabs } from './UserNavTabs';
import { PaginationBar } from './PaginationBar';
import { DateRangeSelect, CustomDateRangeBar } from './DateRangeFilterDropdown';
import { getCache, setCache, makeCacheKey } from '../lib/queryCache';

const DEFAULT_USER_PAYOUT_SUMMARY = {
  total_count: 0,
  success_count: 0,
  pending_count: 0,
  failed_count: 0,
  success_amount: 0,
  pending_amount: 0,
  failed_amount: 0,
  user_charge_total: 0
};

export function UserPayoutHistory({ currentUser, activeTab = 'history-payout', onNavigateTab, onLogout }) {
  const initialCache = currentUser?.id
    ? getCache(
        makeCacheKey('user_payouts', {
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
  const [payouts, setPayouts] = useState(() => initialCache?.rows || []);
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
  const [summaryStats, setSummaryStats] = useState(() => initialCache?.summaryStats || DEFAULT_USER_PAYOUT_SUMMARY);
  const [checkingOrderId, setCheckingOrderId] = useState(null);
  const [bannerMsg, setBannerMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const checkLockRef = useRef(new Set());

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
        const key = makeCacheKey('user_payouts', {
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
          setPayouts(cached.rows || []);
          setTotalCount(Number(cached.totalCount || 0));
          if (cached.summaryStats) setSummaryStats(cached.summaryStats);
          setLoading(false);
        } else if (showLoading) {
          setLoading(true);
        }
        const [prof, pageRes, statsRes] = await Promise.all([
          fetchUserProfile(currentUser.id).catch(() => null),
          fetchPayoutsPaginated({
            userId: currentUser.id,
            status: statusFilter,
            search: debouncedSearch,
            dateFilter,
            customStart: customStartDate,
            customEnd: customEndDate,
            page,
            pageSize
          }),
          fetchPayoutSummaryStats({
            userId: currentUser.id,
            dateFilter,
            customStart: customStartDate,
            customEnd: customEndDate
          })
        ]);
        if (prof) setProfile(prof);
        const nextRows = pageRes?.rows || [];
        const nextTotal = Number(pageRes?.totalCount || 0);
        setPayouts(nextRows);
        setTotalCount(nextTotal);
        if (statsRes) setSummaryStats(statsRes);
        setCache(key, { rows: nextRows, totalCount: nextTotal, summaryStats: statsRes || null });
      }
    } catch (err) {
      console.error('Error loading payout history:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData(payouts.length === 0);
  }, [currentUser?.id, page, statusFilter, debouncedSearch, dateFilter, customStartDate, customEndDate]);

  useEffect(() => {
    const handleUpdate = () => loadData(false);
    window.addEventListener('09pay-payouts-updated', handleUpdate);
    window.addEventListener('09pay-user-updated', handleUpdate);

    let channel = null;
    if (supabase && currentUser?.id) {
      channel = supabase
        .channel(`user-payout-history-rt-${currentUser.id}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'payout_transactions' }, handleUpdate)
        .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'profiles' }, (payload) => {
          if (payload.new && payload.new.id === currentUser.id) {
            setProfile(payload.new);
          }
        })
        .subscribe();
    }

    return () => {
      window.removeEventListener('09pay-payouts-updated', handleUpdate);
      window.removeEventListener('09pay-user-updated', handleUpdate);
      if (channel && supabase) supabase.removeChannel(channel);
    };
  }, [currentUser?.id, page, statusFilter, debouncedSearch, dateFilter, customStartDate, customEndDate]);

  const handleCheckStatus = async (txn) => {
    const queryId = txn.order_id || txn.client_order_id;
    const lockKey = String(txn.client_order_id);
    if (!queryId || checkingOrderId === txn.client_order_id || checkLockRef.current.has(lockKey)) return;
    checkLockRef.current.add(lockKey);

    try {
      setCheckingOrderId(txn.client_order_id);
      setErrorMsg('');
      setBannerMsg('');

      const res = await checkUsePayPayoutStatus(queryId);
      const liveData = res?.data || {};
      const liveStatus = String(liveData.status || res?.status || '').toLowerCase();

      if (liveStatus === 'success') {
        await finalizePayoutAtomic({
          clientOrderId: txn.client_order_id,
          orderId: liveData.order_id || txn.order_id,
          status: 'success',
          utr: liveData.utr || txn.utr,
          apiBaseFee: Number(liveData.base_fee || 0),
          apiGst: Number(liveData.gst || 0),
          apiFee: Number(liveData.fee || 0),
          apiTotalDeducted: Number(liveData.total_deducted || 0),
          gatewayResponse: res
        });
        setBannerMsg(`Payout confirmed SUCCESS! UTR: ${liveData.utr || 'Updated'}`);
      } else if (liveStatus === 'failed') {
        const refRes = await refundPayoutAtomic({
          clientOrderId: txn.client_order_id,
          failureReason: res?.message || 'Transfer failed at banking gateway (Refunded)',
          gatewayResponse: res
        });
        if (refRes?.success) {
          if (refRes.new_wallet_balance !== undefined && refRes.new_wallet_balance !== null) {
            setProfile(prev => ({ ...prev, wallet_balance: refRes.new_wallet_balance }));
          }
          setErrorMsg(`Payout ${txn.client_order_id} failed. ₹${Number(refRes.refunded_amount || 0).toFixed(2)} refunded to your wallet.`);
        } else {
          setBannerMsg(refRes?.error || 'Payout already refunded.');
        }
      } else {
        setBannerMsg(`Order ${txn.client_order_id} is still PENDING at banking gateway.`);
      }

      loadData(false);
    } catch (err) {
      setErrorMsg(err.message || 'Failed to check payout status.');
    } finally {
      checkLockRef.current.delete(lockKey);
      setCheckingOrderId(null);
    }
  };

  const walletBalance = Number(profile?.wallet_balance || 0);
  const successCount = Number(summaryStats.success_count || 0);
  const pendingCount = Number(summaryStats.pending_count || 0);
  const failedCount = Number(summaryStats.failed_count || 0);

  const successTotal = Number(summaryStats.success_amount || 0);
  const pendingTotal = Number(summaryStats.pending_amount || 0);
  const failedTotal = Number(summaryStats.failed_amount || 0);
  const feesTotal = Number(summaryStats.user_charge_total || 0);

  const filtered = payouts;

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
            Bank Payout History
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
            Complete history of your 24x7 IMPS / NEFT bank payouts and live UTR status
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
        {/* Left Column: Wallet Card & Quick Stats */}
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
              Available balance for instant bank payouts & bill payments
            </div>
          </div>

          <div className="glass-card" style={{ padding: '1.5rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', borderBottom: '1px solid var(--border-color)', paddingBottom: '0.75rem' }}>
              <h4 style={{ fontSize: '0.95rem', fontWeight: 800, margin: 0, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <BarChart3 size={18} style={{ color: 'var(--accent-cyan)' }} />
                Payout Stats
              </h4>
              <span className="role-tag user" style={{ fontSize: '0.65rem', padding: '2px 8px' }}>Live</span>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.85rem' }}>
                <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>SUCCESSFUL PAYOUTS</span>
                <strong style={{ color: 'var(--accent-emerald)', fontFamily: 'var(--font-mono)' }}>
                  ₹{successTotal.toLocaleString('en-IN')}
                </strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.85rem' }}>
                <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>PENDING TRANSFERS</span>
                <strong style={{ color: 'var(--accent-amber)', fontFamily: 'var(--font-mono)' }}>
                  {pendingCount}
                </strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.85rem' }}>
                <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>TOTAL FEES PAID</span>
                <strong style={{ color: '#38bdf8', fontFamily: 'var(--font-mono)' }}>
                  ₹{feesTotal.toFixed(2)}
                </strong>
              </div>
            </div>
          </div>
        </div>

        {/* Right Column */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem', minWidth: 0 }}>
          {/* Main Navigation Tabs */}
          <UserNavTabs activeTab={activeTab} onNavigateTab={onNavigateTab} historyTarget="history-payout" />

          {/* History Sub-Tabs Navigation Bar */}
          <UserHistorySubTabs activeTab={activeTab} onNavigateTab={onNavigateTab} />

          {bannerMsg && (
            <div className="alert-toast success">
              <CheckCircle2 size={18} />
              <span>{bannerMsg}</span>
            </div>
          )}
          {errorMsg && (
            <div className="alert-toast error">
              <AlertCircle size={18} />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* 4 Summary Cards */}
          <div className="grid-cards" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '1rem' }}>
            <div className="glass-card stat-card" style={{ borderLeft: '4px solid var(--accent-emerald)', padding: '1.25rem' }}>
              <div className="stat-header">
                <span className="stat-label">Successful</span>
                <div className="stat-icon emerald"><CheckCircle2 size={18} /></div>
              </div>
              <div className="stat-value" style={{ color: 'var(--accent-emerald)', fontSize: '1.4rem' }}>
                ₹{successTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                {successCount} Completed Transfers
              </div>
            </div>

            <div className="glass-card stat-card" style={{ borderLeft: '4px solid var(--accent-cyan)', padding: '1.25rem' }}>
              <div className="stat-header">
                <span className="stat-label">Payout Fees</span>
                <div className="stat-icon cyan"><Wallet size={18} /></div>
              </div>
              <div className="stat-value" style={{ color: 'var(--accent-cyan)', fontSize: '1.4rem' }}>
                ₹{feesTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                Total slab charges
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
                {pendingCount} Pending Transfers
              </div>
            </div>

            <div className="glass-card stat-card" style={{ borderLeft: '4px solid var(--accent-rose)', padding: '1.25rem' }}>
              <div className="stat-header">
                <span className="stat-label">Failed / Refunded</span>
                <div className="stat-icon rose"><XCircle size={18} /></div>
              </div>
              <div className="stat-value" style={{ color: 'var(--accent-rose)', fontSize: '1.4rem' }}>
                ₹{failedTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                {failedCount} Failed Transfers
              </div>
            </div>
          </div>

          {/* Payout History Table Card */}
          <div className="glass-card table-card">
            <div style={{ padding: '1.25rem 1.5rem', borderBottom: '1px solid var(--border-color)', display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '1rem' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <Send size={18} style={{ color: '#38bdf8' }} />
                  My Payout History ({totalCount})
                </h3>
                <p style={{ margin: '0.25rem 0 0 0', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                  Detailed history of all your IMPS / NEFT payouts and bank UTR numbers
                </p>
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.65rem', alignItems: 'center' }}>
                <div className="input-wrapper" style={{ width: '215px', maxWidth: '100%', flexShrink: 0 }}>
                  <Search className="input-icon" size={16} />
                  <input
                    type="text"
                    className="form-input"
                    placeholder="Search Name, A/C, UTR..."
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
                  <option value="success">Success</option>
                  <option value="pending">Pending</option>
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
                  Loading your payout history...
                </div>
              ) : filtered.length === 0 ? (
                <div style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                  No payout records found.
                </div>
              ) : (
                <table className="custom-table">
                  <thead>
                    <tr>
                      <th>Date & Order ID</th>
                      <th>Beneficiary & Account</th>
                      <th>Mode</th>
                      <th>Amount & Fee</th>
                      <th>UTR</th>
                      <th>Status</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((txn) => (
                      <tr key={txn.client_order_id || txn.id}>
                        <td>
                          <div style={{ fontSize: '0.8rem', fontWeight: 600 }}>
                            {txn.created_at ? new Date(txn.created_at).toLocaleString('en-IN') : ''}
                          </div>
                          <div style={{ fontSize: '0.72rem', fontFamily: 'var(--font-mono)', color: 'var(--text-muted)' }}>
                            {txn.client_order_id}
                          </div>
                        </td>

                        <td>
                          <div style={{ fontWeight: 700 }}>{txn.beneficiary_name}</div>
                          <div style={{ fontSize: '0.75rem', fontFamily: 'var(--font-mono)', color: 'var(--accent-cyan)' }}>
                            {txn.account_number} ({txn.ifsc_code})
                          </div>
                        </td>

                        <td>
                          <span style={{ fontSize: '0.72rem', fontWeight: 800, padding: '2px 7px', borderRadius: '6px', background: 'rgba(56, 189, 248, 0.15)', color: '#38bdf8' }}>
                            {txn.transfer_mode || 'IMPS'}
                          </span>
                        </td>

                        <td>
                          <div style={{ fontWeight: 800, fontFamily: 'var(--font-mono)' }}>
                            ₹{Number(txn.amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                          </div>
                          <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                            Fee: ₹{Number(txn.user_charge || 0).toFixed(2)} • Total: ₹{Number(txn.user_total_deducted || 0).toFixed(2)}
                          </div>
                        </td>

                        <td>
                          <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.78rem', color: txn.utr ? 'var(--accent-emerald)' : 'var(--text-dim)' }}>
                            {txn.utr || '—'}
                          </span>
                        </td>

                        <td>
                          {txn.status === 'success' ? (
                            <span className="status-badge approved"><CheckCircle2 size={13} /> SUCCESS</span>
                          ) : txn.status === 'pending' ? (
                            <span className="status-badge pending"><Clock size={13} /> PENDING</span>
                          ) : (
                            <div>
                              <span className="status-badge rejected"><XCircle size={13} /> FAILED</span>
                              {txn.refunded && (
                                <div style={{ fontSize: '0.68rem', color: 'var(--accent-emerald)', marginTop: '3px' }}>Refunded</div>
                              )}
                              {txn.failure_reason && (
                                <div style={{ fontSize: '0.7rem', color: '#fda4af', marginTop: '4px', maxWidth: '220px', whiteSpace: 'normal', wordBreak: 'break-word', lineHeight: 1.35 }}>
                                  {txn.failure_reason}
                                </div>
                              )}
                            </div>
                          )}
                        </td>

                        <td>
                          {txn.status === 'pending' ? (
                            <button
                              type="button"
                              className="btn-secondary"
                              disabled={checkingOrderId === txn.client_order_id}
                              onClick={() => handleCheckStatus(txn)}
                              style={{ fontSize: '0.75rem', padding: '0.35rem 0.7rem', width: 'auto' }}
                            >
                              <RefreshCw size={13} className={checkingOrderId === txn.client_order_id ? 'spin' : ''} />
                              Check Status
                            </button>
                          ) : (
                            <span style={{ fontSize: '0.75rem', color: 'var(--text-dim)' }}>—</span>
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
