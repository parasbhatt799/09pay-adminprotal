import React, { useState, useEffect, useRef } from 'react';
import { 
  Receipt, 
  Zap, 
  Smartphone, 
  Tv, 
  Car, 
  Droplet, 
  Wifi, 
  CheckCircle2, 
  AlertCircle, 
  Wallet, 
  BarChart3, 
  RefreshCw, 
  LayoutDashboard, 
  QrCode, 
  History, 
  LogOut,
  Search,
  FileText,
  Printer,
  ShieldCheck,
  CreditCard,
  Database,
  DownloadCloud,
  ChevronDown,
  Building2,
  XCircle,
  ChevronLeft,
  ChevronRight,
  Flame,
  Landmark,
  GraduationCap,
  Home,
  Building,
  Send
} from 'lucide-react';
import { fetchUserProfile, fetchUserPaymentRequests, getLiveBillServiceEnabled, fetchLiveBillSettings, supabase } from '../lib/supabase';
import { fetchUsePayBillers, fetchUsePayBillDetails, payUsePayBill, syncAllBillersFromApi, fetchLocalBillers } from '../lib/usepay';
import { BharatBIcon, UserNavTabs } from './UserNavTabs';
export { BharatBIcon };

export function UserBillPayment({ currentUser, activeTab = 'bill-payment', onNavigateTab, onLogout }) {
  const [profile, setProfile] = useState(currentUser);
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [isLiveBillEnabled, setIsLiveBillEnabled] = useState(() => getLiveBillServiceEnabled());

  // Bill Category & Biller Directory State
  const [selectedCategory, setSelectedCategory] = useState('Credit Card');
  const [billersList, setBillersList] = useState([]);
  const [loadingBillers, setLoadingBillers] = useState(false);
  const [selectedBillerId, setSelectedBillerId] = useState('');
  const [billerSearch, setBillerSearch] = useState('');

  // Bulk Biller Sync State
  const [syncing, setSyncing] = useState(false);
  const [syncProgress, setSyncProgress] = useState(null);
  const [showSyncModal, setShowSyncModal] = useState(false);

  // Customer Input Params & Form
  // Customer Input Params & Form
  const [dynamicParamValues, setDynamicParamValues] = useState({});
  const [customerMobile, setCustomerMobile] = useState(currentUser?.mobile_number || '');
  const [customerPan, setCustomerPan] = useState('');
  const [paymentMode, setPaymentMode] = useState('UPI');

  // Fetch Bill & Pay State
  const [fetchingBill, setFetchingBill] = useState(false);
  const [fetchedBillData, setFetchedBillData] = useState(null);
  const [customPayableAmount, setCustomPayableAmount] = useState('');
  const [payingBill, setPayingBill] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Custom Searchable Dropdown & Category Slider State
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const dropdownRef = useRef(null);
  const categoryScrollRef = useRef(null);
  const payLockRef = useRef(false);

  const scrollCategories = (direction) => {
    if (categoryScrollRef.current) {
      const containerWidth = categoryScrollRef.current.clientWidth || 800;
      const scrollAmount = direction === 'left' ? -containerWidth * 0.85 : containerWidth * 0.85;
      categoryScrollRef.current.scrollBy({ left: scrollAmount, behavior: 'smooth' });
    }
  };

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setIsDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Receipt Modal State
  const [receiptData, setReceiptData] = useState(null);

  const loadUserData = async () => {
    try {
      setLoading(true);
      const [prof, reqs, settingsRes] = await Promise.all([
        currentUser?.id ? fetchUserProfile(currentUser.id) : null,
        currentUser?.id ? fetchUserPaymentRequests(currentUser.id) : [],
        fetchLiveBillSettings().catch(() => null)
      ]);
      if (prof) setProfile(prof);
      setRequests(reqs || []);
      if (settingsRes) setIsLiveBillEnabled(settingsRes.is_live_bill_enabled !== false);
    } catch (err) {
      console.error('Error fetching bill payment user data:', err);
    } finally {
      setLoading(false);
    }
  };

  const loadBillers = async (category, searchStr = '') => {
    try {
      setLoadingBillers(true);
      const res = await fetchLocalBillers({ category, search: searchStr, limit: 200 });
      if (res.success) {
        setBillersList(res.billers || []);
      }
    } catch (err) {
      console.error('Error fetching billers:', err);
    } finally {
      setLoadingBillers(false);
    }
  };

  useEffect(() => {
    loadUserData();
  }, [currentUser?.id]);

  useEffect(() => {
    loadBillers(selectedCategory, billerSearch);
  }, [selectedCategory, billerSearch]);

  const handleStartBulkSync = async () => {
    setErrorMsg('');
    setSuccessMsg('');
    setShowSyncModal(true);
    setSyncing(true);

    try {
      const res = await syncAllBillersFromApi((progress) => {
        setSyncProgress(progress);
      });

      if (res.success) {
        setSuccessMsg(`Bulk Sync Complete! Successfully saved ${res.totalSaved.toLocaleString('en-IN')} billers across ${res.totalPages} API batch calls into your database.`);
        loadBillers(selectedCategory, billerSearch);
      }
    } catch (err) {
      setErrorMsg(err.message || 'Error during bulk biller sync.');
    } finally {
      setSyncing(false);
    }
  };

  const walletBalance = Number(profile?.wallet_balance || 0);
  const chargePercent = Number(profile?.qr_charge_percent || 0);

  const approvedReqs = requests.filter((r) => r.status === 'approved');
  const pendingReqs = requests.filter((r) => r.status === 'pending');
  const approvedTotal = approvedReqs.reduce((sum, r) => sum + Number(r.amount || 0), 0);
  const pendingTotal = pendingReqs.reduce((sum, r) => sum + Number(r.amount || 0), 0);
  const netCreditedTotal = approvedReqs.reduce((sum, r) => sum + Number(r.net_amount || 0), 0);

  const categories = [
    { id: 'Credit Card', title: 'Credit Card Bill', icon: CreditCard, color: 'var(--accent-emerald)', bg: 'rgba(16, 185, 129, 0.12)' },
    { id: 'Electricity', title: 'Electricity Bill', icon: Zap, color: 'var(--accent-amber)', bg: 'rgba(245, 158, 11, 0.12)' },
    { id: 'Mobile', title: 'Mobile Recharge', icon: Smartphone, color: 'var(--accent-cyan)', bg: 'rgba(6, 182, 212, 0.12)' },
    { id: 'DTH', title: 'DTH & Cable TV', icon: Tv, color: 'var(--accent-purple)', bg: 'rgba(168, 85, 247, 0.12)' },
    { id: 'FASTag', title: 'FASTag Recharge', icon: Car, color: '#f59e0b', bg: 'rgba(245, 158, 11, 0.12)' },
    { id: 'Water & Gas', title: 'Water & Gas Bill', icon: Droplet, color: '#3b82f6', bg: 'rgba(59, 130, 246, 0.12)' },
    { id: 'Broadband', title: 'Broadband Fiber', icon: Wifi, color: 'var(--accent-rose)', bg: 'rgba(244, 63, 94, 0.12)' },
    { id: 'LPG Gas', title: 'LPG Gas Cylinder', icon: Flame, color: '#ef4444', bg: 'rgba(239, 68, 68, 0.12)' },
    { id: 'Loan Repayment', title: 'Loan EMI Repayment', icon: Landmark, color: '#10b981', bg: 'rgba(16, 185, 129, 0.12)' },
    { id: 'Insurance', title: 'Insurance Premium', icon: ShieldCheck, color: '#6366f1', bg: 'rgba(99, 102, 241, 0.12)' },
    { id: 'Education', title: 'Education & Fees', icon: GraduationCap, color: '#a855f7', bg: 'rgba(168, 85, 247, 0.12)' },
    { id: 'Municipal Tax', title: 'Municipal Tax', icon: Building, color: '#06b6d4', bg: 'rgba(6, 182, 212, 0.12)' },
    { id: 'Housing Society', title: 'Society Maintenance', icon: Home, color: '#ec4899', bg: 'rgba(236, 72, 153, 0.12)' },
    { id: 'Piped Gas', title: 'Piped Gas Bill', icon: Flame, color: '#f97316', bg: 'rgba(249, 115, 22, 0.12)' },
    { id: 'Landline Postpaid', title: 'Landline Postpaid', icon: Smartphone, color: '#8b5cf6', bg: 'rgba(139, 92, 246, 0.12)' },
    { id: 'Cable TV', title: 'Digital Cable TV', icon: Tv, color: '#06b6d4', bg: 'rgba(6, 182, 212, 0.12)' },
    { id: 'Rental Payment', title: 'House Rent Payment', icon: Home, color: '#10b981', bg: 'rgba(16, 185, 129, 0.12)' },
    { id: 'Subscription', title: 'Digital Subscriptions', icon: Tv, color: '#a855f7', bg: 'rgba(168, 85, 247, 0.12)' },
    { id: 'Clubs & Associations', title: 'Club Memberships', icon: Building2, color: '#3b82f6', bg: 'rgba(59, 130, 246, 0.12)' },
    { id: 'Hospital & Healthcare', title: 'Hospital & Health', icon: Building2, color: '#ef4444', bg: 'rgba(239, 68, 68, 0.12)' },
    { id: 'Metrocards', title: 'Metro Smartcard', icon: Car, color: '#f59e0b', bg: 'rgba(245, 158, 11, 0.12)' },
    { id: 'Municipal Services', title: 'Municipal Utility', icon: Building, color: '#6366f1', bg: 'rgba(99, 102, 241, 0.12)' },
    { id: 'Recurring Deposit', title: 'Recurring Deposit EMI', icon: Wallet, color: '#10b981', bg: 'rgba(16, 185, 129, 0.12)' },
    { id: 'Challan', title: 'Traffic e-Challan', icon: FileText, color: '#f43f5e', bg: 'rgba(244, 63, 94, 0.12)' },
    { id: 'Donation', title: 'Charity & Donation', icon: Wallet, color: '#eab308', bg: 'rgba(234, 179, 8, 0.12)' },
    { id: 'Prepaid Meter', title: 'Smart Electricity Meter', icon: Zap, color: '#f59e0b', bg: 'rgba(245, 158, 11, 0.12)' },
    { id: 'NCMC Recharge', title: 'NCMC Mobility Card', icon: CreditCard, color: '#06b6d4', bg: 'rgba(6, 182, 212, 0.12)' },
    { id: 'Transit Card', title: 'City Transit Pass', icon: Car, color: '#8b5cf6', bg: 'rgba(139, 92, 246, 0.12)' },
    { id: 'Other Services', title: 'Other Utility Services', icon: Receipt, color: '#94a3b8', bg: 'rgba(148, 163, 184, 0.12)' }
  ];

  const filteredBillers = billersList.filter((b) => 
    b.biller_name.toLowerCase().includes(billerSearch.toLowerCase().trim()) ||
    b.biller_id.toLowerCase().includes(billerSearch.toLowerCase().trim())
  );

  const selectedBillerObj = billersList.find((b) => b.biller_id === selectedBillerId);
  
  // Bulletproof Metadata Parameter Extraction (Handles stringified JSON, nested objects, missing fields)
  const getParamInfoList = (billerObj) => {
    if (!billerObj) {
      return [{ paramName: 'Consumer Number', minLength: 5, maxLength: 20 }];
    }

    try {
      let meta = billerObj.metadata;
      if (typeof meta === 'string') {
        try { meta = JSON.parse(meta); } catch (e) { meta = {}; }
      }

      let paramInfo = meta?.billerInputParams?.paramInfo || 
                      meta?.paramInfo || 
                      meta?.billerInputParams ||
                      meta?.billerInputParams?.paramInfo?.param;

      if (typeof paramInfo === 'string') {
        try { paramInfo = JSON.parse(paramInfo); } catch (e) {}
      }

      if (Array.isArray(paramInfo) && paramInfo.length > 0) {
        return paramInfo;
      } else if (paramInfo && typeof paramInfo === 'object') {
        if (paramInfo.paramName) return [paramInfo];
        if (Array.isArray(paramInfo.param)) return paramInfo.param;
        if (paramInfo.param && typeof paramInfo.param === 'object') return [paramInfo.param];
      }
    } catch (err) {
      console.warn('Metadata param parsing note:', err);
    }

    return [{ paramName: 'Consumer Number', minLength: 5, maxLength: 20 }];
  };

  const paramInfoList = getParamInfoList(selectedBillerObj);

  const handleCategorySelect = (catId) => {
    setSelectedCategory(catId);
    setSelectedBillerId('');
    setDynamicParamValues({});
    setFetchedBillData(null);
    setCustomPayableAmount('');
    setErrorMsg('');
    setSuccessMsg('');
    setBillerSearch('');
  };

  // 1. POST /fetch-bill Action
  const handleFetchBillSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    if (!selectedBillerId) {
      setErrorMsg('Please select a valid Biller from the list.');
      return;
    }

    if (!customerMobile || customerMobile.trim().length !== 10) {
      setErrorMsg('Please enter a valid 10-digit customer mobile number.');
      return;
    }

    // Build customerParams array from dynamic metadata fields
    const customerParamsPayload = paramInfoList.map((param) => ({
      name: param.paramName,
      value: (dynamicParamValues[param.paramName] || '').trim()
    }));

    for (const param of paramInfoList) {
      const val = (dynamicParamValues[param.paramName] || '').trim();
      if (param.isOptional !== 'true' && !val) {
        setErrorMsg(`Please enter ${param.paramName}.`);
        return;
      }
    }

    try {
      setFetchingBill(true);
      const res = await fetchUsePayBillDetails({
        billerId: selectedBillerId,
        mobile: customerMobile.trim(),
        customerParams: customerParamsPayload
      });

      if (res.success && res.billerResponse) {
        setFetchedBillData(res);
        setCustomPayableAmount(res.billerResponse.amount || '');
        setSuccessMsg(`Bill fetched successfully for ${res.billerResponse.customerName}! You can adjust the payment amount below if needed.`);
      }
    } catch (err) {
      setErrorMsg(err.message || 'Failed to fetch bill from BBPS gateway. Please verify input parameters.');
    } finally {
      setFetchingBill(false);
    }
  };

  // 2. POST /pay-bill Action
  const handlePayBillSubmit = async () => {
    setErrorMsg('');
    setSuccessMsg('');

    if (!fetchedBillData || !fetchedBillData.billerResponse) {
      setErrorMsg('No bill details found. Please fetch bill first.');
      return;
    }

    const payableAmount = parseFloat(customPayableAmount);

    if (isNaN(payableAmount) || payableAmount <= 0) {
      setErrorMsg('Please enter a valid payment amount greater than ₹0.');
      return;
    }

    if (walletBalance < payableAmount) {
      setErrorMsg(`Insufficient Wallet Balance. Required: ₹${payableAmount.toFixed(2)}, Current Balance: ₹${walletBalance.toFixed(2)}. Please top up your wallet via QR payment first.`);
      return;
    }

    const customerParamsPayload = paramInfoList.map((param) => ({
      name: param.paramName,
      value: (dynamicParamValues[param.paramName] || '').trim()
    }));

    // Pass exact unmutated billerResponse and additionalInfo returned by /fetch-bill directly
    const billerResponsePayload = fetchedBillData.billerResponse;
    const additionalInfoPayload = fetchedBillData.additionalInfo || {};

    if (payingBill || payLockRef.current) return;
    payLockRef.current = true;

    try {
      setPayingBill(true);
      const res = await payUsePayBill({
        userId: currentUser.id,
        userProfile: profile,
        billerId: selectedBillerId,
        billerName: selectedBiller?.biller_name || selectedBillerId,
        category: activeCategory,
        consumerNumber: dynamicParamValues[paramInfoList[0]?.paramName] || customerMobile.trim(),
        amount: payableAmount,
        mobile: customerMobile.trim(),
        customerParams: customerParamsPayload,
        fetchRequestId: fetchedBillData?.fetchRequestId,
        billerResponseInfo: billerResponsePayload,
        additionalInfo: additionalInfoPayload
      });

      if (res.success) {
        setReceiptData(res.receipt);
        if (res.status === 'PENDING') {
          setSuccessMsg(`Bill Payment of ₹${payableAmount.toFixed(2)} initiated & PENDING at biller! Order ID: ${res.receipt.transaction_id}`);
        } else {
          setSuccessMsg(`Bill Payment of ₹${payableAmount.toFixed(2)} Successful! Txn ID: ${res.receipt.transaction_id}`);
        }

        setFetchedBillData(null);
        setCustomPayableAmount('');
        setDynamicParamValues({});
        setSelectedBillerId('');
        loadUserData(); // Refresh wallet balance
      }
    } catch (err) {
      setErrorMsg(err.message || 'Bill payment execution failed.');
      loadUserData();
    } finally {
      payLockRef.current = false;
      setPayingBill(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {/* Page Header with Bharat Connect Logo (100% Identical Header Styling) */}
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
            Utility & Bill Payments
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
            Pay electricity, mobile, DTH, credit card & FASTag bills instantly via Bharat Connect
          </p>
        </div>

        {/* Official Bharat Connect (BBPS) Logo (Transparent Dark Theme Render) */}
        <div style={{ display: 'flex', alignItems: 'center' }}>
          <img 
            src="/bharat_connect_logo.svg" 
            alt="Bharat Connect Logo" 
            style={{ 
              height: '44px', 
              objectFit: 'contain'
            }} 
          />
        </div>
      </div>

      {/* Split Layout: Left Side Stats + Right Side Bill Payment Form */}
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
              Available balance credited automatically upon admin approval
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
                <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>ASSIGNED QR CHARGE</span>
                <strong style={{ color: 'var(--accent-purple)', fontFamily: 'var(--font-mono)' }}>
                  {chargePercent}%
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

        {/* Right Side: Navigation Tabs + Live B2B API Bill Payment Form (minWidth: 0 prevents flex child width blowout) */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem', minWidth: 0 }}>
          {/* Navigation Tabs Bar */}
          <UserNavTabs activeTab={activeTab} onNavigateTab={onNavigateTab} historyTarget="history-qr" />

          {/* Toast Alerts */}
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

          {/* Dynamic Category Slider Bar or Disabled Guard */}
          {!isLiveBillEnabled ? (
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
                Bill Payment Service is Currently OFF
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
          <>
          {/* Dynamic Category Slider Bar with Flanking Left (<) and Right (>) Navigation Arrows */}
          <div className="glass-card" style={{ padding: '1.25rem', width: '100%', maxWidth: '100%', minWidth: 0, overflow: 'hidden', boxSizing: 'border-box' }}>
            <h3 style={{ fontSize: '0.9rem', fontWeight: 800, color: 'var(--text-muted)', margin: 0, marginBottom: '0.85rem' }}>
              1. SELECT UTILITY CATEGORY
            </h3>

            {/* Slider Container with Left Arrow on Left, Track in Middle, Right Arrow on Right */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', width: '100%', minWidth: 0, overflow: 'hidden' }}>
              {/* Left Arrow Button (<) */}
              <button
                type="button"
                onClick={() => scrollCategories('left')}
                title="Scroll Left"
                style={{
                  width: '34px',
                  height: '34px',
                  borderRadius: '10px',
                  background: 'rgba(15, 23, 42, 0.9)',
                  border: '1.5px solid rgba(6, 182, 212, 0.4)',
                  color: 'var(--accent-cyan)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  flexShrink: 0,
                  boxShadow: '0 4px 12px rgba(0,0,0,0.4)',
                  transition: 'all 0.2s ease'
                }}
              >
                <ChevronLeft size={20} />
              </button>

              {/* 100% Full Width Scrollable Categories Track (10 Items 100% Fully Visible, 0% Cut-Off) */}
              <div
                ref={categoryScrollRef}
                style={{
                  display: 'flex',
                  gap: '0.5rem',
                  overflowX: 'auto',
                  scrollBehavior: 'smooth',
                  padding: '4px 0',
                  flex: '1 1 0%',
                  minWidth: 0,
                  width: '100%',
                  scrollbarWidth: 'none',
                  msOverflowStyle: 'none'
                }}
                className="no-scrollbar"
              >
                {categories.map((cat) => {
                  const IconComp = cat.icon;
                  const isSelected = selectedCategory === cat.id;

                  return (
                    <button
                      key={cat.id}
                      onClick={() => handleCategorySelect(cat.id)}
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '0.35rem',
                        padding: '0.65rem 0.25rem',
                        width: 'calc((100% - 4.5rem) / 10)',
                        minWidth: 'calc((100% - 4.5rem) / 10)',
                        flexShrink: 0,
                        borderRadius: '12px',
                        border: isSelected ? `2px solid ${cat.color}` : '1px solid var(--border-color)',
                        background: isSelected ? cat.bg : 'rgba(0,0,0,0.25)',
                        cursor: 'pointer',
                        transition: 'all 0.2s ease',
                        boxShadow: isSelected ? `0 4px 15px ${cat.bg}` : 'none'
                      }}
                    >
                      <div 
                        style={{ 
                          width: '32px', 
                          height: '32px', 
                          borderRadius: '8px', 
                          background: isSelected ? cat.color : 'rgba(255,255,255,0.06)',
                          color: isSelected ? '#fff' : cat.color,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center'
                        }}
                      >
                        <IconComp size={17} />
                      </div>
                      <span style={{ fontSize: '0.725rem', fontWeight: isSelected ? 800 : 600, color: isSelected ? '#fff' : 'var(--text-muted)', textAlign: 'center', whiteSpace: 'nowrap', width: '100%', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {cat.title}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Right Arrow Button (>) */}
              <button
                type="button"
                onClick={() => scrollCategories('right')}
                title="Scroll Right"
                style={{
                  width: '34px',
                  height: '34px',
                  borderRadius: '10px',
                  background: 'rgba(15, 23, 42, 0.9)',
                  border: '1.5px solid rgba(6, 182, 212, 0.4)',
                  color: 'var(--accent-cyan)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  flexShrink: 0,
                  boxShadow: '0 4px 12px rgba(0,0,0,0.4)',
                  transition: 'all 0.2s ease'
                }}
              >
                <ChevronRight size={20} />
              </button>
            </div>
          </div>

          {/* Bill Fetch & Payment 2-Column Grid Layout (Equal Height Stretch) */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(380px, 1fr))', gap: '1.5rem', alignItems: 'stretch' }}>
            {/* Left Column: Bill Fetch Form */}
            <div className="glass-card" style={{ padding: '1.75rem', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
              <h3 style={{ fontSize: '1.15rem', fontWeight: 800, marginBottom: '1.25rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <FileText size={20} style={{ color: 'var(--accent-cyan)' }} />
                Fetch Bill Details
              </h3>

              <form onSubmit={handleFetchBillSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
                {/* Select Biller (Custom Searchable Downward-Opening Dropdown) */}
                <div ref={dropdownRef} className="form-group" style={{ marginBottom: 0, position: 'relative' }}>
                  <label className="form-label">Target Biller ID & Board Name *</label>

                  {/* Dropdown Trigger Header Box */}
                  <div
                    onClick={() => !loadingBillers && setIsDropdownOpen(!isDropdownOpen)}
                    style={{
                      height: '46px',
                      padding: '0 14px',
                      borderRadius: '10px',
                      background: 'rgba(15, 23, 42, 0.85)',
                      border: isDropdownOpen ? '1.5px solid var(--accent-cyan)' : '1px solid var(--border-color)',
                      boxShadow: isDropdownOpen ? '0 0 14px rgba(6, 182, 212, 0.3)' : 'none',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      cursor: loadingBillers ? 'not-allowed' : 'pointer',
                      transition: 'all 0.2s ease',
                      userSelect: 'none'
                    }}
                  >
                    {selectedBillerObj ? (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', overflow: 'hidden' }}>
                        <div style={{ 
                          width: '28px', 
                          height: '28px', 
                          borderRadius: '8px', 
                          background: 'rgba(6, 182, 212, 0.18)', 
                          color: 'var(--accent-cyan)', 
                          display: 'flex', 
                          alignItems: 'center', 
                          justifyContent: 'center', 
                          border: '1px solid rgba(6, 182, 212, 0.35)',
                          flexShrink: 0
                        }}>
                          <Building2 size={15} />
                        </div>
                        <span style={{ fontSize: '0.875rem', color: '#fff', fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {selectedBillerObj.biller_name}
                        </span>
                      </div>
                    ) : (
                      <span style={{ color: 'var(--text-muted)', fontSize: '0.875rem' }}>
                        {loadingBillers ? 'Loading Billers Directory...' : `-- Select Target Biller (${filteredBillers.length} loaded) --`}
                      </span>
                    )}
                    <ChevronDown size={18} style={{ color: 'var(--accent-cyan)', transform: isDropdownOpen ? 'rotate(180deg)' : 'rotate(0deg)', transition: 'transform 0.2s' }} />
                  </div>

                  {/* Custom Searchable Dropdown Menu (Opens DOWNWARDS Below Input Box) */}
                  {isDropdownOpen && (
                    <div
                      style={{
                        position: 'absolute',
                        top: '100%',
                        left: 0,
                        right: 0,
                        marginTop: '6px',
                        background: 'rgba(15, 23, 42, 0.98)',
                        backdropFilter: 'blur(16px)',
                        border: '1.5px solid rgba(6, 182, 212, 0.45)',
                        borderRadius: '12px',
                        boxShadow: '0 15px 35px rgba(0,0,0,0.7)',
                        zIndex: 99999,
                        maxHeight: '300px',
                        display: 'flex',
                        flexDirection: 'column',
                        overflow: 'hidden'
                      }}
                    >
                      {/* Integrated Search Bar */}
                      <div style={{ padding: '8px 10px', borderBottom: '1px solid var(--border-color)', background: 'rgba(30, 41, 59, 0.9)' }}>
                        <div style={{ position: 'relative' }}>
                          <Search size={14} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--accent-cyan)' }} />
                          <input
                            type="text"
                            className="form-input"
                            placeholder="Type to search biller board name..."
                            value={billerSearch}
                            onChange={(e) => setBillerSearch(e.target.value)}
                            autoFocus
                            style={{ paddingLeft: '32px', height: '34px', fontSize: '0.8rem', background: 'rgba(15, 23, 42, 0.9)', border: '1px solid rgba(6, 182, 212, 0.3)' }}
                          />
                        </div>
                      </div>

                      {/* Items List */}
                      <div style={{ overflowY: 'auto', flex: 1, padding: '4px' }}>
                        {filteredBillers.length === 0 ? (
                          <div style={{ padding: '14px', fontSize: '0.825rem', color: 'var(--text-muted)', textAlign: 'center' }}>
                            No matching billers found
                          </div>
                        ) : (
                          filteredBillers.map((b) => (
                            <div
                              key={b.biller_id}
                              onClick={() => {
                                setSelectedBillerId(b.biller_id);
                                setFetchedBillData(null);
                                setIsDropdownOpen(false);
                              }}
                              style={{
                                padding: '9px 12px',
                                borderRadius: '8px',
                                cursor: 'pointer',
                                display: 'flex',
                                alignItems: 'center',
                                gap: '10px',
                                background: selectedBillerId === b.biller_id ? 'rgba(6, 182, 212, 0.25)' : 'transparent',
                                borderLeft: selectedBillerId === b.biller_id ? '3px solid var(--accent-cyan)' : '3px solid transparent',
                                transition: 'all 0.15s ease'
                              }}
                              onMouseEnter={(e) => {
                                if (selectedBillerId !== b.biller_id) {
                                  e.currentTarget.style.background = 'rgba(255, 255, 255, 0.08)';
                                }
                              }}
                              onMouseLeave={(e) => {
                                if (selectedBillerId !== b.biller_id) {
                                  e.currentTarget.style.background = 'transparent';
                                }
                              }}
                            >
                              <div style={{ 
                                width: '26px', 
                                height: '26px', 
                                borderRadius: '6px', 
                                background: selectedBillerId === b.biller_id ? 'rgba(6, 182, 212, 0.3)' : 'rgba(255, 255, 255, 0.06)', 
                                color: selectedBillerId === b.biller_id ? 'var(--accent-cyan)' : 'var(--text-muted)', 
                                display: 'flex', 
                                alignItems: 'center', 
                                justifyContent: 'center', 
                                border: selectedBillerId === b.biller_id ? '1px solid rgba(6, 182, 212, 0.4)' : '1px solid rgba(255, 255, 255, 0.1)',
                                flexShrink: 0
                              }}>
                                <Building2 size={13} />
                              </div>
                              <span style={{ fontSize: '0.825rem', color: selectedBillerId === b.biller_id ? '#fff' : 'var(--text-main)', fontWeight: selectedBillerId === b.biller_id ? 700 : 400 }}>
                                {b.biller_name}
                              </span>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* Customer Params (Rendered Dynamically from Biller Metadata) */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem' }}>
                  {paramInfoList.map((param, idx) => (
                    <div key={param.paramName || idx} className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label">
                        {param.paramName} {param.isOptional === 'true' ? '(Optional)' : '*'}
                      </label>
                      <input
                        type="text"
                        className="form-input no-icon"
                        placeholder={`Enter ${param.paramName}`}
                        value={dynamicParamValues[param.paramName] || ''}
                        onChange={(e) => {
                          const val = e.target.value;
                          setDynamicParamValues({
                            ...dynamicParamValues,
                            [param.paramName]: val
                          });
                          if (param.paramName.toLowerCase().includes('mobile') || param.paramName.toLowerCase().includes('phone')) {
                            setCustomerMobile(val.replace(/\D/g, ''));
                          }
                          setFetchedBillData(null);
                        }}
                        required={param.isOptional !== 'true'}
                        maxLength={param.maxLength || 30}
                        style={{ fontFamily: 'var(--font-mono)', height: '44px', fontSize: '0.875rem' }}
                      />
                    </div>
                  ))}

                  {/* Render static Customer Mobile field ONLY IF biller metadata paramInfoList does NOT contain a mobile number field */}
                  {!paramInfoList.some(p => p.paramName.toLowerCase().includes('mobile') || p.paramName.toLowerCase().includes('phone')) && (
                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label">Customer Mobile Number *</label>
                      <input
                        type="text"
                        maxLength={10}
                        className="form-input no-icon"
                        placeholder="10-Digit Mobile e.g. 9898971274"
                        value={customerMobile}
                        onChange={(e) => setCustomerMobile(e.target.value.replace(/\D/g, ''))}
                        required
                        style={{ fontFamily: 'var(--font-mono)', height: '44px', fontSize: '0.875rem' }}
                      />
                    </div>
                  )}
                </div>

                {/* Action Button */}
                <button
                  type="submit"
                  className="btn-primary"
                  disabled={fetchingBill || !selectedBillerId}
                  style={{ padding: '0.85rem', marginTop: '0.5rem' }}
                >
                  <RefreshCw size={16} className={fetchingBill ? 'spin' : ''} />
                  {fetchingBill ? 'Fetching Bill details via API...' : 'Fetch Bill Amount'}
                </button>
              </form>
            </div>

            {/* Right Column: Fetched Bill Details (Equal Height Stretch & Larger Readable Fonts) */}
            {fetchedBillData && fetchedBillData.billerResponse ? (
              <div 
                className="glass-card"
                style={{ 
                  padding: '1.5rem 1.75rem', 
                  borderRadius: '16px', 
                  background: 'linear-gradient(135deg, rgba(30, 41, 59, 0.95) 0%, rgba(15, 23, 42, 0.98) 100%)',
                  border: '1.5px solid rgba(6, 182, 212, 0.35)',
                  boxShadow: '0 8px 25px rgba(0,0,0,0.4)',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  height: '100%',
                  gap: '1rem'
                }}
              >
                {/* Header */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid rgba(255,255,255,0.1)', paddingBottom: '0.65rem' }}>
                  <h3 style={{ fontSize: '1.1rem', fontWeight: 800, color: '#fff', margin: 0 }}>
                    Fetched Bill Details
                  </h3>
                  <span className="role-tag user" style={{ background: 'rgba(16, 185, 129, 0.2)', color: 'var(--accent-emerald)', borderColor: 'rgba(16, 185, 129, 0.4)', padding: '4px 12px', fontSize: '0.75rem', fontWeight: 700 }}>
                    Active Bill
                  </span>
                </div>

                {/* 3-Column Grid with Larger Readable Fonts */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.85rem 1rem', background: 'rgba(15, 23, 42, 0.6)', padding: '1rem 1.15rem', borderRadius: '12px', border: '1px solid rgba(255,255,255,0.06)' }}>
                  {/* Col 1: BILLER NAME */}
                  <div>
                    <span style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', display: 'block', marginBottom: '4px' }}>
                      BILLER NAME
                    </span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', overflow: 'hidden' }}>
                      <div style={{ width: '22px', height: '22px', borderRadius: '50%', background: 'rgba(6, 182, 212, 0.15)', color: 'var(--accent-cyan)', display: 'flex', alignItems: 'center', justifyContent: 'center', border: '1px solid rgba(6, 182, 212, 0.3)', flexShrink: 0 }}>
                        <Building2 size={12} />
                      </div>
                      <strong style={{ fontSize: '0.9rem', color: '#fff', fontWeight: 800, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {selectedBillerObj?.biller_name || 'Biller'}
                      </strong>
                    </div>
                  </div>

                  {/* Col 2: CUSTOMER NAME */}
                  <div>
                    <span style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', display: 'block', marginBottom: '4px' }}>
                      CUSTOMER NAME
                    </span>
                    <strong style={{ fontSize: '0.9rem', color: '#fff', fontWeight: 800, textTransform: 'uppercase', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', display: 'block' }}>
                      {fetchedBillData.billerResponse.customerName || 'N/A'}
                    </strong>
                  </div>

                  {/* Col 3: OUTSTANDING AMOUNT */}
                  <div>
                    <span style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', display: 'block', marginBottom: '4px' }}>
                      OUTSTANDING AMOUNT
                    </span>
                    <strong style={{ fontSize: '1.1rem', color: 'var(--accent-emerald)', fontWeight: 900, fontFamily: 'var(--font-mono)' }}>
                      ₹{parseFloat(fetchedBillData.billerResponse.amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </strong>
                  </div>

                  {/* Col 4 (Row 2 Col 1): MINIMUM DUE AMOUNT */}
                  <div>
                    <span style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', display: 'block', marginBottom: '4px' }}>
                      MINIMUM DUE AMOUNT
                    </span>
                    <strong style={{ fontSize: '1.1rem', color: 'var(--accent-amber)', fontWeight: 900, fontFamily: 'var(--font-mono)' }}>
                      ₹{(() => {
                        const addInfo = fetchedBillData.additionalInfo || [];
                        const minObj = Array.isArray(addInfo) ? addInfo.find(
                          (item) => item.infoName?.toLowerCase().includes('minimum') || item.infoName?.toLowerCase().includes('min')
                        ) : null;
                        if (minObj && minObj.infoValue) {
                          return parseFloat(minObj.infoValue).toLocaleString('en-IN', { minimumFractionDigits: 2 });
                        }
                        return '0.00';
                      })()}
                    </strong>
                  </div>

                  {/* Col 5 (Row 2 Col 2): BILL DATE */}
                  <div>
                    <span style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', display: 'block', marginBottom: '4px' }}>
                      BILL DATE
                    </span>
                    <strong style={{ fontSize: '0.875rem', color: 'var(--text-main)', fontFamily: 'var(--font-mono)', fontWeight: 800 }}>
                      {fetchedBillData.billerResponse.billDate || 'N/A'}
                    </strong>
                  </div>

                  {/* Col 6 (Row 2 Col 3): PAYMENT DUE DATE */}
                  <div>
                    <span style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', display: 'block', marginBottom: '4px' }}>
                      PAYMENT DUE DATE
                    </span>
                    <strong style={{ fontSize: '0.875rem', color: '#60a5fa', fontFamily: 'var(--font-mono)', fontWeight: 800 }}>
                      {fetchedBillData.billerResponse.dueDate || 'N/A'}
                    </strong>
                  </div>
                </div>

                {/* Amount Input & Proceed to Pay Inline Row */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                  <label style={{ fontSize: '0.75rem', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                    ENTER AMOUNT TO PAY (₹)
                  </label>

                  <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center' }}>
                    {/* Compact Amount Input Box */}
                    <div style={{ flex: 1, position: 'relative' }}>
                      <input
                        type="number"
                        step="0.01"
                        min="1"
                        className="form-input"
                        value={customPayableAmount}
                        onChange={(e) => setCustomPayableAmount(e.target.value)}
                        onWheel={(e) => e.target.blur()}
                        placeholder="Enter amount to pay e.g. 5000"
                        style={{
                          fontSize: '1.1rem',
                          fontWeight: 900,
                          color: '#fff',
                          fontFamily: 'var(--font-mono)',
                          height: '44px',
                          background: 'rgba(15, 23, 42, 0.8)',
                          border: '1px solid rgba(255, 255, 255, 0.15)',
                          borderRadius: '8px'
                        }}
                      />
                    </div>

                    {/* Proceed to Pay Button Right Next to Input Field */}
                    <button
                      type="button"
                      disabled={payingBill || !customPayableAmount || parseFloat(customPayableAmount) <= 0 || walletBalance < parseFloat(customPayableAmount || 0) || (parseFloat(customPayableAmount || 0) >= 50000 && !customerPan)}
                      onClick={handlePayBillSubmit}
                      style={{ 
                        padding: '0 1.25rem', 
                        height: '44px',
                        borderRadius: '8px',
                        background: 'linear-gradient(135deg, #8b5cf6 0%, #6366f1 100%)', 
                        color: '#fff',
                        fontWeight: 800,
                        fontSize: '0.9rem',
                        border: 'none',
                        cursor: payingBill ? 'wait' : 'pointer',
                        boxShadow: '0 4px 15px rgba(139, 92, 246, 0.4)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '6px',
                        whiteSpace: 'nowrap',
                        transition: 'all 0.2s ease'
                      }}
                    >
                      <ShieldCheck size={18} />
                      {payingBill ? 'Processing...' : `Proceed to Pay ₹${customPayableAmount ? Number(customPayableAmount).toLocaleString('en-IN', { minimumFractionDigits: 2 }) : '0.00'} →`}
                    </button>
                  </div>

                  <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                    You can pay the full outstanding amount or enter a custom amount (e.g. minimum due).
                  </span>
                </div>

                {/* PAN Card Section (Mandatory if amount >= 50,000 INR) */}
                {parseFloat(customPayableAmount || 0) >= 50000 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', background: 'rgba(239, 68, 68, 0.08)', padding: '0.75rem 1rem', borderRadius: '10px', border: '1px solid rgba(239, 68, 68, 0.3)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <label style={{ fontSize: '0.75rem', fontWeight: 800, color: '#f87171', textTransform: 'uppercase' }}>
                        PAN CARD NUMBER (REQUIRED FOR ₹50,000+)
                      </label>
                      <span style={{ fontSize: '0.68rem', color: '#f87171', background: 'rgba(239, 68, 68, 0.2)', padding: '2px 6px', borderRadius: '4px', fontWeight: 800 }}>
                        RBI GUIDELINES
                      </span>
                    </div>

                    <input
                      type="text"
                      maxLength={10}
                      className="form-input"
                      placeholder="Enter 10-digit PAN Card Number"
                      value={customerPan}
                      onChange={(e) => setCustomerPan(e.target.value.toUpperCase().trim())}
                      style={{
                        fontSize: '0.9rem',
                        fontWeight: 800,
                        color: '#fff',
                        fontFamily: 'var(--font-mono)',
                        height: '40px',
                        background: 'rgba(15, 23, 42, 0.9)',
                        border: '1px solid rgba(239, 68, 68, 0.4)',
                        borderRadius: '6px'
                      }}
                    />
                    <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                      PAN card is mandatory for payments of ₹50,000 or above.
                    </span>
                  </div>
                )}
              </div>
            ) : (
              /* Standby Placeholder Panel on Start */
              <div 
                className="glass-card"
                style={{ 
                  padding: '2.5rem 1.75rem', 
                  borderRadius: '16px', 
                  background: 'rgba(15, 23, 42, 0.65)',
                  border: '1.5px dashed rgba(255,255,255,0.15)',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  textAlign: 'center',
                  gap: '1.2rem',
                  height: '100%',
                  minHeight: '340px'
                }}
              >
                <div style={{ width: '60px', height: '60px', borderRadius: '50%', background: 'rgba(6, 182, 212, 0.12)', color: 'var(--accent-cyan)', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 0 18px rgba(6, 182, 212, 0.2)' }}>
                  <Receipt size={30} />
                </div>
                <div>
                  <h4 style={{ fontSize: '1.1rem', fontWeight: 800, color: '#fff', marginBottom: '0.35rem' }}>Utility & Bill Payments</h4>
                  <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', maxWidth: '320px', margin: '0 auto', lineHeight: 1.5 }}>
                    Select a target Biller ID on the left, enter customer details and click <strong>Fetch Bill Amount</strong> to populate bill details and execute payment.
                  </p>
                </div>
              </div>
            )}
          </div>
          </>
          )}
        </div>
      </div>

      {/* OFFICIAL BBPS RECEIPT MODAL */}
      {receiptData && (
        <div className="modal-backdrop">
          <div className="glass-card modal-container" style={{ maxWidth: '540px', width: '90%', padding: '2rem' }}>
            {/* Header */}
            <div style={{ textAlign: 'center', borderBottom: '1px solid var(--border-color)', paddingBottom: '1.25rem', marginBottom: '1.25rem' }}>
              <div 
                style={{ 
                  width: '56px', 
                  height: '56px', 
                  borderRadius: '50%', 
                  background: 'rgba(16, 185, 129, 0.2)', 
                  color: 'var(--accent-emerald)', 
                  display: 'inline-flex', 
                  alignItems: 'center', 
                  justifyContent: 'center',
                  marginBottom: '0.75rem',
                  boxShadow: '0 0 20px rgba(16, 185, 129, 0.3)'
                }}
              >
                <ShieldCheck size={32} />
              </div>
              <h3 style={{ fontSize: '1.4rem', fontWeight: 900, color: '#fff' }}>Bill Paid Successfully!</h3>
              <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginTop: '4px' }}>
                Settled via UsePay B2B Gateway & 09Pay Wallet
              </p>
            </div>

            {/* Receipt Details */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem', background: 'rgba(0,0,0,0.3)', padding: '1.25rem', borderRadius: '12px', border: '1px solid var(--border-color)', marginBottom: '1.5rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem' }}>
                <span style={{ color: 'var(--text-muted)' }}>BBPS Transaction ID</span>
                <strong style={{ fontFamily: 'var(--font-mono)', color: 'var(--accent-cyan)' }}>{receiptData.transaction_id}</strong>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem' }}>
                <span style={{ color: 'var(--text-muted)' }}>Client Order Txn ID</span>
                <strong style={{ fontFamily: 'var(--font-mono)', color: 'var(--text-main)' }}>{receiptData.client_transaction_id}</strong>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem' }}>
                <span style={{ color: 'var(--text-muted)' }}>Gateway Txn Ref ID</span>
                <strong style={{ fontFamily: 'var(--font-mono)', color: 'var(--accent-purple)' }}>{receiptData.txn_ref_id}</strong>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem' }}>
                <span style={{ color: 'var(--text-muted)' }}>Approval Ref Number</span>
                <strong style={{ fontFamily: 'var(--font-mono)', color: 'var(--text-main)' }}>{receiptData.approval_ref}</strong>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem' }}>
                <span style={{ color: 'var(--text-muted)' }}>Biller ID</span>
                <strong style={{ color: 'var(--text-main)' }}>{receiptData.biller_id}</strong>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem' }}>
                <span style={{ color: 'var(--text-muted)' }}>Customer Name</span>
                <strong style={{ color: 'var(--text-main)' }}>{receiptData.customer_name}</strong>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem' }}>
                <span style={{ color: 'var(--text-muted)' }}>Payment Mode</span>
                <span className="role-tag user" style={{ padding: '2px 8px', fontSize: '0.7rem' }}>{receiptData.payment_mode}</span>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem' }}>
                <span style={{ color: 'var(--text-muted)' }}>Payment Timestamp</span>
                <span style={{ color: 'var(--text-muted)' }}>{receiptData.paid_at}</span>
              </div>

              <div style={{ borderTop: '1px dashed var(--border-color)', paddingTop: '0.75rem', marginTop: '0.25rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: '0.9rem', fontWeight: 800 }}>Total Paid Amount</span>
                <strong style={{ fontSize: '1.4rem', fontWeight: 900, color: 'var(--accent-emerald)', fontFamily: 'var(--font-mono)' }}>
                  ₹{Number(receiptData.paid_amount).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </strong>
              </div>
            </div>

            {/* Action Buttons */}
            <div style={{ display: 'flex', gap: '0.75rem' }}>
              <button 
                className="btn-primary" 
                onClick={() => window.print()} 
                style={{ flex: 1, padding: '0.75rem' }}
              >
                <Printer size={16} />
                Print Official Receipt
              </button>
              <button 
                className="btn-secondary" 
                onClick={() => setReceiptData(null)}
                style={{ padding: '0.75rem 1.5rem' }}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* BULK BILLER SYNC MODAL */}
      {showSyncModal && (
        <div className="modal-backdrop">
          <div className="glass-card modal-container" style={{ maxWidth: '520px', width: '90%', padding: '2rem' }}>
            <div style={{ textAlign: 'center', borderBottom: '1px solid var(--border-color)', paddingBottom: '1.25rem', marginBottom: '1.25rem' }}>
              <div 
                style={{ 
                  width: '56px', 
                  height: '56px', 
                  borderRadius: '50%', 
                  background: 'rgba(99, 102, 241, 0.2)', 
                  color: 'var(--primary)', 
                  display: 'inline-flex', 
                  alignItems: 'center', 
                  justifyContent: 'center',
                  marginBottom: '0.75rem',
                  boxShadow: '0 0 20px rgba(99, 102, 241, 0.3)'
                }}
              >
                <Database size={28} className={syncing ? 'spin' : ''} />
              </div>
              <h3 style={{ fontSize: '1.35rem', fontWeight: 900, color: '#fff' }}>
                {syncing ? 'Syncing 22,800+ BBPS Billers...' : 'Biller Database Sync Complete!'}
              </h3>
              <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginTop: '4px' }}>
                Fetching 500 billers per API call from UsePay /billers endpoint into Supabase
              </p>
            </div>

            {/* Progress Bar & Counter */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', background: 'rgba(0,0,0,0.3)', padding: '1.25rem', borderRadius: '14px', border: '1px solid var(--border-color)', marginBottom: '1.5rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem' }}>
                <span style={{ color: 'var(--text-muted)' }}>Progress Status</span>
                <strong style={{ color: 'var(--accent-cyan)' }}>
                  Page {syncProgress?.page || 1} of {syncProgress?.totalPages || 46}
                </strong>
              </div>

              {/* Progress Bar track */}
              <div style={{ width: '100%', height: '10px', background: 'rgba(255,255,255,0.08)', borderRadius: '5px', overflow: 'hidden' }}>
                <div 
                  style={{ 
                    height: '100%', 
                    width: `${syncProgress?.totalPages ? Math.min(100, Math.round((syncProgress.page / syncProgress.totalPages) * 100)) : 5}%`,
                    background: 'linear-gradient(90deg, var(--accent-emerald) 0%, var(--accent-cyan) 100%)',
                    transition: 'width 0.3s ease'
                  }} 
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem' }}>
                <span style={{ color: 'var(--text-muted)' }}>Billers Stored</span>
                <strong style={{ fontFamily: 'var(--font-mono)', color: 'var(--accent-emerald)', fontSize: '1rem' }}>
                  {(syncProgress?.totalSaved || 0).toLocaleString('en-IN')} / {(syncProgress?.totalRecordsFound || 22800).toLocaleString('en-IN')}
                </strong>
              </div>

              <div style={{ fontSize: '0.775rem', color: 'var(--text-dim)', textAlign: 'center', paddingTop: '0.25rem' }}>
                {syncProgress?.statusMsg || 'Initializing batch sync request...'}
              </div>
            </div>

            {/* Action Buttons */}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
              <button 
                className="btn-secondary" 
                disabled={syncing}
                onClick={() => setShowSyncModal(false)}
                style={{ padding: '0.75rem 1.75rem' }}
              >
                {syncing ? 'Syncing...' : 'Close'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default UserBillPayment;
