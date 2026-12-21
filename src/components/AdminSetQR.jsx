import React, { useState, useEffect } from 'react';
import { QrCode, CheckCircle2, AlertCircle, RefreshCw, Smartphone, CreditCard, Percent, Send, Clock, XCircle, BarChart3, Wallet, DollarSign, History, Eye, X, ChevronLeft, ChevronRight, Power, Image, Zap } from 'lucide-react';
import { fetchQRCodes, fetchActiveQR, setActiveQR, fetchPaymentRequests, fetchQRActivationLogs, getQRServiceStatus, setQRServiceStatus, getQRImageModeStatus, setQRImageModeStatus, supabase } from '../lib/supabase';
import { getCache, setCache, makeCacheKey } from '../lib/queryCache';

export function AdminSetQR() {
  const [qrMode, setQrMode] = useState('instant'); // 'instant' | 't1'
  const initialSetQrCache = getCache(makeCacheKey('admin_set_qr', { mode: 'instant' }));

  const [qrList, setQrList] = useState(() => {
    if (Array.isArray(initialSetQrCache?.qrs) && initialSetQrCache.qrs.length > 0) return initialSetQrCache.qrs;
    const memQrs = getCache('qr_codes');
    if (Array.isArray(memQrs) && memQrs.length > 0) return memQrs;
    try {
      const stored = localStorage.getItem('09pay_qr_codes');
      return stored ? JSON.parse(stored) : [];
    } catch (e) {
      return [];
    }
  });

  const [activeQR, setActiveQRState] = useState(() => {
    if (initialSetQrCache?.active) return initialSetQrCache.active;
    try {
      const stored = localStorage.getItem('09pay_active_qr');
      return stored ? JSON.parse(stored) : null;
    } catch (e) {
      return null;
    }
  });

  const [isServiceOnline, setIsServiceOnline] = useState(() => getQRServiceStatus('instant'));
  const [isImageModeLive, setIsImageModeLive] = useState(() => getQRImageModeStatus('instant'));
  const [paymentRequests, setPaymentRequests] = useState(() => initialSetQrCache?.requests || []);
  const [activationLogs, setActivationLogs] = useState(() => initialSetQrCache?.dbLogs || []);
  
  const [selectedQRId, setSelectedQRId] = useState(() => activeQR?.id || (qrList[0]?.id || ''));
  const [selectedQRDetails, setSelectedQRDetails] = useState(() => {
    if (activeQR?.id) {
      return qrList.find(q => String(q.id) === String(activeQR.id)) || activeQR;
    }
    return qrList[0] || null;
  });

  const [loading, setLoading] = useState(() => qrList.length === 0 && !activeQR);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Auto-clear notification messages after 3 seconds
  useEffect(() => {
    if (successMsg) {
      const timer = setTimeout(() => {
        setSuccessMsg('');
      }, 3000);
      return () => clearTimeout(timer);
    }
  }, [successMsg]);

  useEffect(() => {
    if (errorMsg) {
      const timer = setTimeout(() => {
        setErrorMsg('');
      }, 3000);
      return () => clearTimeout(timer);
    }
  }, [errorMsg]);

  const handleToggleMasterService = async () => {
    const newStatus = !isServiceOnline;
    setIsServiceOnline(newStatus);
    try {
      await setQRServiceStatus(newStatus, qrMode);
      const label = qrMode === 't1' ? 'T+1 QR' : 'Instant QR';
      if (newStatus) {
        setSuccessMsg(`${label} Payment Gateway Service is now ONLINE! Active QR code is live for all users.`);
      } else {
        setErrorMsg('');
        setSuccessMsg(`${label} Payment Gateway Service is now OFFLINE! Users will see the Offline Maintenance screen.`);
      }
    } catch (e) {
      console.error('Error toggling QR service status:', e);
    }
  };

  const handleToggleImageMode = async () => {
    const newMode = !isImageModeLive;
    setIsImageModeLive(newMode);
    try {
      await setQRImageModeStatus(newMode, qrMode);
      const label = qrMode === 't1' ? 'T+1 QR' : 'Instant QR';
      if (newMode) {
        setSuccessMsg(`${label} Image Display Mode set to LIVE QR IMAGE! Users will see the real QR Code image.`);
      } else {
        setErrorMsg('');
        setSuccessMsg(`${label} Image Display Mode set to OFFLINE IMAGE! Users will see the Offline Graphic Image inside QR box.`);
      }
    } catch (e) {
      console.error('Error toggling QR image mode:', e);
    }
  };

  // Pagination State for History Logs Table (10 rows per page)
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 10;

  // Modal State for inspecting specific session transactions
  const [sessionModalData, setSessionModalData] = useState(null);

  const loadData = async (showLoading = false, targetMode = qrMode) => {
    try {
      if (showLoading && qrList.length === 0) setLoading(true);
      const [qrs, currentActive, requests, dbLogs] = await Promise.all([
        fetchQRCodes(),
        fetchActiveQR(targetMode),
        fetchPaymentRequests(),
        fetchQRActivationLogs().catch(() => [])
      ]);

      if (qrs && qrs.length > 0) setQrList(qrs);
      setActiveQRState(currentActive || null);
      if (currentActive) {
        setIsServiceOnline(currentActive.is_service_online !== false);
        setIsImageModeLive(currentActive.is_image_live !== false);
      } else {
        setIsServiceOnline(getQRServiceStatus(targetMode));
        setIsImageModeLive(getQRImageModeStatus(targetMode));
      }
      if (requests) setPaymentRequests(requests);

      // Load persistent local logs as fallback to merge with DB logs
      let localLogs = [];
      try {
        const saved = localStorage.getItem('09pay_activation_logs');
        if (saved) localLogs = JSON.parse(saved);
      } catch (e) {
        console.error('Error parsing local activation logs:', e);
      }

      // Merge DB logs and Local logs (unique by id)
      const mergedLogsMap = new Map();
      (dbLogs || []).forEach(l => mergedLogsMap.set(l.id, l));
      (localLogs || []).forEach(l => {
        if (!mergedLogsMap.has(l.id)) mergedLogsMap.set(l.id, l);
      });

      const finalLogs = Array.from(mergedLogsMap.values());
      finalLogs.sort((a, b) => new Date(b.activated_at || 0) - new Date(a.activated_at || 0));
      setActivationLogs(finalLogs);

      setCache(makeCacheKey('admin_set_qr', { mode: targetMode }), {
        qrs: qrs || [],
        active: currentActive || null,
        requests: requests || [],
        dbLogs: finalLogs
      });

      const qrsToUse = ((qrs && qrs.length > 0) ? qrs : qrList).filter(
        q => String(q.qr_type || 'instant').toLowerCase() === targetMode
      );

      if (currentActive?.id) {
        setSelectedQRId(currentActive.id);
        const currentDetails = qrsToUse.find((q) => String(q.id) === String(currentActive.id));
        setSelectedQRDetails(currentDetails || currentActive);
      } else if (qrsToUse.length > 0) {
        setSelectedQRId(qrsToUse[0].id);
        setSelectedQRDetails(qrsToUse[0]);
      } else {
        setSelectedQRId('');
        setSelectedQRDetails(null);
      }
    } catch (err) {
      console.error('Error loading QR data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData(qrList.length === 0, qrMode);

    const handleUpdate = () => loadData(false, qrMode);
    window.addEventListener('09pay-active-qr-updated', handleUpdate);
    window.addEventListener('09pay-qr-list-updated', handleUpdate);
    window.addEventListener('storage', handleUpdate);

    let bc = null;
    try {
      bc = new BroadcastChannel('09pay_realtime_qr_activation');
      bc.onmessage = () => loadData(false, qrMode);
    } catch (e) {}

    let channel = null;
    if (supabase) {
      channel = supabase
        .channel('admin-set-qr-realtime')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'active_qr_config' }, () => {
          loadData(false, qrMode);
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'qr_activation_logs' }, () => {
          loadData(false, qrMode);
        })
        .subscribe();
    }

    return () => {
      window.removeEventListener('09pay-active-qr-updated', handleUpdate);
      window.removeEventListener('09pay-qr-list-updated', handleUpdate);
      window.removeEventListener('storage', handleUpdate);
      if (bc) bc.close();
      if (channel && supabase) supabase.removeChannel(channel);
    };
  }, [qrMode]);

  const handleDropdownChange = (e) => {
    const id = e.target.value;
    setSelectedQRId(id);
    const found = qrList.find((q) => q.id === id);
    setSelectedQRDetails(found || null);
    setErrorMsg('');
    setSuccessMsg('');
  };

  const handlePublishActiveQR = async () => {
    if (!selectedQRId) {
      setErrorMsg('Please select a QR Code from the dropdown list.');
      return;
    }

    try {
      setSaving(true);
      setErrorMsg('');
      setSuccessMsg('');

      const res = await setActiveQR(selectedQRId, qrMode);
      if (res.success) {
        setActiveQRState(res.activeQR || selectedQRDetails);
        setIsServiceOnline(true);
        setSuccessMsg(`${qrMode === 't1' ? 'T+1 QR' : 'Instant QR'} set to "${selectedQRDetails?.qr_name}"! New activation session row logged below.`);

        const nowIso = new Date().toISOString();
        const newLogRow = res.newLog || {
          id: 'log-' + Date.now(),
          qr_code_id: selectedQRId,
          qr_name: selectedQRDetails?.qr_name || 'QR Code',
          upi_id: selectedQRDetails?.upi_id || '',
          mobile_number: selectedQRDetails?.mobile_number || '',
          qr_percent: selectedQRDetails?.qr_percent || 0,
          qr_type: qrMode,
          status: 'active',
          activated_at: nowIso,
          deactivated_at: null
        };

        // Update local state and localStorage
        setActivationLogs(prevLogs => {
          const deactivatedPrev = prevLogs.map(l => ({
            ...l,
            status: (l.status === 'active' && String(l.qr_type || 'instant').toLowerCase() === qrMode) ? 'inactive' : l.status,
            deactivated_at: (l.status === 'active' && String(l.qr_type || 'instant').toLowerCase() === qrMode) ? nowIso : l.deactivated_at
          }));
          const updated = [newLogRow, ...deactivatedPrev];
          try {
            localStorage.setItem('09pay_activation_logs', JSON.stringify(updated));
          } catch (e) {
            console.error('Error saving local activation logs:', e);
          }
          return updated;
        });

        // Reset to page 1 to see the new active row
        setCurrentPage(1);
      }
    } catch (err) {
      setErrorMsg(err.message || 'Failed to set Active QR');
    } finally {
      setSaving(false);
    }
  };

  // Filter payment requests for the currently selected QR Code & Mode
  const modeRequests = paymentRequests.filter(
    (req) => String(req.qr_type || 'instant').toLowerCase() === qrMode
  );
  const qrPayments = modeRequests.filter(
    (req) => 
      req.qr_code_id === selectedQRId || 
      (selectedQRDetails && req.upi_id === selectedQRDetails.upi_id)
  );

  const approvedReqs = qrPayments.filter((r) => r.status === 'approved');
  const pendingReqs = qrPayments.filter((r) => r.status === 'pending');
  const rejectedReqs = qrPayments.filter((r) => r.status === 'rejected');

  const approvedCount = approvedReqs.length;
  const approvedTotal = approvedReqs.reduce((sum, r) => sum + Number(r.amount || 0), 0);

  const pendingCount = pendingReqs.length;
  const pendingTotal = pendingReqs.reduce((sum, r) => sum + Number(r.amount || 0), 0);

  const rejectedCount = rejectedReqs.length;
  const rejectedTotal = rejectedReqs.reduce((sum, r) => sum + Number(r.amount || 0), 0);

  // Grand Totals across this mode's QR Codes
  const allApprovedReqs = modeRequests.filter((r) => r.status === 'approved');
  const overallTotalGross = allApprovedReqs.reduce((sum, r) => sum + Number(r.amount || 0), 0);
  const overallTotalNet = allApprovedReqs.reduce((sum, r) => sum + Number(r.net_amount || 0), 0);
  const overallTotalCharge = overallTotalGross - overallTotalNet;

  // Build displaying logs list filtered by mode
  const modeQRs = qrList.filter(qr => String(qr.qr_type || 'instant').toLowerCase() === qrMode);
  const modeLogs = activationLogs.filter(l => String(l.qr_type || 'instant').toLowerCase() === qrMode);
  const displayHistoryLogs = modeLogs.length > 0 ? modeLogs : modeQRs.map(qr => ({
    id: qr.id,
    qr_code_id: qr.id,
    qr_name: qr.qr_name,
    upi_id: qr.upi_id,
    mobile_number: qr.mobile_number,
    qr_percent: qr.qr_percent,
    qr_type: qrMode,
    status: activeQR?.id === qr.id ? 'active' : 'inactive',
    activated_at: qr.activated_at || qr.created_at,
    deactivated_at: activeQR?.id === qr.id ? null : qr.created_at
  }));

  // Calculate Pagination (10 rows per page)
  const totalLogs = displayHistoryLogs.length;
  const totalPages = Math.ceil(totalLogs / pageSize) || 1;
  const startIndex = (currentPage - 1) * pageSize;
  const paginatedLogs = displayHistoryLogs.slice(startIndex, startIndex + pageSize);

  // Filter only Enabled (ON) QR codes matching current mode
  const availableQRsForDropdown = modeQRs.filter(
    (qr) => qr.is_enabled !== false && qr.status !== 'inactive' && qr.status !== 'disabled'
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
      {/* Page Header with Instant vs T+1 Mode Tabs */}
      <div className="page-header" style={{ flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h1 className="page-title">Set Active Live QR & Session History</h1>
          <p className="page-subtitle">Manage Instant QR & T+1 Settlement QR (Next Day 11:00 AM) independently</p>
        </div>

        <div className="tab-switch" style={{ width: 'auto', margin: 0, display: 'inline-flex', gap: '0.35rem' }}>
          <button
            type="button"
            className={`tab-btn ${qrMode === 'instant' ? 'active' : ''}`}
            onClick={() => { setQrMode('instant'); setCurrentPage(1); setErrorMsg(''); setSuccessMsg(''); }}
            style={{ padding: '0.5rem 1rem', fontSize: '0.82rem', whiteSpace: 'nowrap' }}
          >
            <Zap size={15} />
            Instant QR
          </button>
          <button
            type="button"
            className={`tab-btn ${qrMode === 't1' ? 'active' : ''}`}
            onClick={() => { setQrMode('t1'); setCurrentPage(1); setErrorMsg(''); setSuccessMsg(''); }}
            style={{
              padding: '0.5rem 1rem',
              fontSize: '0.82rem',
              whiteSpace: 'nowrap',
              background: qrMode === 't1' ? 'linear-gradient(135deg, #f59e0b, #d97706)' : undefined,
              color: qrMode === 't1' ? '#0f172a' : undefined
            }}
          >
            <Clock size={15} />
            T+1 QR (11:00 AM)
          </button>
        </div>
      </div>

      {/* Floating Compact Toast Popup in Top Right Corner (Auto Disappears in 3s) */}
      {(errorMsg || successMsg) && (
        <div 
          style={{
            position: 'fixed',
            top: '85px',
            right: '25px',
            zIndex: 9999,
            display: 'flex',
            alignItems: 'center',
            gap: '0.65rem',
            padding: '0.65rem 1.15rem',
            borderRadius: '12px',
            fontSize: '0.825rem',
            fontWeight: 700,
            color: '#ffffff',
            background: errorMsg ? 'rgba(239, 68, 68, 0.95)' : 'rgba(16, 185, 129, 0.95)',
            boxShadow: '0 10px 25px rgba(0,0,0,0.5), 0 0 15px ' + (errorMsg ? 'rgba(239, 68, 68, 0.4)' : 'rgba(16, 185, 129, 0.4)'),
            backdropFilter: 'blur(12px)',
            maxWidth: '380px',
            lineHeight: '1.4',
            border: errorMsg ? '1px solid rgba(239, 68, 68, 0.5)' : '1px solid rgba(16, 185, 129, 0.5)'
          }}
        >
          {errorMsg ? <AlertCircle size={18} style={{ flexShrink: 0 }} /> : <CheckCircle2 size={18} style={{ flexShrink: 0 }} />}
          <span>{errorMsg || successMsg}</span>
          <button 
            type="button" 
            onClick={() => { setErrorMsg(''); setSuccessMsg(''); }}
            style={{
              background: 'transparent',
              border: 'none',
              color: '#ffffff',
              cursor: 'pointer',
              marginLeft: '0.5rem',
              opacity: 0.8,
              display: 'flex',
              alignItems: 'center'
            }}
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* Main Selection Card with Compact Header Controls */}
      <div className="glass-card" style={{ padding: '1.5rem 1.75rem' }}>
        
        {/* Card Header Row: Title on Left, 2 Mini Toggles + Set Active Button on Right */}
        <div 
          style={{ 
            display: 'flex', 
            justifyContent: 'space-between', 
            alignItems: 'center', 
            flexWrap: 'wrap', 
            gap: '1rem', 
            marginBottom: '1.25rem',
            borderBottom: '1px solid var(--border-color)',
            paddingBottom: '1rem'
          }}
        >
          <h3 style={{ fontSize: '1.15rem', fontWeight: 800, margin: 0, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <QrCode size={20} style={{ color: 'var(--accent-cyan)' }} />
            Select Active QR from Registered QR List
          </h3>

          {/* Right Controls Group: 2 Mini Toggles in 1 Single Row */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'nowrap', flexShrink: 0 }}>
            
            {/* Control 1: Master Service Toggle */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', background: 'rgba(0,0,0,0.2)', padding: '3px 8px', borderRadius: '20px', border: '1px solid var(--border-color)' }}>
              <span style={{ fontSize: '0.75rem', fontWeight: 700, color: isServiceOnline ? '#10b981' : '#f87171', whiteSpace: 'nowrap' }}>
                Service: <strong>{isServiceOnline ? 'ON' : 'OFF'}</strong>
              </span>
              <button
                type="button"
                onClick={handleToggleMasterService}
                style={{
                  width: '32px',
                  height: '18px',
                  borderRadius: '20px',
                  background: isServiceOnline ? '#10b981' : 'rgba(239, 68, 68, 0.4)',
                  border: 'none',
                  padding: '2px',
                  display: 'inline-flex',
                  alignItems: 'center',
                  cursor: 'pointer',
                  transition: 'all 0.2s ease',
                  boxShadow: isServiceOnline ? '0 0 8px rgba(16, 185, 129, 0.5)' : 'none',
                  flexShrink: 0
                }}
                title={isServiceOnline ? 'Click to turn QR Service OFF' : 'Click to turn QR Service ON'}
              >
                <div
                  style={{
                    width: '14px',
                    height: '14px',
                    borderRadius: '50%',
                    background: '#ffffff',
                    boxShadow: '0 1px 3px rgba(0,0,0,0.4)',
                    transform: isServiceOnline ? 'translateX(14px)' : 'translateX(0px)',
                    transition: 'transform 0.2s ease'
                  }}
                />
              </button>
            </div>

            {/* Control 2: QR Image Mode Toggle */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', background: 'rgba(0,0,0,0.2)', padding: '3px 8px', borderRadius: '20px', border: '1px solid var(--border-color)' }}>
              <span style={{ fontSize: '0.75rem', fontWeight: 700, color: isImageModeLive ? '#60a5fa' : '#fbbf24', whiteSpace: 'nowrap' }}>
                Image Mode: <strong>{isImageModeLive ? 'Live' : 'Offline'}</strong>
              </span>
              <button
                type="button"
                onClick={handleToggleImageMode}
                style={{
                  width: '32px',
                  height: '18px',
                  borderRadius: '20px',
                  background: isImageModeLive ? '#3b82f6' : '#f59e0b',
                  border: 'none',
                  padding: '2px',
                  display: 'inline-flex',
                  alignItems: 'center',
                  cursor: 'pointer',
                  transition: 'all 0.2s ease',
                  boxShadow: isImageModeLive ? '0 0 8px rgba(59, 130, 246, 0.5)' : '0 0 8px rgba(245, 158, 11, 0.5)',
                  flexShrink: 0
                }}
                title={isImageModeLive ? 'Click to show Offline Image' : 'Click to show Live QR Image'}
              >
                <div
                  style={{
                    width: '14px',
                    height: '14px',
                    borderRadius: '50%',
                    background: '#ffffff',
                    boxShadow: '0 1px 3px rgba(0,0,0,0.4)',
                    transform: isImageModeLive ? 'translateX(14px)' : 'translateX(0px)',
                    transition: 'transform 0.2s ease'
                  }}
                />
              </button>
            </div>

          </div>
        </div>

        {loading ? (
          <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>
            Loading QR List & Payment Analytics...
          </div>
        ) : modeQRs.length === 0 ? (
          <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>
            No {qrMode === 't1' ? 'T+1 QR' : 'Instant QR'} Codes available in QR List. Please add a {qrMode === 't1' ? 'T+1 QR' : 'Instant QR'} entry in the <strong>QR List</strong> page first!
          </div>
        ) : availableQRsForDropdown.length === 0 ? (
          <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>
            All QR Codes are currently turned <strong>OFF</strong>. Please turn <strong>ON</strong> at least one QR entry in the <strong>QR List</strong> page to activate it here!
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            
            {/* Inline Dropdown Selector & Set Active QR Button Row (Forced Side-by-Side) */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
              <label className="form-label" style={{ marginBottom: 0, fontSize: '0.825rem' }}>Select QR Code Entry</label>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'nowrap' }}>
                <select
                  className="form-input no-icon"
                  value={selectedQRId}
                  onChange={handleDropdownChange}
                  style={{ 
                    cursor: 'pointer', 
                    fontSize: '0.875rem', 
                    fontWeight: 600, 
                    height: '44px', 
                    padding: '0 0.85rem',
                    lineHeight: '44px',
                    width: '380px', 
                    maxWidth: '100%', 
                    flexShrink: 0,
                    boxSizing: 'border-box'
                  }}
                >
                  <option value="" disabled>-- Select an Active QR Code --</option>
                  {availableQRsForDropdown.map((qr) => (
                    <option key={qr.id} value={qr.id}>
                      {qr.qr_name} ({qr.upi_id}) {activeQR?.id === qr.id ? '⭐ [Active Live]' : ''}
                    </option>
                  ))}
                </select>

                <button 
                  type="button"
                  className="btn-primary" 
                  style={{ 
                    height: '44px', 
                    padding: '0 1.25rem', 
                    display: 'inline-flex', 
                    alignItems: 'center', 
                    gap: '0.45rem',
                    fontSize: '0.85rem',
                    fontWeight: 800,
                    borderRadius: '10px',
                    whiteSpace: 'nowrap',
                    width: 'auto',
                    flexShrink: 0,
                    boxSizing: 'border-box'
                  }} 
                  onClick={handlePublishActiveQR}
                  disabled={saving || !selectedQRId}
                >
                  <Send size={15} />
                  {saving ? 'Publishing...' : 'Set Active QR'}
                </button>
              </div>
            </div>

            {/* Auto-Populated QR Details + Side Analytics Section */}
            {selectedQRDetails && (
              <div 
                style={{ 
                  display: 'grid', 
                  gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', 
                  gap: '1.75rem',
                  alignItems: 'stretch'
                }}
              >
                {/* Left Part: QR Metadata & Image */}
                <div 
                  style={{ 
                    background: 'rgba(0, 0, 0, 0.35)', 
                    padding: '1.5rem', 
                    borderRadius: '16px', 
                    border: '1px solid var(--border-color)',
                    display: 'flex',
                    gap: '1.5rem',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    height: '100%',
                    boxSizing: 'border-box'
                  }}
                >
                  {/* QR Image Box */}
                  <div style={{ textAlign: 'center', background: 'white', padding: '12px', borderRadius: '12px', boxShadow: '0 4px 15px rgba(0,0,0,0.4)' }}>
                    <img
                      src={selectedQRDetails.qr_image_url}
                      alt={selectedQRDetails.qr_name}
                      style={{ width: 150, height: 150, objectFit: 'contain' }}
                    />
                    <div style={{ marginTop: '6px', color: '#0f172a', fontWeight: 800, fontSize: '0.8rem' }}>
                      {selectedQRDetails.qr_name}
                    </div>
                  </div>

                  {/* QR Auto-Show Metadata */}
                  <div style={{ flex: 1, minWidth: '200px', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                    <div>
                      <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', display: 'block' }}>QR Name</span>
                      <strong style={{ fontSize: '1.15rem' }}>{selectedQRDetails.qr_name}</strong>
                    </div>

                    <div>
                      <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', display: 'block' }}>UPI ID</span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                        <CreditCard size={16} style={{ color: 'var(--accent-cyan)' }} />
                        <strong style={{ fontSize: '1.05rem', fontFamily: 'var(--font-mono)', color: 'var(--accent-cyan)' }}>
                          {selectedQRDetails.upi_id}
                        </strong>
                      </div>
                    </div>

                    <div>
                      <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', display: 'block' }}>Mobile Number</span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                        <Smartphone size={16} style={{ color: 'var(--accent-emerald)' }} />
                        <strong style={{ fontSize: '1rem', fontFamily: 'var(--font-mono)' }}>
                          {selectedQRDetails.mobile_number}
                        </strong>
                      </div>
                    </div>

                    <div>
                      <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', display: 'block' }}>QR Charge Rate</span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                        <Percent size={16} style={{ color: 'var(--accent-purple)' }} />
                        <strong style={{ fontSize: '1rem' }}>
                          {selectedQRDetails.qr_percent}%
                        </strong>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Right Part (Side Section): Selected QR Payment Totals */}
                <div 
                  style={{ 
                    background: 'rgba(0, 0, 0, 0.35)', 
                    padding: '1.5rem', 
                    borderRadius: '16px', 
                    border: '1px solid var(--border-color)',
                    display: 'flex',
                    flexDirection: 'column',
                    justify: 'space-between',
                    gap: '1rem',
                    height: '100%',
                    boxSizing: 'border-box'
                  }}
                >
                  <h4 style={{ fontSize: '1rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '0.5rem', borderBottom: '1px solid var(--border-color)', paddingBottom: '0.75rem', marginBottom: 0 }}>
                    <BarChart3 size={18} style={{ color: 'var(--accent-cyan)' }} />
                    Selected QR Payment Totals
                  </h4>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                    {/* 🟢 Approved Payments Box */}
                    <div 
                      style={{ 
                        background: 'rgba(16, 185, 129, 0.1)', 
                        border: '1px solid rgba(16, 185, 129, 0.3)', 
                        padding: '0.85rem 1rem', 
                        borderRadius: '12px',
                        display: 'flex',
                        alignItems: 'center',
                        justify: 'space-between'
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                        <CheckCircle2 size={20} style={{ color: 'var(--accent-emerald)' }} />
                        <div>
                          <span style={{ fontSize: '0.75rem', color: 'var(--accent-emerald)', fontWeight: 700, textTransform: 'uppercase' }}>
                            Approved
                          </span>
                          <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                            {approvedCount} Transactions
                          </div>
                        </div>
                      </div>
                      <strong style={{ fontSize: '1.2rem', color: 'var(--accent-emerald)', fontWeight: 800 }}>
                        ₹{approvedTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </strong>
                    </div>

                    {/* 🟡 Pending Payments Box */}
                    <div 
                      style={{ 
                        background: 'rgba(245, 158, 11, 0.1)', 
                        border: '1px solid rgba(245, 158, 11, 0.3)', 
                        padding: '0.85rem 1rem', 
                        borderRadius: '12px',
                        display: 'flex',
                        alignItems: 'center',
                        justify: 'space-between'
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                        <Clock size={20} style={{ color: 'var(--accent-amber)' }} />
                        <div>
                          <span style={{ fontSize: '0.75rem', color: 'var(--accent-amber)', fontWeight: 700, textTransform: 'uppercase' }}>
                            Pending
                          </span>
                          <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                            {pendingCount} Transactions
                          </div>
                        </div>
                      </div>
                      <strong style={{ fontSize: '1.2rem', color: 'var(--accent-amber)', fontWeight: 800 }}>
                        ₹{pendingTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </strong>
                    </div>

                    {/* 🔴 Rejected Payments Box */}
                    <div 
                      style={{ 
                        background: 'rgba(244, 63, 94, 0.1)', 
                        border: '1px solid rgba(244, 63, 94, 0.3)', 
                        padding: '0.85rem 1rem', 
                        borderRadius: '12px',
                        display: 'flex',
                        alignItems: 'center',
                        justify: 'space-between'
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                        <XCircle size={20} style={{ color: 'var(--accent-rose)' }} />
                        <div>
                          <span style={{ fontSize: '0.75rem', color: 'var(--accent-rose)', fontWeight: 700, textTransform: 'uppercase' }}>
                            Rejected
                          </span>
                          <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                            {rejectedCount} Transactions
                          </div>
                        </div>
                      </div>
                      <strong style={{ fontSize: '1.2rem', color: 'var(--accent-rose)', fontWeight: 800 }}>
                        ₹{rejectedTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </strong>
                    </div>
                  </div>
                </div>
              </div>
            )}

          </div>
        )}
      </div>

      {/* OVERALL SUMMARY SECTION: ALL QR CODES COMBINED (ACTIVE + INACTIVE) */}
      <div className="glass-card" style={{ padding: '2rem', display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem', borderBottom: '1px solid var(--border-color)', paddingBottom: '1rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
            <div style={{ padding: '10px', background: 'rgba(99, 102, 241, 0.2)', borderRadius: '12px', color: 'var(--primary)' }}>
              <BarChart3 size={24} />
            </div>
            <div>
              <h3 style={{ fontSize: '1.25rem', fontWeight: 800 }}>All QR Codes Overall Collection & Charges Summary (Active + Inactive Combined)</h3>
              <p style={{ fontSize: '0.875rem', color: 'var(--text-muted)' }}>
                Combined total of all payments received across all registered active & inactive QR codes
              </p>
            </div>
          </div>

          {activeQR && (
            <span className="role-tag user" style={{ textTransform: 'none', padding: '6px 14px', fontSize: '0.85rem' }}>
              ⭐ Live Active: {activeQR.qr_name}
            </span>
          )}
        </div>

        <div className="grid-cards" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' }}>
          {/* 1. Overall Total Payments Received */}
          <div style={{ background: 'rgba(0, 0, 0, 0.3)', padding: '1.25rem', borderRadius: '14px', border: '1px solid var(--border-color)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
              <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)', fontWeight: 600 }}>Overall Payments Received</span>
              <DollarSign size={18} style={{ color: 'var(--accent-cyan)' }} />
            </div>
            <div style={{ fontSize: '1.5rem', fontWeight: 800, color: 'var(--text-main)' }}>
              ₹{overallTotalGross.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </div>
            <span style={{ fontSize: '0.75rem', color: 'var(--accent-emerald)' }}>
              {allApprovedReqs.length} Approved Payments (All QRs)
            </span>
          </div>

          {/* 2. Overall Total QR Charge Earned */}
          <div style={{ background: 'rgba(0, 0, 0, 0.3)', padding: '1.25rem', borderRadius: '14px', border: '1px solid var(--border-color)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
              <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)', fontWeight: 600 }}>Overall QR Charge Earned</span>
              <Percent size={18} style={{ color: 'var(--accent-purple)' }} />
            </div>
            <div style={{ fontSize: '1.5rem', fontWeight: 800, color: 'var(--accent-purple)' }}>
              ₹{overallTotalCharge.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </div>
            <span style={{ fontSize: '0.75rem', color: 'var(--text-dim)' }}>
              Deducted Fee Amount (All QRs)
            </span>
          </div>

          {/* 3. Overall Net Credited to Wallets */}
          <div style={{ background: 'rgba(0, 0, 0, 0.3)', padding: '1.25rem', borderRadius: '14px', border: '1px solid var(--border-color)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
              <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)', fontWeight: 600 }}>Overall Net Credited</span>
              <Wallet size={18} style={{ color: 'var(--accent-emerald)' }} />
            </div>
            <div style={{ fontSize: '1.5rem', fontWeight: 800, color: 'var(--accent-emerald)' }}>
              ₹{overallTotalNet.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </div>
            <span style={{ fontSize: '0.75rem', color: 'var(--text-dim)' }}>
              User Wallets Balance (All QRs)
            </span>
          </div>

          {/* 4. Total QR Codes Count */}
          <div style={{ background: 'rgba(0, 0, 0, 0.3)', padding: '1.25rem', borderRadius: '14px', border: '1px solid var(--border-color)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
              <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)', fontWeight: 600 }}>Total Registered QRs</span>
              <QrCode size={18} style={{ color: 'var(--accent-cyan)' }} />
            </div>
            <div style={{ fontSize: '1.5rem', fontWeight: 800, color: 'var(--accent-cyan)' }}>
              {qrList.length} QRs
            </div>
            <span style={{ fontSize: '0.75rem', color: 'var(--text-dim)' }}>
              {activeQR ? '1 Active Live' : '0 Active'}
            </span>
          </div>
        </div>
      </div>

      {/* SEPARATE HISTORY ROW FOR EVERY ACTIVATION / DEACTIVATION SESSION WITH 10-ITEM PAGINATION */}
      <div className="glass-card table-card">
        <div className="table-controls" style={{ padding: '1.5rem 2rem 1rem 2rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
          <div>
            <h3 style={{ fontSize: '1.25rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
              <History size={22} style={{ color: 'var(--accent-cyan)' }} />
              QR Activation Sessions History Logs ({totalLogs} Total Sessions)
            </h3>
            <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginTop: '4px' }}>
              Every activation session logs a separate row below with exact timeframe payments. 10 sessions per page.
            </p>
          </div>

          {/* Pagination Counter Info */}
          <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)', fontWeight: 600 }}>
            Showing {totalLogs > 0 ? startIndex + 1 : 0} to {Math.min(startIndex + pageSize, totalLogs)} of {totalLogs} sessions
          </div>
        </div>

        <div className="table-responsive">
          {displayHistoryLogs.length === 0 ? (
            <div style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-muted)' }}>
              No activation history records logged yet. Select a QR code above and click <strong>"Set as Active Live QR"</strong>!
            </div>
          ) : (
            <table className="custom-table">
              <thead>
                <tr>
                  <th>Session Status</th>
                  <th>QR Name & Mobile</th>
                  <th>UPI ID</th>
                  <th>Activated Date & Time</th>
                  <th>Deactivated Date & Time</th>
                  <th>QR Charge %</th>
                  <th>Session Gross (₹)</th>
                  <th>Session Fee (₹)</th>
                  <th>Session Net (₹)</th>
                  <th>Requests Breakdown</th>
                </tr>
              </thead>
              <tbody>
                {paginatedLogs.map((log, index) => {
                  const isSessionActive = log.status === 'active';

                  // Filter payment requests strictly for this activation session
                  const requestsForSession = paymentRequests.filter((r) => {
                    if (r.activation_log_id && log.id && r.activation_log_id === log.id) {
                      return true;
                    }

                    const isSameQR = (r.qr_code_id === log.qr_code_id || r.upi_id === log.upi_id);
                    if (!isSameQR) return false;

                    if (log.activated_at) {
                      const logStart = new Date(log.activated_at).getTime() - 60000;
                      const logEnd = log.deactivated_at ? (new Date(log.deactivated_at).getTime() + 60000) : (Date.now() + 60000);
                      const reqTime = r.created_at ? new Date(r.created_at).getTime() : 0;

                      if (reqTime > 0) {
                        return reqTime >= logStart && reqTime <= logEnd;
                      }
                    }

                    return true;
                  });

                  const approvedForSession = requestsForSession.filter((r) => r.status === 'approved');
                  const pendingForSession = requestsForSession.filter((r) => r.status === 'pending');
                  const rejectedForSession = requestsForSession.filter((r) => r.status === 'rejected');

                  const grossTotal = approvedForSession.reduce((sum, r) => sum + Number(r.amount || 0), 0);
                  const netTotal = approvedForSession.reduce((sum, r) => sum + Number(r.net_amount || 0), 0);
                  const feeTotal = grossTotal - netTotal;

                  return (
                    <tr 
                      key={log.id || index}
                      style={{
                        background: isSessionActive ? 'rgba(16, 185, 129, 0.06)' : 'transparent'
                      }}
                    >
                      {/* Session Status */}
                      <td>
                        {isSessionActive ? (
                          <span className="role-tag user" style={{ textTransform: 'none', background: 'rgba(16, 185, 129, 0.2)', color: 'var(--accent-emerald)', borderColor: 'rgba(16, 185, 129, 0.4)' }}>
                            ⭐ Currently Active
                          </span>
                        ) : (
                          <span className="role-tag" style={{ textTransform: 'none', background: 'rgba(244, 63, 94, 0.1)', color: 'var(--accent-rose)', borderColor: 'rgba(244, 63, 94, 0.3)' }}>
                            Deactivated
                          </span>
                        )}
                      </td>

                      {/* QR Name & Mobile */}
                      <td>
                        <div style={{ fontWeight: 800, color: 'var(--text-main)' }}>{log.qr_name}</div>
                        <span style={{ fontSize: '0.75rem', color: 'var(--text-dim)', fontFamily: 'var(--font-mono)' }}>{log.mobile_number}</span>
                      </td>

                      {/* UPI ID */}
                      <td style={{ fontFamily: 'var(--font-mono)', fontWeight: 700, color: 'var(--accent-cyan)' }}>
                        {log.upi_id}
                      </td>

                      {/* Activated Date & Time */}
                      <td style={{ fontSize: '0.8rem', color: 'var(--accent-emerald)', fontWeight: 700 }}>
                        {log.activated_at ? new Date(log.activated_at).toLocaleString('en-GB') : 'N/A'}
                      </td>

                      {/* Deactivated Date & Time */}
                      <td style={{ fontSize: '0.8rem', color: isSessionActive ? 'var(--accent-emerald)' : 'var(--accent-rose)', fontWeight: 600 }}>
                        {isSessionActive ? (
                          <span style={{ fontStyle: 'italic' }}>Live Active Now</span>
                        ) : log.deactivated_at ? (
                          new Date(log.deactivated_at).toLocaleString('en-GB')
                        ) : (
                          'Deactivated'
                        )}
                      </td>

                      {/* QR Charge Rate % */}
                      <td style={{ fontWeight: 700, color: 'var(--accent-purple)' }}>
                        {log.qr_percent}%
                      </td>

                      {/* Approved Payments Gross Total */}
                      <td style={{ fontWeight: 800, fontSize: '1.05rem', color: 'var(--text-main)' }}>
                        ₹{grossTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </td>

                      {/* QR Fee Earned */}
                      <td style={{ fontWeight: 800, color: 'var(--accent-purple)' }}>
                        ₹{feeTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </td>

                      {/* Net Credited */}
                      <td style={{ fontWeight: 800, color: 'var(--accent-emerald)' }}>
                        ₹{netTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </td>

                      {/* Requests Breakdown Badges */}
                      <td>
                        <div style={{ display: 'flex', gap: '0.4rem', fontSize: '0.75rem' }}>
                          <span style={{ color: 'var(--accent-emerald)', fontWeight: 700 }}>
                            {approvedForSession.length} App
                          </span>
                          <span style={{ color: 'var(--text-dim)' }}>|</span>
                          <span style={{ color: 'var(--accent-amber)', fontWeight: 700 }}>
                            {pendingForSession.length} Pend
                          </span>
                          <span style={{ color: 'var(--text-dim)' }}>|</span>
                          <span style={{ color: 'var(--accent-rose)', fontWeight: 700 }}>
                            {rejectedForSession.length} Rej
                          </span>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        {/* 10-Item Pagination Controls Footer */}
        {totalPages > 1 && (
          <div 
            style={{ 
              padding: '1rem 2rem', 
              borderTop: '1px solid var(--border-color)', 
              display: 'flex', 
              alignItems: 'center', 
              justify: 'space-between',
              flexWrap: 'wrap',
              gap: '1rem'
            }}
          >
            <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
              Page <strong>{currentPage}</strong> of <strong>{totalPages}</strong> ({totalLogs} Total Session Rows)
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <button 
                className="btn-secondary" 
                style={{ padding: '0.4rem 0.8rem', fontSize: '0.85rem' }}
                onClick={() => setCurrentPage(prev => Math.max(prev - 1, 1))}
                disabled={currentPage === 1}
              >
                <ChevronLeft size={16} />
                Previous
              </button>

              {Array.from({ length: totalPages }, (_, i) => i + 1).map(p => (
                <button
                  key={p}
                  className={p === currentPage ? 'btn-primary' : 'btn-secondary'}
                  style={{ padding: '0.4rem 0.75rem', fontSize: '0.85rem', minWidth: '36px' }}
                  onClick={() => setCurrentPage(p)}
                >
                  {p}
                </button>
              ))}

              <button 
                className="btn-secondary" 
                style={{ padding: '0.4rem 0.8rem', fontSize: '0.85rem' }}
                onClick={() => setCurrentPage(prev => Math.min(prev + 1, totalPages))}
                disabled={currentPage === totalPages}
              >
                Next
                <ChevronRight size={16} />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* SESSION TRANSACTIONS INSPECTOR MODAL */}
      {sessionModalData && (
        <div className="modal-backdrop">
          <div className="glass-card modal-container" style={{ maxWidth: '850px', width: '90%' }}>
            <div className="modal-header">
              <div>
                <h3 style={{ fontSize: '1.25rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <History size={20} style={{ color: 'var(--accent-cyan)' }} />
                  Session Payment History: {sessionModalData.log.qr_name}
                </h3>
                <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                  UPI: <strong style={{ color: 'var(--accent-cyan)', fontFamily: 'var(--font-mono)' }}>{sessionModalData.log.upi_id}</strong> • 
                  Timeframe: <strong style={{ color: 'var(--accent-emerald)' }}>{new Date(sessionModalData.log.activated_at).toLocaleString('en-GB')}</strong> to <strong style={{ color: sessionModalData.log.status === 'active' ? 'var(--accent-emerald)' : 'var(--accent-rose)' }}>{sessionModalData.log.status === 'active' ? 'Live Active Now' : new Date(sessionModalData.log.deactivated_at).toLocaleString('en-GB')}</strong>
                </span>
              </div>
              <button className="btn-close" onClick={() => setSessionModalData(null)}>
                <X size={20} />
              </button>
            </div>

            <div className="modal-body">
              {sessionModalData.requests.length === 0 ? (
                <div style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                  No payment transactions were received during this specific activation session timeframe ({new Date(sessionModalData.log.activated_at).toLocaleString('en-GB')} to {sessionModalData.log.deactivated_at ? new Date(sessionModalData.log.deactivated_at).toLocaleString('en-GB') : 'Now'}).
                </div>
              ) : (
                <div className="table-responsive">
                  <table className="custom-table">
                    <thead>
                      <tr>
                        <th>User Name & Mobile</th>
                        <th>12-Digit UTR Number</th>
                        <th>Amount (Gross ₹)</th>
                        <th>Charge Fee (₹)</th>
                        <th>Net Credited (₹)</th>
                        <th>Status</th>
                        <th>Date & Time</th>
                      </tr>
                    </thead>
                    <tbody>
                      {sessionModalData.requests.map((req) => {
                        const isApproved = req.status === 'approved';
                        const isRejected = req.status === 'rejected';

                        return (
                          <tr key={req.id}>
                            <td>
                              <div style={{ fontWeight: 700 }}>{req.user_name}</div>
                              <span style={{ fontSize: '0.75rem', color: 'var(--text-dim)', fontFamily: 'var(--font-mono)' }}>{req.user_mobile}</span>
                            </td>
                            <td style={{ fontFamily: 'var(--font-mono)', fontWeight: 700, color: 'var(--accent-cyan)' }}>
                              {req.utr_number}
                            </td>
                            <td style={{ fontWeight: 800 }}>
                              ₹{Number(req.amount).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                            </td>
                            <td style={{ color: 'var(--accent-purple)', fontWeight: 600 }}>
                              {isApproved ? `₹${(Number(req.amount) - Number(req.net_amount)).toFixed(2)}` : '-'}
                            </td>
                            <td style={{ fontWeight: 800, color: isApproved ? 'var(--accent-emerald)' : 'var(--text-dim)' }}>
                              {isApproved ? `+₹${Number(req.net_amount).toFixed(2)}` : '-'}
                            </td>
                            <td>
                              <span 
                                className="role-tag"
                                style={{
                                  background: isApproved ? 'rgba(16, 185, 129, 0.2)' : isRejected ? 'rgba(244, 63, 94, 0.2)' : 'rgba(245, 158, 11, 0.2)',
                                  color: isApproved ? 'var(--accent-emerald)' : isRejected ? 'var(--accent-rose)' : 'var(--accent-amber)',
                                  borderColor: isApproved ? 'rgba(16, 185, 129, 0.4)' : isRejected ? 'rgba(244, 63, 94, 0.4)' : 'rgba(245, 158, 11, 0.4)'
                                }}
                              >
                                {req.status.toUpperCase()}
                              </span>
                            </td>
                            <td style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                              {req.created_at ? new Date(req.created_at).toLocaleString('en-GB') : 'N/A'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="modal-footer">
              <button className="btn-secondary" onClick={() => setSessionModalData(null)}>
                Close Window
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
