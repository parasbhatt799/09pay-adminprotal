import React, { useState, useEffect } from 'react';
import {
  Receipt,
  ShieldCheck,
  Building2,
  QrCode,
  Send,
  CreditCard,
  Calendar,
  RefreshCw,
  TrendingUp,
  Wallet,
  Clock,
  AlertTriangle,
  ArrowRight
} from 'lucide-react';
import {
  fetchUsersList,
  fetchPaymentRequests,
  fetchOfflineBillRequests,
  fetchAllPayoutsAdmin,
  fetchAllPayoutVerificationsAdmin,
  fetchAllCCBillsAdmin,
  fetchAllBillPaymentsAdmin,
  fetchDashboardSummaryMetrics,
  supabase
} from '../lib/supabase';
import {
  filterItemsByDateRange,
  buildChartBuckets,
  WaveAreaChart,
  HalfDonutSparklineChart,
  VerticalBarChart,
  ComboBarLineChart,
  DonutGaugeChart
} from './DashboardCharts';
import { getCache, setCache } from '../lib/queryCache';
import { fetchUsePayBalance } from '../lib/usepay';
import { getAmcExpiryDate, calculateAmcCountdown } from '../lib/amc';

export function AdminDashboard({ onNavigateToUsers, onNavigateTab, totalUsersCount = 0 }) {
  const initialCache = getCache('admin_dashboard_metrics');
  const [users, setUsers] = useState(() => initialCache?.users || []);
  const [qrRequests, setQrRequests] = useState(() => initialCache?.qrRequests || []);
  const [offlineRequests, setOfflineRequests] = useState(() => initialCache?.offlineRequests || []);
  const [payouts, setPayouts] = useState(() => initialCache?.payouts || []);
  const [verifications, setVerifications] = useState(() => initialCache?.verifications || []);
  const [ccBills, setCcBills] = useState(() => initialCache?.ccBills || []);
  const [liveBills, setLiveBills] = useState(() => initialCache?.liveBills || []);
  const [dbSummary, setDbSummary] = useState(() => initialCache?.dbSummary || null);
  const [apiBalance, setApiBalance] = useState(() => getCache('usepay_balance') || null);
  const [loadingApiBalance, setLoadingApiBalance] = useState(false);
  const [amcStatus, setAmcStatus] = useState(() => calculateAmcCountdown(getAmcExpiryDate()));
  const [loading, setLoading] = useState(() => !initialCache);

  // Real-time Date Filter (Default: Today)
  const [dateFilter, setDateFilter] = useState('TODAY');
  const [customStartDate, setCustomStartDate] = useState('');
  const [customEndDate, setCustomEndDate] = useState('');

  const loadDbSummary = async (f = dateFilter, s = customStartDate, e = customEndDate) => {
    const res = await fetchDashboardSummaryMetrics({
      userId: null,
      dateFilter: f,
      customStart: s,
      customEnd: e
    });
    if (res) setDbSummary(res);
  };

  const loadApiBalance = async () => {
    try {
      setLoadingApiBalance(true);
      const res = await fetchUsePayBalance();
      if (res && res.status === 'success' && res.data) {
        setApiBalance(res.data);
        setCache('usepay_balance', res.data);
      }
    } catch (err) {
      console.error('Error fetching UsePay API balance:', err);
    } finally {
      setLoadingApiBalance(false);
    }
  };

  const loadMetrics = async (silent = false) => {
    try {
      if (!silent) setLoading(true);
      const [usersRes, qrList, offList, payoutList, verifyList, ccList, billList] = await Promise.all([
        fetchUsersList().catch(() => ({ data: [] })),
        fetchPaymentRequests().catch(() => []),
        fetchOfflineBillRequests().catch(() => []),
        fetchAllPayoutsAdmin().catch(() => []),
        fetchAllPayoutVerificationsAdmin().catch(() => []),
        fetchAllCCBillsAdmin().catch(() => []),
        fetchAllBillPaymentsAdmin().catch(() => []),
        loadDbSummary(dateFilter, customStartDate, customEndDate).catch(() => null),
        loadApiBalance().catch(() => null)
      ]);

      const nextUsers = Array.isArray(usersRes?.data) ? usersRes.data : [];
      const nextQr = qrList || [];
      const nextOff = offList || [];
      const nextPayout = payoutList || [];
      const nextVerify = verifyList || [];
      const nextCc = ccList || [];
      const nextBill = billList || [];
      setUsers(nextUsers);
      setQrRequests(nextQr);
      setOfflineRequests(nextOff);
      setPayouts(nextPayout);
      setVerifications(nextVerify);
      setCcBills(nextCc);
      setLiveBills(nextBill);
      setCache('admin_dashboard_metrics', {
        users: nextUsers,
        qrRequests: nextQr,
        offlineRequests: nextOff,
        payouts: nextPayout,
        verifications: nextVerify,
        ccBills: nextCc,
        liveBills: nextBill,
        dbSummary
      });
    } catch (e) {
      console.error('Admin dashboard metrics load error:', e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const syncAmc = () => setAmcStatus(calculateAmcCountdown(getAmcExpiryDate()));
    const amcTimer = setInterval(syncAmc, 1000);
    window.addEventListener('09pay-amc-updated', syncAmc);
    window.addEventListener('storage', syncAmc);
    return () => {
      clearInterval(amcTimer);
      window.removeEventListener('09pay-amc-updated', syncAmc);
      window.removeEventListener('storage', syncAmc);
    };
  }, []);

  useEffect(() => {
    loadDbSummary(dateFilter, customStartDate, customEndDate);
  }, [dateFilter, customStartDate, customEndDate]);

  useEffect(() => {
    loadMetrics(Boolean(getCache('admin_dashboard_metrics')));

    const handleUpdate = () => loadMetrics(true);
    window.addEventListener('09pay-user-updated', handleUpdate);
    window.addEventListener('09pay-qr-requests-updated', handleUpdate);
    window.addEventListener('09pay-offline-requests-updated', handleUpdate);
    window.addEventListener('09pay-payouts-updated', handleUpdate);
    window.addEventListener('09pay-verifications-updated', handleUpdate);
    window.addEventListener('09pay-cc-bills-updated', handleUpdate);
    window.addEventListener('09pay-bill-payments-updated', handleUpdate);
    window.addEventListener('storage', handleUpdate);

    let channel = null;
    if (supabase) {
      channel = supabase
        .channel('admin-dashboard-realtime-all')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'profiles' }, handleUpdate)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'payment_requests' }, handleUpdate)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'offline_bill_requests' }, handleUpdate)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'payout_transactions' }, handleUpdate)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'payout_verifications' }, handleUpdate)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'cc_bill_payments' }, handleUpdate)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'bill_payments' }, handleUpdate)
        .subscribe();
    }

    const pollTimer = setInterval(() => loadMetrics(true), 15000);

    return () => {
      window.removeEventListener('09pay-user-updated', handleUpdate);
      window.removeEventListener('09pay-qr-requests-updated', handleUpdate);
      window.removeEventListener('09pay-offline-requests-updated', handleUpdate);
      window.removeEventListener('09pay-payouts-updated', handleUpdate);
      window.removeEventListener('09pay-verifications-updated', handleUpdate);
      window.removeEventListener('09pay-cc-bills-updated', handleUpdate);
      window.removeEventListener('09pay-bill-payments-updated', handleUpdate);
      window.removeEventListener('storage', handleUpdate);
      clearInterval(pollTimer);
      if (channel && supabase) supabase.removeChannel(channel);
    };
  }, []);

  const registeredCount = dbSummary?.viaRpc
    ? Number(dbSummary.users_count || users.length || totalUsersCount)
    : (users.length > 0 ? users.length : totalUsersCount);
  const usersMap = new Map(users.map((u) => [String(u.id), u]));

  // Date-filtered datasets (used for interactive charts + fallback)
  const fQrReqs = filterItemsByDateRange(qrRequests, dateFilter, customStartDate, customEndDate);
  const fOfflineReqs = filterItemsByDateRange(offlineRequests, dateFilter, customStartDate, customEndDate);
  const fPayouts = filterItemsByDateRange(payouts, dateFilter, customStartDate, customEndDate);
  const fVerifies = filterItemsByDateRange(verifications, dateFilter, customStartDate, customEndDate);
  const fCcBills = filterItemsByDateRange(ccBills, dateFilter, customStartDate, customEndDate);
  const fLiveBills = filterItemsByDateRange(liveBills, dateFilter, customStartDate, customEndDate);

  // 1. QR Approved Payments
  const approvedQrReqs = fQrReqs.filter((r) => r.status === 'approved');
  const getQrCharge = (r) => {
    const gross = Number(r.amount || 0);
    const net = r.net_amount ?? r.net_credited;
    if (net !== undefined && net !== null) return Math.max(0, gross - Number(net));
    const userProf = usersMap.get(String(r.user_id));
    const pct = Number(r.charge_percent ?? userProf?.qr_charge_percent ?? 0);
    return Number(((gross * pct) / 100).toFixed(2));
  };
  const qrApprovedCount = dbSummary?.viaRpc ? Number(dbSummary.qr?.approved_count || 0) : approvedQrReqs.length;
  const qrApprovedTotal = dbSummary?.viaRpc ? Number(dbSummary.qr?.approved_amount || 0) : approvedQrReqs.reduce((sum, r) => sum + Number(r.amount || 0), 0);
  const qrChargeTotal = dbSummary?.viaRpc ? Number(dbSummary.qr?.charge_total || 0) : approvedQrReqs.reduce((sum, r) => sum + getQrCharge(r), 0);
  const qrChartData = buildChartBuckets(approvedQrReqs, dateFilter, customStartDate, customEndDate, (r) => Number(r.amount || 0));

  // 2. Offline Bill Payments (Approved)
  const approvedOffline = fOfflineReqs.filter((r) => r.status === 'approved');
  const offlineSubmittedCount = dbSummary?.viaRpc ? Number(dbSummary.offline?.submitted_count || 0) : fOfflineReqs.length;
  const offlineApprovedCount = dbSummary?.viaRpc ? Number(dbSummary.offline?.approved_count || 0) : approvedOffline.length;
  const pendingOfflineCount = dbSummary?.viaRpc ? Number(dbSummary.offline?.pending_count || 0) : fOfflineReqs.filter((r) => r.status === 'pending').length;
  const rejectedOfflineCount = dbSummary?.viaRpc ? Number(dbSummary.offline?.rejected_count || 0) : fOfflineReqs.filter((r) => r.status === 'rejected').length;
  const offlineApprovedTotal = dbSummary?.viaRpc ? Number(dbSummary.offline?.approved_amount || 0) : approvedOffline.reduce((sum, r) => sum + Number(r.amount || 0), 0);
  const offlineChargeTotal = dbSummary?.viaRpc ? Number(dbSummary.offline?.charge_total || 0) : approvedOffline.reduce((sum, r) => sum + Number(r.charge_amount || 0), 0);
  const offlineChartData = buildChartBuckets(approvedOffline, dateFilter, customStartDate, customEndDate, (r) => Number(r.amount || 0));

  // 3. Bank Payouts (Success)
  const successPayouts = fPayouts.filter((p) => p.status === 'success');
  const payoutSuccessCount = dbSummary?.viaRpc ? Number(dbSummary.payout?.success_count || 0) : successPayouts.length;
  const payoutSuccessTotal = dbSummary?.viaRpc ? Number(dbSummary.payout?.success_amount || 0) : successPayouts.reduce((sum, p) => sum + Number(p.amount || 0), 0);
  const payoutChargeTotal = dbSummary?.viaRpc ? Number(dbSummary.payout?.charge_total || 0) : successPayouts.reduce((sum, p) => sum + Number(p.user_charge || 0), 0);
  const payoutChartData = buildChartBuckets(
    successPayouts,
    dateFilter,
    customStartDate,
    customEndDate,
    (p) => Number(p.amount || 0),
    (p) => Number(p.user_charge || 0)
  );

  // 4. Bank Verification / Penny Drop (Success)
  const successVerifies = fVerifies.filter((v) => v.status === 'success');
  const verifySuccessCount = dbSummary?.viaRpc ? Number(dbSummary.verify?.success_count || 0) : successVerifies.length;
  const failedVerifiesCount = dbSummary?.viaRpc ? Number(dbSummary.verify?.failed_count || 0) : fVerifies.filter((v) => v.status !== 'success').length;
  const verifyChargeTotal = dbSummary?.viaRpc ? Number(dbSummary.verify?.fee_total || 0) : successVerifies.reduce((sum, v) => sum + Number(v.user_charge_deducted || 0), 0);

  // 5. 8-Bank CC Bill Pay (Success)
  const successCCBills = fCcBills.filter((c) => c.status === 'success');
  const ccSuccessCount = dbSummary?.viaRpc ? Number(dbSummary.cc_bill?.success_count || 0) : successCCBills.length;
  const ccBillTotal = dbSummary?.viaRpc ? Number(dbSummary.cc_bill?.success_amount || 0) : successCCBills.reduce((sum, c) => sum + Number(c.amount || 0), 0);
  const ccChargeTotal = dbSummary?.viaRpc ? Number(dbSummary.cc_bill?.charge_total || 0) : successCCBills.reduce((sum, c) => sum + Number(c.user_charge || 0), 0);
  const ccChartData = buildChartBuckets(successCCBills, dateFilter, customStartDate, customEndDate, (c) => Number(c.amount || 0));

  // 6. Live Bill Payment / BBPS (Success)
  const successLiveBills = fLiveBills.filter((b) => String(b.status || '').toUpperCase() === 'SUCCESS');
  const liveBillSuccessCount = dbSummary?.viaRpc ? Number(dbSummary.live_bill?.success_count || 0) : successLiveBills.length;
  const liveBillTotal = dbSummary?.viaRpc ? Number(dbSummary.live_bill?.success_amount || 0) : successLiveBills.reduce((sum, b) => sum + Number(b.amount || 0), 0);
  const liveBillChargeTotal = dbSummary?.viaRpc ? Number(dbSummary.live_bill?.charge_total || 0) : successLiveBills.reduce((sum, b) => sum + Number(b.charge_amount || 0), 0);
  const liveBillChartData = buildChartBuckets(successLiveBills, dateFilter, customStartDate, customEndDate, (b) => Number(b.amount || 0));

  // Grand Totals across all 6 Services
  const totalChargesAll = Number(
    (qrChargeTotal + offlineChargeTotal + payoutChargeTotal + verifyChargeTotal + ccChargeTotal + liveBillChargeTotal).toFixed(2)
  );
  const totalVolumeAll = Number(
    (qrApprovedTotal + offlineApprovedTotal + payoutSuccessTotal + ccBillTotal + liveBillTotal).toFixed(2)
  );
  const totalSuccessCountAll =
    qrApprovedCount +
    offlineApprovedCount +
    payoutSuccessCount +
    verifySuccessCount +
    ccSuccessCount +
    liveBillSuccessCount;

  const chargeSegments = [
    { label: 'QR', val: qrChargeTotal, color: '#10b981' },
    { label: 'Offline Bill', val: offlineChargeTotal, color: '#f59e0b' },
    { label: 'Payout', val: payoutChargeTotal, color: '#38bdf8' },
    { label: 'Penny Drop', val: verifyChargeTotal, color: '#a855f7' },
    { label: 'CC Bill', val: ccChargeTotal, color: '#f43f5e' },
    { label: 'Live Bill', val: liveBillChargeTotal, color: '#6366f1' }
  ];

  // Live User Wallet, T+1 Wallet, BBPS Wallet & Payout API Balance
  const nonAdminUsers = users.filter((u) => String(u.role || '').toLowerCase() !== 'admin');
  const totalUserWalletBalance = Number(
    nonAdminUsers.reduce((sum, u) => sum + Number(u.wallet_balance || 0), 0).toFixed(2)
  );
  const walletHoldersCount = nonAdminUsers.filter((u) => Number(u.wallet_balance || 0) > 0).length;
  const totalT1WalletBalance = Number(
    nonAdminUsers.reduce((sum, u) => sum + Number(u.t1_wallet_balance || 0), 0).toFixed(2)
  );
  const t1HoldersCount = nonAdminUsers.filter((u) => Number(u.t1_wallet_balance || 0) > 0).length;
  const bbpsWalletBalance = apiBalance?.bbps_wallet_balance !== undefined
    ? Number(apiBalance.bbps_wallet_balance)
    : (apiBalance?.balance !== undefined ? Number(apiBalance.balance) : null);
  const payoutApiBalance = apiBalance?.payout_wallet_balance !== undefined
    ? Number(apiBalance.payout_wallet_balance)
    : null;

  const handleCardNavigate = (tab) => {
    if (onNavigateTab) onNavigateTab(tab);
  };

  return (
    <div className="dashboard-container" style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {/* Red AMC Expiry Notice Banner (Shown only when <= 3 days remaining, in Grace Period, or Expired) */}
      {amcStatus?.shouldShowCountdown && (
        <div
          role="alert"
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '1rem',
            padding: '0.95rem 1.25rem',
            borderRadius: '14px',
            background: 'linear-gradient(135deg, rgba(220, 38, 38, 0.22) 0%, rgba(153, 27, 27, 0.16) 100%)',
            border: '1px solid rgba(248, 113, 113, 0.55)',
            boxShadow: '0 6px 24px rgba(220, 38, 38, 0.18)'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem', flex: '1 1 320px' }}>
            <div
              style={{
                width: '40px',
                height: '40px',
                borderRadius: '11px',
                background: 'rgba(239, 68, 68, 0.25)',
                border: '1px solid rgba(248, 113, 113, 0.5)',
                color: '#fca5a5',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0
              }}
            >
              <AlertTriangle size={20} />
            </div>
            <div style={{ lineHeight: 1.4 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                <strong style={{ color: '#fecaca', fontSize: '0.9rem', fontWeight: 900, letterSpacing: '0.01em' }}>
                  {amcStatus.phase === 'expired'
                    ? 'AMC Plan Expired — Immediate Renewal Required'
                    : amcStatus.phase === 'grace'
                    ? 'Urgent Notice: AMC Grace Period Active'
                    : 'AMC Renewal Notice: Plan Expiring Soon'}
                </strong>
                <span
                  style={{
                    fontSize: '0.72rem',
                    fontWeight: 800,
                    fontFamily: 'var(--font-mono)',
                    color: '#ffffff',
                    background: 'rgba(220, 38, 38, 0.75)',
                    border: '1px solid rgba(254, 202, 202, 0.45)',
                    padding: '2px 8px',
                    borderRadius: '999px'
                  }}
                >
                  {amcStatus.phase === 'expired' ? 'EXPIRED' : amcStatus.formattedTime}
                </span>
              </div>
              <p style={{ margin: '0.2rem 0 0 0', fontSize: '0.8rem', color: '#fee2e2' }}>
                {amcStatus.phase === 'expired'
                  ? `Your 09Pay AMC plan (expired on ${amcStatus.formattedExpiryDate}) has exceeded its 3-day grace period. Please renew immediately to avoid panel suspension.`
                  : amcStatus.phase === 'grace'
                  ? `Your 09Pay AMC plan expired on ${amcStatus.formattedExpiryDate}. Only ${amcStatus.formattedTime} remaining in your 3-day grace period before automatic panel suspension.`
                  : `Your 09Pay AMC plan will expire on ${amcStatus.formattedExpiryDate}. Please renew before expiry to continue uninterrupted panel services.`}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => handleCardNavigate('maintenance-pay')}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.4rem',
              padding: '0.55rem 1rem',
              borderRadius: '10px',
              background: '#dc2626',
              border: '1px solid rgba(254, 202, 202, 0.4)',
              color: '#ffffff',
              fontSize: '0.8rem',
              fontWeight: 800,
              cursor: 'pointer',
              whiteSpace: 'nowrap',
              boxShadow: '0 4px 14px rgba(220, 38, 38, 0.35)'
            }}
          >
            Renew AMC Now
            <ArrowRight size={15} />
          </button>
        </div>
      )}

      {/* Page Header */}
      <div className="page-header" style={{ marginBottom: 0 }}>
        <div>
          <h1 className="page-title">Admin Dashboard Overview</h1>
          <p className="page-subtitle">
            Real-time analytics across QR, Offline Bill, Bank Payout, Penny Drop, CC Bill &amp; Live BBPS
          </p>
        </div>
        <button className="btn-secondary" onClick={() => loadMetrics(false)} disabled={loading} style={{ width: 'auto' }}>
          <RefreshCw size={16} className={loading ? 'spin' : ''} />
          Refresh
        </button>
      </div>

      {/* Compact 4-Card Live Wallet Strip */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
          gap: '0.85rem'
        }}
      >
        {/* 1. Total User Wallet Balance */}
        <div
          className="glass-card"
          onClick={() => (onNavigateToUsers ? onNavigateToUsers() : handleCardNavigate('users'))}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              onNavigateToUsers ? onNavigateToUsers() : handleCardNavigate('users');
            }
          }}
          style={{
            padding: '0.85rem 1rem',
            cursor: 'pointer',
            borderTop: '2.5px solid var(--accent-emerald)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.75rem',
            background: 'linear-gradient(135deg, rgba(16, 185, 129, 0.1), rgba(15, 23, 42, 0.65))'
          }}
        >
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: '0.68rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              Total User Wallet
            </div>
            <div style={{ fontSize: '1.25rem', fontWeight: 900, color: 'var(--accent-emerald)', fontFamily: 'var(--font-mono)', marginTop: '0.2rem', lineHeight: 1.2 }}>
              ₹{totalUserWalletBalance.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </div>
            <div style={{ fontSize: '0.67rem', color: 'var(--text-muted)', marginTop: '0.15rem' }}>
              {walletHoldersCount} {walletHoldersCount === 1 ? 'account' : 'accounts'} active
            </div>
          </div>
          <div
            style={{
              width: '36px',
              height: '36px',
              borderRadius: '10px',
              background: 'rgba(16, 185, 129, 0.16)',
              border: '1px solid rgba(16, 185, 129, 0.35)',
              color: 'var(--accent-emerald)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0
            }}
          >
            <Wallet size={18} />
          </div>
        </div>

        {/* 2. Total T+1 Wallet Balance */}
        <div
          className="glass-card"
          onClick={() => (onNavigateToUsers ? onNavigateToUsers() : handleCardNavigate('users'))}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              onNavigateToUsers ? onNavigateToUsers() : handleCardNavigate('users');
            }
          }}
          style={{
            padding: '0.85rem 1rem',
            cursor: 'pointer',
            borderTop: '2.5px solid #f59e0b',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.75rem',
            background: 'linear-gradient(135deg, rgba(245, 158, 11, 0.1), rgba(15, 23, 42, 0.65))'
          }}
        >
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: '0.68rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              Total T+1 Wallet
            </div>
            <div style={{ fontSize: '1.25rem', fontWeight: 900, color: '#fbbf24', fontFamily: 'var(--font-mono)', marginTop: '0.2rem', lineHeight: 1.2 }}>
              ₹{totalT1WalletBalance.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </div>
            <div style={{ fontSize: '0.67rem', color: 'var(--text-muted)', marginTop: '0.15rem' }}>
              {t1HoldersCount} {t1HoldersCount === 1 ? 'account' : 'accounts'} holding
            </div>
          </div>
          <div
            style={{
              width: '36px',
              height: '36px',
              borderRadius: '10px',
              background: 'rgba(245, 158, 11, 0.16)',
              border: '1px solid rgba(245, 158, 11, 0.35)',
              color: '#fbbf24',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0
            }}
          >
            <Clock size={18} />
          </div>
        </div>

        {/* 3. BBPS Wallet (UsePay API) */}
        <div
          className="glass-card"
          style={{
            padding: '0.85rem 1rem',
            borderTop: '2.5px solid #6366f1',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.75rem',
            background: 'linear-gradient(135deg, rgba(99, 102, 241, 0.12), rgba(15, 23, 42, 0.65))'
          }}
          title={apiBalance?.company_name ? `Agent: ${apiBalance.company_name}` : 'BBPS API Wallet'}
        >
          <div style={{ minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
              <span style={{ fontSize: '0.68rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                BBPS Wallet
              </span>
              <button
                type="button"
                onClick={loadApiBalance}
                title="Refresh BBPS Balance"
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: 'var(--text-muted)',
                  cursor: 'pointer',
                  padding: '2px',
                  display: 'inline-flex',
                  alignItems: 'center'
                }}
              >
                <RefreshCw size={11} className={loadingApiBalance ? 'spin' : ''} />
              </button>
            </div>
            <div style={{ fontSize: '1.25rem', fontWeight: 900, color: '#818cf8', fontFamily: 'var(--font-mono)', marginTop: '0.2rem', lineHeight: 1.2 }}>
              ₹{bbpsWalletBalance !== null ? bbpsWalletBalance.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '0.00'}
            </div>
            <div style={{ fontSize: '0.67rem', color: 'var(--text-muted)', marginTop: '0.15rem' }}>
              Live B2B BBPS balance
            </div>
          </div>
          <div
            style={{
              width: '36px',
              height: '36px',
              borderRadius: '10px',
              background: 'rgba(99, 102, 241, 0.18)',
              border: '1px solid rgba(99, 102, 241, 0.35)',
              color: '#818cf8',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0
            }}
          >
            <Receipt size={18} />
          </div>
        </div>

        {/* 4. Payout Balance (UsePay API) */}
        <div
          className="glass-card"
          style={{
            padding: '0.85rem 1rem',
            borderTop: '2.5px solid #38bdf8',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.75rem',
            background: 'linear-gradient(135deg, rgba(56, 189, 248, 0.12), rgba(15, 23, 42, 0.65))'
          }}
          title={apiBalance?.company_name ? `Agent: ${apiBalance.company_name}` : 'Payout API Wallet'}
        >
          <div style={{ minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
              <span style={{ fontSize: '0.68rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                Payout Balance
              </span>
              <button
                type="button"
                onClick={loadApiBalance}
                title="Refresh Payout Balance"
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: 'var(--text-muted)',
                  cursor: 'pointer',
                  padding: '2px',
                  display: 'inline-flex',
                  alignItems: 'center'
                }}
              >
                <RefreshCw size={11} className={loadingApiBalance ? 'spin' : ''} />
              </button>
            </div>
            <div style={{ fontSize: '1.25rem', fontWeight: 900, color: '#38bdf8', fontFamily: 'var(--font-mono)', marginTop: '0.2rem', lineHeight: 1.2 }}>
              ₹{payoutApiBalance !== null ? payoutApiBalance.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '0.00'}
            </div>
            <div style={{ fontSize: '0.67rem', color: 'var(--text-muted)', marginTop: '0.15rem' }}>
              Live B2B Payout balance
            </div>
          </div>
          <div
            style={{
              width: '36px',
              height: '36px',
              borderRadius: '10px',
              background: 'rgba(56, 189, 248, 0.16)',
              border: '1px solid rgba(56, 189, 248, 0.35)',
              color: '#38bdf8',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0
            }}
          >
            <Send size={18} />
          </div>
        </div>
      </div>

      {/* Real-Time Date Filter + 6 Service Cards */}
      <div className="glass-card" style={{ padding: '1.6rem', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '1rem' }}>
          <div>
            <h3 style={{ fontSize: '1.1rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '0.5rem', margin: 0 }}>
              <TrendingUp size={18} style={{ color: 'var(--accent-cyan)' }} />
              Service-Wise Revenue &amp; Volume Analytics (6 Cards)
            </h3>
            <p style={{ margin: '0.2rem 0 0 0', fontSize: '0.78rem', color: 'var(--text-muted)' }}>
              Click any card to open full transaction history • Filter updates all counts &amp; charts live
            </p>
          </div>

          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}>
            <Calendar size={15} style={{ color: 'var(--accent-cyan)' }} />
            <select
              className="form-input no-icon"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              style={{ width: 'auto', padding: '0.45rem 0.75rem', fontSize: '0.82rem', cursor: 'pointer', fontWeight: 700, height: 'auto' }}
            >
              <option value="TODAY">Today</option>
              <option value="YESTERDAY">Yesterday</option>
              <option value="LAST_7_DAYS">Last 7 Days</option>
              <option value="LAST_30_DAYS">Last 30 Days</option>
              <option value="THIS_MONTH">This Month</option>
              <option value="LAST_MONTH">Last Month</option>
              <option value="ALL_TIME">All Time</option>
              <option value="CUSTOM">Custom Date Range</option>
            </select>
          </div>
        </div>

        {dateFilter === 'CUSTOM' && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'center', padding: '0.75rem 1rem', borderRadius: '10px', background: 'rgba(15, 23, 42, 0.6)', border: '1px solid var(--border-color)' }}>
            <Calendar size={16} style={{ color: 'var(--accent-cyan)' }} />
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.78rem' }}>
              <span style={{ color: 'var(--text-muted)' }}>From:</span>
              <input
                type="date"
                className="form-input"
                value={customStartDate}
                onChange={(e) => setCustomStartDate(e.target.value)}
                style={{ padding: '0.3rem 0.6rem', fontSize: '0.78rem', width: 'auto' }}
              />
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.78rem' }}>
              <span style={{ color: 'var(--text-muted)' }}>To:</span>
              <input
                type="date"
                className="form-input"
                value={customEndDate}
                onChange={(e) => setCustomEndDate(e.target.value)}
                style={{ padding: '0.3rem 0.6rem', fontSize: '0.78rem', width: 'auto' }}
              />
            </div>
          </div>
        )}

        {/* Combined Grand Summary Strip */}
        <div style={{ padding: '0.85rem 1.15rem', borderRadius: '14px', background: 'rgba(15, 23, 42, 0.65)', border: '1px solid var(--border-color)', display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem' }}>
          <div style={{ padding: '0.45rem 0.9rem', borderRadius: '10px', background: 'rgba(245, 158, 11, 0.12)', border: '1px solid rgba(245, 158, 11, 0.35)', fontSize: '0.82rem', fontWeight: 700, color: 'var(--accent-amber)' }}>
            Total Charges (All 6): <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 900 }}>₹{totalChargesAll.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
          </div>
          <span
            onClick={onNavigateToUsers}
            style={{ cursor: 'pointer', fontSize: '0.75rem', fontWeight: 700, color: '#c084fc' }}
          >
            {registeredCount || 0} Registered Users →
          </span>
        </div>

        {/* 6 Service Cards Grid (3 Cards Per Row) */}
        <div className="grid-cards-3">
          {/* Card 1: QR Payment (Approved) */}
          <div
            onClick={() => handleCardNavigate('qr-requests')}
            style={{ cursor: 'pointer', background: 'rgba(0,0,0,0.34)', padding: '1.25rem', borderRadius: '16px', border: '1px solid var(--border-color)', borderLeft: '4px solid var(--accent-emerald)', display: 'flex', flexDirection: 'column', gap: '0.65rem' }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: '0.85rem', fontWeight: 800, color: '#fff', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                <QrCode size={17} style={{ color: 'var(--accent-emerald)' }} />
                1. QR Approved Payment
              </span>
              <span style={{ fontSize: '0.72rem', fontWeight: 800, padding: '3px 9px', borderRadius: '999px', background: 'rgba(16, 185, 129, 0.15)', color: 'var(--accent-emerald)' }}>
                {qrApprovedCount} Approved
              </span>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '0.5rem' }}>
              <div>
                <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>Total Approved Amount</div>
                <div style={{ fontSize: '1.45rem', fontWeight: 900, color: 'var(--accent-emerald)', fontFamily: 'var(--font-mono)' }}>
                  ₹{qrApprovedTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>QR Charge Collected</div>
                <div style={{ fontSize: '0.9rem', color: 'var(--accent-amber)', fontWeight: 800, fontFamily: 'var(--font-mono)' }}>
                  ₹{qrChargeTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </div>
              </div>
            </div>

            <WaveAreaChart data={qrChartData} color="#10b981" gradId="adminQrWave" />
          </div>

          {/* Card 2: Offline Bill Pay (Approved) */}
          <div
            onClick={() => handleCardNavigate('offline-requests')}
            style={{ cursor: 'pointer', background: 'rgba(0,0,0,0.34)', padding: '1.25rem', borderRadius: '16px', border: '1px solid var(--border-color)', borderLeft: '4px solid var(--accent-amber)', display: 'flex', flexDirection: 'column', gap: '0.65rem' }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: '0.85rem', fontWeight: 800, color: '#fff', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                <Building2 size={17} style={{ color: 'var(--accent-amber)' }} />
                2. Offline Bill Pay
              </span>
              <span style={{ fontSize: '0.72rem', fontWeight: 800, padding: '3px 9px', borderRadius: '999px', background: 'rgba(245, 158, 11, 0.15)', color: 'var(--accent-amber)' }}>
                {offlineApprovedCount} Approved
              </span>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '0.5rem' }}>
              <div>
                <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>Approved Total Amount</div>
                <div style={{ fontSize: '1.45rem', fontWeight: 900, color: '#fbbf24', fontFamily: 'var(--font-mono)' }}>
                  ₹{offlineApprovedTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>Bill Charge Collected</div>
                <div style={{ fontSize: '0.9rem', color: 'var(--accent-amber)', fontWeight: 800, fontFamily: 'var(--font-mono)' }}>
                  ₹{offlineChargeTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </div>
              </div>
            </div>

            <HalfDonutSparklineChart
              data={offlineChartData}
              submittedCount={offlineSubmittedCount}
              approvedCount={offlineApprovedCount}
              pendingCount={pendingOfflineCount}
              rejectedCount={rejectedOfflineCount}
            />
          </div>

          {/* Card 3: Bank Payout (Success) */}
          <div
            onClick={() => handleCardNavigate('payout-transactions')}
            style={{ cursor: 'pointer', background: 'rgba(0,0,0,0.34)', padding: '1.25rem', borderRadius: '16px', border: '1px solid var(--border-color)', borderLeft: '4px solid #38bdf8', display: 'flex', flexDirection: 'column', gap: '0.65rem' }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: '0.85rem', fontWeight: 800, color: '#fff', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                <Send size={17} style={{ color: '#38bdf8' }} />
                3. Bank Payout
              </span>
              <span style={{ fontSize: '0.72rem', fontWeight: 800, padding: '3px 9px', borderRadius: '999px', background: 'rgba(56, 189, 248, 0.15)', color: '#38bdf8' }}>
                {payoutSuccessCount} Success
              </span>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '0.5rem' }}>
              <div>
                <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>Payout Success Volume</div>
                <div style={{ fontSize: '1.45rem', fontWeight: 900, color: '#38bdf8', fontFamily: 'var(--font-mono)' }}>
                  ₹{payoutSuccessTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>Payout Charge Collected</div>
                <div style={{ fontSize: '0.9rem', color: 'var(--accent-amber)', fontWeight: 800, fontFamily: 'var(--font-mono)' }}>
                  ₹{payoutChargeTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </div>
              </div>
            </div>

            <ComboBarLineChart data={payoutChartData} barColor="#0284c7" lineColor="#f59e0b" />
          </div>

          {/* Card 4: Bank Verify (Penny Drop) */}
          <div
            onClick={() => handleCardNavigate('verification-history')}
            style={{ cursor: 'pointer', background: 'rgba(0,0,0,0.34)', padding: '1.25rem', borderRadius: '16px', border: '1px solid var(--border-color)', borderLeft: '4px solid #a855f7', display: 'flex', flexDirection: 'column', gap: '0.65rem' }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: '0.85rem', fontWeight: 800, color: '#fff', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                <ShieldCheck size={17} style={{ color: '#a855f7' }} />
                4. Bank Verify (Penny Drop)
              </span>
              <span style={{ fontSize: '0.72rem', fontWeight: 800, padding: '3px 9px', borderRadius: '999px', background: 'rgba(168, 85, 247, 0.18)', color: '#c084fc' }}>
                {verifySuccessCount} Verified
              </span>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '0.5rem' }}>
              <div>
                <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>Verification Charge Collected</div>
                <div style={{ fontSize: '1.45rem', fontWeight: 900, color: '#c084fc', fontFamily: 'var(--font-mono)' }}>
                  ₹{verifyChargeTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>Verified Count</div>
                <div style={{ fontSize: '0.9rem', color: 'var(--accent-emerald)', fontWeight: 800, fontFamily: 'var(--font-mono)' }}>
                  {verifySuccessCount} Done ({failedVerifiesCount} Fail)
                </div>
              </div>
            </div>

            <DonutGaugeChart
              successCount={verifySuccessCount}
              failedCount={failedVerifiesCount}
              totalFee={verifyChargeTotal}
            />
          </div>

          {/* Card 5: 8-Bank CC Bill Pay (Success) */}
          <div
            onClick={() => handleCardNavigate('cc-bill-transactions')}
            style={{ cursor: 'pointer', background: 'rgba(0,0,0,0.34)', padding: '1.25rem', borderRadius: '16px', border: '1px solid var(--border-color)', borderLeft: '4px solid #f43f5e', display: 'flex', flexDirection: 'column', gap: '0.65rem' }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: '0.85rem', fontWeight: 800, color: '#fff', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                <CreditCard size={17} style={{ color: '#f43f5e' }} />
                5. CC Bill Pay (8 Banks)
              </span>
              <span style={{ fontSize: '0.72rem', fontWeight: 800, padding: '3px 9px', borderRadius: '999px', background: 'rgba(244, 63, 94, 0.18)', color: '#fb7185' }}>
                {ccSuccessCount} Success
              </span>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '0.5rem' }}>
              <div>
                <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>Successful CC Volume</div>
                <div style={{ fontSize: '1.45rem', fontWeight: 900, color: '#fb7185', fontFamily: 'var(--font-mono)' }}>
                  ₹{ccBillTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>CC Charges Collected</div>
                <div style={{ fontSize: '0.9rem', color: 'var(--accent-amber)', fontWeight: 800, fontFamily: 'var(--font-mono)' }}>
                  ₹{ccChargeTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </div>
              </div>
            </div>

            <WaveAreaChart data={ccChartData} color="#f43f5e" gradId="adminCcWave" />
          </div>

          {/* Card 6: Live Bill Payment / BBPS (Success) */}
          <div
            onClick={() => handleCardNavigate('bill-transactions')}
            style={{ cursor: 'pointer', background: 'rgba(0,0,0,0.34)', padding: '1.25rem', borderRadius: '16px', border: '1px solid var(--border-color)', borderLeft: '4px solid var(--primary)', display: 'flex', flexDirection: 'column', gap: '0.65rem' }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: '0.85rem', fontWeight: 800, color: '#fff', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                <Receipt size={17} style={{ color: '#818cf8' }} />
                6. Live Bill Payment (BBPS)
              </span>
              <span style={{ fontSize: '0.72rem', fontWeight: 800, padding: '3px 9px', borderRadius: '999px', background: 'rgba(99, 102, 241, 0.18)', color: '#818cf8' }}>
                {liveBillSuccessCount} Success
              </span>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '0.5rem' }}>
              <div>
                <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>Total Bill Payment Volume</div>
                <div style={{ fontSize: '1.45rem', fontWeight: 900, color: '#818cf8', fontFamily: 'var(--font-mono)' }}>
                  ₹{liveBillTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>Bill Charge Collected</div>
                <div style={{ fontSize: '0.9rem', color: 'var(--accent-amber)', fontWeight: 800, fontFamily: 'var(--font-mono)' }}>
                  ₹{liveBillChargeTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </div>
              </div>
            </div>

            <VerticalBarChart data={liveBillChartData} color="#6366f1" highlightColor="#38bdf8" />
          </div>
        </div>
      </div>
    </div>
  );
}
