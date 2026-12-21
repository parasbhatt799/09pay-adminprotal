import React, { useState, useEffect } from 'react';
import { User, Smartphone, Wallet, ArrowUpRight, CheckCircle2, QrCode, RefreshCw, Percent, LayoutDashboard, LogOut, History, Shield, DollarSign, Receipt, FileText, BarChart3, Building2, Send, ShieldCheck, Calendar, CreditCard, Clock } from 'lucide-react';
import {
  fetchUserProfile,
  fetchUserPaymentRequests,
  fetchUserOfflineBillRequests,
  fetchUserBillPayments,
  fetchUserPayouts,
  fetchUserPayoutVerifications,
  fetchUserCCBills,
  fetchDashboardSummaryMetrics,
  settleDueT1Payments,
  supabase
} from '../lib/supabase';
import { UserNavTabs } from './UserNavTabs';
import { T1CountdownClock } from './T1CountdownClock';
import { DateRangeSelect, CustomDateRangeBar } from './DateRangeFilterDropdown';
import {
  filterItemsByDateRange,
  buildChartBuckets,
  WaveAreaChart,
  HalfDonutSparklineChart,
  VerticalBarChart,
  ComboBarLineChart,
  DonutGaugeChart,
  ServiceChargeBarChart
} from './DashboardCharts';

export function UserDashboard({ currentUser, activeTab = 'dashboard', onNavigateTab, onLogout }) {
  const [profile, setProfile] = useState(currentUser);
  const [userRequests, setUserRequests] = useState([]);
  const [offlineRequests, setOfflineRequests] = useState([]);
  const [liveBills, setLiveBills] = useState([]);
  const [payouts, setPayouts] = useState([]);
  const [verifications, setVerifications] = useState([]);
  const [ccBills, setCcBills] = useState([]);
  const [dbSummary, setDbSummary] = useState(null);
  const [allTimeDbSummary, setAllTimeDbSummary] = useState(null);
  const [loading, setLoading] = useState(true);

  // Real-Time Dashboard Chart Date Filter (Default: Today)
  const [dateFilter, setDateFilter] = useState('TODAY');
  const [customStartDate, setCustomStartDate] = useState('');
  const [customEndDate, setCustomEndDate] = useState('');

  const loadDbSummaries = async (f = dateFilter, s = customStartDate, e = customEndDate) => {
    if (!currentUser?.id) return;
    const [filteredSum, allSum] = await Promise.all([
      fetchDashboardSummaryMetrics({ userId: currentUser.id, dateFilter: f, customStart: s, customEnd: e }).catch(() => null),
      fetchDashboardSummaryMetrics({ userId: currentUser.id, dateFilter: 'ALL_TIME' }).catch(() => null)
    ]);
    if (filteredSum) setDbSummary(filteredSum);
    if (allSum) setAllTimeDbSummary(allSum);
  };

  const loadUserData = async (silent = false) => {
    try {
      if (!silent) setLoading(true);
      if (currentUser?.id) {
        await settleDueT1Payments(currentUser.id).catch(() => null);
        const [prof, qrReqs, offReqs, billReqs, payoutList, verifyList, ccList] = await Promise.all([
          fetchUserProfile(currentUser.id).catch(() => null),
          fetchUserPaymentRequests(currentUser.id).catch(() => []),
          fetchUserOfflineBillRequests(currentUser.id).catch(() => []),
          fetchUserBillPayments(currentUser.id).catch(() => []),
          fetchUserPayouts(currentUser.id).catch(() => []),
          fetchUserPayoutVerifications(currentUser.id).catch(() => []),
          fetchUserCCBills(currentUser.id).catch(() => []),
          loadDbSummaries(dateFilter, customStartDate, customEndDate).catch(() => null)
        ]);

        if (prof) setProfile(prof);
        setUserRequests(qrReqs || []);
        setOfflineRequests(offReqs || []);
        setLiveBills(billReqs || []);
        setPayouts(payoutList || []);
        setVerifications(verifyList || []);
        setCcBills(ccList || []);
      }
    } catch (err) {
      console.error('Error fetching user dashboard data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDbSummaries(dateFilter, customStartDate, customEndDate);
  }, [currentUser?.id, dateFilter, customStartDate, customEndDate]);

  useEffect(() => {
    loadUserData();
  }, [currentUser]);

  // Supabase Realtime & Window Event Subscriptions for instant overview updates
  useEffect(() => {
    const handleRefresh = () => loadUserData(true);
    window.addEventListener('09pay-user-updated', handleRefresh);
    window.addEventListener('09pay-qr-requests-updated', handleRefresh);
    window.addEventListener('09pay-offline-requests-updated', handleRefresh);
    window.addEventListener('09pay-payouts-updated', handleRefresh);
    window.addEventListener('09pay-verifications-updated', handleRefresh);
    window.addEventListener('09pay-cc-bills-updated', handleRefresh);

    let channel = null;
    if (supabase && currentUser?.id) {
      channel = supabase
        .channel(`user-dashboard-realtime-${currentUser.id}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'payment_requests' }, handleRefresh)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'offline_bill_requests' }, handleRefresh)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'bill_payments' }, handleRefresh)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'payout_transactions' }, handleRefresh)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'payout_verifications' }, handleRefresh)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'cc_bill_payments' }, handleRefresh)
        .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'profiles' }, (payload) => {
          if (payload.new && payload.new.id === currentUser.id) {
            setProfile(payload.new);
          }
        })
        .subscribe();
    }

    return () => {
      window.removeEventListener('09pay-user-updated', handleRefresh);
      window.removeEventListener('09pay-qr-requests-updated', handleRefresh);
      window.removeEventListener('09pay-offline-requests-updated', handleRefresh);
      window.removeEventListener('09pay-payouts-updated', handleRefresh);
      window.removeEventListener('09pay-verifications-updated', handleRefresh);
      window.removeEventListener('09pay-cc-bills-updated', handleRefresh);
      if (channel && supabase) supabase.removeChannel(channel);
    };
  }, [currentUser?.id]);

  const walletBalance = profile?.wallet_balance || 0;
  const t1WalletBalance = Number(profile?.t1_wallet_balance || 0);
  const chargePercent = profile?.qr_charge_percent || 1;
  const t1ChargePercent = Number(profile?.qr_t1_charge_percent || 0);

  // Filtered datasets for Quick Account Overview & Real-Time Charts
  const fQrReqs = filterItemsByDateRange(userRequests, dateFilter, customStartDate, customEndDate);
  const fOfflineReqs = filterItemsByDateRange(offlineRequests, dateFilter, customStartDate, customEndDate);
  const fLiveBills = filterItemsByDateRange(liveBills, dateFilter, customStartDate, customEndDate);
  const fPayouts = filterItemsByDateRange(payouts, dateFilter, customStartDate, customEndDate);
  const fVerifies = filterItemsByDateRange(verifications, dateFilter, customStartDate, customEndDate);
  const fCcBills = filterItemsByDateRange(ccBills, dateFilter, customStartDate, customEndDate);

  // 1. QR Approved Payments (Left Stats + Card 1)
  const allApprovedReqs = userRequests.filter(r => r.status === 'approved');
  const allPendingReqs = userRequests.filter(r => r.status === 'pending');

  const approvedReqs = fQrReqs.filter(r => r.status === 'approved');
  const getQrCharge = (r) => {
    const gross = Number(r.amount || 0);
    const net = r.net_amount ?? r.net_credited;
    if (net !== undefined && net !== null) return Math.max(0, gross - Number(net));
    const pct = Number(r.charge_percent ?? chargePercent ?? 0);
    return Number(((gross * pct) / 100).toFixed(2));
  };
  const qrApprovedCount = dbSummary?.viaRpc ? Number(dbSummary.qr?.approved_count || 0) : approvedReqs.length;
  const approvedTotal = dbSummary?.viaRpc ? Number(dbSummary.qr?.approved_amount || 0) : approvedReqs.reduce((sum, r) => sum + Number(r.amount || 0), 0);
  const pendingTotal = allTimeDbSummary?.viaRpc ? Number(allTimeDbSummary.qr?.pending_amount || 0) : allPendingReqs.reduce((sum, r) => sum + Number(r.amount || 0), 0);
  const netCreditedTotal = allTimeDbSummary?.viaRpc ? Number(allTimeDbSummary.qr?.net_credited_total || 0) : allApprovedReqs.reduce((sum, r) => sum + Number(r.net_amount ?? r.net_credited ?? 0), 0);
  const qrChargeTotal = dbSummary?.viaRpc ? Number(dbSummary.qr?.charge_total || 0) : approvedReqs.reduce((sum, r) => sum + getQrCharge(r), 0);
  const qrChartData = buildChartBuckets(approvedReqs, dateFilter, customStartDate, customEndDate, (r) => Number(r.amount || 0));

  // 2. Offline Bill Payments (Card 2)
  const approvedOffline = fOfflineReqs.filter(r => r.status === 'approved');
  const offlineSubmittedCount = dbSummary?.viaRpc ? Number(dbSummary.offline?.submitted_count || 0) : fOfflineReqs.length;
  const offlineApprovedCount = dbSummary?.viaRpc ? Number(dbSummary.offline?.approved_count || 0) : approvedOffline.length;
  const pendingOfflineCount = dbSummary?.viaRpc ? Number(dbSummary.offline?.pending_count || 0) : fOfflineReqs.filter(r => r.status === 'pending').length;
  const rejectedOfflineCount = dbSummary?.viaRpc ? Number(dbSummary.offline?.rejected_count || 0) : fOfflineReqs.filter(r => r.status === 'rejected').length;
  const offlineApprovedTotal = dbSummary?.viaRpc ? Number(dbSummary.offline?.approved_amount || 0) : approvedOffline.reduce((sum, r) => sum + Number(r.amount || 0), 0);
  const offlineChargeTotal = dbSummary?.viaRpc ? Number(dbSummary.offline?.charge_total || 0) : approvedOffline.reduce((sum, r) => sum + Number(r.charge_amount || 0), 0);
  const offlineChartData = buildChartBuckets(approvedOffline, dateFilter, customStartDate, customEndDate, (r) => Number(r.amount || 0));

  // 3. Live Bill Payments (BBPS) (Card 3)
  const successLiveBills = fLiveBills.filter(b => String(b.status || '').toUpperCase() === 'SUCCESS');
  const liveBillSuccessCount = dbSummary?.viaRpc ? Number(dbSummary.live_bill?.success_count || 0) : successLiveBills.length;
  const liveBillTotal = dbSummary?.viaRpc ? Number(dbSummary.live_bill?.success_amount || 0) : successLiveBills.reduce((sum, b) => sum + Number(b.amount || 0), 0);
  const liveBillChargeTotal = dbSummary?.viaRpc ? Number(dbSummary.live_bill?.charge_total || 0) : successLiveBills.reduce((sum, b) => sum + Number(b.charge_amount || 0), 0);
  const liveBillChartData = buildChartBuckets(successLiveBills, dateFilter, customStartDate, customEndDate, (b) => Number(b.amount || 0));

  // 4. Bank Payouts (Card 4)
  const successPayouts = fPayouts.filter(p => p.status === 'success');
  const payoutSuccessCount = dbSummary?.viaRpc ? Number(dbSummary.payout?.success_count || 0) : successPayouts.length;
  const payoutTotal = dbSummary?.viaRpc ? Number(dbSummary.payout?.success_amount || 0) : successPayouts.reduce((sum, p) => sum + Number(p.amount || 0), 0);
  const payoutChargeTotal = dbSummary?.viaRpc ? Number(dbSummary.payout?.charge_total || 0) : successPayouts.reduce((sum, p) => sum + Number(p.user_charge || 0), 0);
  const payoutChartData = buildChartBuckets(
    successPayouts,
    dateFilter,
    customStartDate,
    customEndDate,
    (p) => Number(p.amount || 0),
    (p) => Number(p.user_charge || 0)
  );

  // 5. Bank Verify (Penny Drop) (Card 5)
  const successVerifies = fVerifies.filter(v => v.status === 'success');
  const verifySuccessCount = dbSummary?.viaRpc ? Number(dbSummary.verify?.success_count || 0) : successVerifies.length;
  const failedVerifiesCount = dbSummary?.viaRpc ? Number(dbSummary.verify?.failed_count || 0) : fVerifies.filter(v => v.status !== 'success').length;
  const verifyChargeTotal = dbSummary?.viaRpc ? Number(dbSummary.verify?.fee_total || 0) : successVerifies.reduce((sum, v) => sum + Number(v.user_charge_deducted || 0), 0);

  // 6. CC Bill Pay (8 Banks) (Card 6)
  const successCCBills = fCcBills.filter(c => c.status === 'success');
  const ccSuccessCount = dbSummary?.viaRpc ? Number(dbSummary.cc_bill?.success_count || 0) : successCCBills.length;
  const ccBillTotal = dbSummary?.viaRpc ? Number(dbSummary.cc_bill?.success_amount || 0) : successCCBills.reduce((sum, c) => sum + Number(c.amount || 0), 0);
  const ccChargeTotal = dbSummary?.viaRpc ? Number(dbSummary.cc_bill?.charge_total || 0) : successCCBills.reduce((sum, c) => sum + Number(c.user_charge || 0), 0);
  const ccChartData = buildChartBuckets(successCCBills, dateFilter, customStartDate, customEndDate, (c) => Number(c.amount || 0));

  // Combined Totals across ALL 6 cards
  const totalChargesAll = Number((qrChargeTotal + offlineChargeTotal + liveBillChargeTotal + payoutChargeTotal + verifyChargeTotal + ccChargeTotal).toFixed(2));
  const totalSuccessCountAll =
    qrApprovedCount +
    offlineApprovedCount +
    liveBillSuccessCount +
    payoutSuccessCount +
    verifySuccessCount +
    ccSuccessCount;

  const chargeSegments = [
    { label: 'QR', val: qrChargeTotal, color: '#10b981' },
    { label: 'Offline Bill', val: offlineChargeTotal, color: '#f59e0b' },
    { label: 'Live Bill', val: liveBillChargeTotal, color: '#6366f1' },
    { label: 'Payout', val: payoutChargeTotal, color: '#38bdf8' },
    { label: 'Penny Drop', val: verifyChargeTotal, color: '#a855f7' },
    { label: 'CC Bill Pay', val: ccChargeTotal, color: '#f43f5e' }
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {/* Welcome Subheader Banner (100% Identical Header Styling) */}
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
            Welcome, {profile?.full_name || 'User'}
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
            Overview of your 09Pay account, wallet balance, and recent activity
          </p>
        </div>
      </div>

      {/* RapiPay Style Split Layout: Left Wallet Card + Right Side Navigation Tabs & View Content */}
      <div 
        style={{ 
          display: 'grid', 
          gridTemplateColumns: '320px 1fr', 
          gap: '1.75rem', 
          alignItems: 'start' 
        }}
      >
        {/* Left Side: 09Pay Wallet Balance Card & Quick Stats */}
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
              Available balance credited automatically upon admin approval of payment request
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
                onSettled={() => loadUserData(true)}
              />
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
                <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>INSTANT / T+1 RATE</span>
                <strong style={{ color: 'var(--accent-purple)', fontFamily: 'var(--font-mono)' }}>
                  {chargePercent}% / <span style={{ color: '#fbbf24' }}>{t1ChargePercent}%</span>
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

        {/* Right Side: Horizontal Tabs Bar + Dashboard Overview */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          {/* Navigation Tabs Bar */}
          <UserNavTabs activeTab={activeTab} onNavigateTab={onNavigateTab} historyTarget="history-qr" />

          {/* Quick Account Overview (Real-Time Filter + 5 Cards with Distinct Live Graphs) */}
          <div className="glass-card" style={{ padding: '1.75rem', display: 'flex', flexDirection: 'column', gap: '1.35rem' }}>
            {/* Header + Real-Time Date Filter */}
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '1rem' }}>
              <div>
                <h3 style={{ fontSize: '1.15rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '0.5rem', margin: 0 }}>
                  <Shield size={19} style={{ color: 'var(--accent-cyan)' }} />
                  Quick Account Overview
                </h3>
                <p style={{ margin: '0.2rem 0 0 0', fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                  Real-time service analytics, applied charges & interactive graphs
                </p>
              </div>

              {/* Date Range Filter Dropdown */}
              <DateRangeSelect
                value={dateFilter}
                onChange={(val) => setDateFilter(val)}
              />
            </div>

            {/* Custom Date Pickers when CUSTOM selected */}
            {dateFilter === 'CUSTOM' && (
              <CustomDateRangeBar
                startDate={customStartDate}
                endDate={customEndDate}
                onStartChange={(val) => setCustomStartDate(val)}
                onEndChange={(val) => setCustomEndDate(val)}
                onClear={() => { setCustomStartDate(''); setCustomEndDate(''); }}
                style={{ padding: '0.65rem 0.9rem', borderRadius: '10px', border: '1px solid var(--border-color)' }}
              />
            )}

            {/* 7 Service Cards Grid */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))', gap: '1.15rem' }}>
              {/* 1. QR Approved Payment -> Wave Area Chart */}
              <div
                onClick={() => onNavigateTab && onNavigateTab('history-qr')}
                style={{ cursor: 'pointer', background: 'rgba(0,0,0,0.34)', padding: '1.25rem', borderRadius: '16px', border: '1px solid var(--border-color)', borderLeft: '4px solid var(--accent-emerald)', display: 'flex', flexDirection: 'column', gap: '0.65rem' }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: '0.82rem', fontWeight: 800, color: '#fff', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                    <QrCode size={16} style={{ color: 'var(--accent-emerald)' }} />
                    QR Approved Payment
                  </span>
                  <span style={{ fontSize: '0.7rem', fontWeight: 800, padding: '3px 8px', borderRadius: '999px', background: 'rgba(16, 185, 129, 0.15)', color: 'var(--accent-emerald)' }}>
                    {qrApprovedCount} Success
                  </span>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '0.5rem' }}>
                  <div style={{ fontSize: '1.45rem', fontWeight: 900, color: 'var(--accent-emerald)', fontFamily: 'var(--font-mono)' }}>
                    ₹{approvedTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </div>
                  <div style={{ fontSize: '0.76rem', color: 'var(--accent-amber)', fontWeight: 700 }}>
                    Charge: ₹{qrChargeTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </div>
                </div>

                <WaveAreaChart data={qrChartData} color="#10b981" gradId="qrWaveGrad" />
              </div>

              {/* 2. Offline Bill Payment -> Half-Donut Arc Gauge + Mini Trend Sparkline */}
              <div
                onClick={() => onNavigateTab && onNavigateTab('history-offline')}
                style={{ cursor: 'pointer', background: 'rgba(0,0,0,0.34)', padding: '1.25rem', borderRadius: '16px', border: '1px solid var(--border-color)', borderLeft: '4px solid var(--accent-amber)', display: 'flex', flexDirection: 'column', gap: '0.65rem' }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: '0.82rem', fontWeight: 800, color: '#fff', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                    <Building2 size={16} style={{ color: 'var(--accent-amber)' }} />
                    Offline Bill Payment
                  </span>
                  <span style={{ fontSize: '0.7rem', fontWeight: 800, padding: '3px 8px', borderRadius: '999px', background: 'rgba(245, 158, 11, 0.15)', color: 'var(--accent-amber)' }}>
                    {offlineApprovedCount} Success
                  </span>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '0.5rem' }}>
                  <div style={{ fontSize: '1.45rem', fontWeight: 900, color: '#fbbf24', fontFamily: 'var(--font-mono)' }}>
                    ₹{offlineApprovedTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </div>
                  <div style={{ fontSize: '0.76rem', color: 'var(--accent-amber)', fontWeight: 700 }}>
                    Charge: ₹{offlineChargeTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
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

              {/* 3. Live Bill Payment -> Vertical Bar Column Chart */}
              <div
                onClick={() => onNavigateTab && onNavigateTab('history-bill')}
                style={{ cursor: 'pointer', background: 'rgba(0,0,0,0.34)', padding: '1.25rem', borderRadius: '16px', border: '1px solid var(--border-color)', borderLeft: '4px solid var(--primary)', display: 'flex', flexDirection: 'column', gap: '0.65rem' }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: '0.82rem', fontWeight: 800, color: '#fff', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                    <Receipt size={16} style={{ color: '#818cf8' }} />
                    Live Bill Payment
                  </span>
                  <span style={{ fontSize: '0.7rem', fontWeight: 800, padding: '3px 8px', borderRadius: '999px', background: 'rgba(99, 102, 241, 0.18)', color: '#818cf8' }}>
                    {liveBillSuccessCount} Success
                  </span>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '0.5rem' }}>
                  <div style={{ fontSize: '1.45rem', fontWeight: 900, color: '#818cf8', fontFamily: 'var(--font-mono)' }}>
                    ₹{liveBillTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </div>
                  <div style={{ fontSize: '0.76rem', color: 'var(--accent-amber)', fontWeight: 700 }}>
                    Charge: ₹{liveBillChargeTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </div>
                </div>

                <VerticalBarChart data={liveBillChartData} color="#6366f1" highlightColor="#38bdf8" />
              </div>

              {/* 4. Bank Payout -> Combo Bar + Charge Line Chart */}
              <div
                onClick={() => onNavigateTab && onNavigateTab('history-payout')}
                style={{ cursor: 'pointer', background: 'rgba(0,0,0,0.34)', padding: '1.25rem', borderRadius: '16px', border: '1px solid var(--border-color)', borderLeft: '4px solid #38bdf8', display: 'flex', flexDirection: 'column', gap: '0.65rem' }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: '0.82rem', fontWeight: 800, color: '#fff', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                    <Send size={16} style={{ color: '#38bdf8' }} />
                    Bank Payout
                  </span>
                  <span style={{ fontSize: '0.7rem', fontWeight: 800, padding: '3px 8px', borderRadius: '999px', background: 'rgba(56, 189, 248, 0.15)', color: '#38bdf8' }}>
                    {payoutSuccessCount} Success
                  </span>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '0.5rem' }}>
                  <div style={{ fontSize: '1.45rem', fontWeight: 900, color: '#38bdf8', fontFamily: 'var(--font-mono)' }}>
                    ₹{payoutTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </div>
                  <div style={{ fontSize: '0.76rem', color: 'var(--accent-amber)', fontWeight: 700 }}>
                    Charge: ₹{payoutChargeTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </div>
                </div>

                <ComboBarLineChart data={payoutChartData} barColor="#0284c7" lineColor="#f59e0b" />
              </div>

              {/* 5. Bank Verify (Penny Drop) -> Circular Donut Gauge Chart */}
              <div
                onClick={() => onNavigateTab && onNavigateTab('history-verify')}
                style={{ cursor: 'pointer', background: 'rgba(0,0,0,0.34)', padding: '1.25rem', borderRadius: '16px', border: '1px solid var(--border-color)', borderLeft: '4px solid #a855f7', display: 'flex', flexDirection: 'column', gap: '0.65rem' }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: '0.82rem', fontWeight: 800, color: '#fff', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                    <ShieldCheck size={16} style={{ color: '#a855f7' }} />
                    Bank Verify (Penny Drop)
                  </span>
                  <span style={{ fontSize: '0.7rem', fontWeight: 800, padding: '3px 8px', borderRadius: '999px', background: 'rgba(168, 85, 247, 0.18)', color: '#c084fc' }}>
                    {verifySuccessCount} Verified
                  </span>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '0.5rem' }}>
                  <div style={{ fontSize: '1.45rem', fontWeight: 900, color: '#c084fc', fontFamily: 'var(--font-mono)' }}>
                    {verifySuccessCount} Accounts
                  </div>
                  <div style={{ fontSize: '0.76rem', color: 'var(--accent-amber)', fontWeight: 700 }}>
                    Fee: ₹{verifyChargeTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </div>
                </div>

                <DonutGaugeChart
                  successCount={verifySuccessCount}
                  failedCount={failedVerifiesCount}
                  totalFee={verifyChargeTotal}
                />
              </div>

              {/* 6. CC Bill Pay (8 Banks) -> Wave Area Chart */}
              <div
                onClick={() => onNavigateTab && onNavigateTab('history-cc')}
                style={{ cursor: 'pointer', background: 'rgba(0,0,0,0.34)', padding: '1.25rem', borderRadius: '16px', border: '1px solid var(--border-color)', borderLeft: '4px solid #f43f5e', display: 'flex', flexDirection: 'column', gap: '0.65rem' }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: '0.82rem', fontWeight: 800, color: '#fff', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                    <CreditCard size={16} style={{ color: '#f43f5e' }} />
                    CC Bill Pay (8 Banks)
                  </span>
                  <span style={{ fontSize: '0.7rem', fontWeight: 800, padding: '3px 8px', borderRadius: '999px', background: 'rgba(244, 63, 94, 0.18)', color: '#fb7185' }}>
                    {ccSuccessCount} Success
                  </span>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '0.5rem' }}>
                  <div style={{ fontSize: '1.45rem', fontWeight: 900, color: '#fb7185', fontFamily: 'var(--font-mono)' }}>
                    ₹{ccBillTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </div>
                  <div style={{ fontSize: '0.76rem', color: 'var(--accent-amber)', fontWeight: 700 }}>
                    Charge: ₹{ccChargeTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </div>
                </div>

                <WaveAreaChart data={ccChartData} color="#f43f5e" gradId="ccWaveGrad" />
              </div>

              {/* 7. Total Charges (All 6 Services) */}
              <div
                style={{ background: 'rgba(0,0,0,0.34)', padding: '1.25rem', borderRadius: '16px', border: '1px solid var(--border-color)', borderLeft: '4px solid var(--accent-amber)', display: 'flex', flexDirection: 'column', gap: '0.65rem' }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: '0.82rem', fontWeight: 800, color: '#fff', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                    <DollarSign size={16} style={{ color: 'var(--accent-amber)' }} />
                    Total Charges
                  </span>
                  <span style={{ fontSize: '0.7rem', fontWeight: 800, padding: '3px 8px', borderRadius: '999px', background: 'rgba(245, 158, 11, 0.15)', color: '#fbbf24' }}>
                    6 Services
                  </span>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '0.5rem' }}>
                  <div style={{ fontSize: '1.45rem', fontWeight: 900, color: '#fbbf24', fontFamily: 'var(--font-mono)' }}>
                    ₹{totalChargesAll.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </div>
                  <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', fontWeight: 700 }}>
                    Combined Fee
                  </div>
                </div>

                <ServiceChargeBarChart segments={chargeSegments} total={totalChargesAll} />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
