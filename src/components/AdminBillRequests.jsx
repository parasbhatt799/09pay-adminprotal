import React, { useState, useEffect } from 'react';
import {
  Receipt,
  RefreshCw,
  Search,
  CheckCircle2,
  Clock,
  XCircle,
  AlertCircle,
  TrendingUp
} from 'lucide-react';
import {
  fetchLiveBillsPaginated,
  fetchLiveBillSummaryStats,
  finalizeLiveBillAtomic,
  refundLiveBillAtomic,
  getLiveBillServiceEnabled,
  fetchLiveBillSettings,
  saveLiveBillSettings,
  supabase
} from '../lib/supabase';
import { checkUsePayTxnStatus } from '../lib/usepay';
import { PaginationBar } from './PaginationBar';
import { DateRangeSelect, CustomDateRangeBar } from './DateRangeFilterDropdown';
import { ServiceTogglePill, ServiceToggleToast, useServiceToast } from './ServiceTogglePill';
import { getCache, setCache, makeCacheKey } from '../lib/queryCache';

const DEFAULT_LIVE_BILL_SUMMARY = {
  total_count: 0,
  success_count: 0,
  pending_count: 0,
  failed_count: 0,
  success_amount: 0,
  charge_total: 0
};

export function AdminBillRequests() {
  const initialCache = getCache(
    makeCacheKey('admin_live_bills', {
      page: 1,
      status: 'all',
      search: '',
      dateFilter: 'ALL_TIME',
      customStart: '',
      customEnd: ''
    })
  );
  const [bills, setBills] = useState(() => initialCache?.rows || []);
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
  const [summaryStats, setSummaryStats] = useState(() => initialCache?.summaryStats || DEFAULT_LIVE_BILL_SUMMARY);
  const [checkingId, setCheckingId] = useState(null);
  const [bannerMsg, setBannerMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [isLiveBillOn, setIsLiveBillOn] = useState(() => getLiveBillServiceEnabled());
  const [togglingService, setTogglingService] = useState(false);
  const { toast: serviceToast, showToast: showServiceToast, clearToast: clearServiceToast } = useServiceToast(2500);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(searchQuery);
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [searchQuery]);

  const loadData = async (showLoading = false) => {
    try {
      const key = makeCacheKey('admin_live_bills', {
        page,
        status: statusFilter,
        search: debouncedSearch,
        dateFilter,
        customStart: customStartDate,
        customEnd: customEndDate
      });
      const cached = getCache(key);
      if (cached) {
        setBills(cached.rows || []);
        setTotalCount(Number(cached.totalCount || 0));
        if (cached.summaryStats) setSummaryStats(cached.summaryStats);
        if (cached.settings) setIsLiveBillOn(cached.settings.is_live_bill_enabled !== false);
        setLoading(false);
      } else if (showLoading) {
        setLoading(true);
      }
      setErrorMsg('');
      const [pageRes, statsRes, settingsRes] = await Promise.all([
        fetchLiveBillsPaginated({
          userId: null,
          status: statusFilter,
          search: debouncedSearch,
          dateFilter,
          customStart: customStartDate,
          customEnd: customEndDate,
          page,
          pageSize
        }),
        fetchLiveBillSummaryStats({
          userId: null,
          dateFilter,
          customStart: customStartDate,
          customEnd: customEndDate
        }),
        fetchLiveBillSettings().catch(() => null)
      ]);
      const nextRows = pageRes?.rows || [];
      const nextTotal = Number(pageRes?.totalCount || 0);
      setBills(nextRows);
      setTotalCount(nextTotal);
      if (statsRes) setSummaryStats(statsRes);
      if (settingsRes) setIsLiveBillOn(settingsRes.is_live_bill_enabled !== false);
      setCache(key, {
        rows: nextRows,
        totalCount: nextTotal,
        summaryStats: statsRes || null,
        settings: settingsRes || null
      });
    } catch (err) {
      setErrorMsg('Failed to load BBPS bill payment history.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData(bills.length === 0);
  }, [page, statusFilter, debouncedSearch, dateFilter, customStartDate, customEndDate]);

  useEffect(() => {
    const handleUpdate = () => loadData(false);
    window.addEventListener('09pay-bill-payments-updated', handleUpdate);
    window.addEventListener('storage', handleUpdate);

    let channel = null;
    if (supabase) {
      channel = supabase
        .channel('admin-bill-payments-realtime')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'bill_payments' }, handleUpdate)
        .subscribe();
    }

    return () => {
      window.removeEventListener('09pay-bill-payments-updated', handleUpdate);
      window.removeEventListener('storage', handleUpdate);
      if (channel && supabase) supabase.removeChannel(channel);
    };
  }, [page, statusFilter, debouncedSearch, dateFilter, customStartDate, customEndDate]);

  const handleCheckLiveStatus = async (b) => {
    const queryId = b.transaction_id || b.client_transaction_id;
    const clientTxnId = b.client_transaction_id || b.transaction_id;
    if (!queryId || checkingId === clientTxnId) return;

    try {
      setCheckingId(clientTxnId);
      setErrorMsg('');
      setBannerMsg('');

      const res = await checkUsePayTxnStatus(queryId);
      const rawStatus = String(
        res?.data?.bbps_status || res?.data?.current_status || res?.status || ''
      ).toLowerCase();

      if (rawStatus === 'success') {
        await finalizeLiveBillAtomic({
          clientTransactionId: clientTxnId,
          transactionId: res?.data?.transaction_id || b.transaction_id,
          status: 'SUCCESS',
          approvalRef: res?.data?.approval_ref || b.approval_ref || '',
          gatewayResponse: res
        });
        setBannerMsg(`Bill ${clientTxnId} confirmed SUCCESS!`);
      } else if (rawStatus === 'failed' || rawStatus === 'error') {
        const refRes = await refundLiveBillAtomic({
          clientTransactionId: clientTxnId,
          failureReason: res?.message || 'Bill payment failed at gateway (Refunded)'
        });
        if (refRes?.success) {
          setBannerMsg(`Bill ${clientTxnId} marked FAILED & ₹${Number(refRes.refunded_amount || 0).toFixed(2)} refunded to user wallet.`);
        } else {
          setBannerMsg(refRes?.error || 'Bill already refunded.');
        }
      } else {
        setBannerMsg(`Bill ${clientTxnId} is still PENDING at BBPS gateway.`);
      }

      loadData(false);
    } catch (err) {
      setErrorMsg(err.message || 'Failed to check live bill status.');
    } finally {
      setCheckingId(null);
    }
  };

  const handleToggleLiveBillService = async () => {
    if (togglingService) return;
    const nextState = !isLiveBillOn;
    setIsLiveBillOn(nextState);
    setTogglingService(true);
    setErrorMsg('');
    try {
      await saveLiveBillSettings({ isLiveBillEnabled: nextState });
      showServiceToast(
        nextState
          ? 'Bill Pay service is now ON!'
          : 'Bill Pay service is now OFF!',
        nextState ? 'success' : 'off'
      );
    } catch (err) {
      showServiceToast(err.message || 'Failed to update Bill Pay service status.', 'error');
    } finally {
      setTogglingService(false);
    }
  };

  const filtered = bills;
  const successCount = Number(summaryStats.success_count || 0);
  const pendingCount = Number(summaryStats.pending_count || 0);
  const failedCount = Number(summaryStats.failed_count || 0);
  const totalVolume = Number(summaryStats.success_amount || 0);
  const totalCharges = Number(summaryStats.charge_total || 0);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      <div className="page-header" style={{ marginBottom: 0 }}>
        <div>
          <h1 className="page-title" style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <Receipt size={26} style={{ color: '#818cf8' }} />
            Live Bill Pay History (BBPS)
          </h1>
          <p className="page-subtitle">
            Monitor all users&apos; live utility, electricity, recharge &amp; BBPS bill payments
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          <ServiceTogglePill
            enabled={isLiveBillOn}
            loading={togglingService}
            onToggle={handleToggleLiveBillService}
            label="Bill Pay"
            title={isLiveBillOn ? 'Click to turn Bill Payment OFF for users' : 'Click to turn Bill Payment ON for users'}
          />

          <button className="btn-secondary" onClick={() => loadData(true)} disabled={loading} style={{ width: 'auto' }}>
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

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1.25rem' }}>
        <div className="glass-card stat-card" style={{ borderLeft: '4px solid var(--primary)' }}>
          <div className="stat-header">
            <span className="stat-label">Successful Bill Volume</span>
            <div className="stat-icon purple"><Receipt size={20} /></div>
          </div>
          <div className="stat-value" style={{ color: '#818cf8' }}>
            ₹{totalVolume.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
          </div>
          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
            {successCount} successful bills
          </div>
        </div>

        <div className="glass-card stat-card" style={{ borderLeft: '4px solid var(--accent-emerald)' }}>
          <div className="stat-header">
            <span className="stat-label">Bill Charges Collected</span>
            <div className="stat-icon emerald"><TrendingUp size={20} /></div>
          </div>
          <div className="stat-value" style={{ color: 'var(--accent-emerald)' }}>
            ₹{totalCharges.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
          </div>
          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
            Applied on successful payments
          </div>
        </div>

        <div className="glass-card stat-card" style={{ borderLeft: '4px solid var(--accent-amber)' }}>
          <div className="stat-header">
            <span className="stat-label">Pending Bills</span>
            <div className="stat-icon amber"><Clock size={20} /></div>
          </div>
          <div className="stat-value" style={{ color: 'var(--accent-amber)' }}>
            {pendingCount}
          </div>
          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
            Awaiting biller confirmation
          </div>
        </div>

        <div className="glass-card stat-card" style={{ borderLeft: '4px solid var(--accent-rose)' }}>
          <div className="stat-header">
            <span className="stat-label">Failed Bills</span>
            <div className="stat-icon rose"><XCircle size={20} /></div>
          </div>
          <div className="stat-value" style={{ color: 'var(--accent-rose)' }}>
            {failedCount}
          </div>
          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
            Rejected / Timed out
          </div>
        </div>
      </div>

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

          <div className="search-box" style={{ maxWidth: '360px', margin: 0 }}>
            <div className="input-wrapper">
              <Search className="input-icon" size={17} />
              <input
                type="text"
                className="form-input"
                placeholder="Search user, biller, category, consumer no, txn ID..."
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

      <div className="glass-card table-card">
        <div className="table-responsive">
          {loading ? (
            <div style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-muted)' }}>
              Loading BBPS bill payment transactions...
            </div>
          ) : filtered.length === 0 ? (
            <div style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-muted)' }}>
              No live bill payment transactions found.
            </div>
          ) : (
            <table className="custom-table">
              <thead>
                <tr>
                  <th>User &amp; Date</th>
                  <th>Category &amp; Biller</th>
                  <th>Consumer No</th>
                  <th>Transaction ID</th>
                  <th>Amount &amp; Charge</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((b, idx) => {
                  const st = String(b.status || '').toUpperCase();
                  return (
                    <tr key={b.transaction_id || b.id || idx}>
                      <td>
                        <div style={{ fontWeight: 700 }}>{b.user_name || 'User'}</div>
                        {(b.user_mobile || b.customer_mobile) && (
                          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                            {b.user_mobile || b.customer_mobile}
                          </div>
                        )}
                        <div style={{ fontSize: '0.7rem', color: 'var(--text-dim)' }}>
                          {b.created_at ? new Date(b.created_at).toLocaleString('en-IN') : ''}
                        </div>
                      </td>

                      <td>
                        <div style={{ fontWeight: 700 }}>{b.biller_name || b.biller_id || 'BBPS Biller'}</div>
                        <div style={{ fontSize: '0.75rem', color: '#818cf8' }}>
                          {b.category || 'Utility Bill'}
                        </div>
                      </td>

                      <td>
                        <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 600 }}>
                          {b.consumer_number || '—'}
                        </span>
                      </td>

                      <td>
                        <div style={{ fontSize: '0.76rem', fontFamily: 'var(--font-mono)', color: 'var(--text-muted)' }}>
                          {b.transaction_id || b.client_transaction_id || '—'}
                        </div>
                        {b.approval_ref && (
                          <div style={{ fontSize: '0.7rem', fontFamily: 'var(--font-mono)', color: 'var(--text-dim)' }}>
                            Ref: {b.approval_ref}
                          </div>
                        )}
                      </td>

                      <td>
                        <div style={{ fontWeight: 800, fontFamily: 'var(--font-mono)' }}>
                          ₹{Number(b.amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </div>
                        <div style={{ fontSize: '0.72rem', color: 'var(--accent-amber)' }}>
                          Charge: ₹{Number(b.charge_amount || 0).toFixed(2)}
                        </div>
                      </td>

                      <td>
                        {st === 'SUCCESS' ? (
                          <span className="status-badge approved"><CheckCircle2 size={13} /> SUCCESS</span>
                        ) : st === 'PENDING' ? (
                          <span className="status-badge pending"><Clock size={13} /> PENDING</span>
                        ) : (
                          <div>
                            <span className="status-badge rejected"><XCircle size={13} /> FAILED</span>
                            {b.refunded && (
                              <div style={{ fontSize: '0.68rem', color: 'var(--accent-emerald)', marginTop: '3px' }}>
                                Wallet Refunded
                              </div>
                            )}
                          </div>
                        )}
                      </td>

                      <td>
                        {st === 'PENDING' ? (
                          <button
                            type="button"
                            className="btn-secondary"
                            disabled={checkingId === (b.client_transaction_id || b.transaction_id)}
                            onClick={() => handleCheckLiveStatus(b)}
                            style={{ fontSize: '0.75rem', padding: '0.35rem 0.7rem', width: 'auto' }}
                          >
                            <RefreshCw size={13} className={checkingId === (b.client_transaction_id || b.transaction_id) ? 'spin' : ''} />
                            Check Status
                          </button>
                        ) : (
                          <span style={{ fontSize: '0.75rem', color: 'var(--text-dim)' }}>—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
        <PaginationBar page={page} pageSize={pageSize} totalCount={totalCount} loading={loading} onPageChange={setPage} />
      </div>
    </div>
  );
}
