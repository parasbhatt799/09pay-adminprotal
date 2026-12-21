import React, { useState, useEffect, useRef } from 'react';
import {
  CreditCard,
  Building2,
  User,
  DollarSign,
  Send,
  CheckCircle2,
  XCircle,
  Clock,
  AlertCircle,
  Wallet,
  RefreshCw,
  LayoutDashboard,
  QrCode,
  History,
  Search,
  Sparkles,
  Layers,
  BarChart3,
  Eye,
  EyeOff,
  ChevronDown,
  Check,
  Calendar
} from 'lucide-react';
import {
  fetchBankList,
  fetchChargeSlabs,
  fetchUserProfile,
  submitOfflineBillRequest,
  fetchUserOfflineBillRequests,
  getOfflineBillServiceEnabled,
  fetchOfflineBillSettings,
  supabase
} from '../lib/supabase';
import { UserNavTabs } from './UserNavTabs';

const getBankCardTheme = (name = '') => {
  const b = String(name || '').toLowerCase();
  if (b.includes('sbi') || b.includes('state bank')) {
    return {
      gradient: 'linear-gradient(135deg, #0b4a99 0%, #1d4ed8 55%, #091d4a 100%)',
      accent: '#38bdf8',
      glow: 'rgba(56, 189, 248, 0.28)'
    };
  }
  if (b.includes('hdfc')) {
    return {
      gradient: 'linear-gradient(135deg, #0f1c4d 0%, #1e293b 55%, #881337 100%)',
      accent: '#f87171',
      glow: 'rgba(248, 113, 113, 0.24)'
    };
  }
  if (b.includes('icici')) {
    return {
      gradient: 'linear-gradient(135deg, #7c2d12 0%, #b45309 48%, #3b0764 100%)',
      accent: '#fbbf24',
      glow: 'rgba(251, 191, 36, 0.25)'
    };
  }
  if (b.includes('axis')) {
    return {
      gradient: 'linear-gradient(135deg, #701a3e 0%, #9d174d 48%, #2e1065 100%)',
      accent: '#f472b6',
      glow: 'rgba(244, 114, 182, 0.25)'
    };
  }
  if (b.includes('kotak')) {
    return {
      gradient: 'linear-gradient(135deg, #991b1b 0%, #1e293b 60%, #0f172a 100%)',
      accent: '#fb7185',
      glow: 'rgba(251, 113, 133, 0.24)'
    };
  }
  if (b.includes('baroda') || b.includes('bob')) {
    return {
      gradient: 'linear-gradient(135deg, #c2410c 0%, #9a3412 45%, #1e293b 100%)',
      accent: '#fdba74',
      glow: 'rgba(253, 186, 116, 0.25)'
    };
  }
  return {
    gradient: 'linear-gradient(135deg, #16235b 0%, #1e293b 52%, #0a1026 100%)',
    accent: '#22d3ee',
    glow: 'rgba(34, 211, 238, 0.24)'
  };
};

const detectCardNetwork = (raw = '') => {
  const clean = String(raw || '').replace(/[^0-9]/g, '');
  if (!clean) return 'CREDIT CARD';
  if (clean.startsWith('4')) return 'VISA';
  if (clean.startsWith('5') || /^2[2-7]/.test(clean)) return 'MASTERCARD';
  if (clean.startsWith('6') || clean.startsWith('8')) return 'RuPay';
  if (clean.startsWith('34') || clean.startsWith('37')) return 'AMEX';
  return 'CREDIT CARD';
};

const formatDisplayCardGroups = (raw = '') => {
  const clean = String(raw || '').replace(/[^0-9A-Za-z]/g, '').slice(0, 16);
  const padded = clean.padEnd(16, '•');
  return [
    padded.slice(0, 4),
    padded.slice(4, 8),
    padded.slice(8, 12),
    padded.slice(12, 16)
  ];
};

export function UserOfflineBillPay({ currentUser, activeTab = 'offline-bill', onNavigateTab, onLogout }) {
  const [profile, setProfile] = useState(currentUser);
  const [banks, setBanks] = useState([]);
  const [slabs, setSlabs] = useState([]);
  const [requests, setRequests] = useState([]);
  const [expandedReasonId, setExpandedReasonId] = useState(null);

  // Form State
  const [bankName, setBankName] = useState('');
  const [cardNumber, setCardNumber] = useState('');
  const [amount, setAmount] = useState('');
  const [customerName, setCustomerName] = useState('');

  // UI State
  const [loading, setLoading] = useState(false);
  const [isOfflineServiceEnabled, setIsOfflineServiceEnabled] = useState(() => getOfflineBillServiceEnabled());
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');

  // Date Filter State
  const [dateFilter, setDateFilter] = useState('TODAY');
  const [customStartDate, setCustomStartDate] = useState('');
  const [customEndDate, setCustomEndDate] = useState('');
  const [isDateDropdownOpen, setIsDateDropdownOpen] = useState(false);
  const dateDropdownRef = useRef(null);
  const submitLockRef = useRef(false);

  // Custom Dropdown Click Outside Listener
  const bankDropdownRef = useRef(null);
  const [isBankDropdownOpen, setIsBankDropdownOpen] = useState(false);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (bankDropdownRef.current && !bankDropdownRef.current.contains(event.target)) {
        setIsBankDropdownOpen(false);
      }
      if (dateDropdownRef.current && !dateDropdownRef.current.contains(event.target)) {
        setIsDateDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Load All System Data
  const loadData = async () => {
    try {
      setLoading(true);
      setErrorMsg('');

      // Fetch Profile, Banks, Slabs, Offline Bill Settings, and User Offline Requests
      const [prof, bankList, slabList, reqList, settingsRes] = await Promise.all([
        currentUser?.id ? fetchUserProfile(currentUser.id) : null,
        fetchBankList(),
        fetchChargeSlabs(),
        currentUser?.id ? fetchUserOfflineBillRequests(currentUser.id) : [],
        fetchOfflineBillSettings().catch(() => null)
      ]);

      if (settingsRes) {
        setIsOfflineServiceEnabled(settingsRes.is_offline_bill_enabled !== false);
      }

      if (prof) setProfile(prof);
      setBanks(bankList || []);
      setSlabs(slabList || []);
      setRequests(reqList || []);

      const activeBanks = (bankList || []).filter(b => (b.status || 'active') === 'active');
      if (activeBanks.length > 0) {
        if (!bankName || !activeBanks.some(b => b.bank_name === bankName)) {
          setBankName(activeBanks[0].bank_name);
        }
      } else {
        setBankName('');
      }
    } catch (err) {
      console.error('Error loading offline bill pay data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [currentUser]);

  // Listen for realtime updates from admin changes
  useEffect(() => {
    const handleUpdate = () => loadData(false);
    window.addEventListener('09pay-banks-updated', handleUpdate);
    window.addEventListener('09pay-slabs-updated', handleUpdate);
    window.addEventListener('09pay-offline-requests-updated', handleUpdate);
    window.addEventListener('09pay-offline-bill-settings-updated', handleUpdate);
    window.addEventListener('09pay-user-updated', handleUpdate);
    window.addEventListener('storage', handleUpdate);

    let syncBc = null;
    try {
      syncBc = new BroadcastChannel('09pay-sync-channel');
      syncBc.onmessage = (ev) => {
        if (ev?.data?.type === '09pay-offline-bill-settings-updated') {
          loadData(false);
        }
      };
    } catch (e) {}

    let bc = null;
    try {
      bc = new BroadcastChannel('09pay_realtime_offline');
      bc.onmessage = () => loadData(false);
    } catch (e) { }

    // Supabase Realtime Channel
    let channel = null;
    if (supabase && currentUser?.id) {
      channel = supabase
        .channel('user-offline-bill-realtime')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'offline_bill_requests' }, () => {
          loadData(false);
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'profiles' }, () => {
          loadData(false);
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'bank_list' }, () => {
          loadData(false);
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'charge_slabs' }, () => {
          loadData(false);
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'offline_bill_settings' }, () => {
          loadData(false);
        })
        .subscribe();
    }

    // 10-second silent background polling fallback
    const pollTimer = setInterval(() => {
      loadData(false);
    }, 10000);

    return () => {
      window.removeEventListener('09pay-banks-updated', handleUpdate);
      window.removeEventListener('09pay-slabs-updated', handleUpdate);
      window.removeEventListener('09pay-offline-requests-updated', handleUpdate);
      window.removeEventListener('09pay-offline-bill-settings-updated', handleUpdate);
      window.removeEventListener('09pay-user-updated', handleUpdate);
      window.removeEventListener('storage', handleUpdate);
      clearInterval(pollTimer);
      if (bc) bc.close();
      if (syncBc) syncBc.close();
      if (channel && supabase) supabase.removeChannel(channel);
    };
  }, [currentUser?.id]);

  // Active Banks & Slabs Calculations
  const activeBanks = (banks || []).filter(b => (b.status || 'active') === 'active');
  const activeSlabs = (slabs || []).filter(s => (s.status || 'active') === 'active');
  const maxActiveSlabLimit = activeSlabs.length > 0 ? Math.max(...activeSlabs.map(s => Number(s.max_amount))) : 0;

  // Calculate Charge & Net Amount
  const calculateCharge = (amtVal) => {
    const numAmt = Number(amtVal) || 0;
    if (numAmt <= 0) return { charge: 0, isCustom: false, chargeRule: 'N/A', isValid: true };

    // 1. Check if user has a Custom Offline Charge in profile
    if (profile?.custom_offline_charge !== null && profile?.custom_offline_charge !== undefined && profile?.custom_offline_charge >= 0) {
      const customVal = Number(profile.custom_offline_charge);
      const calculatedCharge = customVal <= 100 ? (numAmt * customVal) / 100 : customVal;
      return {
        charge: Number(calculatedCharge.toFixed(2)),
        isCustom: true,
        chargeRule: `Custom User Charge (${customVal}${customVal <= 100 ? '%' : ' ₹'})`,
        isValid: true
      };
    }

    // 2. Otherwise calculate strictly based on Admin Active Slabs
    if (activeSlabs.length === 0) {
      return {
        charge: 0,
        isCustom: false,
        chargeRule: 'No Active Slab Rules Configured by Admin',
        isValid: false,
        errorReason: 'All charge slabs are currently disabled by admin.'
      };
    }

    if (maxActiveSlabLimit > 0 && numAmt > maxActiveSlabLimit) {
      return {
        charge: 0,
        isCustom: false,
        chargeRule: `Exceeds Max Active Slab Limit (Max ₹${maxActiveSlabLimit.toLocaleString('en-IN')})`,
        isValid: false,
        errorReason: `Amount ₹${numAmt.toLocaleString('en-IN')} exceeds the maximum active slab limit of ₹${maxActiveSlabLimit.toLocaleString('en-IN')}.`
      };
    }

    const matchedSlab = activeSlabs.find(s => numAmt >= Number(s.min_amount) && numAmt <= Number(s.max_amount));
    if (matchedSlab) {
      return {
        charge: Number(matchedSlab.charge_amount),
        isCustom: false,
        chargeRule: `Slab (₹${Number(matchedSlab.min_amount).toLocaleString('en-IN')} - ₹${Number(matchedSlab.max_amount).toLocaleString('en-IN')} ➔ ₹${matchedSlab.charge_amount})`,
        isValid: true
      };
    }

    return {
      charge: 0,
      isCustom: false,
      chargeRule: `Disabled or Unconfigured Slab Range for ₹${numAmt.toLocaleString('en-IN')}`,
      isValid: false,
      errorReason: `Amount ₹${numAmt.toLocaleString('en-IN')} falls into a disabled or unconfigured slab range.`
    };
  };

  const currentAmt = Number(amount) || 0;
  const chargeInfo = calculateCharge(currentAmt);
  const calculatedCharge = chargeInfo.charge;
  const netPayAmount = currentAmt > 0 ? currentAmt + calculatedCharge : 0;

  // Form Submission
  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    // Check Active Banks
    const activeBanks = (banks || []).filter(b => (b.status || 'active') === 'active');
    if (activeBanks.length === 0) {
      setErrorMsg('No active bank channels are currently enabled by admin. Offline bill payment is unavailable.');
      return;
    }
    if (!bankName || !activeBanks.some(b => b.bank_name === bankName)) {
      setErrorMsg('The selected bank channel is currently disabled by admin. Please select an active bank.');
      return;
    }

    if (!cardNumber.trim() || cardNumber.replace(/\s/g, '').length < 12) {
      setErrorMsg('Please enter a valid Card Number.');
      return;
    }
    if (!amount || Number(amount) <= 0) {
      setErrorMsg('Please enter a valid Payment Amount.');
      return;
    }
    if (!customerName.trim()) {
      setErrorMsg('Please enter Customer Name.');
      return;
    }

    // Check Active Slab & Amount Limits (if user does not have custom charge)
    if (profile?.custom_offline_charge === null || profile?.custom_offline_charge === undefined) {
      if (activeSlabs.length === 0) {
        setErrorMsg('No active charge slab rules are currently enabled by admin. Offline bill payment is disabled.');
        return;
      }

      if (maxActiveSlabLimit > 0 && currentAmt > maxActiveSlabLimit) {
        setErrorMsg(`Payment amount ₹${currentAmt.toLocaleString('en-IN')} exceeds the maximum active slab limit of ₹${maxActiveSlabLimit.toLocaleString('en-IN')}. Maximum allowed amount is ₹${maxActiveSlabLimit.toLocaleString('en-IN')}.`);
        return;
      }

      if (!chargeInfo.isValid) {
        setErrorMsg(chargeInfo.errorReason || `Payment amount ₹${currentAmt.toLocaleString('en-IN')} is outside active slab ranges.`);
        return;
      }
    }

    if (submitting || submitLockRef.current) return;
    submitLockRef.current = true;

    try {
      setSubmitting(true);

      const res = await submitOfflineBillRequest({
        userId: profile?.id || currentUser?.id,
        userName: profile?.full_name || currentUser?.full_name || 'User',
        userMobile: profile?.mobile_number || currentUser?.mobile_number || '',
        bankName,
        cardNumber: cardNumber.trim(),
        customerName: customerName.trim(),
        amount: currentAmt,
        chargeAmount: calculatedCharge,
        netAmount: netPayAmount
      });

      if (res.success) {
        setSuccessMsg('Offline Bill Payment request submitted successfully! Waiting for admin approval.');
        setCardNumber('');
        setAmount('');
        setCustomerName('');
        loadData();
      }
    } catch (err) {
      setErrorMsg(err.message || 'Failed to submit request.');
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };

  // Format Card Number with Spaces (XXXX XXXX XXXX XXXX)
  const handleCardChange = (e) => {
    const raw = e.target.value.replace(/\D/g, '').slice(0, 16);
    const formatted = raw.replace(/(.{4})/g, '$1 ').trim();
    setCardNumber(formatted);
  };

  // Filter Requests
  const filteredRequests = requests.filter(req => {
    const status = String(req.status || '').toUpperCase();
    const matchesStatus = statusFilter === 'ALL' || status === String(statusFilter).toUpperCase();
    const query = searchTerm.toLowerCase().trim();
    const matchesSearch = !query ||
      String(req.bank_name || '').toLowerCase().includes(query) ||
      String(req.customer_name || '').toLowerCase().includes(query) ||
      String(req.card_number || '').toLowerCase().includes(query) ||
      String(req.id || '').toLowerCase().includes(query);

    // Date Filter Logic
    let matchesDate = true;
    if (dateFilter && dateFilter !== 'ALL_TIME') {
      const createdAt = new Date(req.created_at || Date.now());
      const now = new Date();

      if (dateFilter === 'TODAY') {
        matchesDate = createdAt.toDateString() === now.toDateString();
      } else if (dateFilter === 'YESTERDAY') {
        const yesterday = new Date();
        yesterday.setDate(now.getDate() - 1);
        matchesDate = createdAt.toDateString() === yesterday.toDateString();
      } else if (dateFilter === 'THIS_MONTH') {
        matchesDate = createdAt.getMonth() === now.getMonth() && createdAt.getFullYear() === now.getFullYear();
      } else if (dateFilter === 'LAST_30_DAYS') {
        const thirtyDaysAgo = new Date();
        thirtyDaysAgo.setDate(now.getDate() - 30);
        matchesDate = createdAt >= thirtyDaysAgo;
      } else if (dateFilter === 'CUSTOM') {
        if (customStartDate) {
          const start = new Date(customStartDate + 'T00:00:00');
          if (createdAt < start) matchesDate = false;
        }
        if (customEndDate) {
          const end = new Date(customEndDate + 'T23:59:59');
          if (createdAt > end) matchesDate = false;
        }
      }
    }

    return matchesStatus && matchesSearch && matchesDate;
  });

  const approvedTotal = requests.filter(r => r.status === 'approved').reduce((sum, r) => sum + Number(r.amount || 0), 0);
  const pendingTotal = requests.filter(r => r.status === 'pending').reduce((sum, r) => sum + Number(r.amount || 0), 0);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {/* Page Header (100% Identical Header Styling across all pages) */}
      <div
        className="page-header"
        style={{
          margin: 0,
          marginBottom: '1.25rem',
          padding: 0,
          display: 'flex',
          justify: 'space-between',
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
            Offline Bill Payment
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
            Submit offline bill payments via admin dynamic bank channels with instant slab charge calculation
          </p>
        </div>
      </div>

      {/* RapiPay Split Layout: Left Card + Right Form & Navigation */}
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
              ₹{Number(profile?.wallet_balance || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </div>
            <div style={{ fontSize: '0.775rem', color: 'var(--text-muted)', marginTop: '0.6rem', lineHeight: '1.4' }}>
              Available balance credited automatically upon admin approval
            </div>
          </div>

          {/* Quick Stats Card */}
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
                <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>CHARGE RULE TYPE</span>
                <strong style={{ color: chargeInfo.isCustom ? 'var(--accent-emerald)' : 'var(--accent-purple)', fontSize: '0.75rem' }}>
                  {chargeInfo.isCustom ? 'Custom User Rate' : 'Slab-Based Charge'}
                </strong>
              </div>
            </div>
          </div>
        </div>

        {/* Right Side: Navigation Bar + Form & Request History Table */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem', minWidth: 0 }}>
          {/* Navigation Tabs Bar */}
          <UserNavTabs activeTab={activeTab} onNavigateTab={onNavigateTab} historyTarget="history-qr" />

          {/* Form Card or Disabled Guard */}
          {!isOfflineServiceEnabled ? (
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
                Offline Bill Pay Service is Currently OFF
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
          <div className="glass-card" style={{ padding: '2rem', overflow: 'visible', position: 'relative', zIndex: 50 }}>
            <h3 style={{ fontSize: '1.2rem', fontWeight: 800, margin: '0 0 1.25rem 0', display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
              <Sparkles size={20} style={{ color: 'var(--primary)' }} />
              Submit Offline Bill Payment Request
            </h3>

            {errorMsg && (
              <div className="alert-toast error" style={{ marginBottom: '1.25rem' }}>
                <AlertCircle size={18} />
                <span>{errorMsg}</span>
              </div>
            )}

            {successMsg && (
              <div className="alert-toast success" style={{ marginBottom: '1.25rem' }}>
                <CheckCircle2 size={18} />
                <span>{successMsg}</span>
              </div>
            )}

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(310px, 1fr))',
                gap: '1.75rem',
                alignItems: 'start'
              }}
            >
              {/* SECTION 1 (LEFT): Payment Form */}
              <form onSubmit={handleSubmit}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '1rem' }}>
                  {/* 1. Bank Name Custom Dropdown */}
                  <div className="form-group" ref={bankDropdownRef} style={{ position: 'relative', zIndex: isBankDropdownOpen ? 99999 : 10, marginBottom: 0 }}>
                    <label className="form-label" style={{ fontWeight: 700 }}>
                      Select Bank Name <span style={{ color: 'var(--accent-rose)' }}>*</span>
                    </label>

                    <div style={{ position: 'relative', zIndex: isBankDropdownOpen ? 99999 : 10 }}>
                      {/* Dropdown Trigger Input Field */}
                      <div
                        onClick={() => setIsBankDropdownOpen(!isBankDropdownOpen)}
                        tabIndex={0}
                        role="button"
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          width: '100%',
                          padding: '0.75rem 1rem 0.75rem 2.6rem',
                          background: 'rgba(15, 23, 42, 0.85)',
                          border: isBankDropdownOpen
                            ? '1px solid var(--accent-cyan)'
                            : '1px solid var(--border-color)',
                          borderRadius: isBankDropdownOpen ? '12px 12px 0 0' : '12px',
                          color: bankName ? 'var(--text-main)' : 'var(--text-muted)',
                          cursor: 'pointer',
                          fontSize: '0.925rem',
                          fontWeight: 600,
                          position: 'relative',
                          transition: 'all 0.2s ease',
                          boxShadow: isBankDropdownOpen
                            ? '0 0 15px rgba(6, 182, 212, 0.25), inset 0 1px 1px rgba(255, 255, 255, 0.1)'
                            : 'inset 0 1px 1px rgba(255, 255, 255, 0.05)'
                        }}
                      >
                        <Building2
                          style={{
                            position: 'absolute',
                            left: '0.85rem',
                            color: isBankDropdownOpen ? 'var(--accent-cyan)' : 'var(--accent-indigo)',
                            transition: 'color 0.2s ease'
                          }}
                          size={18}
                        />

                        <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {bankName || (activeBanks.length === 0 ? 'No active banks available' : 'Select a bank')}
                        </span>

                        <ChevronDown
                          size={18}
                          style={{
                            color: 'var(--text-muted)',
                            transform: isBankDropdownOpen ? 'rotate(180deg)' : 'rotate(0deg)',
                            transition: 'transform 0.25s cubic-bezier(0.4, 0, 0.2, 1)',
                            marginLeft: 'auto',
                            flexShrink: 0
                          }}
                        />
                      </div>

                      {/* Dropdown Options Popup */}
                      {isBankDropdownOpen && (
                        <div
                          className="no-scrollbar"
                          style={{
                            position: 'absolute',
                            top: '100%',
                            left: 0,
                            right: 0,
                            zIndex: 999999,
                            background: 'rgba(15, 23, 42, 0.98)',
                            backdropFilter: 'blur(20px)',
                            WebkitBackdropFilter: 'blur(20px)',
                            border: '1px solid var(--accent-cyan)',
                            borderTop: 'none',
                            borderRadius: '0 0 12px 12px',
                            boxShadow: '0 15px 30px rgba(0, 0, 0, 0.8), 0 0 20px rgba(6, 182, 212, 0.25)',
                            maxHeight: '260px',
                            overflowY: 'auto',
                            padding: '0.4rem'
                          }}
                        >
                          {activeBanks.length === 0 ? (
                            <div style={{ padding: '0.85rem 1rem', fontSize: '0.85rem', color: 'var(--text-muted)', textAlign: 'center' }}>
                              No active banks configured by admin
                            </div>
                          ) : (
                            activeBanks.map((b) => {
                              const isSelected = bankName === b.bank_name;
                              return (
                                <div
                                  key={b.id || b.bank_name}
                                  onClick={() => {
                                    setBankName(b.bank_name);
                                    setIsBankDropdownOpen(false);
                                  }}
                                  style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'space-between',
                                    padding: '0.7rem 0.9rem',
                                    borderRadius: '10px',
                                    cursor: 'pointer',
                                    fontSize: '0.9rem',
                                    fontWeight: isSelected ? 700 : 500,
                                    color: isSelected ? '#ffffff' : 'var(--text-main)',
                                    background: isSelected
                                      ? 'linear-gradient(135deg, rgba(99, 102, 241, 0.35) 0%, rgba(79, 70, 229, 0.25) 100%)'
                                      : 'transparent',
                                    border: isSelected ? '1px solid rgba(99, 102, 241, 0.4)' : '1px solid transparent',
                                    transition: 'all 0.15s ease',
                                    marginBottom: '0.2rem'
                                  }}
                                  onMouseEnter={(e) => {
                                    if (!isSelected) {
                                      e.currentTarget.style.background = 'rgba(255, 255, 255, 0.07)';
                                      e.currentTarget.style.transform = 'translateX(3px)';
                                    }
                                  }}
                                  onMouseLeave={(e) => {
                                    if (!isSelected) {
                                      e.currentTarget.style.background = 'transparent';
                                      e.currentTarget.style.transform = 'translateX(0px)';
                                    }
                                  }}
                                >
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                                    <div style={{
                                      width: '32px',
                                      height: '32px',
                                      borderRadius: '8px',
                                      background: isSelected ? 'rgba(99, 102, 241, 0.4)' : 'rgba(255, 255, 255, 0.05)',
                                      display: 'flex',
                                      alignItems: 'center',
                                      justifyContent: 'center',
                                      flexShrink: 0,
                                      color: isSelected ? 'var(--accent-cyan)' : 'var(--accent-indigo)'
                                    }}>
                                      <Building2 size={16} />
                                    </div>
                                    <span>{b.bank_name}</span>
                                  </div>

                                  {isSelected && (
                                    <div style={{
                                      width: '20px',
                                      height: '20px',
                                      borderRadius: '50%',
                                      background: 'var(--accent-cyan)',
                                      display: 'flex',
                                      alignItems: 'center',
                                      justifyContent: 'center',
                                      flexShrink: 0,
                                      color: '#0f172a'
                                    }}>
                                      <Check size={13} strokeWidth={3} />
                                    </div>
                                  )}
                                </div>
                              );
                            })
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* 2. Card Number */}
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label" style={{ fontWeight: 700 }}>
                      Card Number <span style={{ color: 'var(--accent-rose)' }}>*</span>
                    </label>
                    <div className="input-wrapper">
                      <CreditCard className="input-icon" size={18} />
                      <input
                        type="text"
                        className="form-input"
                        placeholder="4532 XXXX XXXX 8901"
                        value={cardNumber}
                        onChange={handleCardChange}
                        maxLength={19}
                        required
                      />
                    </div>
                  </div>

                  {/* 3 & 4: Amount + Customer Name */}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '1rem' }}>
                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label" style={{ fontWeight: 700 }}>
                        Amount (₹) <span style={{ color: 'var(--accent-rose)' }}>*</span>
                      </label>
                      <div className="input-wrapper">
                        <DollarSign className="input-icon" size={18} />
                        <input
                          type="number"
                          className="form-input"
                          placeholder="e.g. 25000"
                          value={amount}
                          onChange={(e) => setAmount(e.target.value)}
                          min="1"
                          required
                        />
                      </div>
                      {maxActiveSlabLimit > 0 && (!profile?.custom_offline_charge) && (
                        <span style={{ fontSize: '0.725rem', color: currentAmt > maxActiveSlabLimit ? 'var(--accent-rose)' : 'var(--accent-cyan)', marginTop: '0.35rem', display: 'block', fontWeight: 600 }}>
                          Max Allowed Limit: ₹{maxActiveSlabLimit.toLocaleString('en-IN')} (Active Slabs)
                        </span>
                      )}
                    </div>

                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label" style={{ fontWeight: 700 }}>
                        Customer Name <span style={{ color: 'var(--accent-rose)' }}>*</span>
                      </label>
                      <div className="input-wrapper">
                        <User className="input-icon" size={18} />
                        <input
                          type="text"
                          className="form-input"
                          placeholder="Enter customer name"
                          value={customerName}
                          onChange={(e) => setCustomerName(e.target.value)}
                          required
                        />
                      </div>
                    </div>
                  </div>
                </div>

                {/* Dynamic Charge Preview Calculation Card */}
                {currentAmt > 0 && (
                  <div
                    style={{
                      marginTop: '1.25rem',
                      padding: '1.1rem',
                      borderRadius: '12px',
                      background: 'rgba(15, 23, 42, 0.8)',
                      border: !chargeInfo.isValid ? '1px solid var(--accent-rose)' : '1px solid var(--border-color)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.6rem'
                    }}
                  >
                    <div style={{ fontSize: '0.82rem', fontWeight: 800, color: !chargeInfo.isValid ? 'var(--accent-rose)' : 'var(--accent-cyan)', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                      <Layers size={15} />
                      <span>Charge & Net Payment Calculation</span>
                    </div>

                    {!chargeInfo.isValid && (
                      <div style={{ color: 'var(--accent-rose)', fontSize: '0.8rem', fontWeight: 700, background: 'rgba(239, 68, 68, 0.1)', padding: '0.5rem 0.75rem', borderRadius: '8px', border: '1px solid rgba(239, 68, 68, 0.2)', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                        <AlertCircle size={15} />
                        <span>{chargeInfo.errorReason || 'Payment amount is invalid or falls into a disabled slab range.'}</span>
                      </div>
                    )}

                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: '0.75rem', fontSize: '0.8rem' }}>
                      <div>
                        <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.72rem' }}>Base Bill Amount:</span>
                        <strong style={{ fontSize: '1rem', fontFamily: 'var(--font-mono)' }}>₹{currentAmt.toLocaleString('en-IN')}</strong>
                      </div>

                      <div>
                        <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.72rem' }}>Calculated Charge:</span>
                        <strong style={{ fontSize: '1rem', color: !chargeInfo.isValid ? 'var(--accent-rose)' : 'var(--accent-amber)', fontFamily: 'var(--font-mono)' }}>
                          ₹{calculatedCharge.toLocaleString('en-IN')}
                        </strong>
                        <span style={{ display: 'block', fontSize: '0.68rem', color: chargeInfo.isCustom ? 'var(--accent-emerald)' : (!chargeInfo.isValid ? 'var(--accent-rose)' : 'var(--text-muted)') }}>
                          ({chargeInfo.chargeRule})
                        </span>
                      </div>

                      <div>
                        <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.72rem' }}>Total Net Payable:</span>
                        <strong style={{ fontSize: '1.05rem', color: !chargeInfo.isValid ? 'var(--accent-rose)' : 'var(--accent-emerald)', fontFamily: 'var(--font-mono)' }}>
                          ₹{netPayAmount.toLocaleString('en-IN')}
                        </strong>
                      </div>
                    </div>
                  </div>
                )}

                {/* Submit Button */}
                <div style={{ marginTop: '1.25rem' }}>
                  <button
                    type="submit"
                    className="btn-primary"
                    disabled={submitting}
                    style={{
                      width: '100%',
                      padding: '0.8rem 1.5rem',
                      fontSize: '0.925rem',
                      fontWeight: 800,
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '0.5rem',
                      borderRadius: '12px'
                    }}
                  >
                    {submitting ? 'Submitting Request...' : (
                      <>
                        <Send size={16} />
                        <span>Submit Offline Bill Request</span>
                      </>
                    )}
                  </button>
                </div>
              </form>

              {/* SECTION 2 (RIGHT): Live Credit Card Mockup Printing All Form Details */}
              {(() => {
                const cardTheme = getBankCardTheme(bankName);
                const network = detectCardNetwork(cardNumber);
                const digitGroups = formatDisplayCardGroups(cardNumber);
                const enteredDigitsCount = String(cardNumber || '').replace(/[^0-9]/g, '').length;

                return (
                  <div
                    style={{
                      background: 'rgba(8, 13, 30, 0.55)',
                      border: '1px solid rgba(255, 255, 255, 0.08)',
                      borderRadius: '18px',
                      padding: '1.35rem 1.25rem',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      gap: '1rem',
                      position: 'relative',
                      overflow: 'hidden'
                    }}
                  >
                    {/* Ambient Glow Behind Credit Card */}
                    <div
                      aria-hidden="true"
                      style={{
                        position: 'absolute',
                        top: '45%',
                        left: '50%',
                        transform: 'translate(-50%, -50%)',
                        width: '260px',
                        height: '180px',
                        borderRadius: '50%',
                        background: cardTheme.glow,
                        filter: 'blur(36px)',
                        pointerEvents: 'none'
                      }}
                    />

                    {/* Preview Header Strip */}
                    <div style={{ width: '100%', display: 'flex', justifyContent: 'space-between', alignItems: 'center', position: 'relative', zIndex: 1 }}>
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '6px',
                          fontSize: '0.72rem',
                          fontWeight: 800,
                          letterSpacing: '0.06em',
                          color: 'var(--accent-cyan)',
                          textTransform: 'uppercase'
                        }}
                      >
                        <span
                          style={{
                            width: '7px',
                            height: '7px',
                            borderRadius: '50%',
                            background: '#10b981',
                            boxShadow: '0 0 8px #10b981',
                            animation: 'pulseLiveDot 1.8s ease-in-out infinite'
                          }}
                        />
                        Live Card Preview
                      </span>
                      <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 600 }}>
                        Real-time verification
                      </span>
                    </div>

                    {/* Realistic 3D Metallic Credit Card */}
                    <div
                      style={{
                        position: 'relative',
                        width: '100%',
                        maxWidth: '370px',
                        aspectRatio: '1.586 / 1',
                        borderRadius: '20px',
                        padding: '1.25rem 1.35rem',
                        background: cardTheme.gradient,
                        boxShadow: '0 20px 45px rgba(0, 0, 0, 0.55), inset 0 0 0 1px rgba(255, 255, 255, 0.22)',
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'space-between',
                        overflow: 'hidden',
                        transition: 'background 0.4s ease, box-shadow 0.4s ease',
                        zIndex: 1
                      }}
                    >
                      {/* Glossy Diagonal Sheen Overlay */}
                      <div
                        aria-hidden="true"
                        style={{
                          position: 'absolute',
                          inset: 0,
                          background: 'linear-gradient(115deg, rgba(255,255,255,0.16) 0%, rgba(255,255,255,0.03) 38%, transparent 60%, rgba(255,255,255,0.08) 100%)',
                          pointerEvents: 'none'
                        }}
                      />

                      {/* Subtle Decorative Circles */}
                      <div
                        aria-hidden="true"
                        style={{
                          position: 'absolute',
                          right: '-38px',
                          top: '-42px',
                          width: '160px',
                          height: '160px',
                          borderRadius: '50%',
                          border: '1px solid rgba(255, 255, 255, 0.1)',
                          pointerEvents: 'none'
                        }}
                      />

                      {/* Row 1: Bank Name + Card Network Logo */}
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', position: 'relative', zIndex: 1 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', minWidth: 0 }}>
                          <div
                            style={{
                              width: '28px',
                              height: '28px',
                              borderRadius: '8px',
                              background: 'rgba(255, 255, 255, 0.16)',
                              border: '1px solid rgba(255, 255, 255, 0.25)',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              flexShrink: 0
                            }}
                          >
                            <Building2 size={15} color="#ffffff" />
                          </div>
                          <div style={{ textAlign: 'left', minWidth: 0 }}>
                            <div style={{ fontSize: '0.56rem', textTransform: 'uppercase', letterSpacing: '0.08em', color: 'rgba(255,255,255,0.7)', fontWeight: 700 }}>
                              Issuing Bank
                            </div>
                            <div
                              style={{
                                fontSize: '0.84rem',
                                fontWeight: 800,
                                color: '#ffffff',
                                whiteSpace: 'nowrap',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis'
                              }}
                            >
                              {bankName || 'Select Bank'}
                            </div>
                          </div>
                        </div>

                        {/* Network Badge */}
                        <div style={{ flexShrink: 0 }}>
                          {network === 'MASTERCARD' ? (
                            <div style={{ display: 'flex', alignItems: 'center' }} title="Mastercard">
                              <span style={{ width: '20px', height: '20px', borderRadius: '50%', background: '#ef4444', opacity: 0.92 }} />
                              <span style={{ width: '20px', height: '20px', borderRadius: '50%', background: '#f59e0b', marginLeft: '-8px', opacity: 0.9 }} />
                            </div>
                          ) : (
                            <span
                              style={{
                                fontSize: network === 'VISA' ? '1.05rem' : '0.78rem',
                                fontWeight: 900,
                                fontStyle: network === 'VISA' || network === 'RuPay' ? 'italic' : 'normal',
                                letterSpacing: '0.06em',
                                color: '#ffffff',
                                textShadow: '0 2px 8px rgba(0,0,0,0.4)'
                              }}
                            >
                              {network}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Row 2: Metallic Gold EMV Chip + NFC Waves + 09Pay Tag */}
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', position: 'relative', zIndex: 1 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                          {/* Gold EMV Chip */}
                          <div
                            style={{
                              width: '40px',
                              height: '30px',
                              borderRadius: '6px',
                              background: 'linear-gradient(135deg, #fde68a 0%, #f59e0b 50%, #d97706 100%)',
                              border: '1px solid rgba(255, 255, 255, 0.4)',
                              boxShadow: 'inset 0 1px 2px rgba(255,255,255,0.5), 0 2px 6px rgba(0,0,0,0.35)',
                              position: 'relative',
                              overflow: 'hidden'
                            }}
                          >
                            <span style={{ position: 'absolute', left: '34%', top: 0, bottom: 0, width: '1px', background: 'rgba(120, 53, 15, 0.45)' }} />
                            <span style={{ position: 'absolute', right: '34%', top: 0, bottom: 0, width: '1px', background: 'rgba(120, 53, 15, 0.45)' }} />
                            <span style={{ position: 'absolute', top: '50%', left: 0, right: 0, height: '1px', background: 'rgba(120, 53, 15, 0.45)' }} />
                          </div>

                          {/* Contactless NFC Icon SVG */}
                          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.75)" strokeWidth="2" strokeLinecap="round">
                            <path d="M6.5 15.5a5 5 0 0 1 0-7" />
                            <path d="M10.5 18a8.5 8.5 0 0 1 0-12" />
                            <path d="M14.5 20.5a12 12 0 0 1 0-17" />
                          </svg>
                        </div>

                        <span
                          style={{
                            fontSize: '0.6rem',
                            fontWeight: 800,
                            letterSpacing: '0.1em',
                            padding: '2px 8px',
                            borderRadius: '9999px',
                            background: 'rgba(0, 0, 0, 0.25)',
                            border: '1px solid rgba(255, 255, 255, 0.2)',
                            color: cardTheme.accent
                          }}
                        >
                          09PAY BILL
                        </span>
                      </div>

                      {/* Row 3: Live 16-Digit Card Number */}
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          fontFamily: 'var(--font-mono)',
                          fontSize: '1.15rem',
                          fontWeight: 700,
                          letterSpacing: '0.12em',
                          color: '#ffffff',
                          textShadow: '0 2px 6px rgba(0, 0, 0, 0.5)',
                          position: 'relative',
                          zIndex: 1
                        }}
                      >
                        {digitGroups.map((grp, gIdx) => (
                          <span
                            key={gIdx}
                            style={{
                              opacity: enteredDigitsCount > gIdx * 4 ? 1 : 0.45,
                              transition: 'opacity 0.2s ease'
                            }}
                          >
                            {grp}
                          </span>
                        ))}
                      </div>

                      {/* Row 4: Card Holder Name + Live Bill Amount */}
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: '0.75rem', position: 'relative', zIndex: 1 }}>
                        <div style={{ textAlign: 'left', minWidth: 0, flex: 1 }}>
                          <div style={{ fontSize: '0.55rem', textTransform: 'uppercase', letterSpacing: '0.1em', color: 'rgba(255,255,255,0.68)', fontWeight: 700 }}>
                            Card Holder
                          </div>
                          <div
                            style={{
                              fontSize: '0.85rem',
                              fontWeight: 800,
                              color: customerName?.trim() ? '#ffffff' : 'rgba(255,255,255,0.55)',
                              letterSpacing: '0.06em',
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              marginTop: '2px'
                            }}
                          >
                            {customerName?.trim() ? customerName.trim().toUpperCase() : 'CUSTOMER NAME'}
                          </div>
                        </div>

                        <div style={{ textAlign: 'right', flexShrink: 0 }}>
                          <div style={{ fontSize: '0.55rem', textTransform: 'uppercase', letterSpacing: '0.1em', color: 'rgba(255,255,255,0.68)', fontWeight: 700 }}>
                            Bill Amount
                          </div>
                          <div
                            style={{
                              fontSize: '0.95rem',
                              fontWeight: 900,
                              fontFamily: 'var(--font-mono)',
                              color: currentAmt > 0 ? '#fde047' : 'rgba(255,255,255,0.6)',
                              marginTop: '2px'
                            }}
                          >
                            ₹{currentAmt > 0 ? currentAmt.toLocaleString('en-IN') : '0'}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Bottom Live Verification Micro-Pills */}
                    <div
                      style={{
                        width: '100%',
                        maxWidth: '370px',
                        display: 'grid',
                        gridTemplateColumns: 'repeat(3, 1fr)',
                        gap: '0.5rem',
                        position: 'relative',
                        zIndex: 1
                      }}
                    >
                      <div style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: '10px', padding: '0.45rem 0.55rem', textAlign: 'center' }}>
                        <span style={{ display: 'block', fontSize: '0.6rem', color: 'var(--text-muted)' }}>Digits</span>
                        <strong style={{ fontSize: '0.78rem', fontFamily: 'var(--font-mono)', color: enteredDigitsCount === 16 ? 'var(--accent-emerald)' : 'var(--text-main)' }}>
                          {enteredDigitsCount}/16
                        </strong>
                      </div>
                      <div style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: '10px', padding: '0.45rem 0.55rem', textAlign: 'center' }}>
                        <span style={{ display: 'block', fontSize: '0.6rem', color: 'var(--text-muted)' }}>Fee</span>
                        <strong style={{ fontSize: '0.78rem', fontFamily: 'var(--font-mono)', color: 'var(--accent-amber)' }}>
                          ₹{calculatedCharge.toLocaleString('en-IN')}
                        </strong>
                      </div>
                      <div style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: '10px', padding: '0.45rem 0.55rem', textAlign: 'center' }}>
                        <span style={{ display: 'block', fontSize: '0.6rem', color: 'var(--text-muted)' }}>Net Payable</span>
                        <strong style={{ fontSize: '0.78rem', fontFamily: 'var(--font-mono)', color: 'var(--accent-emerald)' }}>
                          ₹{netPayAmount.toLocaleString('en-IN')}
                        </strong>
                      </div>
                    </div>
                  </div>
                );
              })()}
            </div>
          </div>
          )}
        </div>
      </div>
    </div>
  );
}
