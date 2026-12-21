import React, { useState, useEffect } from 'react';
import { 
  Building2, 
  Plus, 
  Trash2, 
  Layers, 
  Save, 
  CheckCircle2, 
  AlertCircle, 
  RefreshCw, 
  Sparkles,
  DollarSign,
  ToggleLeft,
  ToggleRight,
  Send,
  ShieldCheck,
  Percent,
  CreditCard
} from 'lucide-react';
import { 
  fetchBankList, 
  addBank, 
  toggleBankStatus,
  deleteBank, 
  fetchChargeSlabs, 
  saveChargeSlabs,
  fetchRejectionReasons,
  addRejectionReason,
  toggleRejectionReasonStatus,
  deleteRejectionReason,
  fetchPayoutSettings,
  savePayoutSettings,
  fetchPayoutChargeSlabs,
  savePayoutChargeSlabs,
  fetchCCBillSettings,
  saveCCBillSettings,
  fetchCCBillChargeSlabs,
  saveCCBillChargeSlabs
} from '../lib/supabase';
import { getCache, setCache } from '../lib/queryCache';

export function AdminBankAndSlabManager() {
  const initialCache = getCache('admin_bank_slabs');
  const [banks, setBanks] = useState(() => initialCache?.banks || []);
  const [slabs, setSlabs] = useState(() => initialCache?.slabs || []);
  const [rejectionReasons, setRejectionReasons] = useState(() => initialCache?.rejectionReasons || []);
  const [loading, setLoading] = useState(() => !initialCache);

  // New Bank Input
  const [newBankName, setNewBankName] = useState('');
  const [bankSubmitting, setBankSubmitting] = useState(false);

  // New Slab Inputs
  const [minAmt, setMinAmt] = useState('');
  const [maxAmt, setMaxAmt] = useState('');
  const [chargeFee, setChargeFee] = useState('');
  const [slabSubmitting, setSlabSubmitting] = useState(false);

  // Payout Settings & Payout Charge Slabs
  const [payoutSettings, setPayoutSettings] = useState(() => initialCache?.payoutSettings || { verify_account_charge: 3, is_payout_enabled: true });
  const [verifyChargeInput, setVerifyChargeInput] = useState(() => String(initialCache?.payoutSettings?.verify_account_charge ?? 3));
  const [payoutEnabledInput, setPayoutEnabledInput] = useState(() => initialCache?.payoutSettings?.is_payout_enabled !== false);
  const [savingPayoutSettings, setSavingPayoutSettings] = useState(false);

  const [payoutSlabs, setPayoutSlabs] = useState(() => initialCache?.payoutSlabs || []);
  const [pMinAmt, setPMinAmt] = useState('');
  const [pMaxAmt, setPMaxAmt] = useState('');
  const [pChargeType, setPChargeType] = useState('flat');
  const [pChargeFee, setPChargeFee] = useState('');
  const [payoutSlabSubmitting, setPayoutSlabSubmitting] = useState(false);

  // CC Bill Pay (8 Banks) Settings & Dynamic Charge Slabs
  const [ccEnabledInput, setCcEnabledInput] = useState(() => initialCache?.ccSettings?.is_cc_bill_enabled !== false);
  const [savingCcSettings, setSavingCcSettings] = useState(false);
  const [ccSlabs, setCcSlabs] = useState(() => initialCache?.ccSlabs || []);
  const [ccMinAmt, setCcMinAmt] = useState('');
  const [ccMaxAmt, setCcMaxAmt] = useState('');
  const [ccChargeType, setCcChargeType] = useState('flat');
  const [ccChargeFee, setCcChargeFee] = useState('');
  const [ccSlabSubmitting, setCcSlabSubmitting] = useState(false);

  // New Rejection Reason Inputs per Category
  const [newQrReasonText, setNewQrReasonText] = useState('');
  const [newBillReasonText, setNewBillReasonText] = useState('');
  const [newKycReasonText, setNewKycReasonText] = useState('');

  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const loadManagerData = async (showSpinner = false) => {
    try {
      if (showSpinner && !getCache('admin_bank_slabs')) setLoading(true);
      setErrorMsg('');
      const [bankList, slabList, reasonsList, pSettings, pSlabs, cSettings, cSlabs] = await Promise.all([
        fetchBankList(),
        fetchChargeSlabs(),
        fetchRejectionReasons(),
        fetchPayoutSettings(),
        fetchPayoutChargeSlabs(),
        fetchCCBillSettings(),
        fetchCCBillChargeSlabs()
      ]);
      setBanks(bankList || []);
      setSlabs(slabList || []);
      setRejectionReasons(reasonsList || []);
      if (pSettings) {
        setPayoutSettings(pSettings);
        setVerifyChargeInput(String(pSettings.verify_account_charge ?? 3));
        setPayoutEnabledInput(pSettings.is_payout_enabled !== false);
      }
      setPayoutSlabs(pSlabs || []);
      if (cSettings) {
        setCcEnabledInput(cSettings.is_cc_bill_enabled !== false);
      }
      setCcSlabs(cSlabs || []);
      setCache('admin_bank_slabs', {
        banks: bankList || [],
        slabs: slabList || [],
        rejectionReasons: reasonsList || [],
        payoutSettings: pSettings || null,
        payoutSlabs: pSlabs || [],
        ccSettings: cSettings || null,
        ccSlabs: cSlabs || []
      });
    } catch (err) {
      setErrorMsg('Failed to load configuration.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadManagerData(!getCache('admin_bank_slabs'));
  }, []);

  const handleAddReason = async (category, reasonText, setTextSetter) => {
    if (!reasonText || !reasonText.trim()) return;
    setErrorMsg('');
    setSuccessMsg('');
    try {
      await addRejectionReason(category, reasonText);
      setTextSetter('');
      setSuccessMsg('Rejection reason added successfully!');
      const updated = await fetchRejectionReasons();
      setRejectionReasons(updated || []);
      setTimeout(() => setSuccessMsg(''), 3000);
    } catch (err) {
      setErrorMsg(err.message || 'Failed to add rejection reason');
    }
  };

  const handleToggleReason = async (reasonId, currentStatus) => {
    setErrorMsg('');
    try {
      await toggleRejectionReasonStatus(reasonId, currentStatus);
      const updated = await fetchRejectionReasons();
      setRejectionReasons(updated || []);
    } catch (err) {
      setErrorMsg('Failed to toggle reason status');
    }
  };

  const handleDeleteReason = async (reasonId) => {
    if (!window.confirm('Are you sure you want to delete this rejection reason?')) return;
    setErrorMsg('');
    try {
      await deleteRejectionReason(reasonId);
      const updated = await fetchRejectionReasons();
      setRejectionReasons(updated || []);
      setSuccessMsg('Rejection reason deleted successfully!');
      setTimeout(() => setSuccessMsg(''), 3000);
    } catch (err) {
      setErrorMsg('Failed to delete reason');
    }
  };

  // Handle Add Bank
  const handleAddBank = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    if (!newBankName.trim()) {
      setErrorMsg('Please enter a bank name.');
      return;
    }

    try {
      setBankSubmitting(true);
      await addBank(newBankName.trim());
      setSuccessMsg(`Bank "${newBankName.trim()}" added successfully!`);
      setNewBankName('');
      loadManagerData();
    } catch (err) {
      setErrorMsg(err.message || 'Failed to add bank.');
    } finally {
      setBankSubmitting(false);
    }
  };

  // Handle Toggle Bank Status (ON / OFF)
  const handleToggleBank = async (id, currentStatus, name) => {
    const newStatus = (currentStatus || 'active') === 'active' ? 'inactive' : 'active';
    try {
      setErrorMsg('');
      setSuccessMsg('');
      await toggleBankStatus(id, newStatus, name);
      setSuccessMsg(`Bank "${name}" status changed to ${newStatus.toUpperCase()}`);
      loadManagerData();
    } catch (err) {
      setErrorMsg(err.message || 'Failed to update bank status.');
    }
  };

  // Handle Delete Bank
  const handleDeleteBank = async (id, name) => {
    if (!window.confirm(`Are you sure you want to delete ${name}?`)) return;
    try {
      setErrorMsg('');
      setSuccessMsg('');
      await deleteBank(id, name);
      setSuccessMsg(`Bank "${name}" removed.`);
      loadManagerData();
    } catch (err) {
      setErrorMsg(err.message || 'Failed to delete bank.');
    }
  };

  // Handle Add Slab Rule
  const handleAddSlab = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    if (!minAmt || !maxAmt || !chargeFee) {
      setErrorMsg('Please enter Min Amount, Max Amount, and Charge Fee.');
      return;
    }

    const min = Number(minAmt);
    const max = Number(maxAmt);
    const charge = Number(chargeFee);

    if (min < 0 || max <= min || charge < 0) {
      setErrorMsg('Invalid slab ranges. Max Amount must be greater than Min Amount.');
      return;
    }

    const newSlabObj = {
      id: 'slab-' + Date.now(),
      min_amount: min,
      max_amount: max,
      charge_amount: charge,
      status: 'active'
    };

    const updatedSlabs = [...slabs, newSlabObj].sort((a, b) => Number(a.min_amount) - Number(b.min_amount));

    try {
      setSlabSubmitting(true);
      await saveChargeSlabs(updatedSlabs);
      setSuccessMsg(`New slab range (₹${min} - ₹${max} ➔ ₹${charge}) added!`);
      setMinAmt('');
      setMaxAmt('');
      setChargeFee('');
      loadManagerData();
    } catch (err) {
      setErrorMsg(err.message || 'Failed to save charge slabs.');
    } finally {
      setSlabSubmitting(false);
    }
  };

  // Handle Toggle Slab Status (ON / OFF)
  const handleToggleSlab = async (slabId, currentStatus) => {
    const newStatus = (currentStatus || 'active') === 'active' ? 'inactive' : 'active';
    const updatedSlabs = slabs.map(s => s.id === slabId ? { ...s, status: newStatus } : s);
    try {
      setErrorMsg('');
      setSuccessMsg('');
      await saveChargeSlabs(updatedSlabs);
      setSuccessMsg(`Slab rule status changed to ${newStatus.toUpperCase()}`);
      loadManagerData();
    } catch (err) {
      setErrorMsg('Failed to update slab rule status.');
    }
  };

  // Handle Delete Slab
  const handleDeleteSlab = async (slabId) => {
    const updatedSlabs = slabs.filter(s => s.id !== slabId);
    try {
      await saveChargeSlabs(updatedSlabs);
      setSuccessMsg('Slab range deleted.');
      loadManagerData();
    } catch (err) {
      setErrorMsg('Failed to update slabs.');
    }
  };

  // Handle Save Payout Settings (Dynamic Penny Drop Charge & Toggle)
  const handleSavePayoutSettings = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    const chargeVal = Number(verifyChargeInput);
    if (isNaN(chargeVal) || chargeVal < 0) {
      setErrorMsg('Please enter a valid non-negative Penny Drop verification charge.');
      return;
    }

    try {
      setSavingPayoutSettings(true);
      await savePayoutSettings({
        verifyAccountCharge: chargeVal,
        isPayoutEnabled: payoutEnabledInput
      });
      setSuccessMsg(`Payout settings saved! Account Verify (Penny Drop) Charge: ₹${chargeVal.toFixed(2)}`);
      loadManagerData();
    } catch (err) {
      setErrorMsg(err.message || 'Failed to save payout settings.');
    } finally {
      setSavingPayoutSettings(false);
    }
  };

  // Handle Add Payout Slab Rule
  const handleAddPayoutSlab = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    if (pMinAmt === '' || pMaxAmt === '' || pChargeFee === '') {
      setErrorMsg('Please enter Min Amount, Max Amount, and Payout Charge.');
      return;
    }

    const min = Number(pMinAmt);
    const max = Number(pMaxAmt);
    const charge = Number(pChargeFee);

    if (min < 0 || max <= min || charge < 0) {
      setErrorMsg('Invalid payout slab range. Max Amount must be greater than Min Amount.');
      return;
    }

    const newSlabObj = {
      id: 'pslab-' + Date.now(),
      min_amount: min,
      max_amount: max,
      charge_type: pChargeType,
      charge_amount: charge,
      status: 'active'
    };

    const updatedSlabs = [...payoutSlabs, newSlabObj].sort((a, b) => Number(a.min_amount) - Number(b.min_amount));

    try {
      setPayoutSlabSubmitting(true);
      await savePayoutChargeSlabs(updatedSlabs);
      setSuccessMsg(`Payout slab (₹${min} - ₹${max} ➔ ${pChargeType === 'percent' ? `${charge}%` : `₹${charge}`}) added!`);
      setPMinAmt('');
      setPMaxAmt('');
      setPChargeFee('');
      loadManagerData();
    } catch (err) {
      setErrorMsg(err.message || 'Failed to save payout charge slabs.');
    } finally {
      setPayoutSlabSubmitting(false);
    }
  };

  const handleTogglePayoutSlab = async (slabId, currentStatus) => {
    const newStatus = (currentStatus || 'active') === 'active' ? 'inactive' : 'active';
    const updatedSlabs = payoutSlabs.map(s => s.id === slabId ? { ...s, status: newStatus } : s);
    try {
      setErrorMsg('');
      setSuccessMsg('');
      await savePayoutChargeSlabs(updatedSlabs);
      setSuccessMsg(`Payout slab status changed to ${newStatus.toUpperCase()}`);
      loadManagerData();
    } catch (err) {
      setErrorMsg('Failed to update payout slab status.');
    }
  };

  const handleDeletePayoutSlab = async (slabId) => {
    const updatedSlabs = payoutSlabs.filter(s => s.id !== slabId);
    try {
      await savePayoutChargeSlabs(updatedSlabs);
      setSuccessMsg('Payout slab deleted.');
      loadManagerData();
    } catch (err) {
      setErrorMsg('Failed to delete payout slab.');
    }
  };

  // CC Bill Pay Handlers
  const handleToggleCCBillService = async () => {
    const nextVal = !ccEnabledInput;
    try {
      setSavingCcSettings(true);
      await saveCCBillSettings({ isCCBillEnabled: nextVal });
      setCcEnabledInput(nextVal);
      setSuccessMsg(`CC Bill Pay service turned ${nextVal ? 'ON' : 'OFF'}.`);
    } catch (err) {
      setErrorMsg('Failed to update CC Bill service status.');
    } finally {
      setSavingCcSettings(false);
    }
  };

  const handleAddCCSlab = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    if (ccMinAmt === '' || ccMaxAmt === '' || ccChargeFee === '') {
      setErrorMsg('Please enter Min Amount, Max Amount, and CC Bill Charge.');
      return;
    }
    const min = Number(ccMinAmt);
    const max = Number(ccMaxAmt);
    const charge = Number(ccChargeFee);
    if (min < 0 || max <= min || charge < 0) {
      setErrorMsg('Invalid CC Bill slab range. Max Amount must be greater than Min Amount.');
      return;
    }

    const newSlabObj = {
      id: 'ccslab-' + Date.now(),
      min_amount: min,
      max_amount: max,
      charge_type: ccChargeType,
      charge_amount: charge,
      status: 'active'
    };
    const updatedSlabs = [...ccSlabs, newSlabObj].sort((a, b) => Number(a.min_amount) - Number(b.min_amount));

    try {
      setCcSlabSubmitting(true);
      await saveCCBillChargeSlabs(updatedSlabs);
      setSuccessMsg(`CC Bill slab (₹${min} - ₹${max} ➔ ${ccChargeType === 'percent' ? `${charge}%` : `₹${charge}`}) added!`);
      setCcMinAmt('');
      setCcMaxAmt('');
      setCcChargeFee('');
      loadManagerData();
    } catch (err) {
      setErrorMsg(err.message || 'Failed to save CC Bill charge slabs.');
    } finally {
      setCcSlabSubmitting(false);
    }
  };

  const handleToggleCCSlab = async (slabId, currentStatus) => {
    const newStatus = (currentStatus || 'active') === 'active' ? 'inactive' : 'active';
    const updatedSlabs = ccSlabs.map(s => s.id === slabId ? { ...s, status: newStatus } : s);
    try {
      await saveCCBillChargeSlabs(updatedSlabs);
      setSuccessMsg(`CC Bill slab status changed to ${newStatus.toUpperCase()}`);
      loadManagerData();
    } catch (err) {
      setErrorMsg('Failed to update CC Bill slab status.');
    }
  };

  const handleDeleteCCSlab = async (slabId) => {
    const updatedSlabs = ccSlabs.filter(s => s.id !== slabId);
    try {
      await saveCCBillChargeSlabs(updatedSlabs);
      setSuccessMsg('CC Bill slab deleted.');
      loadManagerData();
    } catch (err) {
      setErrorMsg('Failed to delete CC Bill slab.');
    }
  };

  return (
    <div className="dashboard-content" style={{ display: 'flex', flexDirection: 'column', gap: '1.75rem' }}>
      {/* Top Banner */}
      <div 
        className="glass-card" 
        style={{ 
          padding: '1.75rem 2rem', 
          display: 'flex', 
          justify: 'space-between', 
          alignItems: 'center', 
          flexWrap: 'wrap', 
          gap: '1.25rem',
          background: 'linear-gradient(135deg, rgba(15, 23, 42, 0.9) 0%, rgba(30, 41, 59, 0.8) 100%)',
          borderLeft: '4px solid var(--primary)'
        }}
      >
        <div>
          <h2 style={{ fontSize: '1.6rem', fontWeight: 900, color: 'var(--text-main)', margin: '0 0 0.35rem 0', display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
            <Building2 size={26} style={{ color: 'var(--primary)' }} />
            Settings
          </h2>
          <p style={{ margin: 0, fontSize: '0.875rem', color: 'var(--text-muted)' }}>
            Configure dynamic bank lists for user dropdowns with ON/OFF toggles and slab-based offline bill charges
          </p>
        </div>

        <button 
          className="btn-secondary" 
          onClick={loadManagerData} 
          disabled={loading}
          style={{ fontSize: '0.85rem', padding: '0.55rem 1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}
        >
          <RefreshCw size={16} className={loading ? 'spin' : ''} />
          <span>Refresh Config</span>
        </button>
      </div>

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

      {/* Grid Layout: Left Bank Manager + Right Slab Manager */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(380px, 1fr))', gap: '1.75rem' }}>
        {/* 1. Dynamic Bank List Manager */}
        <div className="glass-card" style={{ padding: '1.75rem' }}>
          <h3 style={{ fontSize: '1.2rem', fontWeight: 800, margin: '0 0 1.25rem 0', display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--accent-cyan)' }}>
            <Building2 size={20} />
            Dynamic Bank List ({banks.length})
          </h3>

          <form onSubmit={handleAddBank} style={{ marginBottom: '1.5rem', display: 'flex', gap: '0.75rem', alignItems: 'center' }}>
            <div className="input-wrapper" style={{ flex: 1, minWidth: 0 }}>
              <Building2 className="input-icon" size={18} />
              <input
                type="text"
                className="form-input"
                placeholder="Enter New Bank Name (e.g. Canara Bank)"
                value={newBankName}
                onChange={(e) => setNewBankName(e.target.value)}
                required
                style={{ width: '100%' }}
              />
            </div>
            <button 
              type="submit" 
              className="btn-primary" 
              disabled={bankSubmitting}
              style={{ width: 'auto', flexShrink: 0, whiteSpace: 'nowrap', display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.75rem 1.35rem', fontSize: '0.95rem' }}
            >
              <Plus size={18} />
              Add Bank
            </button>
          </form>

          <div className="no-scrollbar" style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', maxHeight: '380px', overflowY: 'auto' }}>
            {banks.length === 0 ? (
              <p style={{ color: 'var(--text-muted)', fontSize: '0.875rem' }}>No banks added yet.</p>
            ) : (
              banks.map((b) => {
                const isActive = (b.status || 'active') === 'active';
                return (
                  <div
                    key={b.id || b.bank_name}
                    style={{
                      display: 'flex',
                      justify: 'space-between',
                      alignItems: 'center',
                      padding: '0.85rem 1.1rem',
                      background: 'rgba(15, 23, 42, 0.65)',
                      borderRadius: '12px',
                      border: '1px solid var(--border-color)',
                      transition: 'all 0.2s ease'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem', flex: 1, minWidth: 0 }}>
                      <Building2 size={20} style={{ color: isActive ? 'var(--accent-cyan)' : 'var(--text-dim)', flexShrink: 0 }} />
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <span style={{ fontWeight: 700, color: 'var(--text-main)', fontSize: '0.95rem', display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {b.bank_name}
                        </span>
                        <span style={{ fontSize: '0.725rem', color: isActive ? 'var(--accent-emerald)' : 'var(--accent-rose)', fontWeight: 600 }}>
                          {isActive ? '● Active for Users' : '○ Disabled'}
                        </span>
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem', marginLeft: 'auto', flexShrink: 0 }}>
                      {/* ON / OFF Toggle Button */}
                      <button
                        type="button"
                        onClick={() => handleToggleBank(b.id, b.status || 'active', b.bank_name)}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '0.4rem',
                          padding: '0.35rem 0.75rem',
                          borderRadius: '20px',
                          border: 'none',
                          cursor: 'pointer',
                          fontWeight: 800,
                          fontSize: '0.75rem',
                          transition: 'all 0.25s ease',
                          background: isActive
                            ? 'linear-gradient(135deg, #10b981 0%, #059669 100%)'
                            : 'rgba(51, 65, 85, 0.8)',
                          color: '#ffffff',
                          boxShadow: isActive
                            ? '0 2px 10px rgba(16, 185, 129, 0.35)'
                            : 'none'
                        }}
                        title={isActive ? 'Click to Disable Bank' : 'Click to Enable Bank'}
                      >
                        <span style={{
                          width: '10px',
                          height: '10px',
                          borderRadius: '50%',
                          background: '#ffffff',
                          display: 'inline-block',
                          transition: 'transform 0.2s ease',
                          transform: isActive ? 'scale(1)' : 'scale(0.8)'
                        }} />
                        <span>{isActive ? 'ON' : 'OFF'}</span>
                      </button>

                      {/* Delete Button */}
                      <button
                        type="button"
                        onClick={() => handleDeleteBank(b.id, b.bank_name)}
                        style={{
                          background: 'none',
                          border: 'none',
                          color: 'var(--accent-rose)',
                          cursor: 'pointer',
                          padding: '6px',
                          opacity: 0.8,
                          display: 'flex',
                          alignItems: 'center',
                          justify: 'center'
                        }}
                        title="Delete Bank"
                      >
                        <Trash2 size={17} />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* 2. Offline Charge Slab Rules Manager */}
        <div className="glass-card" style={{ padding: '1.75rem' }}>
          <h3 style={{ fontSize: '1.2rem', fontWeight: 800, margin: '0 0 1.25rem 0', display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--accent-amber)' }}>
            <Layers size={20} />
            Offline Charge Slab Rules ({slabs.length})
          </h3>

          {/* Add New Slab Form */}
          <form onSubmit={handleAddSlab} style={{ marginBottom: '1.5rem', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(100px, 1fr))', gap: '0.75rem' }}>
              <div>
                <label style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '0.35rem', display: 'block' }}>Min Amount (₹)</label>
                <div className="input-wrapper">
                  <DollarSign className="input-icon" size={16} />
                  <input
                    type="number"
                    className="form-input"
                    placeholder="1"
                    value={minAmt}
                    onChange={(e) => setMinAmt(e.target.value)}
                    min="0"
                    required
                  />
                </div>
              </div>

              <div>
                <label style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '0.35rem', display: 'block' }}>Max Amount (₹)</label>
                <div className="input-wrapper">
                  <DollarSign className="input-icon" size={16} />
                  <input
                    type="number"
                    className="form-input"
                    placeholder="50000"
                    value={maxAmt}
                    onChange={(e) => setMaxAmt(e.target.value)}
                    min="1"
                    required
                  />
                </div>
              </div>

              <div>
                <label style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '0.35rem', display: 'block' }}>Flat Charge (₹)</label>
                <div className="input-wrapper">
                  <DollarSign className="input-icon" size={16} />
                  <input
                    type="number"
                    className="form-input"
                    placeholder="25"
                    value={chargeFee}
                    onChange={(e) => setChargeFee(e.target.value)}
                    min="0"
                    required
                  />
                </div>
              </div>
            </div>

            <button 
              type="submit" 
              className="btn-primary" 
              disabled={slabSubmitting}
              style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.4rem', padding: '0.75rem 1.25rem', marginTop: '0.25rem' }}
            >
              <Plus size={16} />
              Add Slab Rule
            </button>
          </form>

          {/* Active Slabs List */}
          <div className="no-scrollbar" style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', maxHeight: '340px', overflowY: 'auto' }}>
            {slabs.length === 0 ? (
              <p style={{ color: 'var(--text-muted)', fontSize: '0.875rem' }}>No charge slabs configured.</p>
            ) : (
              slabs.map((s) => {
                const isActive = (s.status || 'active') === 'active';
                return (
                  <div
                    key={s.id}
                    style={{
                      display: 'flex',
                      justify: 'space-between',
                      alignItems: 'center',
                      padding: '0.85rem 1.1rem',
                      background: 'rgba(15, 23, 42, 0.65)',
                      borderRadius: '12px',
                      border: '1px solid var(--border-color)',
                      transition: 'all 0.2s ease'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem', flex: 1, minWidth: 0 }}>
                      <Layers size={20} style={{ color: isActive ? 'var(--accent-amber)' : 'var(--text-dim)', flexShrink: 0 }} />
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <strong style={{ color: 'var(--text-main)', display: 'block', fontSize: '0.925rem' }}>
                          ₹{Number(s.min_amount).toLocaleString('en-IN')} - ₹{Number(s.max_amount).toLocaleString('en-IN')}
                        </strong>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                          <span style={{ fontSize: '0.775rem', color: 'var(--accent-amber)', fontFamily: 'var(--font-mono)', fontWeight: 600 }}>
                            Flat Fee: ₹{Number(s.charge_amount).toLocaleString('en-IN')}
                          </span>
                          <span style={{ fontSize: '0.7rem', color: isActive ? 'var(--accent-emerald)' : 'var(--accent-rose)', fontWeight: 600 }}>
                            {isActive ? '● Active' : '○ Disabled'}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem', marginLeft: 'auto', flexShrink: 0 }}>
                      {/* ON / OFF Toggle Button */}
                      <button
                        type="button"
                        onClick={() => handleToggleSlab(s.id, s.status || 'active')}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '0.4rem',
                          padding: '0.35rem 0.75rem',
                          borderRadius: '20px',
                          border: 'none',
                          cursor: 'pointer',
                          fontWeight: 800,
                          fontSize: '0.75rem',
                          transition: 'all 0.25s ease',
                          background: isActive
                            ? 'linear-gradient(135deg, #10b981 0%, #059669 100%)'
                            : 'rgba(51, 65, 85, 0.8)',
                          color: '#ffffff',
                          boxShadow: isActive
                            ? '0 2px 10px rgba(16, 185, 129, 0.35)'
                            : 'none'
                        }}
                        title={isActive ? 'Click to Disable Slab Rule' : 'Click to Enable Slab Rule'}
                      >
                        <span style={{
                          width: '10px',
                          height: '10px',
                          borderRadius: '50%',
                          background: '#ffffff',
                          display: 'inline-block',
                          transition: 'transform 0.2s ease',
                          transform: isActive ? 'scale(1)' : 'scale(0.8)'
                        }} />
                        <span>{isActive ? 'ON' : 'OFF'}</span>
                      </button>

                      {/* Delete Button */}
                      <button
                        type="button"
                        onClick={() => handleDeleteSlab(s.id)}
                        style={{
                          background: 'none',
                          border: 'none',
                          color: 'var(--accent-rose)',
                          cursor: 'pointer',
                          padding: '6px',
                          opacity: 0.8,
                          display: 'flex',
                          alignItems: 'center',
                          justify: 'center'
                        }}
                        title="Delete Slab Rule"
                      >
                        <Trash2 size={17} />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Instant Payout Settings & Dynamic Payout Charge Slabs */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(380px, 1fr))', gap: '1.75rem' }}>
        {/* Payout Penny Drop & Service Toggle */}
        <div className="glass-card" style={{ padding: '1.75rem', borderTop: '3px solid #38bdf8' }}>
          <h3 style={{ fontSize: '1.2rem', fontWeight: 800, margin: '0 0 0.5rem 0', display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#38bdf8' }}>
            <ShieldCheck size={20} />
            Instant Payout & Penny Drop Settings
          </h3>
          <p style={{ margin: '0 0 1.25rem 0', fontSize: '0.825rem', color: 'var(--text-muted)' }}>
            Configure dynamic Account Verification (Penny Drop) wallet fee & toggle Bank Payout service
          </p>

          <form onSubmit={handleSavePayoutSettings} style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
            <div>
              <label style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '0.4rem', display: 'block' }}>
                Account Verify (Penny Drop) Charge from User Wallet (₹)
              </label>
              <div className="input-wrapper">
                <DollarSign className="input-icon" size={16} />
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  className="form-input"
                  placeholder="3.00"
                  value={verifyChargeInput}
                  onChange={(e) => setVerifyChargeInput(e.target.value)}
                  required
                />
              </div>
              <small style={{ color: 'var(--text-dim)', fontSize: '0.75rem', marginTop: '0.35rem', display: 'block' }}>
                Note: Deducted from User / MD / Distributor wallet ONLY when bank verification succeeds (₹0 on failure).
              </small>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0.85rem 1rem', background: 'rgba(15, 23, 42, 0.65)', borderRadius: '12px', border: '1px solid var(--border-color)' }}>
              <div>
                <div style={{ fontWeight: 700, fontSize: '0.9rem', color: 'var(--text-main)' }}>24x7 Bank Payout Service</div>
                <div style={{ fontSize: '0.75rem', color: payoutEnabledInput ? 'var(--accent-emerald)' : 'var(--accent-rose)', fontWeight: 600 }}>
                  {payoutEnabledInput ? '● Active for Users, MD & Distributors' : '○ Disabled'}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPayoutEnabledInput(!payoutEnabledInput)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                  padding: '0.4rem 0.9rem',
                  borderRadius: '20px',
                  border: 'none',
                  cursor: 'pointer',
                  fontWeight: 800,
                  fontSize: '0.78rem',
                  background: payoutEnabledInput ? 'linear-gradient(135deg, #10b981 0%, #059669 100%)' : 'rgba(51, 65, 85, 0.8)',
                  color: '#fff'
                }}
              >
                <span>{payoutEnabledInput ? 'ON' : 'OFF'}</span>
              </button>
            </div>

            <button type="submit" className="btn-primary" disabled={savingPayoutSettings} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem' }}>
              <Save size={16} />
              {savingPayoutSettings ? 'Saving...' : 'Save Payout Settings'}
            </button>
          </form>
        </div>

        {/* Dynamic Payout Charge Slabs Manager */}
        <div className="glass-card" style={{ padding: '1.75rem', borderTop: '3px solid var(--accent-emerald)' }}>
          <h3 style={{ fontSize: '1.2rem', fontWeight: 800, margin: '0 0 1.25rem 0', display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--accent-emerald)' }}>
            <Send size={20} />
            Payout Charge Slab Rules ({payoutSlabs.length})
          </h3>

          <form onSubmit={handleAddPayoutSlab} style={{ marginBottom: '1.5rem', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(110px, 1fr))', gap: '0.75rem' }}>
              <div>
                <label style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '0.35rem', display: 'block' }}>Min Amount (₹)</label>
                <div className="input-wrapper">
                  <DollarSign className="input-icon" size={16} />
                  <input
                    type="number"
                    className="form-input"
                    placeholder="100"
                    value={pMinAmt}
                    onChange={(e) => setPMinAmt(e.target.value)}
                    min="0"
                    required
                  />
                </div>
              </div>

              <div>
                <label style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '0.35rem', display: 'block' }}>Max Amount (₹)</label>
                <div className="input-wrapper">
                  <DollarSign className="input-icon" size={16} />
                  <input
                    type="number"
                    className="form-input"
                    placeholder="25000"
                    value={pMaxAmt}
                    onChange={(e) => setPMaxAmt(e.target.value)}
                    min="1"
                    required
                  />
                </div>
              </div>

              <div>
                <label style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '0.35rem', display: 'block' }}>Charge Type</label>
                <select
                  className="form-input"
                  value={pChargeType}
                  onChange={(e) => setPChargeType(e.target.value)}
                  style={{ paddingLeft: '0.75rem' }}
                >
                  <option value="flat">Flat (₹)</option>
                  <option value="percent">Percent (%)</option>
                </select>
              </div>

              <div>
                <label style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '0.35rem', display: 'block' }}>
                  {pChargeType === 'percent' ? 'Fee (%)' : 'Fee (₹)'}
                </label>
                <div className="input-wrapper">
                  {pChargeType === 'percent' ? <Percent className="input-icon" size={16} /> : <DollarSign className="input-icon" size={16} />}
                  <input
                    type="number"
                    step="0.01"
                    className="form-input"
                    placeholder={pChargeType === 'percent' ? '1.5' : '25'}
                    value={pChargeFee}
                    onChange={(e) => setPChargeFee(e.target.value)}
                    min="0"
                    required
                  />
                </div>
              </div>
            </div>

            <button
              type="submit"
              className="btn-primary"
              disabled={payoutSlabSubmitting}
              style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.4rem', padding: '0.75rem 1.25rem' }}
            >
              <Plus size={16} />
              Add Payout Slab
            </button>
          </form>

          <div className="no-scrollbar" style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', maxHeight: '300px', overflowY: 'auto' }}>
            {payoutSlabs.length === 0 ? (
              <p style={{ color: 'var(--text-muted)', fontSize: '0.875rem' }}>No payout slabs configured (₹0 charge will apply).</p>
            ) : (
              payoutSlabs.map((s) => {
                const isActive = (s.status || 'active') === 'active';
                return (
                  <div
                    key={s.id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '0.85rem 1.1rem',
                      background: 'rgba(15, 23, 42, 0.65)',
                      borderRadius: '12px',
                      border: '1px solid var(--border-color)'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem', flex: 1, minWidth: 0 }}>
                      <Send size={18} style={{ color: isActive ? 'var(--accent-emerald)' : 'var(--text-dim)', flexShrink: 0 }} />
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <strong style={{ color: 'var(--text-main)', display: 'block', fontSize: '0.925rem' }}>
                          ₹{Number(s.min_amount).toLocaleString('en-IN')} - ₹{Number(s.max_amount).toLocaleString('en-IN')}
                        </strong>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                          <span style={{ fontSize: '0.775rem', color: '#38bdf8', fontFamily: 'var(--font-mono)', fontWeight: 700 }}>
                            {s.charge_type === 'percent' ? `${s.charge_amount}% Fee` : `Flat Fee: ₹${Number(s.charge_amount).toLocaleString('en-IN')}`}
                          </span>
                          <span style={{ fontSize: '0.7rem', color: isActive ? 'var(--accent-emerald)' : 'var(--accent-rose)', fontWeight: 600 }}>
                            {isActive ? '● Active' : '○ Disabled'}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginLeft: 'auto', flexShrink: 0 }}>
                      <button
                        type="button"
                        onClick={() => handleTogglePayoutSlab(s.id, s.status || 'active')}
                        style={{
                          padding: '0.35rem 0.75rem',
                          borderRadius: '20px',
                          border: 'none',
                          cursor: 'pointer',
                          fontWeight: 800,
                          fontSize: '0.75rem',
                          background: isActive ? 'linear-gradient(135deg, #10b981 0%, #059669 100%)' : 'rgba(51, 65, 85, 0.8)',
                          color: '#ffffff'
                        }}
                      >
                        {isActive ? 'ON' : 'OFF'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeletePayoutSlab(s.id)}
                        style={{ background: 'none', border: 'none', color: 'var(--accent-rose)', cursor: 'pointer', padding: '6px', opacity: 0.8 }}
                        title="Delete Payout Slab"
                      >
                        <Trash2 size={17} />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Dedicated 8-Bank CC Bill Pay Service & Dynamic Slabs */}
      <div className="glass-card" style={{ padding: '1.75rem', borderTop: '3px solid #a855f7' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', marginBottom: '1.25rem' }}>
          <div>
            <h3 style={{ fontSize: '1.2rem', fontWeight: 800, margin: '0 0 0.3rem 0', display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#c084fc' }}>
              <CreditCard size={20} />
              8-Bank CC Bill Pay Charge Slabs ({ccSlabs.length})
            </h3>
            <p style={{ margin: 0, fontSize: '0.825rem', color: 'var(--text-muted)' }}>
              Dynamic User wallet charge slabs for dedicated Credit Card Bill Pay (Kotak, RBL, BoB, DCB, HSBC, PNB, DBS, IDBI)
            </p>
          </div>

          <button
            type="button"
            disabled={savingCcSettings}
            onClick={handleToggleCCBillService}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.5rem',
              padding: '0.45rem 1rem',
              borderRadius: '20px',
              border: 'none',
              cursor: 'pointer',
              fontWeight: 800,
              fontSize: '0.8rem',
              background: ccEnabledInput ? 'linear-gradient(135deg, #10b981 0%, #059669 100%)' : 'rgba(51, 65, 85, 0.8)',
              color: '#fff'
            }}
          >
            <span>CC Bill Service: {ccEnabledInput ? 'ON' : 'OFF'}</span>
          </button>
        </div>

        <form onSubmit={handleAddCCSlab} style={{ marginBottom: '1.5rem', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '0.75rem' }}>
            <div>
              <label style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '0.35rem', display: 'block' }}>Min Amount (₹)</label>
              <div className="input-wrapper">
                <DollarSign className="input-icon" size={16} />
                <input
                  type="number"
                  className="form-input"
                  placeholder="100"
                  value={ccMinAmt}
                  onChange={(e) => setCcMinAmt(e.target.value)}
                  min="0"
                  required
                />
              </div>
            </div>

            <div>
              <label style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '0.35rem', display: 'block' }}>Max Amount (₹)</label>
              <div className="input-wrapper">
                <DollarSign className="input-icon" size={16} />
                <input
                  type="number"
                  className="form-input"
                  placeholder="50000"
                  value={ccMaxAmt}
                  onChange={(e) => setCcMaxAmt(e.target.value)}
                  min="1"
                  required
                />
              </div>
            </div>

            <div>
              <label style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '0.35rem', display: 'block' }}>Charge Type</label>
              <select
                className="form-input"
                value={ccChargeType}
                onChange={(e) => setCcChargeType(e.target.value)}
                style={{ paddingLeft: '0.75rem' }}
              >
                <option value="flat">Flat (₹)</option>
                <option value="percent">Percent (%)</option>
              </select>
            </div>

            <div>
              <label style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '0.35rem', display: 'block' }}>
                {ccChargeType === 'percent' ? 'Fee (%)' : 'Fee (₹)'}
              </label>
              <div className="input-wrapper">
                {ccChargeType === 'percent' ? <Percent className="input-icon" size={16} /> : <DollarSign className="input-icon" size={16} />}
                <input
                  type="number"
                  step="0.01"
                  className="form-input"
                  placeholder={ccChargeType === 'percent' ? '1.5' : '40'}
                  value={ccChargeFee}
                  onChange={(e) => setCcChargeFee(e.target.value)}
                  min="0"
                  required
                />
              </div>
            </div>
          </div>

          <button
            type="submit"
            className="btn-primary"
            disabled={ccSlabSubmitting}
            style={{ width: 'auto', alignSelf: 'flex-start', display: 'inline-flex', alignItems: 'center', gap: '0.4rem', padding: '0.7rem 1.35rem' }}
          >
            <Plus size={16} />
            Add CC Bill Slab
          </button>
        </form>

        <div className="no-scrollbar" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))', gap: '0.75rem', maxHeight: '300px', overflowY: 'auto' }}>
          {ccSlabs.length === 0 ? (
            <p style={{ color: 'var(--text-muted)', fontSize: '0.875rem' }}>No CC Bill slabs configured (₹0 charge will apply).</p>
          ) : (
            ccSlabs.map((s) => {
              const isActive = (s.status || 'active') === 'active';
              return (
                <div
                  key={s.id}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '0.85rem 1.1rem',
                    background: 'rgba(15, 23, 42, 0.65)',
                    borderRadius: '12px',
                    border: '1px solid var(--border-color)'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem', flex: 1, minWidth: 0 }}>
                    <CreditCard size={18} style={{ color: isActive ? '#c084fc' : 'var(--text-dim)', flexShrink: 0 }} />
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <strong style={{ color: 'var(--text-main)', display: 'block', fontSize: '0.925rem' }}>
                        ₹{Number(s.min_amount).toLocaleString('en-IN')} - ₹{Number(s.max_amount).toLocaleString('en-IN')}
                      </strong>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                        <span style={{ fontSize: '0.775rem', color: '#c084fc', fontFamily: 'var(--font-mono)', fontWeight: 700 }}>
                          {s.charge_type === 'percent' ? `${s.charge_amount}% Fee` : `Flat Fee: ₹${Number(s.charge_amount).toLocaleString('en-IN')}`}
                        </span>
                        <span style={{ fontSize: '0.7rem', color: isActive ? 'var(--accent-emerald)' : 'var(--accent-rose)', fontWeight: 600 }}>
                          {isActive ? '● Active' : '○ Disabled'}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginLeft: 'auto', flexShrink: 0 }}>
                    <button
                      type="button"
                      onClick={() => handleToggleCCSlab(s.id, s.status || 'active')}
                      style={{
                        padding: '0.35rem 0.75rem',
                        borderRadius: '20px',
                        border: 'none',
                        cursor: 'pointer',
                        fontWeight: 800,
                        fontSize: '0.75rem',
                        background: isActive ? 'linear-gradient(135deg, #10b981 0%, #059669 100%)' : 'rgba(51, 65, 85, 0.8)',
                        color: '#ffffff'
                      }}
                    >
                      {isActive ? 'ON' : 'OFF'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteCCSlab(s.id)}
                      style={{ background: 'none', border: 'none', color: 'var(--accent-rose)', cursor: 'pointer', padding: '6px', opacity: 0.8 }}
                      title="Delete CC Bill Slab"
                    >
                      <Trash2 size={17} />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Dynamic Rejection Reasons Management Section */}
      <div className="glass-card" style={{ padding: '1.75rem', marginTop: '1rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
          <div>
            <h3 style={{ fontSize: '1.25rem', fontWeight: 800, color: 'var(--text-main)', margin: '0 0 0.35rem 0', display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
              <AlertCircle size={22} style={{ color: 'var(--accent-rose)' }} />
              Dynamic Rejection Reasons Settings
            </h3>
            <p style={{ margin: 0, fontSize: '0.825rem', color: 'var(--text-muted)' }}>
              Configure predefined dropdown rejection reasons for QR Requests, Bill Payments, and KYC verifications
            </p>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(310px, 1fr))', gap: '1.5rem' }}>
          {/* Category 1: QR Request Reasons */}
          <div style={{ background: 'rgba(15, 23, 42, 0.65)', border: '1px solid var(--border-color)', borderRadius: '14px', padding: '1.25rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1rem', paddingBottom: '0.65rem', borderBottom: '1px solid var(--border-color)' }}>
              <span style={{ fontWeight: 800, fontSize: '0.9rem', color: 'var(--accent-cyan)', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                📷 QR Request Reasons
              </span>
              <span style={{ fontSize: '0.725rem', color: 'var(--text-muted)', fontWeight: 700 }}>
                {rejectionReasons.filter(r => r.category === 'qr_request').length} Presets
              </span>
            </div>

            <form onSubmit={(e) => { e.preventDefault(); handleAddReason('qr_request', newQrReasonText, setNewQrReasonText); }} style={{ display: 'flex', gap: '0.5rem', marginBottom: '1rem' }}>
              <input
                type="text"
                className="form-input"
                placeholder="New QR Rejection Reason..."
                value={newQrReasonText}
                onChange={(e) => setNewQrReasonText(e.target.value)}
                style={{ fontSize: '0.825rem', padding: '0.5rem 0.75rem' }}
              />
              <button type="submit" className="btn-primary" style={{ padding: '0.5rem 0.85rem', fontSize: '0.8rem', whiteSpace: 'nowrap', fontWeight: 800 }}>
                <Plus size={15} /> Add
              </button>
            </form>

            <div className="no-scrollbar" style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem', maxHeight: '250px', overflowY: 'auto' }}>
              {rejectionReasons.filter(r => r.category === 'qr_request').map((reason) => (
                <div key={reason.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0.6rem 0.75rem', background: 'rgba(255, 255, 255, 0.03)', border: '1px solid rgba(255, 255, 255, 0.06)', borderRadius: '10px' }}>
                  <span style={{ fontSize: '0.825rem', fontWeight: 600, color: reason.is_active ? '#ffffff' : 'var(--text-dim)', opacity: reason.is_active ? 1 : 0.65 }}>
                    {reason.reason_text}
                  </span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <button
                      type="button"
                      onClick={() => handleToggleReason(reason.id, reason.is_active)}
                      style={{
                        padding: '0.2rem 0.5rem',
                        borderRadius: '12px',
                        border: 'none',
                        cursor: 'pointer',
                        fontWeight: 800,
                        fontSize: '0.7rem',
                        background: reason.is_active ? 'rgba(16, 185, 129, 0.2)' : 'rgba(100, 116, 139, 0.2)',
                        color: reason.is_active ? 'var(--accent-emerald)' : 'var(--text-muted)'
                      }}
                    >
                      {reason.is_active ? 'ON' : 'OFF'}
                    </button>
                    <button type="button" onClick={() => handleDeleteReason(reason.id)} style={{ background: 'none', border: 'none', color: 'var(--accent-rose)', cursor: 'pointer', opacity: 0.75 }}>
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Category 2: Bill Payment Reasons */}
          <div style={{ background: 'rgba(15, 23, 42, 0.65)', border: '1px solid var(--border-color)', borderRadius: '14px', padding: '1.25rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1rem', paddingBottom: '0.65rem', borderBottom: '1px solid var(--border-color)' }}>
              <span style={{ fontWeight: 800, fontSize: '0.9rem', color: 'var(--accent-purple)', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                🧾 Bill Payment Reasons
              </span>
              <span style={{ fontSize: '0.725rem', color: 'var(--text-muted)', fontWeight: 700 }}>
                {rejectionReasons.filter(r => r.category === 'bill_payment').length} Presets
              </span>
            </div>

            <form onSubmit={(e) => { e.preventDefault(); handleAddReason('bill_payment', newBillReasonText, setNewBillReasonText); }} style={{ display: 'flex', gap: '0.5rem', marginBottom: '1rem' }}>
              <input
                type="text"
                className="form-input"
                placeholder="New Bill Rejection Reason..."
                value={newBillReasonText}
                onChange={(e) => setNewBillReasonText(e.target.value)}
                style={{ fontSize: '0.825rem', padding: '0.5rem 0.75rem' }}
              />
              <button type="submit" className="btn-primary" style={{ padding: '0.5rem 0.85rem', fontSize: '0.8rem', whiteSpace: 'nowrap', fontWeight: 800 }}>
                <Plus size={15} /> Add
              </button>
            </form>

            <div className="no-scrollbar" style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem', maxHeight: '250px', overflowY: 'auto' }}>
              {rejectionReasons.filter(r => r.category === 'bill_payment').map((reason) => (
                <div key={reason.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0.6rem 0.75rem', background: 'rgba(255, 255, 255, 0.03)', border: '1px solid rgba(255, 255, 255, 0.06)', borderRadius: '10px' }}>
                  <span style={{ fontSize: '0.825rem', fontWeight: 600, color: reason.is_active ? '#ffffff' : 'var(--text-dim)', opacity: reason.is_active ? 1 : 0.65 }}>
                    {reason.reason_text}
                  </span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <button
                      type="button"
                      onClick={() => handleToggleReason(reason.id, reason.is_active)}
                      style={{
                        padding: '0.2rem 0.5rem',
                        borderRadius: '12px',
                        border: 'none',
                        cursor: 'pointer',
                        fontWeight: 800,
                        fontSize: '0.7rem',
                        background: reason.is_active ? 'rgba(16, 185, 129, 0.2)' : 'rgba(100, 116, 139, 0.2)',
                        color: reason.is_active ? 'var(--accent-emerald)' : 'var(--text-muted)'
                      }}
                    >
                      {reason.is_active ? 'ON' : 'OFF'}
                    </button>
                    <button type="button" onClick={() => handleDeleteReason(reason.id)} style={{ background: 'none', border: 'none', color: 'var(--accent-rose)', cursor: 'pointer', opacity: 0.75 }}>
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Category 3: KYC Reasons (Ready for future KYC Module) */}
          <div style={{ background: 'rgba(15, 23, 42, 0.65)', border: '1px solid var(--border-color)', borderRadius: '14px', padding: '1.25rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1rem', paddingBottom: '0.65rem', borderBottom: '1px solid var(--border-color)' }}>
              <span style={{ fontWeight: 800, fontSize: '0.9rem', color: 'var(--accent-amber)', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                🆔 KYC Rejection Reasons
              </span>
              <span style={{ fontSize: '0.725rem', color: 'var(--text-muted)', fontWeight: 700 }}>
                {rejectionReasons.filter(r => r.category === 'kyc').length} Presets
              </span>
            </div>

            <form onSubmit={(e) => { e.preventDefault(); handleAddReason('kyc', newKycReasonText, setNewKycReasonText); }} style={{ display: 'flex', gap: '0.5rem', marginBottom: '1rem' }}>
              <input
                type="text"
                className="form-input"
                placeholder="New KYC Rejection Reason..."
                value={newKycReasonText}
                onChange={(e) => setNewKycReasonText(e.target.value)}
                style={{ fontSize: '0.825rem', padding: '0.5rem 0.75rem' }}
              />
              <button type="submit" className="btn-primary" style={{ padding: '0.5rem 0.85rem', fontSize: '0.8rem', whiteSpace: 'nowrap', fontWeight: 800 }}>
                <Plus size={15} /> Add
              </button>
            </form>

            <div className="no-scrollbar" style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem', maxHeight: '250px', overflowY: 'auto' }}>
              {rejectionReasons.filter(r => r.category === 'kyc').map((reason) => (
                <div key={reason.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0.6rem 0.75rem', background: 'rgba(255, 255, 255, 0.03)', border: '1px solid rgba(255, 255, 255, 0.06)', borderRadius: '10px' }}>
                  <span style={{ fontSize: '0.825rem', fontWeight: 600, color: reason.is_active ? '#ffffff' : 'var(--text-dim)', opacity: reason.is_active ? 1 : 0.65 }}>
                    {reason.reason_text}
                  </span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <button
                      type="button"
                      onClick={() => handleToggleReason(reason.id, reason.is_active)}
                      style={{
                        padding: '0.2rem 0.5rem',
                        borderRadius: '12px',
                        border: 'none',
                        cursor: 'pointer',
                        fontWeight: 800,
                        fontSize: '0.7rem',
                        background: reason.is_active ? 'rgba(16, 185, 129, 0.2)' : 'rgba(100, 116, 139, 0.2)',
                        color: reason.is_active ? 'var(--accent-emerald)' : 'var(--text-muted)'
                      }}
                    >
                      {reason.is_active ? 'ON' : 'OFF'}
                    </button>
                    <button type="button" onClick={() => handleDeleteReason(reason.id)} style={{ background: 'none', border: 'none', color: 'var(--accent-rose)', cursor: 'pointer', opacity: 0.75 }}>
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

