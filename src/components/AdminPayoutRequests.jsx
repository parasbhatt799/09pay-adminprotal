import React, { useState, useEffect, useRef } from 'react';
import {
  Send,
  RefreshCw,
  Search,
  CheckCircle2,
  Clock,
  XCircle,
  Landmark,
  AlertCircle,
  TrendingUp
} from 'lucide-react';
import {
  fetchPayoutsPaginated,
  fetchPayoutSummaryStats,
  finalizePayoutAtomic,
  refundPayoutAtomic,
  getPayoutServiceEnabled,
  fetchPayoutSettings,
  savePayoutSettings,
  supabase
} from '../lib/supabase';
import { checkUsePayPayoutStatus } from '../lib/usepay';
import { PaginationBar } from './PaginationBar';
import { DateRangeSelect, CustomDateRangeBar } from './DateRangeFilterDropdown';
import { ServiceTogglePill, ServiceToggleToast, useServiceToast } from './ServiceTogglePill';
import { getCache, setCache, makeCacheKey } from '../lib/queryCache';

const DEFAULT_PAYOUT_SUMMARY = {
  total_count: 0,
  success_count: 0,
  pending_count: 0,
  success_amount: 0,
  user_charge_total: 0
};

export function AdminPayoutRequests() {
  const initialCache = getCache(
    makeCacheKey('admin_payouts', {
      page: 1,
      status: 'all',
      search: '',
      dateFilter: 'ALL_TIME',
      customStart: '',
      customEnd: ''
    })
  );
  const [payouts, setPayouts] = useState(() => initialCache?.rows || []);
  const [loading, setLoading] = useState(() => !initialCache);
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [dateFilter, setDateFilter] = useState('ALL_TIME');
  const [customStartDate, setCustomStartDate] = useState('');
  const [customEndDate, setCustomEndDate] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 25;
  const [totalCount, setTotalCount] = useState(() => Number(initialCache?.totalCount || 0));
  const [summaryStats, setSummaryStats] = useState(() => initialCache?.summaryStats || DEFAULT_PAYOUT_SUMMARY);
  const [checkingId, setCheckingId] = useState(null);
  const [bannerMsg, setBannerMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [payoutSettings, setPayoutSettings] = useState({ verify_account_charge: 3, is_payout_enabled: getPayoutServiceEnabled() });
  const [togglingService, setTogglingService] = useState(false);
  const { toast: serviceToast, showToast: showServiceToast, clearToast: clearServiceToast } = useServiceToast(2500);
  const checkLockRef = useRef(new Set());

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(searchQuery);
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [searchQuery]);

  const loadPayouts = async (showLoading = false) => {
    try {
      const key = makeCacheKey('admin_payouts', {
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
        if (cached.settings) setPayoutSettings(cached.settings);
        setLoading(false);
      } else if (showLoading) {
        setLoading(true);
      }
      const [pageRes, statsRes, settingsRes] = await Promise.all([
        fetchPayoutsPaginated({
          userId: null,
          status: statusFilter,
          search: debouncedSearch,
          dateFilter,
          customStart: customStartDate,
          customEnd: customEndDate,
          page,
          pageSize
        }),
        fetchPayoutSummaryStats({
          userId: null,
          dateFilter,
          customStart: customStartDate,
          customEnd: customEndDate
        }),
        fetchPayoutSettings().catch(() => null)
      ]);
      const nextRows = pageRes?.rows || [];
      const nextTotal = Number(pageRes?.totalCount || 0);
      setPayouts(nextRows);
      setTotalCount(nextTotal);
      if (statsRes) setSummaryStats(statsRes);
      if (settingsRes) setPayoutSettings(settingsRes);
      setCache(key, {
        rows: nextRows,
        totalCount: nextTotal,
        summaryStats: statsRes || null,
        settings: settingsRes || null
      });
    } catch (err) {
      setErrorMsg('Failed to load payout transactions.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPayouts(payouts.length === 0);
  }, [page, statusFilter, debouncedSearch, dateFilter, customStartDate, customEndDate]);

  useEffect(() => {
    const handleUpdate = () => loadPayouts(false);
    window.addEventListener('09pay-payouts-updated', handleUpdate);

    let channel = null;
    if (supabase) {
      channel = supabase
        .channel('admin-payouts-realtime')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'payout_transactions' }, handleUpdate)
        .subscribe();
    }

    return () => {
      window.removeEventListener('09pay-payouts-updated', handleUpdate);
      if (channel && supabase) supabase.removeChannel(channel);
    };
  }, [page, statusFilter, debouncedSearch, dateFilter, customStartDate, customEndDate]);

  const handleCheckLiveStatus = async (txn) => {
    const queryId = txn.order_id || txn.client_order_id;
    const lockKey = String(txn.client_order_id);
    if (!queryId || checkingId === txn.client_order_id || checkLockRef.current.has(lockKey)) return;
    checkLockRef.current.add(lockKey);

    try {
      setCheckingId(txn.client_order_id);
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
          apiBaseFee: liveData.base_fee ?? txn.api_base_fee,
          apiGst: liveData.gst ?? txn.api_gst,
          apiFee: liveData.fee ?? txn.api_fee,
          apiTotalDeducted: liveData.total_deducted ?? txn.api_total_deducted,
          gatewayResponse: res
        });
        setBannerMsg(`Payout ${txn.client_order_id} confirmed SUCCESS! UTR: ${liveData.utr || 'N/A'}`);
      } else if (liveStatus === 'failed') {
        const refRes = await refundPayoutAtomic({
          clientOrderId: txn.client_order_id,
          failureReason: res?.message || liveData.failure_reason || 'Failed at upstream banking gateway (Refunded)',
          gatewayResponse: res
        });
        if (refRes?.success) {
          setBannerMsg(`Payout ${txn.client_order_id} marked FAILED & ₹${Number(refRes.refunded_amount || 0).toFixed(2)} refunded to user wallet.`);
        } else {
          setBannerMsg(refRes?.error || 'Payout already refunded.');
        }
      } else {
        setBannerMsg(`Payout ${txn.client_order_id} is still PENDING at banking gateway.`);
      }

      loadPayouts(false);
    } catch (err) {
      setErrorMsg(err.message || 'Failed to check live payout status.');
    } finally {
      checkLockRef.current.delete(lockKey);
      setCheckingId(null);
    }
  };

  const isPayoutOn = payoutSettings?.is_payout_enabled !== false;

  const handleTogglePayoutService = async () => {
    if (togglingService) return;
    const nextState = !isPayoutOn;
    setPayoutSettings((prev) => ({ ...prev, is_payout_enabled: nextState }));
    setTogglingService(true);
    setErrorMsg('');
    try {
      const latest = await fetchPayoutSettings().catch(() => payoutSettings);
      await savePayoutSettings({
        verifyAccountCharge: latest?.verify_account_charge ?? payoutSettings.verify_account_charge ?? 3,
        isPayoutEnabled: nextState
      });
      showServiceToast(
        nextState
          ? 'Bank Payout service is now ON!'
          : 'Bank Payout service is now OFF!',
        nextState ? 'success' : 'off'
      );
    } catch (err) {
      showServiceToast(err.message || 'Failed to update Bank Payout service status.', 'error');
    } finally {
      setTogglingService(false);
    }
  };

  const filtered = payouts;
  const successCount = Number(summaryStats.success_count || 0);
  const pendingCount = Number(summaryStats.pending_count || 0);
  const totalVolume = Number(summaryStats.success_amount || 0);
  const totalUserCharges = Number(summaryStats.user_charge_total || 0);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      {/* Header */}
      <div className="page-header" style={{ marginBottom: 0 }}>
        <div>
          <h1 className="page-title" style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <Send size={26} style={{ color: '#38bdf8' }} />
            Bank Payout Transactions
          </h1>
          <p className="page-subtitle">
            Monitor 24x7 IMPS / NEFT instant bank payouts across Users, Master Distributors & Distributors
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          <ServiceTogglePill
            enabled={isPayoutOn}
            loading={togglingService}
            onToggle={handleTogglePayoutService}
            label="Payout"
            title={isPayoutOn ? 'Click to turn Bank Payout OFF for users' : 'Click to turn Bank Payout ON for users'}
          />

          <button className="btn-secondary" onClick={() => loadPayouts(true)} disabled={loading} style={{ width: 'auto' }}>
            <RefreshCw size={16} className={loading ? 'spin' : ''} />
            Refresh
          </button>
        </div>
      </div>

      <ServiceToggleToast toast={serviceToast} onClose={clearServiceToast} />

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

      {/* Stats */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1.25rem' }}>
        <div className="glass-card stat-card" style={{ borderLeft: '4px solid #38bdf8' }}>
          <div className="stat-header">
            <span className="stat-label">Successful Payout Volume</span>
            <div className="stat-icon cyan"><Landmark size={20} /></div>
          </div>
          <div className="stat-value" style={{ color: '#38bdf8' }}>
            ₹{totalVolume.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
          </div>
          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
            {successCount} completed transfers
          </div>
        </div>

        <div className="glass-card stat-card" style={{ borderLeft: '4px solid var(--accent-emerald)' }}>
          <div className="stat-header">
            <span className="stat-label">Slab Charges Collected</span>
            <div className="stat-icon emerald"><TrendingUp size={20} /></div>
          </div>
          <div className="stat-value" style={{ color: 'var(--accent-emerald)' }}>
            ₹{totalUserCharges.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
          </div>
          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
            From user wallet payout fees
          </div>
        </div>

        <div className="glass-card stat-card" style={{ borderLeft: '4px solid var(--accent-amber)' }}>
          <div className="stat-header">
            <span className="stat-label">Pending Bank Status</span>
            <div className="stat-icon amber"><Clock size={20} /></div>
          </div>
          <div className="stat-value" style={{ color: 'var(--accent-amber)' }}>
            {pendingCount}
          </div>
          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
            Click Check Status to sync UTR
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="glass-card" style={{ padding: '1.1rem 1.25rem', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1rem', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.65rem', alignItems: 'center' }}>
            <select
              className="form-input no-icon"
              value={statusFilter}
              onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
              style={{ width: 'auto', padding: '0.45rem 0.75rem', fontSize: '0.82rem', cursor: 'pointer', fontWeight: 700, height: 'auto' }}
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
          </div>

          <div className="search-box" style={{ maxWidth: '340px', margin: 0 }}>
            <div className="input-wrapper">
              <Search className="input-icon" size={17} />
              <input
                type="text"
                className="form-input"
                placeholder="Search name, A/C, IFSC, UTR, Order ID..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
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
            style={{ padding: '0.65rem 0.9rem', borderRadius: '10px', border: '1px solid var(--border-color)' }}
          />
        )}
      </div>

      {/* Table */}
      <div className="glass-card table-card">
        <div className="table-responsive">
          {loading ? (
            <div style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-muted)' }}>Loading payouts...</div>
          ) : filtered.length === 0 ? (
            <div style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-muted)' }}>No payout transactions found.</div>
          ) : (
            <table className="custom-table">
              <thead>
                <tr>
                  <th>Sender / Role</th>
                  <th>Beneficiary & Bank</th>
                  <th>Mode & Order ID</th>
                  <th>Amount & User Fee</th>
                  <th>UTR</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((txn) => (
                  <tr key={txn.client_order_id || txn.id}>
                    <td>
                      <div style={{ fontWeight: 700 }}>{txn.user_name}</div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                        {txn.user_mobile} • <span style={{ textTransform: 'uppercase', color: '#818cf8' }}>{txn.user_role || 'user'}</span>
                      </div>
                      <div style={{ fontSize: '0.7rem', color: 'var(--text-dim)' }}>
                        {txn.created_at ? new Date(txn.created_at).toLocaleString('en-IN') : ''}
                      </div>
                    </td>

                    <td>
                      <div style={{ fontWeight: 700 }}>{txn.beneficiary_name}</div>
                      <div style={{ fontSize: '0.78rem', fontFamily: 'var(--font-mono)', color: 'var(--accent-cyan)' }}>
                        {txn.account_number}
                      </div>
                      <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                        {txn.ifsc_code} {txn.bank_name ? `• ${txn.bank_name}` : ''}
                      </div>
                    </td>

                    <td>
                      <span style={{ fontSize: '0.72rem', fontWeight: 800, padding: '2px 7px', borderRadius: '6px', background: 'rgba(56, 189, 248, 0.15)', color: '#38bdf8' }}>
                        {txn.transfer_mode || 'IMPS'}
                      </span>
                      <div style={{ fontSize: '0.72rem', fontFamily: 'var(--font-mono)', color: 'var(--text-muted)', marginTop: '4px' }}>
                        {txn.client_order_id}
                      </div>
                      {txn.order_id && (
                        <div style={{ fontSize: '0.7rem', fontFamily: 'var(--font-mono)', color: 'var(--text-dim)' }}>
                          GW: {txn.order_id}
                        </div>
                      )}
                    </td>

                    <td>
                      <div style={{ fontWeight: 800, fontFamily: 'var(--font-mono)' }}>
                        ₹{Number(txn.amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </div>
                      <div style={{ fontSize: '0.72rem', color: 'var(--accent-amber)' }}>
                        Fee: ₹{Number(txn.user_charge || 0).toFixed(2)} (Total: ₹{Number(txn.user_total_deducted || 0).toFixed(2)})
                      </div>
                    </td>

                    <td>
                      <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.8rem', color: txn.utr ? 'var(--accent-emerald)' : 'var(--text-dim)' }}>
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
                            <div style={{ fontSize: '0.68rem', color: 'var(--accent-emerald)', marginTop: '3px' }}>Wallet Refunded</div>
                          )}
                        </div>
                      )}
                    </td>

                    <td>
                      {txn.status === 'pending' ? (
                        <button
                          type="button"
                          className="btn-secondary"
                          disabled={checkingId === txn.client_order_id}
                          onClick={() => handleCheckLiveStatus(txn)}
                          style={{ fontSize: '0.75rem', padding: '0.35rem 0.7rem', width: 'auto' }}
                        >
                          <RefreshCw size={13} className={checkingId === txn.client_order_id ? 'spin' : ''} />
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
  );
}
