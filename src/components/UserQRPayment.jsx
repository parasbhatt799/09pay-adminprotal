import React, { useState, useEffect, useRef, useCallback, memo } from 'react';
import { QrCode, CreditCard, Smartphone, Upload, CheckCircle2, AlertCircle, Send, Copy, Check, RefreshCw, LayoutDashboard, LogOut, History, Wallet, BarChart3, Receipt, FileText, Building2, Power, ShieldAlert, ShieldCheck, Wifi, WifiOff, Clock, Zap } from 'lucide-react';
import { fetchActiveQR, submitPaymentRequest, fetchUserProfile, fetchUserPaymentRequests, settleDueT1Payments, supabase } from '../lib/supabase';
import { UserNavTabs } from './UserNavTabs';
import { T1CountdownClock } from './T1CountdownClock';

const IPhoneQRMockup = memo(function IPhoneQRMockup({ activeQR, qrMode, copiedUpi, onCopyUpi }) {
  const clockLabel = React.useMemo(
    () => new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false }),
    [activeQR?.id, qrMode]
  );

  return (
    <div style={{ position: 'relative', display: 'inline-flex', justifyContent: 'center', width: '100%' }}>
      {/* Static Ambient Radial Halo behind iPhone (No GPU transform/filter repaint) */}
      <div
        aria-hidden="true"
        style={{
          position: 'absolute',
          top: '50%',
          left: '50%',
          transform: 'translate(-50%, -50%)',
          width: '320px',
          height: '440px',
          borderRadius: '50%',
          background:
            activeQR?.is_image_live === false
              ? 'radial-gradient(circle, rgba(245, 158, 11, 0.14) 0%, transparent 68%)'
              : 'radial-gradient(circle, rgba(6, 182, 212, 0.14) 0%, rgba(99, 102, 241, 0.1) 45%, transparent 72%)',
          pointerEvents: 'none'
        }}
      />

      {/* iPhone 15 Pro Titanium Outer Chassis */}
      <div
        style={{
          position: 'relative',
          width: '286px',
          maxWidth: '100%',
          borderRadius: '44px',
          padding: '9px',
          background: 'linear-gradient(145deg, #6b7280 0%, #374151 20%, #1f2937 50%, #4b5563 80%, #111827 100%)',
          boxShadow: '0 24px 55px rgba(0, 0, 0, 0.65), inset 0 0 0 1.5px rgba(255, 255, 255, 0.26)',
          zIndex: 1
        }}
      >
        {/* Side Hardware Buttons */}
        <span aria-hidden="true" style={{ position: 'absolute', left: '-3px', top: '74px', width: '3px', height: '20px', borderRadius: '3px 0 0 3px', background: 'linear-gradient(180deg, #9ca3af, #4b5563)' }} />
        <span aria-hidden="true" style={{ position: 'absolute', left: '-3px', top: '108px', width: '3px', height: '36px', borderRadius: '3px 0 0 3px', background: 'linear-gradient(180deg, #9ca3af, #4b5563)' }} />
        <span aria-hidden="true" style={{ position: 'absolute', left: '-3px', top: '152px', width: '3px', height: '36px', borderRadius: '3px 0 0 3px', background: 'linear-gradient(180deg, #9ca3af, #4b5563)' }} />
        <span aria-hidden="true" style={{ position: 'absolute', right: '-3px', top: '122px', width: '3px', height: '54px', borderRadius: '0 3px 3px 0', background: 'linear-gradient(180deg, #9ca3af, #4b5563)' }} />

        {/* Inner Black Bezel */}
        <div
          style={{
            borderRadius: '35px',
            background: '#05070e',
            padding: '5px',
            border: '1px solid rgba(255, 255, 255, 0.08)'
          }}
        >
          {/* OLED Screen Area */}
          <div
            style={{
              borderRadius: '31px',
              background: 'linear-gradient(175deg, #0d1738 0%, #0b1124 45%, #070b18 100%)',
              padding: '10px 13px 10px 13px',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '0.68rem',
              overflow: 'hidden'
            }}
          >
            {/* iOS Status Bar + Dynamic Island */}
            <div style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 4px', marginBottom: '2px' }}>
              <span style={{ fontSize: '0.66rem', fontWeight: 700, color: '#f8fafc', fontFamily: 'var(--font-mono)', letterSpacing: '0.02em' }}>
                {clockLabel}
              </span>

              {/* Dynamic Island Pill */}
              <div
                style={{
                  width: '96px',
                  height: '22px',
                  borderRadius: '9999px',
                  background: '#000000',
                  border: '1px solid rgba(255, 255, 255, 0.1)',
                  boxShadow: '0 2px 10px rgba(0,0,0,0.75)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '0 7px'
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                  <span
                    style={{
                      width: '6px',
                      height: '6px',
                      borderRadius: '50%',
                      background: activeQR?.is_image_live === false ? '#f59e0b' : '#10b981',
                      boxShadow: activeQR?.is_image_live === false ? '0 0 6px #f59e0b' : '0 0 6px #10b981'
                    }}
                  />
                  <span
                    style={{
                      fontSize: '0.52rem',
                      fontWeight: 800,
                      letterSpacing: '0.06em',
                      color: activeQR?.is_image_live === false || qrMode === 't1' ? '#fbbf24' : '#34d399'
                    }}
                  >
                    {activeQR?.is_image_live === false ? 'UPI ONLY' : qrMode === 't1' ? 'T+1 QR' : 'LIVE QR'}
                  </span>
                </span>

                <span
                  style={{
                    width: '9px',
                    height: '9px',
                    borderRadius: '50%',
                    background: 'radial-gradient(circle at 35% 35%, #38bdf8 0%, #1e293b 55%, #020617 100%)',
                    border: '1px solid rgba(255, 255, 255, 0.12)'
                  }}
                />
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '4px', color: '#e2e8f0' }}>
                <Wifi size={11} />
                <div style={{ width: '16px', height: '9px', borderRadius: '2.5px', border: '1px solid rgba(248, 250, 252, 0.65)', padding: '1px', display: 'flex', alignItems: 'center' }}>
                  <div style={{ width: '85%', height: '100%', background: '#10b981', borderRadius: '1px' }} />
                </div>
              </div>
            </div>

            {/* In-Screen 09Pay Header + Verified Pill */}
            <div style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '2px 2px 0 2px' }}>
              <img src="/09pay-logo.png?v=2" alt="09Pay" style={{ height: '22px', width: 'auto', objectFit: 'contain' }} />
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '3px',
                  padding: '2px 7px',
                  borderRadius: '9999px',
                  background: 'rgba(16, 185, 129, 0.14)',
                  border: '1px solid rgba(16, 185, 129, 0.35)',
                  color: '#34d399',
                  fontSize: '0.6rem',
                  fontWeight: 700
                }}
              >
                <ShieldCheck size={10} /> Verified
              </span>
            </div>

            {/* Merchant Banner */}
            <div
              style={{
                width: '100%',
                background: 'rgba(255, 255, 255, 0.05)',
                border: '1px solid rgba(255, 255, 255, 0.08)',
                borderRadius: '12px',
                padding: '0.45rem 0.65rem',
                textAlign: 'left'
              }}
            >
              <div style={{ fontSize: '0.58rem', color: 'rgba(148, 163, 184, 0.9)', fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase' }}>
                Paying Merchant
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '4px', marginTop: '1px' }}>
                <strong style={{ fontSize: '0.78rem', color: '#f8fafc', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {activeQR?.qr_name || '09Pay Merchant'}
                </strong>
                <span style={{ fontSize: '0.66rem', color: 'var(--accent-cyan)', fontFamily: 'var(--font-mono)', flexShrink: 0 }}>
                  {activeQR?.mobile_number || ''}
                </span>
              </div>
            </div>

            {/* QR Frame (Zero GPU overlay animation over image to prevent Windows Chrome flicker) */}
            {activeQR?.is_image_live === false ? (
              <div
                style={{
                  width: '188px',
                  height: '188px',
                  borderRadius: '18px',
                  overflow: 'hidden',
                  position: 'relative',
                  border: '1.5px solid rgba(245, 158, 11, 0.5)',
                  boxShadow: '0 8px 24px rgba(245, 158, 11, 0.22)',
                  background: '#0f172a'
                }}
              >
                <img src="/qr_offline.jpg" alt="QR Code Temporarily Offline" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                <div
                  style={{
                    position: 'absolute',
                    bottom: 0,
                    left: 0,
                    right: 0,
                    background: 'rgba(15, 23, 42, 0.92)',
                    padding: '5px',
                    textAlign: 'center',
                    color: '#fbbf24',
                    fontWeight: 800,
                    fontSize: '0.58rem',
                    letterSpacing: '0.4px',
                    borderTop: '1px solid rgba(245, 158, 11, 0.4)'
                  }}
                >
                  QR OFFLINE — PAY VIA UPI ID
                </div>
              </div>
            ) : (
              <div style={{ position: 'relative', padding: '8px', borderRadius: '20px', background: 'rgba(56, 189, 248, 0.06)' }}>
                <span aria-hidden="true" style={{ position: 'absolute', top: 0, left: 0, width: '18px', height: '18px', borderTop: '3px solid #22d3ee', borderLeft: '3px solid #22d3ee', borderRadius: '10px 0 0 0' }} />
                <span aria-hidden="true" style={{ position: 'absolute', top: 0, right: 0, width: '18px', height: '18px', borderTop: '3px solid #22d3ee', borderRight: '3px solid #22d3ee', borderRadius: '0 10px 0 0' }} />
                <span aria-hidden="true" style={{ position: 'absolute', bottom: 0, left: 0, width: '18px', height: '18px', borderBottom: '3px solid #f59e0b', borderLeft: '3px solid #f59e0b', borderRadius: '0 0 0 10px' }} />
                <span aria-hidden="true" style={{ position: 'absolute', bottom: 0, right: 0, width: '18px', height: '18px', borderBottom: '3px solid #f59e0b', borderRight: '3px solid #f59e0b', borderRadius: '0 0 10px 0' }} />

                <div
                  style={{
                    background: '#ffffff',
                    padding: '9px',
                    borderRadius: '14px',
                    boxShadow: '0 10px 26px rgba(0, 0, 0, 0.45)'
                  }}
                >
                  <img
                    src={activeQR?.qr_image_url || ''}
                    alt={activeQR?.qr_name || 'QR Code'}
                    width={162}
                    height={162}
                    loading="eager"
                    decoding="sync"
                    style={{ width: 162, height: 162, objectFit: 'contain', display: 'block' }}
                  />
                </div>
              </div>
            )}

            {/* UPI ID Pill + One-Tap Copy */}
            <div
              style={{
                width: '100%',
                background: 'rgba(15, 23, 42, 0.85)',
                padding: '0.55rem 0.65rem',
                borderRadius: '12px',
                border: '1px solid rgba(56, 189, 248, 0.25)'
              }}
            >
              <span style={{ fontSize: '0.58rem', color: 'var(--text-muted)', display: 'block', letterSpacing: '0.04em' }}>
                UPI ID (TAP TO COPY)
              </span>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem', marginTop: '3px' }}>
                <strong style={{ fontSize: '0.78rem', color: 'var(--accent-cyan)', fontFamily: 'var(--font-mono)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {activeQR?.upi_id || ''}
                </strong>
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ padding: '3px 8px', fontSize: '0.66rem', borderRadius: '8px', flexShrink: 0 }}
                  onClick={onCopyUpi}
                  title="Copy UPI ID"
                >
                  {copiedUpi ? <Check size={11} style={{ color: 'var(--accent-emerald)' }} /> : <Copy size={11} />}
                  <span>{copiedUpi ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
            </div>

            {/* Supported UPI Apps Strip */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
              {['GPay', 'PhonePe', 'Paytm', 'BHIM'].map((app) => (
                <span
                  key={app}
                  style={{
                    fontSize: '0.58rem',
                    fontWeight: 700,
                    color: 'rgba(226, 232, 240, 0.8)',
                    background: 'rgba(255, 255, 255, 0.06)',
                    border: '1px solid rgba(255, 255, 255, 0.1)',
                    padding: '2px 7px',
                    borderRadius: '9999px'
                  }}
                >
                  {app}
                </span>
              ))}
            </div>

            <div aria-hidden="true" style={{ width: '88px', height: '4px', borderRadius: '9999px', background: 'rgba(255, 255, 255, 0.32)', marginTop: '2px' }} />
          </div>
        </div>
      </div>
    </div>
  );
});

export function UserQRPayment({ currentUser, activeTab = 'qr-payment', onNavigateTab, onLogout }) {
  const [qrMode, setQrMode] = useState('instant'); // 'instant' | 't1'

  const [activeInstantQR, setActiveInstantQR] = useState(() => {
    try {
      const cached = localStorage.getItem('09pay_active_qr');
      return cached ? JSON.parse(cached) : null;
    } catch (e) {
      return null;
    }
  });

  const [activeT1QR, setActiveT1QR] = useState(() => {
    try {
      const cached = localStorage.getItem('09pay_active_qr_t1');
      return cached ? JSON.parse(cached) : null;
    } catch (e) {
      return null;
    }
  });

  const activeQR = qrMode === 't1' ? activeT1QR : activeInstantQR;

  const [userWalletBalance, setUserWalletBalance] = useState(() => Number(currentUser?.wallet_balance || 0));
  const [t1WalletBalance, setT1WalletBalance] = useState(() => Number(currentUser?.t1_wallet_balance || 0));
  const [userProfile, setUserProfile] = useState(currentUser);
  const [userRequests, setUserRequests] = useState([]);
  const [loadingQR, setLoadingQR] = useState(() => !activeInstantQR && !activeT1QR);
  const [copiedUpi, setCopiedUpi] = useState(false);

  // Form State
  const [amount, setAmount] = useState('');
  const [utrNumber, setUtrNumber] = useState('');
  const [last4Card, setLast4Card] = useState('');
  const [proofImagePreview, setProofImagePreview] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const inFlightLoadRef = useRef(false);

  const shouldReplaceQR = (prev, next) => {
    if (!next) return false;
    // Never replace a live cached QR image with a transient non-DB fallback missing qr_image_url
    if (prev?.qr_image_url && !next.qr_image_url && next.from_db === false) {
      return false;
    }
    if (!prev) return true;
    return (
      prev.id !== next.id ||
      prev.qr_image_url !== next.qr_image_url ||
      prev.upi_id !== next.upi_id ||
      prev.qr_name !== next.qr_name ||
      prev.mobile_number !== next.mobile_number ||
      prev.is_service_online !== next.is_service_online ||
      prev.is_image_live !== next.is_image_live
    );
  };

  const loadData = useCallback(async (silent = false) => {
    if (inFlightLoadRef.current) return;
    inFlightLoadRef.current = true;
    try {
      if (!silent && !activeInstantQR && !activeT1QR) {
        setLoadingQR(true);
      }

      if (currentUser?.id) {
        await settleDueT1Payments(currentUser.id).catch(() => null);
      }

      const [instantQrData, t1QrData, userProf, reqs] = await Promise.all([
        fetchActiveQR('instant'),
        fetchActiveQR('t1'),
        currentUser?.id ? fetchUserProfile(currentUser.id) : null,
        currentUser?.id ? fetchUserPaymentRequests(currentUser.id) : []
      ]);

      if (instantQrData) {
        setActiveInstantQR((prev) => (shouldReplaceQR(prev, instantQrData) ? instantQrData : prev));
      }

      if (t1QrData) {
        setActiveT1QR((prev) => (shouldReplaceQR(prev, t1QrData) ? t1QrData : prev));
      }

      if (userProf) {
        setUserProfile((prev) => {
          if (
            prev &&
            prev.id === userProf.id &&
            Number(prev.wallet_balance || 0) === Number(userProf.wallet_balance || 0) &&
            Number(prev.t1_wallet_balance || 0) === Number(userProf.t1_wallet_balance || 0) &&
            Number(prev.qr_charge_percent || 0) === Number(userProf.qr_charge_percent || 0) &&
            Number(prev.qr_t1_charge_percent || 0) === Number(userProf.qr_t1_charge_percent || 0)
          ) {
            return prev;
          }
          return userProf;
        });
        setUserWalletBalance((prev) => {
          const next = Number(userProf.wallet_balance || 0);
          return prev === next ? prev : next;
        });
        setT1WalletBalance((prev) => {
          const next = Number(userProf.t1_wallet_balance || 0);
          return prev === next ? prev : next;
        });
      }

      const nextReqs = reqs || [];
      setUserRequests((prev) => {
        if (
          prev.length === nextReqs.length &&
          prev[0]?.id === nextReqs[0]?.id &&
          prev[0]?.status === nextReqs[0]?.status &&
          prev[0]?.settlement_status === nextReqs[0]?.settlement_status
        ) {
          return prev;
        }
        return nextReqs;
      });
    } catch (err) {
      console.error('Error fetching active QR:', err);
    } finally {
      inFlightLoadRef.current = false;
      setLoadingQR(false);
    }
  }, [currentUser?.id]);

  useEffect(() => {
    loadData(Boolean(activeInstantQR || activeT1QR));
  }, [loadData]);

  // Next holding settlement timestamp for live 11:00 AM countdown
  const nextHoldingAt = React.useMemo(() => {
    const holdingReqs = (userRequests || [])
      .filter((r) => String(r.qr_type || 'instant').toLowerCase() === 't1' && r.status === 'approved' && r.settlement_status === 'holding' && r.settlement_at)
      .sort((a, b) => new Date(a.settlement_at) - new Date(b.settlement_at));
    return holdingReqs[0]?.settlement_at || null;
  }, [userRequests]);

  // Supabase Realtime Subscription for instant real-time updates
  useEffect(() => {
    const handleUpdate = () => loadData(true);
    window.addEventListener('09pay-qr-requests-updated', handleUpdate);
    window.addEventListener('09pay-active-qr-updated', handleUpdate);
    window.addEventListener('09pay-user-updated', handleUpdate);

    let bc = null;
    let bcActive = null;
    try {
      bc = new BroadcastChannel('09pay_realtime_qr');
      bc.onmessage = () => loadData(true);

      bcActive = new BroadcastChannel('09pay_realtime_qr_activation');
      bcActive.onmessage = () => loadData(true);
    } catch (e) {}

    let channel = null;
    if (supabase) {
      const hasUuid = currentUser?.id && String(currentUser.id).includes('-');
      let ch = supabase
        .channel('user-qr-payment-realtime')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'active_qr_config' }, () => {
          loadData(true);
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'qr_codes' }, () => {
          loadData(true);
        });

      if (hasUuid) {
        ch = ch
          .on('postgres_changes', { event: '*', schema: 'public', table: 'payment_requests', filter: `user_id=eq.${currentUser.id}` }, () => {
            loadData(true);
          })
          .on('postgres_changes', { event: '*', schema: 'public', table: 'profiles', filter: `id=eq.${currentUser.id}` }, (payload) => {
            if (payload.new && payload.new.id === currentUser?.id) {
              setUserProfile(payload.new);
              setUserWalletBalance(Number(payload.new.wallet_balance || 0));
              setT1WalletBalance(Number(payload.new.t1_wallet_balance || 0));
            }
          });
      }

      channel = ch.subscribe();
    }

    const pollTimer = setInterval(() => {
      loadData(true);
    }, 15000);

    return () => {
      window.removeEventListener('09pay-qr-requests-updated', handleUpdate);
      window.removeEventListener('09pay-active-qr-updated', handleUpdate);
      window.removeEventListener('09pay-user-updated', handleUpdate);
      clearInterval(pollTimer);
      if (bc) bc.close();
      if (bcActive) bcActive.close();
      if (channel && supabase) supabase.removeChannel(channel);
    };
  }, [currentUser?.id, loadData]);

  const handleCopyUpi = useCallback(() => {
    if (activeQR?.upi_id) {
      navigator.clipboard.writeText(activeQR.upi_id);
      setCopiedUpi(true);
      setTimeout(() => setCopiedUpi(false), 2000);
    }
  }, [activeQR?.upi_id]);

  const handleProofImageChange = (e) => {
    const file = e.target.files[0];
    if (file) {
      if (file.size > 2 * 1024 * 1024) {
        setErrorMsg('Image size should be less than 2MB');
        return;
      }
      const reader = new FileReader();
      reader.onloadend = () => {
        setProofImagePreview(reader.result);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    if (!amount || Number(amount) <= 0) {
      setErrorMsg('Please enter a valid payment amount.');
      return;
    }

    if (!utrNumber || utrNumber.trim().length !== 12) {
      setErrorMsg('UTR Number must be exactly 12 digits.');
      return;
    }

    if (!proofImagePreview) {
      setErrorMsg('Please upload a screenshot/photo of payment proof.');
      return;
    }

    try {
      setSubmitting(true);
      const res = await submitPaymentRequest({
        userId: currentUser.id,
        userName: currentUser.full_name,
        userMobile: currentUser.mobile_number,
        qrCodeId: activeQR?.id,
        upiId: activeQR?.upi_id,
        activationLogId: activeQR?.activation_log_id,
        amount: amount,
        utrNumber: utrNumber.trim(),
        last4Card: last4Card.trim(),
        proofImageUrl: proofImagePreview,
        qrType: qrMode
      });

      if (res.success) {
        setSuccessMsg(
          qrMode === 't1'
            ? 'T+1 QR Payment submitted! After Admin approval it will hold in your T+1 Wallet & settle at Next Day 11:00 AM IST.'
            : 'Instant QR Payment submitted! Admin will verify UTR and credit your wallet.'
        );
        setAmount('');
        setUtrNumber('');
        setLast4Card('');
        setProofImagePreview('');
        loadData();
      }
    } catch (err) {
      setErrorMsg(err.message || 'Error submitting payment request.');
    } finally {
      setSubmitting(false);
    }
  };

  const approvedReqs = (userRequests || []).filter((r) => r.status === 'approved');
  const pendingReqs = (userRequests || []).filter((r) => r.status === 'pending');
  const approvedTotal = approvedReqs.reduce((sum, r) => sum + Number(r.amount || 0), 0);
  const pendingTotal = pendingReqs.reduce((sum, r) => sum + Number(r.amount || 0), 0);
  const netCreditedTotal = approvedReqs.reduce((sum, r) => sum + Number(r.net_amount || 0), 0);
  const chargePercent = Number(userProfile?.qr_charge_percent || 0);
  const t1ChargePercent = Number(userProfile?.qr_t1_charge_percent || 0);
  const activeModeRate = qrMode === 't1' ? t1ChargePercent : chargePercent;

  const isQROffline = !loadingQR && (
    !activeQR || 
    !activeQR.qr_image_url ||
    activeQR.is_service_online === false || 
    activeQR.is_enabled === false || 
    activeQR.status === 'inactive' || 
    activeQR.status === 'disabled'
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {/* Page Header (100% Identical Header Styling) */}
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
            Pay via Active QR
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
            Scan the active QR code, make payment, and submit UTR proof for wallet credit
          </p>
        </div>
      </div>

      {/* RapiPay Style Split Layout: Left Wallet Card & Quick Stats + Right Side Navigation Tabs & View Content */}
      <div 
        style={{ 
          display: 'grid', 
          gridTemplateColumns: '320px 1fr', 
          gap: '1.75rem', 
          alignItems: 'start' 
        }}
      >
        {/* Left Column: Wallet Balance Card & Quick Stats Box */}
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
              ₹{userWalletBalance.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </div>
            <div style={{ fontSize: '0.775rem', color: 'var(--text-muted)', marginTop: '0.6rem', lineHeight: '1.4' }}>
              Available balance credited automatically upon admin approval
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
                nextHoldingAt={nextHoldingAt}
                userId={currentUser?.id}
                t1WalletBalance={t1WalletBalance}
                onSettled={() => loadData(true)}
              />
            </div>
          </div>

          {/* Quick Stats Card (RapiPay Style) */}
          <div className="glass-card" style={{ padding: '1.5rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', borderBottom: '1px solid var(--border-color)', paddingBottom: '0.75rem' }}>
              <h4 style={{ fontSize: '0.95rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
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

        {/* Right Side: Horizontal Navigation Tabs + Active QR Payment Form */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          {/* Navigation Tabs Bar */}
          <UserNavTabs activeTab={activeTab} onNavigateTab={onNavigateTab} historyTarget="history-qr" />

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

          {/* Active QR Code Display (with Instant / T+1 Tab above iPhone Mockup) */}
          <div className="grid-cards" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '1.5rem' }}>
            {/* Left Box: Mode Tabs + iPhone 15 Pro Titanium Mockup (backdropFilter disabled to prevent Chromium GPU layer flicker) */}
            <div
              className="glass-card"
              style={{
                padding: '1.5rem 1.25rem',
                textAlign: 'center',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                backdropFilter: 'none',
                WebkitBackdropFilter: 'none',
                background: 'rgba(13, 19, 36, 0.94)'
              }}
            >
              <h3 style={{ fontSize: '1.1rem', fontWeight: 800, marginBottom: '0.85rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <QrCode size={20} style={{ color: qrMode === 't1' ? '#fbbf24' : 'var(--accent-cyan)' }} />
                {qrMode === 't1' ? 'T+1 QR Code (11:00 AM)' : 'Currently Live Instant QR'}
              </h3>

              {/* Mode Switcher Tabs Above iPhone Mockup */}
              <div
                className="tab-switch"
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr 1fr',
                  gap: '0.35rem',
                  width: '286px',
                  maxWidth: '100%',
                  marginBottom: '1rem'
                }}
              >
                <button
                  type="button"
                  className={`tab-btn ${qrMode === 'instant' ? 'active' : ''}`}
                  onClick={() => { setQrMode('instant'); setErrorMsg(''); }}
                  style={{ fontSize: '0.76rem', padding: '0.48rem 0.6rem' }}
                >
                  <Zap size={13} />
                  Instant ({chargePercent}%)
                </button>
                <button
                  type="button"
                  className={`tab-btn ${qrMode === 't1' ? 'active' : ''}`}
                  onClick={() => { setQrMode('t1'); setErrorMsg(''); }}
                  style={{
                    fontSize: '0.76rem',
                    padding: '0.48rem 0.6rem',
                    background: qrMode === 't1' ? 'linear-gradient(135deg, #f59e0b, #d97706)' : undefined,
                    color: qrMode === 't1' ? '#0f172a' : undefined
                  }}
                >
                  <Clock size={13} />
                  T+1 ({t1ChargePercent}%)
                </button>
              </div>

              {loadingQR ? (
                <div style={{ padding: '3rem 0', color: 'var(--text-muted)' }}>
                  Loading Active QR Code...
                </div>
              ) : isQROffline ? (
                <div
                  style={{
                    width: '286px',
                    maxWidth: '100%',
                    padding: '2rem 1.25rem',
                    borderRadius: '24px',
                    background: 'rgba(15, 23, 42, 0.75)',
                    border: '1px solid rgba(239, 68, 68, 0.35)',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: '0.85rem'
                  }}
                >
                  <div style={{ padding: '12px', borderRadius: '50%', background: 'rgba(239, 68, 68, 0.15)', color: '#f87171' }}>
                    <Power size={26} />
                  </div>
                  <div style={{ fontSize: '0.95rem', fontWeight: 800, color: '#f8fafc' }}>
                    {qrMode === 't1' ? 'T+1 QR Currently Offline' : 'Instant QR Currently Offline'}
                  </div>
                  <p style={{ margin: 0, fontSize: '0.78rem', color: 'var(--text-muted)', lineHeight: 1.45 }}>
                    {qrMode === 't1'
                      ? 'T+1 QR is turned OFF or not yet configured by Admin. Switch to Instant QR tab or check back soon.'
                      : 'Instant QR is temporarily OFF by Admin. You can switch to T+1 QR tab or check back shortly.'}
                  </p>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => setQrMode(qrMode === 't1' ? 'instant' : 't1')}
                    style={{ width: 'auto', fontSize: '0.78rem', padding: '0.45rem 0.9rem' }}
                  >
                    Switch to {qrMode === 't1' ? 'Instant QR' : 'T+1 QR'}
                  </button>
                </div>
              ) : (
                <IPhoneQRMockup
                  activeQR={activeQR}
                  qrMode={qrMode}
                  copiedUpi={copiedUpi}
                  onCopyUpi={handleCopyUpi}
                />
              )}
              </div>

              {/* Right Box: UTR Submission Form */}
              <div className="glass-card" style={{ padding: '1.75rem' }}>
                <h3 style={{ fontSize: '1.15rem', fontWeight: 800, marginBottom: '0.75rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <Send size={20} style={{ color: qrMode === 't1' ? '#fbbf24' : 'var(--accent-emerald)' }} />
                  Submit {qrMode === 't1' ? 'T+1 QR' : 'Instant QR'} Payment Proof
                </h3>

                <div
                  style={{
                    marginBottom: '1.1rem',
                    padding: '0.6rem 0.85rem',
                    borderRadius: '10px',
                    background: qrMode === 't1' ? 'rgba(245, 158, 11, 0.12)' : 'rgba(6, 182, 212, 0.1)',
                    border: qrMode === 't1' ? '1px solid rgba(245, 158, 11, 0.3)' : '1px solid rgba(6, 182, 212, 0.28)',
                    fontSize: '0.77rem',
                    color: qrMode === 't1' ? '#fde047' : '#67e8f9',
                    fontWeight: 600,
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.45rem'
                  }}
                >
                  {qrMode === 't1' ? <Clock size={14} /> : <Zap size={14} />}
                  <span>
                    {qrMode === 't1'
                      ? `T+1 Mode (${activeModeRate}% fee) • Credited to T+1 Wallet, auto-releases Next Day 11:00 AM IST.`
                      : `Instant Mode (${activeModeRate}% fee) • Credited directly to Main 09Pay Wallet upon approval.`}
                  </span>
                </div>

                <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
                  {/* Payment Amount */}
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label">Payment Amount (₹) *</label>
                    <input
                      type="number"
                      step="0.01"
                      className="form-input no-icon"
                      placeholder="Enter Paid Amount e.g. 5000"
                      value={amount}
                      onChange={(e) => setAmount(e.target.value)}
                      required
                    />
                  </div>

                  {/* 12-Digit UTR Number */}
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label">12-Digit UTR / Reference Number *</label>
                    <input
                      type="text"
                      maxLength={12}
                      className="form-input no-icon"
                      placeholder="e.g. 454565578545"
                      value={utrNumber}
                      onChange={(e) => setUtrNumber(e.target.value.replace(/\D/g, ''))}
                      required
                      style={{ fontFamily: 'var(--font-mono)' }}
                    />
                  </div>

                  {/* Last 4 Card Digits (Optional) */}
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label">Last 4 Digits of Card (Optional)</label>
                    <input
                      type="text"
                      maxLength={4}
                      className="form-input no-icon"
                      placeholder="e.g. 4564"
                      value={last4Card}
                      onChange={(e) => setLast4Card(e.target.value.replace(/\D/g, ''))}
                      style={{ fontFamily: 'var(--font-mono)' }}
                    />
                  </div>

                  {/* Proof Image Screenshot */}
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label">Payment Screenshot / Photo Proof *</label>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleProofImageChange}
                      style={{ display: 'none' }}
                      id="user-proof-upload"
                    />
                    <label 
                      htmlFor="user-proof-upload" 
                      className="form-input no-icon"
                      style={{ 
                        display: 'flex', 
                        alignItems: 'center', 
                        justifyContent: 'center', 
                        gap: '0.5rem', 
                        cursor: 'pointer',
                        border: '2px dashed var(--border-color)',
                        background: 'rgba(0, 0, 0, 0.2)',
                        padding: '0.75rem'
                      }}
                    >
                      <Upload size={18} style={{ color: 'var(--accent-cyan)' }} />
                      <span style={{ fontSize: '0.85rem' }}>
                        {proofImagePreview ? 'Change Screenshot Photo' : 'Upload Payment Screenshot'}
                      </span>
                    </label>
                  </div>

                  {/* Preview Thumbnail */}
                  {proofImagePreview && (
                    <div style={{ textAlign: 'center', background: 'rgba(0,0,0,0.3)', padding: '8px', borderRadius: '8px' }}>
                      <img 
                        src={proofImagePreview} 
                        alt="Proof Preview" 
                        style={{ maxHeight: 100, objectFit: 'contain', borderRadius: '6px' }} 
                      />
                    </div>
                  )}

                  {/* Submit Button */}
                  <button
                    type="submit"
                    className="btn-primary"
                    disabled={submitting || isQROffline || !activeQR}
                    style={{ marginTop: '0.5rem', padding: '0.85rem' }}
                  >
                    <Send size={18} />
                    {submitting
                      ? 'Submitting UTR Proof...'
                      : qrMode === 't1'
                        ? 'Submit T+1 QR Request'
                        : 'Submit Instant QR Request'}
                  </button>
                </form>
              </div>
            </div>
        </div>
      </div>
    </div>
  );
}
