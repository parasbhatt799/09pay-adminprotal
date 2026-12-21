import React, { useState, useEffect, useRef } from 'react';
import {
  Send,
  Wallet,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Clock,
  XCircle,
  UserCheck,
  LayoutDashboard,
  QrCode,
  Building2,
  History,
  Sparkles,
  Copy,
  Check,
  Users,
  Trash2,
  Plus,
  Search,
  ChevronLeft,
  ChevronRight,
  BarChart3,
  CreditCard
} from 'lucide-react';
import {
  fetchUserProfile,
  fetchPayoutSettings,
  fetchPayoutChargeSlabs,
  calculatePayoutCharge,
  initiatePayoutAtomic,
  finalizePayoutAtomic,
  refundPayoutAtomic,
  deductPennyDropAtomic,
  fetchUserPayouts,
  createPayoutVerificationRecord,
  fetchUserBeneficiaries,
  savePayoutBeneficiary,
  deletePayoutBeneficiary,
  supabase
} from '../lib/supabase';
import {
  verifyPayoutAccount,
  initiateUsePayPayout,
  checkUsePayPayoutStatus
} from '../lib/usepay';
import { UserNavTabs } from './UserNavTabs';

export function UserPayout({
  currentUser,
  activeTab = 'payout',
  onNavigateTab,
  onLogout,
  embedded = false
}) {
  const [profile, setProfile] = useState(currentUser);
  const [payoutSettings, setPayoutSettings] = useState({ verify_account_charge: 3, is_payout_enabled: true });
  const [payoutSlabs, setPayoutSlabs] = useState([]);
  const [payoutHistory, setPayoutHistory] = useState([]);
  const [beneficiaries, setBeneficiaries] = useState([]);
  const [selectedBeneficiaryId, setSelectedBeneficiaryId] = useState(null);
  const [benSearch, setBenSearch] = useState('');
  const [benPage, setBenPage] = useState(1);
  const [loading, setLoading] = useState(true);

  // Form State
  const [accountNumber, setAccountNumber] = useState('');
  const [ifscCode, setIfscCode] = useState('');
  const [beneficiaryName, setBeneficiaryName] = useState('');
  const [bankName, setBankName] = useState('');
  const [mobileNumber, setMobileNumber] = useState(currentUser?.mobile_number || '');
  const [transferMode, setTransferMode] = useState('IMPS');
  const [amount, setAmount] = useState('');

  // Penny Drop State
  const [verifyingAccount, setVerifyingAccount] = useState(false);
  const [verifiedInfo, setVerifiedInfo] = useState(null);

  // Transfer / Status State
  const [submitting, setSubmitting] = useState(false);
  const [checkingOrderId, setCheckingOrderId] = useState(null);
  const [receipt, setReceipt] = useState(null);
  const [copiedUtr, setCopiedUtr] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const submitLockRef = useRef(false);
  const checkLockRef = useRef(new Set());
  const verifyLockRef = useRef(false);

  const loadPayoutData = async (silent = false) => {
    try {
      if (!silent) setLoading(true);
      const [prof, settings, slabs, history, savedBens] = await Promise.all([
        currentUser?.id ? fetchUserProfile(currentUser.id).catch(() => null) : Promise.resolve(null),
        fetchPayoutSettings(),
        fetchPayoutChargeSlabs(),
        currentUser?.id ? fetchUserPayouts(currentUser.id) : Promise.resolve([]),
        currentUser?.id ? fetchUserBeneficiaries(currentUser.id) : Promise.resolve([])
      ]);

      if (prof) setProfile(prof);
      if (settings) setPayoutSettings(settings);
      setPayoutSlabs(slabs || []);
      setPayoutHistory(history || []);
      setBeneficiaries(savedBens || []);
    } catch (err) {
      console.error('Error loading payout data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPayoutData();

    const handleRefresh = () => loadPayoutData(true);
    window.addEventListener('09pay-user-updated', handleRefresh);
    window.addEventListener('09pay-payouts-updated', handleRefresh);
    window.addEventListener('09pay-payout-settings-updated', handleRefresh);
    window.addEventListener('09pay-payout-slabs-updated', handleRefresh);
    window.addEventListener('09pay-beneficiaries-updated', handleRefresh);

    let channel = null;
    if (supabase && currentUser?.id) {
      channel = supabase
        .channel(`payout-realtime-${currentUser.id}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'payout_transactions' }, handleRefresh)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'payout_beneficiaries' }, handleRefresh)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'payout_settings' }, handleRefresh)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'payout_charge_slabs' }, handleRefresh)
        .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'profiles' }, (payload) => {
          if (payload.new && payload.new.id === currentUser.id) {
            setProfile(payload.new);
          }
        })
        .subscribe();
    }

    return () => {
      window.removeEventListener('09pay-user-updated', handleRefresh);
      window.removeEventListener('09pay-payouts-updated', handleRefresh);
      window.removeEventListener('09pay-payout-settings-updated', handleRefresh);
      window.removeEventListener('09pay-payout-slabs-updated', handleRefresh);
      window.removeEventListener('09pay-beneficiaries-updated', handleRefresh);
      if (channel && supabase) supabase.removeChannel(channel);
    };
  }, [currentUser?.id]);

  const walletBalance = Number(profile?.wallet_balance || 0);
  const verifyCharge = Number(payoutSettings?.verify_account_charge || 0);
  const isPayoutEnabled = payoutSettings?.is_payout_enabled !== false;

  const successPayoutTotal = payoutHistory
    .filter(p => p.status === 'success')
    .reduce((sum, p) => sum + Number(p.amount || 0), 0);
  const pendingPayoutCount = payoutHistory.filter(p => p.status === 'pending').length;

  const numericAmount = Number(amount || 0);
  const { charge: userSlabCharge, matchedSlab } = calculatePayoutCharge(numericAmount, payoutSlabs);
  const totalPayable = numericAmount > 0 ? Number((numericAmount + userSlabCharge).toFixed(2)) : 0;

  // Saved Beneficiaries Search (by Name or Account Number) & 9-per-page Pagination
  const BEN_PER_PAGE = 9;
  const benQuery = benSearch.trim().toLowerCase();
  const filteredBeneficiaries = beneficiaries.filter((b) => {
    if (!benQuery) return true;
    return (
      String(b.beneficiary_name || '').toLowerCase().includes(benQuery) ||
      String(b.account_number || '').toLowerCase().includes(benQuery)
    );
  });
  const totalBenPages = Math.max(1, Math.ceil(filteredBeneficiaries.length / BEN_PER_PAGE));
  const safeBenPage = Math.min(benPage, totalBenPages);
  const paginatedBeneficiaries = filteredBeneficiaries.slice(
    (safeBenPage - 1) * BEN_PER_PAGE,
    safeBenPage * BEN_PER_PAGE
  );

  const handleSelectBeneficiary = (ben) => {
    setErrorMsg('');
    setSuccessMsg('');
    setSelectedBeneficiaryId(ben.id || `${ben.account_number}_${ben.ifsc_code}`);
    setAccountNumber(ben.account_number || '');
    setIfscCode(ben.ifsc_code || '');
    setBeneficiaryName(ben.beneficiary_name || '');
    setBankName(ben.bank_name || '');
    setVerifiedInfo({
      name_at_bank: ben.beneficiary_name,
      bank_name: ben.bank_name,
      account_status: 'VERIFIED & SAVED',
      branch: ben.branch,
      city: ben.city
    });
  };

  const handleClearToManual = () => {
    setSelectedBeneficiaryId(null);
    setAccountNumber('');
    setIfscCode('');
    setBeneficiaryName('');
    setBankName('');
    setVerifiedInfo(null);
    setErrorMsg('');
    setSuccessMsg('');
  };

  const handleDeleteBeneficiary = async (ben, e) => {
    e.stopPropagation();
    if (!window.confirm(`Remove saved beneficiary "${ben.beneficiary_name}" (${ben.account_number})?`)) return;
    try {
      await deletePayoutBeneficiary(ben.id, currentUser?.id, ben.account_number, ben.ifsc_code);
      if (selectedBeneficiaryId === (ben.id || `${ben.account_number}_${ben.ifsc_code}`)) {
        handleClearToManual();
      }
      loadPayoutData(true);
    } catch (err) {
      setErrorMsg('Failed to remove saved beneficiary.');
    }
  };

  // 1. Penny Drop Verification (Pay ONLY on Success & Auto-Save Beneficiary)
  const handleVerifyAccount = async () => {
    setErrorMsg('');
    setSuccessMsg('');
    setVerifiedInfo(null);

    const cleanAcc = accountNumber.trim();
    const cleanIfsc = ifscCode.trim().toUpperCase();

    if (!/^\d{8,22}$/.test(cleanAcc)) {
      setErrorMsg('Please enter a valid bank account number (8 to 22 digits).');
      return;
    }

    if (!/^[A-Z0-9]{11}$/.test(cleanIfsc)) {
      setErrorMsg('Please enter a valid 11-character IFSC code (e.g. HDFC0001234).');
      return;
    }

    // Check if already verified & saved to avoid duplicate Penny Drop fee
    const existingSaved = beneficiaries.find(
      b => b.account_number === cleanAcc && String(b.ifsc_code || '').toUpperCase() === cleanIfsc
    );
    if (existingSaved) {
      handleSelectBeneficiary(existingSaved);
      setSuccessMsg(`Account already verified & saved as "${existingSaved.beneficiary_name}"! ₹0.00 verification fee charged.`);
      return;
    }

    if (verifyCharge > 0 && walletBalance < verifyCharge) {
      setErrorMsg(`Insufficient Wallet Balance for Account Verification. Required: ₹${verifyCharge.toFixed(2)}, Current: ₹${walletBalance.toFixed(2)}.`);
      return;
    }

    if (verifyingAccount || verifyLockRef.current) return;
    verifyLockRef.current = true;
    const clientRefId = `VFY_${Date.now()}_${Math.floor(100 + Math.random() * 900)}`;

    try {
      setVerifyingAccount(true);
      const res = await verifyPayoutAccount({
        accountNumber: cleanAcc,
        ifscCode: cleanIfsc,
        clientReferenceId: clientRefId
      });

      if (res.success) {
        // Deduct dynamic Penny Drop charge atomically ONLY on success
        if (verifyCharge > 0 && currentUser?.id) {
          const balRes = await deductPennyDropAtomic(currentUser.id, verifyCharge, clientRefId);
          if (balRes?.newWalletBalance !== null && balRes?.newWalletBalance !== undefined) {
            setProfile(prev => ({ ...prev, wallet_balance: balRes.newWalletBalance }));
          }
        }

        const vData = res.data || {};
        const resolvedName = vData.name_at_bank || beneficiaryName.trim() || 'Verified Account';
        const resolvedBank = vData.bank_name || bankName.trim() || '';

        setVerifiedInfo(vData);
        setBeneficiaryName(resolvedName);
        if (resolvedBank) setBankName(resolvedBank);

        await createPayoutVerificationRecord({
          user_id: currentUser?.id,
          user_name: profile?.full_name || currentUser?.full_name,
          account_number: cleanAcc,
          ifsc_code: cleanIfsc,
          name_at_bank: resolvedName,
          bank_name: resolvedBank,
          account_status: vData.account_status || 'ACTIVE',
          utr: vData.utr || '',
          reference_id: vData.reference_id || '',
          client_reference_id: clientRefId,
          user_charge_deducted: verifyCharge,
          api_charge_deducted: Number(vData.charge_deducted || 0),
          status: 'success'
        });

        // Auto-save verified beneficiary for future repeat payouts
        const savedBen = await savePayoutBeneficiary({
          userId: currentUser?.id,
          beneficiaryName: resolvedName,
          accountNumber: cleanAcc,
          ifscCode: cleanIfsc,
          bankName: resolvedBank,
          branch: vData.branch || '',
          city: vData.city || '',
          isVerified: true,
          verifyReferenceId: vData.reference_id || clientRefId,
          lastUtr: vData.utr || ''
        });
        setSelectedBeneficiaryId(savedBen?.id || `${cleanAcc}_${cleanIfsc}`);
        loadPayoutData(true);

        setSuccessMsg(
          `Verified & Saved Beneficiary: ${resolvedName}${verifyCharge > 0 ? ` (₹${verifyCharge.toFixed(2)} deducted)` : ''}`
        );
      } else {
        await createPayoutVerificationRecord({
          user_id: currentUser?.id,
          user_name: profile?.full_name || currentUser?.full_name,
          account_number: cleanAcc,
          ifsc_code: cleanIfsc,
          name_at_bank: '',
          bank_name: '',
          account_status: 'FAILED',
          utr: '',
          reference_id: res?.data?.reference_id || '',
          client_reference_id: clientRefId,
          user_charge_deducted: 0,
          api_charge_deducted: 0,
          status: 'failed'
        });
        setErrorMsg(`${res.message || 'Bank account verification failed.'} (₹0.00 charged)`);
      }
    } catch (err) {
      setErrorMsg(err.message || 'Failed to verify bank account.');
    } finally {
      verifyLockRef.current = false;
      setVerifyingAccount(false);
    }
  };

  // 2. Initiate Instant Bank Payout
  const handleSubmitPayout = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    setReceipt(null);

    if (!isPayoutEnabled) {
      setErrorMsg('Bank Payout service is currently disabled by Admin.');
      return;
    }

    const cleanAcc = accountNumber.trim();
    const cleanIfsc = ifscCode.trim().toUpperCase();
    const cleanName = beneficiaryName.trim();
    const cleanMobile = mobileNumber.trim() || profile?.mobile_number || '';

    if (!/^\d{8,22}$/.test(cleanAcc)) {
      setErrorMsg('Account number must be 8 to 22 numeric digits.');
      return;
    }
    if (!/^[A-Z0-9]{11}$/.test(cleanIfsc)) {
      setErrorMsg('IFSC code must be exactly 11 alphanumeric characters.');
      return;
    }
    if (!cleanName) {
      setErrorMsg('Please enter beneficiary account holder name (or use Verify Account).');
      return;
    }
    if (isNaN(numericAmount) || numericAmount < 100 || numericAmount > 200000) {
      setErrorMsg('Transfer amount must be between ₹100 and ₹2,00,000.');
      return;
    }
    if (walletBalance < totalPayable) {
      setErrorMsg(
        `Insufficient Wallet Balance. Required: ₹${totalPayable.toFixed(2)} (Amount ₹${numericAmount.toFixed(2)} + Slab Fee ₹${userSlabCharge.toFixed(2)}), Available: ₹${walletBalance.toFixed(2)}.`
      );
      return;
    }

    if (submitting || submitLockRef.current) return;
    submitLockRef.current = true;

    const clientOrderId = `ORD_PO_${Date.now()}_${Math.floor(100 + Math.random() * 900)}`;
    let initiatedOk = false;

    try {
      setSubmitting(true);

      // Step A: MANDATORY ATOMIC WALLET DEDUCTION + PENDING ROW INSERT BEFORE GATEWAY CALL
      const initRes = await initiatePayoutAtomic({
        userId: currentUser.id,
        userName: profile?.full_name || currentUser?.full_name || 'User',
        userMobile: profile?.mobile_number || currentUser?.mobile_number || cleanMobile,
        userRole: profile?.role || currentUser?.role || 'user',
        clientOrderId,
        beneficiaryName: cleanName,
        accountNumber: cleanAcc,
        ifscCode: cleanIfsc,
        bankName: bankName.trim() || '',
        transferMode,
        amount: numericAmount,
        userCharge: userSlabCharge
      });

      if (!initRes?.success) {
        throw new Error('Failed to deduct wallet balance.');
      }

      initiatedOk = true;
      setProfile(prev => ({ ...prev, wallet_balance: initRes.newWalletBalance }));

      // Step B: Call UsePay /payout/transfer
      const apiRes = await initiateUsePayPayout({
        amount: numericAmount,
        accountNumber: cleanAcc,
        ifscCode: cleanIfsc,
        beneficiaryName: cleanName,
        mobileNumber: cleanMobile,
        transferMode,
        clientOrderId,
        bankName: bankName.trim(),
        email: profile?.email || ''
      });

      const d = apiRes.data || {};

      if (apiRes.status === 'success') {
        const finRes = await finalizePayoutAtomic({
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

        setReceipt(finRes?.payout || initRes.payout);
        setSuccessMsg(`Payout of ₹${numericAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })} Successful! UTR: ${d.utr || 'Confirmed'}`);
        setAmount('');
        setSelectedBeneficiaryId(null);
        setAccountNumber('');
        setIfscCode('');
        setBeneficiaryName('');
        setBankName('');
        setVerifiedInfo(null);
      } else if (apiRes.status === 'pending') {
        const finRes = await finalizePayoutAtomic({
          clientOrderId,
          orderId: d.order_id || null,
          status: 'pending',
          utr: d.utr || null,
          gatewayResponse: apiRes.raw || d
        });

        setReceipt(finRes?.payout || initRes.payout);
        setSuccessMsg(`Payout is PENDING at banking gateway (Order: ${clientOrderId}). Use "Check Status" below to fetch live UTR.`);
        setAmount('');
      } else {
        // Step C: Failed -> Mandatory Single-Time Atomic Refund via RPC
        const refundRes = await refundPayoutAtomic({
          clientOrderId,
          failureReason: apiRes.message || 'Transfer failed at banking gateway',
          gatewayResponse: apiRes.raw || d
        });
        if (refundRes?.new_wallet_balance !== undefined && refundRes?.new_wallet_balance !== null) {
          setProfile(prev => ({ ...prev, wallet_balance: refundRes.new_wallet_balance }));
        }
        setErrorMsg(`${apiRes.message || 'Payout failed.'} ₹${totalPayable.toFixed(2)} has been refunded to your wallet.`);
      }

      loadPayoutData(true);
    } catch (err) {
      if (initiatedOk) {
        try {
          const refundRes = await refundPayoutAtomic({
            clientOrderId,
            failureReason: err?.message || 'Payout gateway execution error'
          });
          if (refundRes?.new_wallet_balance !== undefined && refundRes?.new_wallet_balance !== null) {
            setProfile(prev => ({ ...prev, wallet_balance: refundRes.new_wallet_balance }));
          }
          setErrorMsg(`${err.message || 'Payout execution failed.'} ₹${totalPayable.toFixed(2)} refunded to your wallet.`);
        } catch (refundErr) {
          setErrorMsg(err.message || 'Payout execution failed.');
        }
      } else {
        setErrorMsg(err.message || 'Payout execution failed.');
      }
      loadPayoutData(true);
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };

  // 3. Check Live Status for Pending Payout
  const handleCheckStatus = async (txn) => {
    const queryId = txn.order_id || txn.client_order_id;
    const lockKey = String(txn.client_order_id);
    if (!queryId || checkingOrderId === txn.client_order_id || checkLockRef.current.has(lockKey)) return;
    checkLockRef.current.add(lockKey);

    try {
      setCheckingOrderId(txn.client_order_id);
      setErrorMsg('');
      setSuccessMsg('');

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
        setSuccessMsg(`Payout confirmed SUCCESS! UTR: ${liveData.utr || 'Updated'}`);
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
          setSuccessMsg(refRes?.error || 'Payout already refunded.');
        }
      } else {
        setSuccessMsg(`Order ${txn.client_order_id} is still PENDING at banking gateway.`);
      }

      loadPayoutData(true);
    } catch (err) {
      setErrorMsg(err.message || 'Failed to check payout status.');
    } finally {
      checkLockRef.current.delete(lockKey);
      setCheckingOrderId(null);
    }
  };

  const handleCopyUtr = (text) => {
    navigator.clipboard.writeText(text);
    setCopiedUtr(true);
    setTimeout(() => setCopiedUtr(false), 2000);
  };

  const mainPayoutContent = (
    <>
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

      {/* Receipt Card */}
      {receipt && (
        <div className="glass-card" style={{ padding: '1.5rem', border: '1px solid rgba(16, 185, 129, 0.4)', background: 'linear-gradient(135deg, rgba(16, 185, 129, 0.1) 0%, rgba(15, 23, 42, 0.9) 100%)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
            <div>
              <span style={{ fontSize: '0.75rem', fontWeight: 800, color: 'var(--accent-emerald)', textTransform: 'uppercase' }}>
                {receipt.status === 'pending' ? '⏳ Payout Initiated (Pending)' : '✅ Instant Payout Receipt'}
              </span>
              <h3 style={{ margin: '0.25rem 0', fontSize: '1.25rem', color: '#fff' }}>
                ₹{Number(receipt.amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })} ➔ {receipt.beneficiary_name}
              </h3>
              <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                A/C: {receipt.account_number} • IFSC: {receipt.ifsc_code} • Mode: {receipt.transfer_mode}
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

      {/* Side-by-Side Grid: Send Money Form + Saved Verified Beneficiaries */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: '1.25rem', alignItems: 'start' }}>
      {/* Card 1: Send Money Form */}
      <div className="glass-card" style={{ padding: '1.75rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', marginBottom: '1.25rem', gap: '0.5rem' }}>
          <h3 style={{ fontSize: '1.15rem', fontWeight: 800, margin: 0, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Sparkles size={19} style={{ color: '#38bdf8' }} />
            {selectedBeneficiaryId ? 'Send to Selected Beneficiary' : 'Send Money to Bank Account'}
          </h3>
          {embedded && (
            <span style={{ fontSize: '0.78rem', color: isPayoutEnabled ? 'var(--accent-emerald)' : 'var(--accent-rose)', fontWeight: 700 }}>
              {isPayoutEnabled ? '● 24x7 IMPS / NEFT LIVE' : '○ DISABLED'} • Wallet: ₹{walletBalance.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </span>
          )}
        </div>

          <form onSubmit={handleSubmitPayout} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.85rem' }}>
              <div>
                <label className="form-label">Bank Account Number *</label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="8 to 22 digits"
                  value={accountNumber}
                  onChange={(e) => {
                    setAccountNumber(e.target.value.replace(/\D/g, ''));
                    setSelectedBeneficiaryId(null);
                    setVerifiedInfo(null);
                  }}
                  maxLength={22}
                  required
                  style={{ paddingLeft: '0.9rem' }}
                />
              </div>

              <div>
                <label className="form-label">IFSC Code *</label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="e.g. HDFC0001234"
                  value={ifscCode}
                  onChange={(e) => {
                    setIfscCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''));
                    setSelectedBeneficiaryId(null);
                    setVerifiedInfo(null);
                  }}
                  maxLength={11}
                  required
                  style={{ paddingLeft: '0.9rem', fontFamily: 'var(--font-mono)' }}
                />
              </div>
            </div>

            {/* Verify Account Button (Penny Drop) */}
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem', padding: '0.8rem 1rem', borderRadius: '12px', background: 'rgba(56, 189, 248, 0.08)', border: '1px solid rgba(56, 189, 248, 0.25)' }}>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                <strong style={{ color: '#38bdf8', display: 'block' }}>Verify & Auto-Save Beneficiary (Penny Drop)</strong>
                <span>Fee: ₹{verifyCharge.toFixed(2)} (Deducted only if verified; ₹0 if already saved)</span>
              </div>
              <button
                type="button"
                className="btn-secondary"
                disabled={verifyingAccount || !accountNumber || !ifscCode}
                onClick={handleVerifyAccount}
                style={{ width: 'auto', fontSize: '0.8rem', padding: '0.5rem 0.95rem', borderColor: '#38bdf8', color: '#38bdf8', fontWeight: 700 }}
              >
                <ShieldCheck size={15} />
                {verifyingAccount ? 'Verifying...' : `Verify & Save (₹${verifyCharge.toFixed(2)})`}
              </button>
            </div>

            {verifiedInfo && (
              <div style={{ padding: '0.8rem 1rem', borderRadius: '10px', background: 'rgba(16, 185, 129, 0.12)', border: '1px solid rgba(16, 185, 129, 0.35)', fontSize: '0.82rem', color: '#a7f3d0' }}>
                <div><strong>Name at Bank:</strong> {verifiedInfo.name_at_bank}</div>
                <div><strong>Bank:</strong> {verifiedInfo.bank_name} • <strong>Status:</strong> {verifiedInfo.account_status || 'ACTIVE'}</div>
                {(verifiedInfo.branch || verifiedInfo.city) && (
                  <div style={{ fontSize: '0.75rem', opacity: 0.85 }}>{verifiedInfo.branch}{verifiedInfo.city ? `, ${verifiedInfo.city}` : ''}</div>
                )}
              </div>
            )}

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.85rem' }}>
              <div>
                <label className="form-label">Beneficiary Name *</label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="Account holder name"
                  value={beneficiaryName}
                  onChange={(e) => setBeneficiaryName(e.target.value)}
                  required
                  style={{ paddingLeft: '0.9rem' }}
                />
              </div>

              <div>
                <label className="form-label">Bank Name (Optional)</label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="e.g. HDFC Bank"
                  value={bankName}
                  onChange={(e) => setBankName(e.target.value)}
                  style={{ paddingLeft: '0.9rem' }}
                />
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '0.85rem' }}>
              <div>
                <label className="form-label">Amount (₹100 – ₹2,00,000) *</label>
                <input
                  type="number"
                  step="0.01"
                  min="100"
                  max="200000"
                  className="form-input"
                  placeholder="e.g. 2500"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  required
                  style={{ paddingLeft: '0.9rem', fontFamily: 'var(--font-mono)', fontWeight: 700 }}
                />
              </div>

              <div>
                <label className="form-label">Transfer Mode</label>
                <select
                  className="form-input"
                  value={transferMode}
                  onChange={(e) => setTransferMode(e.target.value)}
                  style={{ paddingLeft: '0.85rem' }}
                >
                  <option value="IMPS">IMPS (24x7 Instant)</option>
                  <option value="NEFT">NEFT</option>
                </select>
              </div>

              <div>
                <label className="form-label">Mobile Number</label>
                <input
                  type="tel"
                  className="form-input"
                  placeholder="10-digit mobile"
                  value={mobileNumber}
                  onChange={(e) => setMobileNumber(e.target.value.replace(/\D/g, ''))}
                  maxLength={10}
                  style={{ paddingLeft: '0.9rem' }}
                />
              </div>
            </div>

            {/* Live Slab Fee Summary */}
            <div style={{ padding: '1rem', borderRadius: '12px', background: 'rgba(15, 23, 42, 0.75)', border: '1px solid var(--border-color)', display: 'flex', flexDirection: 'column', gap: '0.45rem', fontSize: '0.85rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--text-muted)' }}>Transfer Amount:</span>
                <strong style={{ fontFamily: 'var(--font-mono)' }}>₹{numericAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--text-muted)' }}>Payout Charge:</span>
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

            <button
              type="submit"
              className="btn-primary"
              disabled={submitting || !isPayoutEnabled}
              style={{ marginTop: '0.25rem' }}
            >
              <Send size={17} />
              {submitting ? 'Processing Instant Payout...' : `Transfer ₹${numericAmount > 0 ? numericAmount.toLocaleString('en-IN') : '0'} Now`}
            </button>
          </form>
        </div>

        {/* Card 2: Saved & Verified Beneficiaries (3 per row, 9 per page, search filter) */}
        <div className="glass-card" style={{ padding: '1.75rem' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', marginBottom: '1rem' }}>
            <div>
              <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#38bdf8' }}>
                <Users size={18} />
                Saved Verified Beneficiaries ({beneficiaries.length})
              </h3>
              <p style={{ margin: '0.25rem 0 0 0', fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                Click any saved beneficiary for instant repeat payout
              </p>
            </div>

            {selectedBeneficiaryId && (
              <button
                type="button"
                className="btn-secondary"
                onClick={handleClearToManual}
                style={{ width: 'auto', fontSize: '0.75rem', padding: '0.4rem 0.75rem' }}
              >
                <Plus size={14} />
                Manual Entry
              </button>
            )}
          </div>

          {/* Search Filter (Name / Account Number) */}
          {beneficiaries.length > 0 && (
            <div className="input-wrapper" style={{ marginBottom: '1rem' }}>
              <Search className="input-icon" size={16} />
              <input
                type="text"
                className="form-input"
                placeholder="Search by beneficiary name or account number..."
                value={benSearch}
                onChange={(e) => {
                  setBenSearch(e.target.value);
                  setBenPage(1);
                }}
                style={{ fontSize: '0.84rem', padding: '0.58rem 0.85rem 0.58rem 2.35rem' }}
              />
            </div>
          )}

          {beneficiaries.length === 0 ? (
            <div style={{ padding: '1.5rem', textAlign: 'center', borderRadius: '12px', background: 'rgba(15, 23, 42, 0.5)', border: '1px dashed var(--border-color)', color: 'var(--text-muted)', fontSize: '0.85rem' }}>
              No saved beneficiaries yet. Enter an Account Number & IFSC on the left and click <strong>Verify & Save</strong> to add one.
            </div>
          ) : filteredBeneficiaries.length === 0 ? (
            <div style={{ padding: '1.5rem', textAlign: 'center', borderRadius: '12px', background: 'rgba(15, 23, 42, 0.5)', border: '1px dashed var(--border-color)', color: 'var(--text-muted)', fontSize: '0.85rem' }}>
              No beneficiaries matching "{benSearch}".
            </div>
          ) : (
            <>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '0.7rem' }}>
                {paginatedBeneficiaries.map((ben) => {
                  const benKey = ben.id || `${ben.account_number}_${ben.ifsc_code}`;
                  const isSelected = selectedBeneficiaryId === benKey;
                  return (
                    <div
                      key={benKey}
                      onClick={() => handleSelectBeneficiary(ben)}
                      style={{
                        cursor: 'pointer',
                        padding: '0.75rem 0.8rem',
                        borderRadius: '12px',
                        background: isSelected
                          ? 'linear-gradient(135deg, rgba(56, 189, 248, 0.18) 0%, rgba(99, 102, 241, 0.15) 100%)'
                          : 'rgba(15, 23, 42, 0.65)',
                        border: isSelected ? '1px solid #38bdf8' : '1px solid var(--border-color)',
                        transition: 'all 0.2s ease',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '0.28rem',
                        minWidth: 0
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.35rem', minWidth: 0 }}>
                        <strong
                          title={ben.beneficiary_name}
                          style={{ fontSize: '0.82rem', color: '#fff', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                        >
                          {ben.beneficiary_name}
                        </strong>
                        <button
                          type="button"
                          onClick={(e) => handleDeleteBeneficiary(ben, e)}
                          title="Remove saved beneficiary"
                          style={{ background: 'none', border: 'none', color: 'var(--accent-rose)', cursor: 'pointer', padding: '1px', opacity: 0.75, flexShrink: 0 }}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>

                      <div style={{ fontFamily: 'var(--font-mono)', fontSize: '0.75rem', color: '#38bdf8', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {ben.account_number}
                      </div>

                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.25rem', fontSize: '0.68rem', color: 'var(--text-muted)' }}>
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {ben.ifsc_code}
                        </span>
                        <span style={{ color: 'var(--accent-emerald)', fontWeight: 700, flexShrink: 0 }}>✓ Verified</span>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* 9-card Pagination Controls */}
              {totalBenPages > 1 && (
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '1rem', paddingTop: '0.85rem', borderTop: '1px solid var(--border-color)', gap: '0.5rem' }}>
                  <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                    Showing {(safeBenPage - 1) * BEN_PER_PAGE + 1}–{Math.min(safeBenPage * BEN_PER_PAGE, filteredBeneficiaries.length)} of {filteredBeneficiaries.length}
                  </span>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                    <button
                      type="button"
                      className="btn-secondary"
                      disabled={safeBenPage <= 1}
                      onClick={() => setBenPage((p) => Math.max(1, p - 1))}
                      style={{ width: 'auto', padding: '0.35rem 0.65rem', fontSize: '0.75rem' }}
                    >
                      <ChevronLeft size={14} />
                      Prev
                    </button>
                    <span style={{ fontSize: '0.78rem', fontWeight: 700, padding: '0 0.35rem' }}>
                      {safeBenPage} / {totalBenPages}
                    </span>
                    <button
                      type="button"
                      className="btn-secondary"
                      disabled={safeBenPage >= totalBenPages}
                      onClick={() => setBenPage((p) => Math.min(totalBenPages, p + 1))}
                      style={{ width: 'auto', padding: '0.35rem 0.65rem', fontSize: '0.75rem' }}
                    >
                      Next
                      <ChevronRight size={14} />
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
      </div>
      </div>

      {/* Card 3: Payout History Table (Shown inline ONLY when embedded in MD/DS dashboard; Users see it in History tab) */}
      {embedded && (
      <div className="glass-card table-card">
        <div style={{ padding: '1.25rem 1.5rem', borderBottom: '1px solid var(--border-color)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <History size={18} style={{ color: '#38bdf8' }} />
            My Payout History ({payoutHistory.length})
          </h3>
        </div>

        <div className="table-responsive">
          {payoutHistory.length === 0 ? (
            <div style={{ padding: '2.5rem', textAlign: 'center', color: 'var(--text-muted)' }}>
              No bank payouts executed yet.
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
                {payoutHistory.map((txn) => (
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
      </div>
      )}
    </>
  );

  if (embedded) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
        {mainPayoutContent}
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {/* Page Header (Identical to Offline Bill Payment) */}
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
            24x7 Instant Bank Payout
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
            Verify beneficiary bank account & transfer funds instantly via IMPS / NEFT
          </p>
        </div>
      </div>

      {/* RapiPay Split Layout: Left Card (320px) + Right Nav & Content (1fr) */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '320px 1fr',
          gap: '1.75rem',
          alignItems: 'start'
        }}
      >
        {/* Left Side: 09Pay Wallet Balance Card & Quick Payout Stats */}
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
              Available balance for instant bank payouts & verification
            </div>
          </div>

          {/* Payout Stats Card */}
          <div className="glass-card" style={{ padding: '1.5rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', borderBottom: '1px solid var(--border-color)', paddingBottom: '0.75rem' }}>
              <h4 style={{ fontSize: '0.95rem', fontWeight: 800, margin: 0, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <BarChart3 size={18} style={{ color: 'var(--accent-cyan)' }} />
                Payout Stats
              </h4>
              <span className="role-tag user" style={{ fontSize: '0.65rem', padding: '2px 8px' }}>
                {isPayoutEnabled ? 'LIVE' : 'OFF'}
              </span>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.85rem' }}>
                <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>COMPLETED PAYOUTS</span>
                <strong style={{ color: 'var(--accent-emerald)', fontFamily: 'var(--font-mono)' }}>
                  ₹{successPayoutTotal.toLocaleString('en-IN')}
                </strong>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.85rem' }}>
                <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>PENDING TRANSFERS</span>
                <strong style={{ color: 'var(--accent-amber)', fontFamily: 'var(--font-mono)' }}>
                  {pendingPayoutCount}
                </strong>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.85rem' }}>
                <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>PENNY DROP FEE</span>
                <strong style={{ color: '#38bdf8', fontFamily: 'var(--font-mono)' }}>
                  ₹{verifyCharge.toFixed(2)}
                </strong>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.85rem' }}>
                <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>TRANSFER LIMIT</span>
                <strong style={{ color: 'var(--accent-purple)', fontSize: '0.75rem' }}>
                  ₹100 – ₹2,00,000
                </strong>
              </div>
            </div>
          </div>
        </div>

        {/* Right Side: Navigation Bar + Send Money + Saved Beneficiaries + History */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem', minWidth: 0 }}>
          {/* Navigation Tabs Bar */}
          <UserNavTabs activeTab={activeTab} onNavigateTab={onNavigateTab} historyTarget="history-qr" />

          {!isPayoutEnabled ? (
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
                Bank Payout Service is Currently OFF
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
            mainPayoutContent
          )}
        </div>
      </div>
    </div>
  );
}
