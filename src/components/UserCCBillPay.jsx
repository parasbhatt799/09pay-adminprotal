import React, { useState, useEffect, useRef } from 'react';
import {
  CreditCard,
  Wallet,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  LayoutDashboard,
  QrCode,
  Building2,
  Send,
  History,
  BarChart3,
  Sparkles,
  Search,
  Copy,
  Check
} from 'lucide-react';
import {
  fetchUserProfile,
  fetchCCBillSettings,
  fetchCCBillChargeSlabs,
  calculateCCBillCharge,
  initiateCCBillAtomic,
  finalizeCCBillAtomic,
  refundCCBillAtomic,
  fetchUserCCBills,
  supabase
} from '../lib/supabase';
import {
  DEFAULT_CC_BILL_BANKS,
  fetchCCBillBanks,
  fetchCCBillDetails,
  payCCBill
} from '../lib/usepay';
import { UserNavTabs } from './UserNavTabs';

export function UserCCBillPay({ currentUser, activeTab = 'cc-bill', onNavigateTab, onLogout }) {
  const [profile, setProfile] = useState(currentUser);
  const [ccSettings, setCcSettings] = useState({ is_cc_bill_enabled: true });
  const [ccSlabs, setCcSlabs] = useState([]);
  const [banks, setBanks] = useState(DEFAULT_CC_BILL_BANKS);
  const [ccHistory, setCcHistory] = useState([]);
  const [loading, setLoading] = useState(true);

  // Form State
  const [operatorCode, setOperatorCode] = useState(DEFAULT_CC_BILL_BANKS[0].operator_code);
  const [mobile, setMobile] = useState(currentUser?.mobile_number || '');
  const [cardLast4, setCardLast4] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [amount, setAmount] = useState('');

  // Fetch Bill State
  const [fetchingBill, setFetchingBill] = useState(false);
  const [fetchedBill, setFetchedBill] = useState(null);

  // Pay & Receipt State
  const [paying, setPaying] = useState(false);
  const [receipt, setReceipt] = useState(null);
  const [copiedUtr, setCopiedUtr] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const payLockRef = useRef(false);

  const loadData = async (silent = false) => {
    try {
      if (!silent) setLoading(true);
      const [prof, settings, slabs, banksRes, history] = await Promise.all([
        currentUser?.id ? fetchUserProfile(currentUser.id).catch(() => null) : Promise.resolve(null),
        fetchCCBillSettings(),
        fetchCCBillChargeSlabs(),
        fetchCCBillBanks().catch(() => null),
        currentUser?.id ? fetchUserCCBills(currentUser.id) : Promise.resolve([])
      ]);

      if (prof) setProfile(prof);
      if (settings) setCcSettings(settings);
      setCcSlabs(slabs || []);
      if (banksRes?.data?.banks && Array.isArray(banksRes.data.banks) && banksRes.data.banks.length > 0) {
        setBanks(banksRes.data.banks);
      }
      setCcHistory(history || []);
    } catch (err) {
      console.error('Error loading CC Bill Pay data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();

    const handleRefresh = () => loadData(true);
    window.addEventListener('09pay-user-updated', handleRefresh);
    window.addEventListener('09pay-cc-bills-updated', handleRefresh);
    window.addEventListener('09pay-cc-bill-settings-updated', handleRefresh);
    window.addEventListener('09pay-cc-bill-slabs-updated', handleRefresh);

    let channel = null;
    if (supabase && currentUser?.id) {
      channel = supabase
        .channel(`user-cc-bill-rt-${currentUser.id}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'cc_bill_payments' }, handleRefresh)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'cc_bill_settings' }, handleRefresh)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'cc_bill_charge_slabs' }, handleRefresh)
        .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'profiles' }, (payload) => {
          if (payload.new && payload.new.id === currentUser.id) {
            setProfile(payload.new);
          }
        })
        .subscribe();
    }

    return () => {
      window.removeEventListener('09pay-user-updated', handleRefresh);
      window.removeEventListener('09pay-cc-bills-updated', handleRefresh);
      window.removeEventListener('09pay-cc-bill-settings-updated', handleRefresh);
      window.removeEventListener('09pay-cc-bill-slabs-updated', handleRefresh);
      if (channel && supabase) supabase.removeChannel(channel);
    };
  }, [currentUser?.id]);

  const walletBalance = Number(profile?.wallet_balance || 0);
  const isCCEnabled = ccSettings?.is_cc_bill_enabled !== false;
  const selectedBank = banks.find(b => b.operator_code === operatorCode) || banks[0];

  const numericAmount = Number(amount || 0);
  const { charge: userSlabCharge } = calculateCCBillCharge(numericAmount, ccSlabs);
  const totalPayable = numericAmount > 0 ? Number((numericAmount + userSlabCharge).toFixed(2)) : 0;

  const successTotal = ccHistory.filter(c => c.status === 'success').reduce((sum, c) => sum + Number(c.amount || 0), 0);
  const pendingCount = ccHistory.filter(c => c.status === 'pending').length;

  const handleFetchBill = async () => {
    setErrorMsg('');
    setSuccessMsg('');
    setFetchedBill(null);

    const cleanMob = mobile.trim();
    const cleanLast4 = cardLast4.trim();

    if (!/^\d{10}$/.test(cleanMob)) {
      setErrorMsg('Please enter a valid 10-digit cardholder mobile number.');
      return;
    }
    if (!/^\d{4}$/.test(cleanLast4)) {
      setErrorMsg('Please enter exact 4 last digits of the Credit Card.');
      return;
    }

    try {
      setFetchingBill(true);
      const res = await fetchCCBillDetails({
        operatorCode,
        mobile: cleanMob,
        cardLast4: cleanLast4
      });

      const billData = res?.data || {};
      setFetchedBill(billData);
      if (billData.customer_name) setCustomerName(billData.customer_name);
      if (billData.bill_amount !== undefined && billData.bill_amount !== null) {
        setAmount(String(billData.bill_amount));
      }
      setSuccessMsg(`Bill Fetched! Cardholder: ${billData.customer_name || 'Verified'} • Due: ₹${Number(billData.bill_amount || 0).toLocaleString('en-IN')}`);
    } catch (err) {
      setErrorMsg(err.message || 'Could not fetch Credit Card bill details.');
    } finally {
      setFetchingBill(false);
    }
  };

  const handlePayBill = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    setReceipt(null);

    if (!isCCEnabled) {
      setErrorMsg('8-Bank CC Bill Pay service is currently disabled by Admin.');
      return;
    }

    const cleanMob = mobile.trim();
    const cleanLast4 = cardLast4.trim();

    if (!/^\d{10}$/.test(cleanMob)) {
      setErrorMsg('Please enter a valid 10-digit mobile number.');
      return;
    }
    if (!/^\d{4}$/.test(cleanLast4)) {
      setErrorMsg('Please enter the last 4 digits of the Credit Card.');
      return;
    }
    if (isNaN(numericAmount) || numericAmount <= 0) {
      setErrorMsg('Please enter a valid bill amount greater than ₹0.');
      return;
    }
    if (walletBalance < totalPayable) {
      setErrorMsg(`Insufficient Wallet Balance. Required: ₹${totalPayable.toFixed(2)} (Bill ₹${numericAmount.toFixed(2)} + Charge ₹${userSlabCharge.toFixed(2)}), Available: ₹${walletBalance.toFixed(2)}.`);
      return;
    }

    if (paying || payLockRef.current) return;
    payLockRef.current = true;

    const clientOrderId = `CC_ORD_${Date.now()}_${Math.floor(100 + Math.random() * 900)}`;
    let initiatedOk = false;

    try {
      setPaying(true);

      // Step 1: MANDATORY ATOMIC WALLET DEDUCTION + PENDING ROW INSERT BEFORE GATEWAY CALL
      const initRes = await initiateCCBillAtomic({
        userId: currentUser.id,
        userName: profile?.full_name || currentUser?.full_name || 'User',
        userMobile: profile?.mobile_number || currentUser?.mobile_number || cleanMob,
        clientOrderId,
        fetchId: fetchedBill?.fetch_id || null,
        billerId: selectedBank?.biller_id || null,
        bankName: selectedBank?.bank_name || operatorCode,
        operatorCode,
        cardLast4: cleanLast4,
        customerName: customerName.trim() || fetchedBill?.customer_name || '',
        mobile: cleanMob,
        amount: numericAmount,
        userCharge: userSlabCharge
      });

      if (!initRes?.success) {
        throw new Error('Failed to deduct wallet balance.');
      }

      initiatedOk = true;
      setProfile(prev => ({ ...prev, wallet_balance: initRes.newWalletBalance }));

      // Step 2: Call UsePay POST /cc-bill/pay
      const apiRes = await payCCBill({
        operatorCode,
        mobile: cleanMob,
        cardLast4: cleanLast4,
        amount: numericAmount,
        fetchId: fetchedBill?.fetch_id || '',
        customerName: customerName.trim() || fetchedBill?.customer_name || '',
        clientOrderId
      });

      const d = apiRes.data || {};

      if (apiRes.status === 'success') {
        const finRes = await finalizeCCBillAtomic({
          clientOrderId,
          orderId: d.order_id || null,
          status: 'success',
          utr: d.utr || null,
          apiBaseFee: Number(d.base_fee || 0),
          apiGst: Number(d.gst || 0),
          apiFee: Number(d.fee || 0),
          apiTotalDeducted: Number(d.total_deducted || 0),
          gatewayResponse: apiRes.raw || d
        });

        setReceipt(finRes?.cc_bill || initRes.ccBill);
        setSuccessMsg(`Credit Card Bill of ₹${numericAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })} Paid! UTR: ${d.utr || 'Confirmed'}`);
        setAmount('');
        setCardLast4('');
        setCustomerName('');
        setFetchedBill(null);
      } else if (apiRes.status === 'pending') {
        const finRes = await finalizeCCBillAtomic({
          clientOrderId,
          orderId: d.order_id || null,
          status: 'pending',
          utr: d.utr || null,
          gatewayResponse: apiRes.raw || d
        });

        setReceipt(finRes?.cc_bill || initRes.ccBill);
        setSuccessMsg(`CC Bill Payment is PENDING (Order: ${clientOrderId}). Check live status in History ➔ CC Bill History.`);
        setAmount('');
      } else {
        // Failed -> Mandatory Single-Time Atomic Refund via RPC
        const refundRes = await refundCCBillAtomic({
          clientOrderId,
          failureReason: apiRes.message || 'Bill payment rejected by biller network',
          gatewayResponse: apiRes.raw || d
        });
        if (refundRes?.new_wallet_balance !== undefined && refundRes?.new_wallet_balance !== null) {
          setProfile(prev => ({ ...prev, wallet_balance: refundRes.new_wallet_balance }));
        }
        setErrorMsg(`${apiRes.message || 'CC Bill Payment failed.'} ₹${totalPayable.toFixed(2)} refunded to your wallet.`);
      }

      loadData(true);
    } catch (err) {
      if (initiatedOk) {
        try {
          const refundRes = await refundCCBillAtomic({
            clientOrderId,
            failureReason: err?.message || 'CC Bill Pay gateway execution error'
          });
          if (refundRes?.new_wallet_balance !== undefined && refundRes?.new_wallet_balance !== null) {
            setProfile(prev => ({ ...prev, wallet_balance: refundRes.new_wallet_balance }));
          }
          setErrorMsg(`${err.message || 'CC Bill Payment execution failed.'} ₹${totalPayable.toFixed(2)} refunded to your wallet.`);
        } catch (refundErr) {
          setErrorMsg(err.message || 'CC Bill Payment execution failed.');
        }
      } else {
        setErrorMsg(err.message || 'CC Bill Payment execution failed.');
      }
      loadData(true);
    } finally {
      payLockRef.current = false;
      setPaying(false);
    }
  };

  const handleCopyUtr = (text) => {
    navigator.clipboard.writeText(text);
    setCopiedUtr(true);
    setTimeout(() => setCopiedUtr(false), 2000);
  };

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
            Credit Card Bill Pay (8 Banks)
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
            Instant Credit Card bill fetch & payment for Kotak, RBL, BoB, DCB, HSBC, PNB, DBS & IDBI
          </p>
        </div>
      </div>

      {/* RapiPay Split Layout */}
      <div style={{ display: 'grid', gridTemplateColumns: '320px 1fr', gap: '1.75rem', alignItems: 'start' }}>
        {/* Left Sidebar */}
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
              Available balance for instant 8-Bank Credit Card bill payments
            </div>
          </div>

          <div className="glass-card" style={{ padding: '1.5rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', borderBottom: '1px solid var(--border-color)', paddingBottom: '0.75rem' }}>
              <h4 style={{ fontSize: '0.95rem', fontWeight: 800, margin: 0, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <BarChart3 size={18} style={{ color: '#c084fc' }} />
                CC Bill Pay Stats
              </h4>
              <span className="role-tag user" style={{ fontSize: '0.65rem', padding: '2px 8px' }}>
                {isCCEnabled ? 'LIVE' : 'OFF'}
              </span>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.85rem' }}>
                <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>PAID CC BILLS</span>
                <strong style={{ color: 'var(--accent-emerald)', fontFamily: 'var(--font-mono)' }}>
                  ₹{successTotal.toLocaleString('en-IN')}
                </strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.85rem' }}>
                <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>PENDING BILLS</span>
                <strong style={{ color: 'var(--accent-amber)', fontFamily: 'var(--font-mono)' }}>
                  {pendingCount}
                </strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.85rem' }}>
                <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>SUPPORTED BANKS</span>
                <strong style={{ color: '#c084fc', fontSize: '0.78rem' }}>
                  {banks.length} Special Banks
                </strong>
              </div>
            </div>
          </div>
        </div>

        {/* Right Column */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem', minWidth: 0 }}>
          {/* Navigation Tabs Bar */}
          <UserNavTabs activeTab={activeTab} onNavigateTab={onNavigateTab} historyTarget="history-cc" />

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

          {/* Receipt Banner */}
          {receipt && (
            <div className="glass-card" style={{ padding: '1.5rem', border: '1px solid rgba(16, 185, 129, 0.4)', background: 'linear-gradient(135deg, rgba(16, 185, 129, 0.1) 0%, rgba(15, 23, 42, 0.9) 100%)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
                <div>
                  <span style={{ fontSize: '0.75rem', fontWeight: 800, color: 'var(--accent-emerald)', textTransform: 'uppercase' }}>
                    {receipt.status === 'pending' ? '⏳ CC Bill Payment Pending' : '✅ Credit Card Bill Paid'}
                  </span>
                  <h3 style={{ margin: '0.25rem 0', fontSize: '1.25rem', color: '#fff' }}>
                    ₹{Number(receipt.amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })} ➔ {receipt.bank_name}
                  </h3>
                  <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                    Card: ****{receipt.card_last4} • Mobile: {receipt.mobile} • Order: {receipt.client_order_id}
                  </p>
                </div>
                {receipt.utr && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.6rem 1rem', borderRadius: '10px', background: 'rgba(15, 23, 42, 0.8)', border: '1px solid var(--border-color)' }}>
                    <div>
                      <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>BANK UTR</div>
                      <div style={{ fontFamily: 'var(--font-mono)', fontWeight: 800, color: 'var(--accent-emerald)' }}>{receipt.utr}</div>
                    </div>
                    <button type="button" onClick={() => handleCopyUtr(receipt.utr)} style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer' }}>
                      {copiedUtr ? <Check size={16} color="#10b981" /> : <Copy size={16} />}
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Main Card: Select Bank + Fetch & Pay (or Disabled Guard) */}
          {!isCCEnabled ? (
            <div
              className="glass-card"
              style={{
                padding: '3rem 2rem',
                textAlign: 'center',
                borderLeft: '4px solid var(--accent-rose)',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '1rem'
              }}
            >
              <AlertCircle size={40} style={{ color: 'var(--accent-rose)' }} />
              <h3 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 800, color: '#fff' }}>
                CC Bill Pay Service is Currently OFF
              </h3>
              <p style={{ margin: 0, fontSize: '0.88rem', color: 'var(--text-muted)', maxWidth: '460px' }}>
                This service has been temporarily disabled by Admin. Please use another service or return to Dashboard.
              </p>
              <button
                type="button"
                className="btn-primary"
                onClick={() => onNavigateTab && onNavigateTab('dashboard')}
                style={{ width: 'auto', padding: '0.6rem 1.4rem' }}
              >
                Back to Dashboard
              </button>
            </div>
          ) : (
          <div className="glass-card" style={{ padding: '1.75rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem', flexWrap: 'wrap', gap: '0.5rem' }}>
              <h3 style={{ fontSize: '1.15rem', fontWeight: 800, margin: 0, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <Sparkles size={19} style={{ color: '#c084fc' }} />
                Select Supported Credit Card Bank (8 Special Banks)
              </h3>
              <button type="button" className="btn-secondary" onClick={() => loadData(true)} disabled={loading} style={{ width: 'auto', fontSize: '0.78rem', padding: '0.4rem 0.8rem' }}>
                <RefreshCw size={14} className={loading ? 'spin' : ''} />
                Refresh
              </button>
            </div>

            {/* 8-Bank Selector Pills */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: '0.65rem', marginBottom: '1.5rem' }}>
              {banks.map((b) => {
                const isSelected = operatorCode === b.operator_code;
                return (
                  <button
                    key={b.operator_code}
                    type="button"
                    onClick={() => {
                      setOperatorCode(b.operator_code);
                      setFetchedBill(null);
                    }}
                    style={{
                      padding: '0.75rem 0.85rem',
                      borderRadius: '12px',
                      border: isSelected ? '1px solid #a855f7' : '1px solid var(--border-color)',
                      background: isSelected ? 'linear-gradient(135deg, rgba(168, 85, 247, 0.22) 0%, rgba(99, 102, 241, 0.16) 100%)' : 'rgba(15, 23, 42, 0.65)',
                      color: '#fff',
                      textAlign: 'left',
                      cursor: 'pointer',
                      transition: 'all 0.2s ease',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.2rem'
                    }}
                  >
                    <strong style={{ fontSize: '0.85rem', color: isSelected ? '#e9d5ff' : '#fff' }}>{b.short_name || b.bank_name}</strong>
                    <span style={{ fontSize: '0.7rem', fontFamily: 'var(--font-mono)', color: isSelected ? '#c084fc' : 'var(--text-muted)' }}>
                      Code: {b.operator_code}
                    </span>
                  </button>
                );
              })}
            </div>

            <form onSubmit={handlePayBill} style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '1rem' }}>
                <div>
                  <label className="form-label">Cardholder Mobile Number *</label>
                  <input
                    type="tel"
                    className="form-input"
                    placeholder="10-digit mobile"
                    value={mobile}
                    onChange={(e) => {
                      setMobile(e.target.value.replace(/\D/g, ''));
                      setFetchedBill(null);
                    }}
                    maxLength={10}
                    required
                    style={{ paddingLeft: '0.9rem' }}
                  />
                </div>

                <div>
                  <label className="form-label">Credit Card Last 4 Digits *</label>
                  <input
                    type="text"
                    className="form-input"
                    placeholder="e.g. 4589"
                    value={cardLast4}
                    onChange={(e) => {
                      setCardLast4(e.target.value.replace(/\D/g, ''));
                      setFetchedBill(null);
                    }}
                    maxLength={4}
                    required
                    style={{ paddingLeft: '0.9rem', fontFamily: 'var(--font-mono)', fontWeight: 700 }}
                  />
                </div>

                <div style={{ display: 'flex', alignItems: 'flex-end' }}>
                  <button
                    type="button"
                    className="btn-secondary"
                    disabled={fetchingBill || mobile.length !== 10 || cardLast4.length !== 4}
                    onClick={handleFetchBill}
                    style={{ width: '100%', height: '42px', borderColor: '#a855f7', color: '#c084fc', fontWeight: 700 }}
                  >
                    <Search size={15} />
                    {fetchingBill ? 'Fetching Bill...' : 'Fetch Bill Details'}
                  </button>
                </div>
              </div>

              {/* Fetched Bill Preview Box */}
              {fetchedBill && (
                <div style={{ padding: '1rem', borderRadius: '12px', background: 'rgba(168, 85, 247, 0.1)', border: '1px solid rgba(168, 85, 247, 0.35)', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '0.75rem', fontSize: '0.82rem' }}>
                  <div>
                    <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.72rem' }}>Cardholder Name</span>
                    <strong style={{ color: '#fff' }}>{fetchedBill.customer_name || 'N/A'}</strong>
                  </div>
                  <div>
                    <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.72rem' }}>Total Bill Due</span>
                    <strong style={{ color: 'var(--accent-emerald)', fontFamily: 'var(--font-mono)' }}>₹{Number(fetchedBill.bill_amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</strong>
                  </div>
                  <div>
                    <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.72rem' }}>Minimum Due</span>
                    <button
                      type="button"
                      onClick={() => fetchedBill.minimum_due && setAmount(String(fetchedBill.minimum_due))}
                      style={{ background: 'none', border: 'none', padding: 0, color: '#38bdf8', fontWeight: 700, fontFamily: 'var(--font-mono)', cursor: 'pointer', textDecoration: 'underline' }}
                      title="Click to pay minimum due"
                    >
                      ₹{Number(fetchedBill.minimum_due || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </button>
                  </div>
                  <div>
                    <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.72rem' }}>Due Date</span>
                    <strong style={{ color: 'var(--accent-amber)' }}>{fetchedBill.bill_due_date || 'N/A'}</strong>
                  </div>
                </div>
              )}

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem' }}>
                <div>
                  <label className="form-label">Cardholder Name (Optional)</label>
                  <input
                    type="text"
                    className="form-input"
                    placeholder="Auto-filled on fetch or enter manually"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    style={{ paddingLeft: '0.9rem' }}
                  />
                </div>

                <div>
                  <label className="form-label">Payable Amount (₹) *</label>
                  <input
                    type="number"
                    step="0.01"
                    min="1"
                    className="form-input"
                    placeholder="e.g. 15000"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    required
                    style={{ paddingLeft: '0.9rem', fontFamily: 'var(--font-mono)', fontWeight: 800 }}
                  />
                </div>
              </div>

              {/* Fee Summary Box */}
              <div style={{ padding: '1rem', borderRadius: '12px', background: 'rgba(15, 23, 42, 0.75)', border: '1px solid var(--border-color)', display: 'flex', flexDirection: 'column', gap: '0.45rem', fontSize: '0.85rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: 'var(--text-muted)' }}>Selected Bank:</span>
                  <strong>{selectedBank?.bank_name} ({selectedBank?.operator_code})</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: 'var(--text-muted)' }}>Bill Amount:</span>
                  <strong style={{ fontFamily: 'var(--font-mono)' }}>₹{numericAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: 'var(--text-muted)' }}>CC Bill Charge:</span>
                  <strong style={{ color: 'var(--accent-amber)', fontFamily: 'var(--font-mono)' }}>
                    + ₹{userSlabCharge.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </strong>
                </div>
                <div style={{ borderTop: '1px solid var(--border-color)', paddingTop: '0.45rem', marginTop: '0.2rem', display: 'flex', justifyContent: 'space-between', fontSize: '0.95rem' }}>
                  <span style={{ fontWeight: 700 }}>Total Deducted from Wallet:</span>
                  <strong style={{ color: 'var(--accent-emerald)', fontFamily: 'var(--font-mono)' }}>
                    ₹{totalPayable.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </strong>
                </div>
              </div>

              <button type="submit" className="btn-primary" disabled={paying || !isCCEnabled}>
                <CreditCard size={17} />
                {paying ? 'Paying Credit Card Bill...' : `Pay ₹${numericAmount > 0 ? numericAmount.toLocaleString('en-IN') : '0'} Credit Card Bill`}
              </button>
            </form>
          </div>
          )}
        </div>
      </div>
    </div>
  );
}
