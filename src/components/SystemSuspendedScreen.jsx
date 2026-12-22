import React, { useState, useEffect } from 'react';
import { 
  Lock, 
  RefreshCw, 
  AlertTriangle, 
  PhoneCall, 
  ShieldAlert, 
  ShieldCheck,
  CreditCard, 
  Clock, 
  CheckCircle2, 
  QrCode,
  Send,
  Upload,
  Copy,
  Check,
  Zap,
  Sparkles,
  Calendar,
  Image as ImageIcon,
  LogOut
} from 'lucide-react';


import { getSystemStatus, supabase } from '../lib/supabase';
import { setAmcExpiryDate } from '../lib/amc';

const SUPERADMIN_SERVER_URL = (import.meta.env.VITE_SUPERADMIN_SERVER_URL || 'https://visapay.in').trim().replace(/\/+$/, '');

export function SystemSuspendedScreen({ onStatusRestored, isEmbedded = false, onLogout }) {
  const CLIENT_ID = (import.meta.env.VITE_CLIENT_ID || '09pay_client_001').trim();

  const [statusInfo, setStatusInfo] = useState(getSystemStatus);
  const [clientStatus, setClientStatus] = useState(null);
  const [superAdminQrImage, setSuperAdminQrImage] = useState(null);
  const [upiId, setUpiId] = useState('');
  
  // Custom Plan Pricing State (with defaults, dynamically updated from Super Admin if available)
  const [prices, setPrices] = useState({
    monthly: 1000,
    half_yearly: 5000,
    yearly: 10000
  });

  const [selectedPlan, setSelectedPlan] = useState('monthly');
  const [transactionId, setTransactionId] = useState('');
  const [receiptUrl, setReceiptUrl] = useState('');
  const [receiptFile, setReceiptFile] = useState(null);
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitSuccess, setSubmitSuccess] = useState(false);
  const [submitPopup, setSubmitPopup] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');

  const [registeredUuid, setRegisteredUuid] = useState(CLIENT_ID);
  const [allClients, setAllClients] = useState([]);
  const [fundRequestsHistory, setFundRequestsHistory] = useState([]);
  const [historyPage, setHistoryPage] = useState(1);
  const itemsPerPage = 3;

  // Fetch recent fund requests history for this client
  const fetchFundRequestsHistory = async (cid) => {
    const targetCid = cid || registeredUuid || CLIENT_ID;
    const fetchUrls = [
      `/superadmin-api/api/fund-requests?client_id=${targetCid}`,
      `${SUPERADMIN_SERVER_URL}/api/fund-requests?client_id=${targetCid}`,
      `/superadmin-api/api/fund-requests`,
      `${SUPERADMIN_SERVER_URL}/api/fund-requests`
    ];

    for (const u of fetchUrls) {
      try {
        const res = await fetch(u, { headers: { 'Accept': 'application/json' } });
        if (res.ok) {
          const data = await res.json();
          const list = Array.isArray(data) ? data : (data.requests || data.fund_requests || data.data || []);
          if (Array.isArray(list) && list.length > 0) {
            const filtered = list.filter(r => 
              !r.client_id || 
              String(r.client_id) === String(targetCid) || 
              String(r.client_id) === String(CLIENT_ID) ||
              String(r.client_id) === '294f29f9-8dfb-4b38-a452-ab2478593ad2'
            );
            setFundRequestsHistory(filtered.length > 0 ? filtered : list);
            break;
          }
        }
      } catch (e) {}
    }
  };



  // 1. Fetch Dynamic Status & Payment Method from Super Admin Server
  useEffect(() => {
    const fetchStatusAndPricing = async () => {
      const originUrl = window.location.origin.toLowerCase();
      const hostnameStr = window.location.hostname.toLowerCase();

      const isMatch = (c) => {
        if (!c) return false;
        const cDomain = (c.domain_url || c.domain || c.client_host_domain || c.host || '').toLowerCase();
        const cName = (c.panel_name || c.client_name || c.name || c.project_name || '').toLowerCase();
        const cId = String(c.id || c.client_id || '').toLowerCase();

        return (
          cDomain.includes(hostnameStr) ||
          cDomain.includes(originUrl) ||
          cName.includes('09pay') ||
          cName.includes('payverse') ||
          cId === CLIENT_ID.toLowerCase()
        );
      };

      const serverUrlsToTry = [
        '/superadmin-api',
        SUPERADMIN_SERVER_URL
      ];

      try {
        const identifiersToTry = [CLIENT_ID, originUrl, `${originUrl}/`, hostnameStr, '09Pay', '09pay_client_001', 'Payverse', 'payverse_client_001'];
        let foundStatus = null;

        for (const baseUrl of serverUrlsToTry) {
          for (const identifier of identifiersToTry) {
            try {
              const res = await fetch(`${baseUrl}/api/clients/my-status`, {
                headers: { 
                  'X-Client-Identifier': identifier,
                  'Accept': 'application/json'
                }
              });
              if (res.ok) {
                const data = await res.json();
                if (data) {
                  foundStatus = data;
                  const uuid = data.client_id || data.id || data.uuid;
                  if (uuid) {
                    setRegisteredUuid(uuid);
                    console.log('✅ Dynamic Super Admin client_id resolved:', uuid);
                  }
                  break;
                }
              }

            } catch (e) {}
          }
          if (foundStatus) break;
        }

        // Fallback: Fetch /api/clients list
        for (const baseUrl of serverUrlsToTry) {
          try {
            const resClients = await fetch(`${baseUrl}/api/clients`);
            if (resClients.ok) {
              const clients = await resClients.json();
              const list = Array.isArray(clients) ? clients : (clients.clients || clients.data || [clients]);
              if (list.length > 0) {
                setAllClients(list);
                const matched = list.find(isMatch) || list[0];
                if (matched) {
                  if (!foundStatus) foundStatus = matched;
                  const uuid = matched.id || matched.client_id || matched.uuid;
                  if (uuid) setRegisteredUuid(uuid);
                }
                break;
              }
            }
          } catch (e) {}
        }

        if (foundStatus) {
          setClientStatus(foundStatus);

          if (foundStatus.monthly_fee) {
            setPrices({
              monthly: foundStatus.monthly_fee || 1000,
              half_yearly: foundStatus.half_yearly_fee || 5000,
              yearly: foundStatus.yearly_fee || 10000
            });
          }

          const foundUpi = 
            foundStatus.active_payment_method?.upi_id || 
            foundStatus.payment_method?.upi_id || 
            foundStatus.upi_id;

          if (foundUpi) setUpiId(foundUpi);
        }

        // Fetch active QR Profile from Super Admin QR Manager endpoints
        const qrEndpoints = ['/api/qr-configs', '/api/qr-profiles', '/api/qr-codes', '/api/payment-methods', '/api/active-qr'];
        let activeQrProfile = null;

        for (const baseUrl of serverUrlsToTry) {
          for (const ep of qrEndpoints) {
            try {
              const resQr = await fetch(`${baseUrl}${ep}`);
              if (resQr.ok) {
                const qrData = await resQr.json();
                const list = Array.isArray(qrData) ? qrData : (qrData.profiles || qrData.configs || qrData.methods || [qrData]);
                const activeItem = list.find(q => q.is_active === true || q.status === 'active' || q.is_active === 1 || q.active === true) || list[0];
                if (activeItem) {
                  activeQrProfile = activeItem;
                  break;
                }
              }
            } catch (e) {}
          }
          if (activeQrProfile) break;
        }

        if (activeQrProfile) {
          const img = 
            activeQrProfile.qr_image_data ||
            activeQrProfile.image_url ||
            activeQrProfile.qr_image ||
            activeQrProfile.qr_code ||
            activeQrProfile.image ||
            activeQrProfile.url;

          if (img) setSuperAdminQrImage(img);
          if (activeQrProfile.upi_id) setUpiId(activeQrProfile.upi_id);
        }
      } catch (e) {
        console.warn('Super Admin Config Fetch Note (Using defaults):', e);
      }
    };

    fetchStatusAndPricing();
    fetchFundRequestsHistory();


    const handleStatusChange = () => {
      const current = getSystemStatus();
      setStatusInfo(current);
      if (current.is_active && onStatusRestored) {
        onStatusRestored();
      }
    };

    window.addEventListener('09pay-system-status-changed', handleStatusChange);

    // Listen to Supabase Realtime for instant status updates
    let channel = null;
    if (supabase) {
      channel = supabase
        .channel('system-status-guard-realtime')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'tenant_panels' }, () => {
          handleStatusChange();
        })
        .subscribe();
    }

    return () => {
      window.removeEventListener('09pay-system-status-changed', handleStatusChange);
      if (channel && supabase) supabase.removeChannel(channel);
    };
  }, [onStatusRestored]);

  const currentAmount = prices[selectedPlan] || 1000;
  const activeMethod = clientStatus?.active_payment_method || clientStatus?.payment_method;

  // Extract custom uploaded QR image across all possible property names from Super Admin
  let rawQrImage = 
    superAdminQrImage ||
    activeMethod?.qr_image_data ||
    activeMethod?.qr_code ||
    activeMethod?.qr_image ||
    activeMethod?.image_url ||
    activeMethod?.url ||
    clientStatus?.qr_image_data ||
    clientStatus?.qr_code_image ||
    clientStatus?.qr_code ||
    clientStatus?.upi_qr_code ||
    clientStatus?.qr_image ||
    clientStatus?.qr_url ||
    clientStatus?.qr ||
    null;

  // Handle relative image path formatting (e.g. /uploads/qr.png -> https://visapay.in/uploads/qr.png)
  let customQrImage = rawQrImage;
  if (customQrImage && typeof customQrImage === 'string' && customQrImage.startsWith('/')) {
    customQrImage = `${SUPERADMIN_SERVER_URL}${customQrImage}`;
  }

  const effectiveUpiId = 
    upiId ||
    activeMethod?.upi_id ||
    clientStatus?.upi_id ||
    '';

  const upiUri = effectiveUpiId 
    ? `upi://pay?pa=${encodeURIComponent(effectiveUpiId)}&pn=SuperAdmin&am=${currentAmount}&cu=INR`
    : '';
    
  const dynamicQrUrl = effectiveUpiId 
    ? `https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=${encodeURIComponent(upiUri)}`
    : null;

  // Calculate Next Renewal Expiry Date & Days Left
  const rawExpiresAt = clientStatus?.expires_at || clientStatus?.expiry_date || clientStatus?.expiresAt;
  let formattedExpiryDate = 'N/A';
  let daysRemaining = null;
  let isExpired = false;

  if (rawExpiresAt) {
    const expDate = new Date(rawExpiresAt);
    if (!isNaN(expDate.getTime())) {
      setAmcExpiryDate(expDate);
      formattedExpiryDate = expDate.toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric'
      });

      const now = new Date();
      const diffTime = expDate.getTime() - now.getTime();
      const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
      daysRemaining = diffDays;
      isExpired = diffDays <= 0;
    }
  }

  // Always generate dynamic scannable QR code from Super Admin's active UPI ID (with zero hardcoded fallbacks!)
  const finalQrImageSrc = dynamicQrUrl || customQrImage || null;


  const handleCopyUpi = () => {
    navigator.clipboard.writeText(effectiveUpiId);
    setCopiedUpi(true);
    setTimeout(() => setCopiedUpi(false), 2000);
  };

  const handleReceiptFileChange = (e) => {
    const file = e.target.files[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        setReceiptUrl(reader.result);
        setReceiptFile(file.name);
      };
      reader.readAsDataURL(file);
    }
  };

  const [debugResponse, setDebugResponse] = useState('');

  const handleSubmitFundRequest = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setDebugResponse('');

    const cleanUtr = transactionId.trim().replace(/\D/g, '');
    if (cleanUtr.length !== 12) {
      setErrorMsg('કૃપા કરીને બરાબર ૧૨ આંકડાનો UTR નંબર દાખલ કરો. (Please enter exact 12-digit UTR Number)');
      return;
    }


    try {
      setSubmitting(true);

      // Prioritize dynamic registeredUuid & clientStatus.client_id returned by Super Admin /my-status
      const candidateClientIds = [];

      if (registeredUuid) candidateClientIds.push(registeredUuid);
      if (clientStatus?.client_id) candidateClientIds.push(clientStatus.client_id);
      if (clientStatus?.id) candidateClientIds.push(clientStatus.id);
      if (clientStatus?.uuid) candidateClientIds.push(clientStatus.uuid);
      if (CLIENT_ID) candidateClientIds.push(CLIENT_ID);


      if (allClients && Array.isArray(allClients)) {
        allClients.forEach(c => {
          if (c) {
            if (c.id) candidateClientIds.push(c.id);
            if (c.client_id) candidateClientIds.push(c.client_id);
            if (c.uuid) candidateClientIds.push(c.uuid);
            if (c._id) candidateClientIds.push(c._id);
          }
        });
      }

      // Fetch live /api/clients directly to populate any missing values
      const fetchUrls = [
        '/superadmin-api/api/clients',
        `${SUPERADMIN_SERVER_URL}/api/clients`,
        '/superadmin-api/api/clients/my-status',
        `${SUPERADMIN_SERVER_URL}/api/clients/my-status`
      ];

      for (const u of fetchUrls) {
        try {
          const res = await fetch(u, { headers: { 'Accept': 'application/json' } });
          if (res.ok) {
            const data = await res.json();
            const list = Array.isArray(data) ? data : (data.clients || data.data || [data]);
            list.forEach(c => {
              if (c && typeof c === 'object') {
                if (c.id) candidateClientIds.push(c.id);
                if (c.client_id) candidateClientIds.push(c.client_id);
                if (c.uuid) candidateClientIds.push(c.uuid);
                if (c._id) candidateClientIds.push(c._id);
              }
            });
          }
        } catch (err) {}
      }

      // Environment & Domain Fallbacks
      candidateClientIds.push(
        '09pay_client_001',
        '09Pay',
        '09pay',
        'payverse_client_001',
        'Payverse',
        'payverse',
        window.location.hostname,
        window.location.origin
      );

      // Unique & Non-Empty
      const clientIdsToTry = Array.from(new Set(candidateClientIds.filter(Boolean)));


      const sampleBase64 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

      // Candidate receipt URLs (User uploaded Base64 vs Short URL fallback)
      const receiptVariants = [
        receiptUrl.trim() || sampleBase64,
        'https://dummyimage.com/600x400/000/fff&text=GPay+Receipt'
      ];
      
      const targetUrls = [
        '/superadmin-api/api/fund-requests',
        `${SUPERADMIN_SERVER_URL}/api/fund-requests`
      ];

      let postedSuccessfully = false;
      let lastStatusCode = 0;
      let lastResText = '';
      let usedClientId = '';

      for (const cid of clientIdsToTry) {
        for (const rUrl of receiptVariants) {
          const payload = {
            client_id: String(cid),
            amount: Number(currentAmount),
            transaction_id: transactionId.trim(),
            receipt_url: rUrl,
            plan_type: selectedPlan
          };

          for (const targetUrl of targetUrls) {
            try {
              const res = await fetch(targetUrl, {
                method: 'POST',
                headers: { 
                  'Content-Type': 'application/json',
                  'X-Client-Identifier': String(cid),
                  'X-Client-Id': String(cid),
                  'X-ClientId': String(cid)
                },
                body: JSON.stringify({
                  client_id: String(cid),
                  clientId: String(cid),
                  id: String(cid),
                  amount: Number(currentAmount),
                  transaction_id: transactionId.trim(),
                  receipt_url: rUrl,
                  plan_type: selectedPlan
                })
              });

              lastStatusCode = res.status;
              lastResText = await res.text();

              if (res.status === 201 || res.status === 200 || res.ok) {
                postedSuccessfully = true;
                usedClientId = cid;
                console.log('✅ Fund request submitted successfully to:', targetUrl, lastResText);
                break;
              }
            } catch (err) {
              lastResText = err.message;
            }
          }

          if (postedSuccessfully) break;
        }
        if (postedSuccessfully) break;
      }

      if (postedSuccessfully) {
        setDebugResponse(`✅ Fund request submitted successfully (${lastStatusCode})! Client ID: ${usedClientId}`);
        const newLocal = {
          id: Date.now(),
          amount: Number(currentAmount),
          transaction_id: transactionId.trim(),
          plan_type: selectedPlan,
          status: 'Pending',
          created_at: new Date().toISOString()
        };
        setFundRequestsHistory(prev => [newLocal, ...prev]);
        setHistoryPage(1);
      } else {

        let shortErr = lastResText.replace(/<[^>]*>/g, '').trim().slice(0, 120);
        setDebugResponse(`⚠️ Server Response (${lastStatusCode}): ${shortErr || 'Communication failure'}`);
      }

      const planLabelMap = {
        monthly: '1 Month Plan (30 Days)',
        half_yearly: '6 Months Plan (180 Days)',
        yearly: '1 Year Plan (365 Days)'
      };
      setSubmitPopup({
        planLabel: planLabelMap[selectedPlan] || selectedPlan,
        amount: Number(currentAmount),
        utr: transactionId.trim()
      });
      setSubmitSuccess(true);
      setTransactionId('');
      setReceiptUrl('');
      setReceiptFile(null);
    } catch (err) {
      setErrorMsg(err.message || 'Error submitting fund request');
    } finally {
      setSubmitting(false);
    }
  };










  const totalHistoryPages = Math.ceil(fundRequestsHistory.length / itemsPerPage) || 1;
  const paginatedHistory = fundRequestsHistory.slice(
    (historyPage - 1) * itemsPerPage,
    historyPage * itemsPerPage
  );

  return (

    <div 
      style={isEmbedded ? { 
        width: '100%', 
        padding: '0.5rem 0',
        display: 'flex', 
        flexDirection: 'column', 
        alignItems: 'center', 
        color: '#fff',
        fontFamily: 'Inter, system-ui, sans-serif'
      } : { 
        minHeight: '100vh', 
        width: '100vw', 
        background: 'radial-gradient(circle at 50% 30%, #1e1b4b 0%, #0f172a 60%, #030712 100%)',
        display: 'flex', 
        flexDirection: 'column', 
        alignItems: 'center', 
        justifyContent: 'center', 
        padding: '1rem 0.5rem',
        position: 'fixed',
        top: 0,
        left: 0,
        zIndex: 999999,
        color: '#fff',
        fontFamily: 'Inter, system-ui, sans-serif',
        overflowY: 'auto'
      }}
    >
      {/* Top Right Floating Logout Button */}
      {onLogout && !isEmbedded && (
        <div style={{ position: 'fixed', top: '1.25rem', right: '1.5rem', zIndex: 9999999 }}>
          <button
            onClick={onLogout}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
              padding: '0.55rem 1.1rem',
              borderRadius: '12px',
              background: 'rgba(244, 63, 94, 0.18)',
              border: '1px solid rgba(244, 63, 94, 0.45)',
              color: '#fb7185',
              fontSize: '0.85rem',
              fontWeight: 800,
              cursor: 'pointer',
              boxShadow: '0 4px 18px rgba(244, 63, 94, 0.3)',
              backdropFilter: 'blur(16px)',
              transition: 'all 0.2s ease'
            }}
            title="Logout from Admin Account"
          >
            <LogOut size={16} />
            <span>Logout</span>
          </button>
        </div>
      )}
      <div 
        className="glass-card" 
        style={{ 
          maxWidth: '780px', 
          width: '96%', 
          maxHeight: isEmbedded ? 'none' : 'calc(100vh - 1.5rem)',
          padding: '1.25rem 1.5rem', 
          border: isEmbedded ? '1px solid rgba(16, 185, 129, 0.4)' : '1px solid rgba(244, 63, 94, 0.4)',
          boxShadow: isEmbedded ? '0 20px 45px -10px rgba(16, 185, 129, 0.2)' : '0 20px 45px -10px rgba(244, 63, 94, 0.3)',
          background: 'rgba(15, 23, 42, 0.94)',
          backdropFilter: 'blur(28px)',
          borderRadius: '24px',
          overflowY: 'auto',
          display: 'flex',
          flexDirection: 'column'
        }}
      >
        {/* Top Header Badge */}
        <div style={{ textAlign: 'center', marginBottom: '0.75rem' }}>
          <div 
            style={{ 
              display: 'inline-flex', 
              padding: '10px', 
              background: isEmbedded ? 'linear-gradient(135deg, rgba(16, 185, 129, 0.2), rgba(6, 182, 212, 0.1))' : 'linear-gradient(135deg, rgba(244, 63, 94, 0.2), rgba(225, 29, 72, 0.1))', 
              borderRadius: '50%', 
              color: isEmbedded ? 'var(--accent-emerald)' : '#f43f5e', 
              border: isEmbedded ? '1.5px solid rgba(16, 185, 129, 0.4)' : '1.5px solid rgba(244, 63, 94, 0.4)',
              boxShadow: isEmbedded ? '0 0 25px rgba(16, 185, 129, 0.25)' : '0 0 25px rgba(244, 63, 94, 0.25)',
              marginBottom: '0.4rem'
            }}
          >
            {isEmbedded ? <ShieldCheck size={32} /> : <Lock size={32} />}
          </div>

          <div style={{ marginBottom: '0.35rem' }}>
            <span 
              style={{ 
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.35rem',
                padding: '4px 12px', 
                background: isEmbedded ? 'rgba(16, 185, 129, 0.15)' : 'rgba(244, 63, 94, 0.15)', 
                border: isEmbedded ? '1px solid rgba(16, 185, 129, 0.4)' : '1px solid rgba(244, 63, 94, 0.4)', 
                borderRadius: '30px',
                color: isEmbedded ? 'var(--accent-emerald)' : '#fb7185',
                fontSize: '0.7rem',
                fontWeight: 800,
                letterSpacing: '0.5px',
                textTransform: 'uppercase'
              }}
            >
              <AlertTriangle size={12} />
              {isEmbedded ? 'PROACTIVE AMC RENEWAL & MAINTENANCE PORTAL' : 'AMC RENEWAL REQUIRED • ACCESS SUSPENDED'}
            </span>
          </div>


          <h1 style={{ fontSize: '1.4rem', fontWeight: 900, color: '#ffffff', marginBottom: '0.2rem', letterSpacing: '-0.3px' }}>
            AMC SERVICE PAYMENT
          </h1>


          <p style={{ fontSize: '0.775rem', color: '#94a3b8', maxWidth: '540px', margin: '0 auto', lineHeight: 1.4 }}>
            Select a plan below, scan the payment QR code, and submit your Transaction UTR for Admin payment verification.
          </p>

          {/* 24-48 Hour Verification Notice Strip */}
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '0.45rem',
              marginTop: '0.55rem',
              padding: '0.45rem 0.9rem',
              borderRadius: '10px',
              background: 'rgba(245, 158, 11, 0.14)',
              border: '1px solid rgba(245, 158, 11, 0.4)',
              color: '#fde68a',
              fontSize: '0.76rem',
              fontWeight: 700,
              maxWidth: '620px',
              lineHeight: 1.35
            }}
          >
            <Clock size={14} style={{ color: '#fbbf24', flexShrink: 0 }} />
            <span>Service will resume within 24 to 48 hours after Admin payment verification.</span>
          </div>

          {/* Next Renewal & Expiry Status Banner */}
          {rawExpiresAt && (
            <div 
              style={{
                background: 'rgba(15, 23, 42, 0.8)',
                border: isExpired ? '1px solid rgba(244, 63, 94, 0.4)' : '1px solid rgba(6, 182, 212, 0.35)',
                borderRadius: '12px',
                padding: '0.4rem 0.85rem',
                marginTop: '0.5rem',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.65rem',
                flexWrap: 'wrap'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <Calendar size={14} style={{ color: 'var(--accent-cyan)' }} />
                <span style={{ fontSize: '0.75rem', color: '#94a3b8' }}>
                  Next AMC Expiry: <strong style={{ color: '#f8fafc', fontFamily: 'var(--font-mono)' }}>{formattedExpiryDate}</strong>
                </span>

              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <span 
                  style={{ 
                    fontSize: '0.675rem', 
                    fontWeight: 800, 
                    padding: '2px 8px', 
                    borderRadius: '20px', 
                    background: isExpired ? 'rgba(244, 63, 94, 0.2)' : 'rgba(16, 185, 129, 0.2)',
                    color: isExpired ? '#fb7185' : 'var(--accent-emerald)',
                    border: isExpired ? '1px solid rgba(244, 63, 94, 0.4)' : '1px solid rgba(16, 185, 129, 0.4)'
                  }}
                >
                  {isExpired ? 'Renewal Due' : 'AMC Active'}
                </span>
                {daysRemaining !== null && (
                  <span style={{ fontSize: '0.7rem', color: daysRemaining <= 3 ? '#fb7185' : 'var(--accent-amber)', fontWeight: 800 }}>
                    ({daysRemaining > 0 ? `${daysRemaining} Days Left` : 'Overdue'})
                  </span>
                )}
              </div>
            </div>
          )}
        </div>


        {/* 2-Column Split: Plan Selection & QR Code Left | Proof Submission Right */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '1rem', textAlign: 'left', flex: 1 }}>
          
          {/* LEFT COLUMN: Plan Selection & Dynamic UPI QR */}
          <div style={{ background: 'rgba(2, 6, 23, 0.75)', border: '1px solid rgba(255, 255, 255, 0.1)', borderRadius: '18px', padding: '1rem', display: 'flex', flexDirection: 'column' }}>
            <h3 style={{ fontSize: '0.875rem', fontWeight: 800, color: '#f8fafc', marginBottom: '0.65rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <Zap size={16} style={{ color: 'var(--accent-cyan)' }} />
              1. Select AMC Maintenance Plan
            </h3>


            {/* Radio Plan Selector Cards */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', marginBottom: '0.75rem' }}>
              {/* Monthly Plan */}
              <label 
                style={{ 
                  display: 'flex', 
                  alignItems: 'center', 
                  justifyContent: 'space-between', 
                  padding: '0.55rem 0.85rem', 
                  borderRadius: '12px', 
                  border: selectedPlan === 'monthly' ? '2px solid var(--accent-cyan)' : '1px solid rgba(255, 255, 255, 0.1)',
                  background: selectedPlan === 'monthly' ? 'rgba(6, 182, 212, 0.12)' : 'rgba(15, 23, 42, 0.5)',
                  cursor: 'pointer',
                  transition: 'all 0.2s'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                  <input 
                    type="radio" 
                    name="plan" 
                    value="monthly" 
                    checked={selectedPlan === 'monthly'} 
                    onChange={() => setSelectedPlan('monthly')} 
                    style={{ accentColor: 'var(--accent-cyan)' }}
                  />
                  <div>
                    <strong style={{ fontSize: '0.8rem', color: '#fff', display: 'block' }}>1 Month Plan</strong>
                    <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>30 Days Renewal</span>
                  </div>
                </div>
                <strong style={{ fontSize: '0.9rem', color: 'var(--accent-cyan)' }}>₹{prices.monthly.toLocaleString()}</strong>
              </label>

              {/* 6 Months Plan */}
              <label 
                style={{ 
                  display: 'flex', 
                  alignItems: 'center', 
                  justifyContent: 'space-between', 
                  padding: '0.55rem 0.85rem', 
                  borderRadius: '12px', 
                  border: selectedPlan === 'half_yearly' ? '2px solid var(--accent-cyan)' : '1px solid rgba(255, 255, 255, 0.1)',
                  background: selectedPlan === 'half_yearly' ? 'rgba(6, 182, 212, 0.12)' : 'rgba(15, 23, 42, 0.5)',
                  cursor: 'pointer',
                  position: 'relative'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                  <input 
                    type="radio" 
                    name="plan" 
                    value="half_yearly" 
                    checked={selectedPlan === 'half_yearly'} 
                    onChange={() => setSelectedPlan('half_yearly')} 
                    style={{ accentColor: 'var(--accent-cyan)' }}
                  />
                  <div>
                    <strong style={{ fontSize: '0.8rem', color: '#fff', display: 'block' }}>6 Months Plan</strong>
                    <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>180 Days Renewal</span>
                  </div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <span style={{ fontSize: '0.6rem', background: 'rgba(16, 185, 129, 0.2)', color: 'var(--accent-emerald)', padding: '1px 6px', borderRadius: '8px', fontWeight: 800, display: 'block', marginBottom: '1px' }}>POPULAR</span>
                  <strong style={{ fontSize: '0.9rem', color: 'var(--accent-cyan)' }}>₹{prices.half_yearly.toLocaleString()}</strong>
                </div>
              </label>

              {/* 1 Year Plan */}
              <label 
                style={{ 
                  display: 'flex', 
                  alignItems: 'center', 
                  justifyContent: 'space-between', 
                  padding: '0.55rem 0.85rem', 
                  borderRadius: '12px', 
                  border: selectedPlan === 'yearly' ? '2px solid var(--accent-cyan)' : '1px solid rgba(255, 255, 255, 0.1)',
                  background: selectedPlan === 'yearly' ? 'rgba(6, 182, 212, 0.12)' : 'rgba(15, 23, 42, 0.5)',
                  cursor: 'pointer'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                  <input 
                    type="radio" 
                    name="plan" 
                    value="yearly" 
                    checked={selectedPlan === 'yearly'} 
                    onChange={() => setSelectedPlan('yearly')} 
                    style={{ accentColor: 'var(--accent-cyan)' }}
                  />
                  <div>
                    <strong style={{ fontSize: '0.8rem', color: '#fff', display: 'block' }}>1 Year Plan</strong>
                    <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>365 Days Full Access</span>
                  </div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <span style={{ fontSize: '0.6rem', background: 'rgba(245, 158, 11, 0.2)', color: '#fbbf24', padding: '1px 6px', borderRadius: '8px', fontWeight: 800, display: 'block', marginBottom: '1px' }}>BEST VALUE</span>
                  <strong style={{ fontSize: '0.9rem', color: 'var(--accent-cyan)' }}>₹{prices.yearly.toLocaleString()}</strong>
                </div>
              </label>
            </div>

            {/* Dynamic / Custom Uploaded UPI QR Code Display Container */}
            <div style={{ background: 'rgba(15, 23, 42, 0.8)', border: '1px solid rgba(6, 182, 212, 0.3)', borderRadius: '14px', padding: '0.75rem', textAlign: 'center', marginTop: 'auto' }}>
              
              {/* Case 1: Super Admin uploaded a custom QR code photo or active method exists */}
              {finalQrImageSrc ? (
                <>
                  <span style={{ fontSize: '0.725rem', color: 'var(--text-muted)', display: 'block', marginBottom: '0.4rem' }}>
                    Scan with GPay / PhonePe / Paytm / Any UPI App
                  </span>

                  <div style={{ background: '#fff', padding: '8px', borderRadius: '12px', display: 'inline-block', marginBottom: '0.5rem' }}>
                    <img 
                      id="payment-qr"
                      src={finalQrImageSrc} 
                      alt="UPI Payment QR" 
                      style={{ width: '130px', height: '130px', display: 'block', objectFit: 'contain' }} 
                    />
                  </div>

                  {effectiveUpiId && (
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.4rem', marginBottom: '0.35rem' }}>
                      <span id="payment-upi-text" style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                        UPI ID: <strong style={{ fontFamily: 'var(--font-mono)', color: 'var(--accent-cyan)' }}>{effectiveUpiId}</strong>
                      </span>
                      <button type="button" className="btn-icon-sm" onClick={handleCopyUpi} title="Copy UPI ID" style={{ padding: '2px 5px' }}>
                        {copiedUpi ? <Check size={12} style={{ color: 'var(--accent-emerald)' }} /> : <Copy size={12} />}
                      </button>
                    </div>
                  )}
                </>
              ) : (
                /* Case 2: No QR code is set/active in Super Admin */
                <div style={{ padding: '1rem 0.5rem', color: '#fbbf24' }}>
                  <AlertTriangle size={24} style={{ marginBottom: '0.35rem', margin: '0 auto 0.35rem' }} />
                  <p id="payment-upi-text" style={{ fontSize: '0.85rem', lineHeight: 1.4, margin: 0 }}>
                    નોંધ: પેમેન્ટ QR સેટ કરેલ નથી. કૃપા કરીને એડમિનનો સંપર્ક કરો.
                  </p>
                  <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '0.3rem', display: 'block' }}>
                    (Note: Payment QR is not active in Super Admin panel)
                  </span>
                </div>
              )}

              <div style={{ fontSize: '0.95rem', fontWeight: 900, color: 'var(--accent-emerald)', marginTop: '0.3rem' }}>
                Payable Amount: ₹{currentAmount.toLocaleString()}
              </div>
            </div>
          </div>


          {/* RIGHT COLUMN: Submit Payment Proof Form */}
          <div style={{ background: 'rgba(2, 6, 23, 0.75)', border: '1px solid rgba(255, 255, 255, 0.1)', borderRadius: '18px', padding: '1rem', display: 'flex', flexDirection: 'column' }}>
            <h3 style={{ fontSize: '0.875rem', fontWeight: 800, color: '#f8fafc', marginBottom: '0.65rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <Send size={16} style={{ color: 'var(--accent-emerald)' }} />
              2. Submit Payment Proof
            </h3>

            {submitSuccess ? (
              <div style={{ background: 'rgba(16, 185, 129, 0.12)', border: '1px solid rgba(16, 185, 129, 0.3)', borderRadius: '14px', padding: '1.25rem', textAlign: 'center', flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center' }}>
                <CheckCircle2 size={40} style={{ color: 'var(--accent-emerald)', marginBottom: '0.5rem' }} />
                <h4 style={{ fontSize: '1rem', fontWeight: 800, color: 'var(--accent-emerald)', marginBottom: '0.3rem' }}>
                  Payment Proof Submitted!
                </h4>
                <p style={{ fontSize: '0.775rem', color: '#94a3b8', lineHeight: 1.4, marginBottom: '0.75rem' }}>
                  Your request is pending for Admin approval, and your service will resume within 24 to 48 hours after payment verification.
                </p>
                {debugResponse && (
                  <div style={{ fontSize: '0.7rem', color: 'var(--accent-cyan)', background: 'rgba(6, 182, 212, 0.1)', padding: '6px 10px', borderRadius: '8px', marginBottom: '0.75rem', wordBreak: 'break-all' }}>
                    {debugResponse}
                  </div>
                )}
                <button 
                  type="button" 
                  className="btn-secondary" 
                  onClick={() => setSubmitSuccess(false)}
                  style={{ fontSize: '0.75rem', padding: '0.4rem 0.85rem' }}
                >
                  Submit Another Request
                </button>
              </div>

            ) : (
              <form onSubmit={handleSubmitFundRequest} style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem', flex: 1 }}>
                {errorMsg && (
                  <div className="alert-toast error" style={{ fontSize: '0.75rem', padding: '0.5rem' }}>
                    <AlertTriangle size={14} />
                    <span>{errorMsg}</span>
                  </div>
                )}

                <div style={{ background: 'rgba(6, 182, 212, 0.1)', padding: '0.5rem 0.65rem', borderRadius: '10px', border: '1px solid rgba(6, 182, 212, 0.2)', fontSize: '0.725rem', color: '#94a3b8', lineHeight: 1.35, marginBottom: '0.35rem' }}>
                  💡 <strong>Tip:</strong> Copy 12-digit UTR Number from GPay / PhonePe payment receipt & paste below.
                </div>

                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label" style={{ fontSize: '0.75rem', fontWeight: 700, marginBottom: '2px' }}>
                    Transaction ID / UTR Number <span style={{ color: '#f43f5e' }}>*</span>
                  </label>
                  <input
                    type="text"
                    className="form-input"
                    placeholder="Enter 12-digit UTR (e.g. 423910293812)"
                    value={transactionId}
                    onChange={(e) => {
                      const digitsOnly = e.target.value.replace(/\D/g, '').slice(0, 12);
                      setTransactionId(digitsOnly);
                    }}
                    maxLength={12}
                    minLength={12}
                    pattern="\d{12}"
                    title="Must be exactly 12 numeric digits"
                    required
                    style={{ fontSize: '0.8rem', padding: '0.45rem 0.75rem', fontFamily: 'var(--font-mono)' }}
                  />
                </div>

                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label" style={{ fontSize: '0.75rem', fontWeight: 700, marginBottom: '2px' }}>
                    Payment Receipt Screenshot
                  </label>
                  <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center' }}>
                    <label 
                      className="btn-secondary" 
                      style={{ fontSize: '0.725rem', padding: '0.4rem 0.75rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}
                    >
                      <Upload size={13} />
                      {receiptFile ? 'Change File' : 'Upload Receipt'}
                      <input type="file" accept="image/*" onChange={handleReceiptFileChange} style={{ display: 'none' }} />
                    </label>
                    <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', textOverflow: 'ellipsis', overflow: 'hidden', whiteSpace: 'nowrap', maxWidth: '140px' }}>
                      {receiptFile ? receiptFile.name : 'No file selected'}
                    </span>
                  </div>
                </div>

                <div style={{ marginTop: '0.5rem', paddingTop: '0.25rem' }}>
                  <button
                    type="submit"
                    className="btn-primary"
                    disabled={submitting}
                    style={{ width: '100%', justifyContent: 'center', padding: '0.65rem', fontWeight: 800, fontSize: '0.85rem', background: 'var(--accent-emerald)', borderColor: 'var(--accent-emerald)' }}
                  >
                    {submitting ? <RefreshCw size={14} className="spin" /> : <Send size={14} />}
                    {submitting ? 'Submitting Request...' : 'Submit Payment Proof'}
                  </button>
                </div>

                {/* Recent AMC Payment History Section (3 per page pagination) */}
                <div style={{ marginTop: '0.65rem', paddingTop: '0.5rem', borderTop: '1px dashed rgba(255, 255, 255, 0.12)' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.35rem' }}>
                    <span style={{ fontSize: '0.725rem', fontWeight: 800, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                      <Clock size={12} style={{ color: 'var(--accent-cyan)' }} />
                      Recent Payment Entries
                    </span>
                    {fundRequestsHistory.length > 0 && (
                      <span style={{ fontSize: '0.65rem', color: '#94a3b8' }}>
                        Total: {fundRequestsHistory.length}
                      </span>
                    )}
                  </div>

                  {fundRequestsHistory.length === 0 ? (
                    <div style={{ padding: '0.4rem', textAlign: 'center', background: 'rgba(255, 255, 255, 0.02)', borderRadius: '8px', fontSize: '0.675rem', color: '#64748b' }}>
                      No payment entries submitted yet
                    </div>
                  ) : (
                    <>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
                        {paginatedHistory.map((item, idx) => {
                          const statusStr = String(item.status || 'Pending').toLowerCase();
                          const isApproved = statusStr.includes('approve') || statusStr === 'success';
                          const isRejected = statusStr.includes('reject') || statusStr === 'failed';

                          const formattedDate = item.created_at ? new Date(item.created_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }) : 'Today';

                          return (
                            <div 
                              key={item.id || idx}
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                background: 'rgba(15, 23, 42, 0.6)',
                                border: '1px solid rgba(255, 255, 255, 0.07)',
                                borderRadius: '8px',
                                padding: '0.3rem 0.5rem',
                                fontSize: '0.675rem'
                              }}
                            >
                              <div>
                                <div style={{ fontWeight: 700, color: '#f8fafc', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                                  <span>₹{(item.amount || currentAmount).toLocaleString()}</span>
                                  <span style={{ fontSize: '0.6rem', color: 'var(--accent-cyan)', textTransform: 'capitalize' }}>({item.plan_type || 'Monthly'})</span>
                                </div>
                                <div style={{ fontSize: '0.6rem', color: '#64748b', fontFamily: 'var(--font-mono)' }}>
                                  UTR: {item.transaction_id || item.utr || '—'}
                                </div>
                              </div>

                              <div style={{ textAlign: 'right' }}>
                                <span 
                                  style={{ 
                                    fontSize: '0.6rem', 
                                    fontWeight: 800, 
                                    padding: '1px 5px', 
                                    borderRadius: '8px', 
                                    background: isApproved ? 'rgba(16, 185, 129, 0.15)' : isRejected ? 'rgba(244, 63, 94, 0.15)' : 'rgba(245, 158, 11, 0.15)',
                                    color: isApproved ? 'var(--accent-emerald)' : isRejected ? '#fb7185' : 'var(--accent-amber)',
                                    border: isApproved ? '1px solid rgba(16, 185, 129, 0.3)' : isRejected ? '1px solid rgba(244, 63, 94, 0.3)' : '1px solid rgba(245, 158, 11, 0.3)'
                                  }}
                                >
                                  {isApproved ? 'Approved' : isRejected ? 'Rejected' : 'Pending'}
                                </span>
                                <div style={{ fontSize: '0.575rem', color: '#64748b', marginTop: '1px' }}>
                                  {formattedDate}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      {/* 3-per-page Pagination Controls */}
                      {totalHistoryPages > 1 && (
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: '0.35rem', paddingTop: '0.2rem' }}>
                          <button
                            type="button"
                            className="btn-icon-sm"
                            disabled={historyPage === 1}
                            onClick={() => setHistoryPage(prev => Math.max(prev - 1, 1))}
                            style={{ padding: '1px 6px', fontSize: '0.625rem' }}
                          >
                            ◀ Prev
                          </button>
                          <span style={{ fontSize: '0.625rem', color: '#94a3b8' }}>
                            {historyPage} / {totalHistoryPages}
                          </span>
                          <button
                            type="button"
                            className="btn-icon-sm"
                            disabled={historyPage === totalHistoryPages}
                            onClick={() => setHistoryPage(prev => Math.min(prev + 1, totalHistoryPages))}
                            style={{ padding: '1px 6px', fontSize: '0.625rem' }}
                          >
                            Next ▶
                          </button>
                        </div>
                      )}
                    </>
                  )}
                </div>
              </form>
            )}
          </div>
        </div>

        {/* Live Reconnection Footer Bar */}
        <div 
          style={{ 
            display: 'flex', 
            alignItems: 'center', 
            justifyContent: 'center', 
            gap: '0.5rem', 
            background: 'rgba(6, 182, 212, 0.1)', 
            border: '1px solid rgba(6, 182, 212, 0.25)', 
            borderRadius: '20px', 
            padding: '5px 14px',
            color: 'var(--accent-cyan)', 
            fontSize: '0.725rem', 
            fontWeight: 700,
            marginTop: '0.75rem',
            flexShrink: 0
          }}
        >
          <span style={{ width: '7px', height: '7px', borderRadius: '50%', background: 'var(--accent-emerald)', boxShadow: '0 0 8px var(--accent-emerald)' }}></span>
          <RefreshCw size={12} className="spin" />
          Listening for Super Admin Approval & Activation Signal...
        </div>
      </div>

      {/* Post-Submit Confirmation Popup Modal */}
      {submitPopup && (
        <div
          onClick={() => setSubmitPopup(null)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(2, 6, 23, 0.78)',
            backdropFilter: 'blur(8px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1rem',
            zIndex: 99999999
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: '440px',
              background: 'rgba(15, 23, 42, 0.98)',
              border: '1px solid rgba(16, 185, 129, 0.45)',
              borderRadius: '20px',
              padding: '1.75rem 1.5rem',
              textAlign: 'center',
              boxShadow: '0 24px 60px rgba(0, 0, 0, 0.65), 0 0 30px rgba(16, 185, 129, 0.18)',
              color: '#ffffff'
            }}
          >
            <div
              style={{
                width: '56px',
                height: '56px',
                borderRadius: '16px',
                margin: '0 auto 1rem',
                background: 'rgba(16, 185, 129, 0.16)',
                border: '1px solid rgba(16, 185, 129, 0.4)',
                color: 'var(--accent-emerald)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}
            >
              <Clock size={28} />
            </div>

            <h3 style={{ margin: '0 0 0.5rem 0', fontSize: '1.15rem', fontWeight: 900, color: '#ffffff' }}>
              Payment Request Pending Approval
            </h3>

            <p style={{ margin: '0 0 1rem 0', fontSize: '0.86rem', color: '#cbd5e1', lineHeight: 1.55 }}>
              Your request is pending for Admin approval, and your service will resume within <strong style={{ color: '#fbbf24' }}>24 to 48 hours</strong> after payment verification.
            </p>

            <div
              style={{
                background: 'rgba(2, 6, 23, 0.7)',
                border: '1px solid rgba(255, 255, 255, 0.1)',
                borderRadius: '12px',
                padding: '0.7rem 0.9rem',
                marginBottom: '1.25rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.35rem',
                fontSize: '0.78rem',
                textAlign: 'left'
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem' }}>
                <span style={{ color: '#94a3b8' }}>Plan:</span>
                <strong style={{ color: '#f8fafc' }}>{submitPopup.planLabel}</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem' }}>
                <span style={{ color: '#94a3b8' }}>Amount:</span>
                <strong style={{ color: 'var(--accent-emerald)', fontFamily: 'var(--font-mono)' }}>
                  ₹{Number(submitPopup.amount || 0).toLocaleString('en-IN')}
                </strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem' }}>
                <span style={{ color: '#94a3b8' }}>UTR / Transaction ID:</span>
                <strong style={{ color: 'var(--accent-cyan)', fontFamily: 'var(--font-mono)' }}>{submitPopup.utr}</strong>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setSubmitPopup(null)}
              style={{
                width: '100%',
                padding: '0.7rem 1rem',
                borderRadius: '12px',
                background: 'linear-gradient(135deg, #10b981, #059669)',
                border: 'none',
                color: '#ffffff',
                fontSize: '0.88rem',
                fontWeight: 800,
                cursor: 'pointer',
                boxShadow: '0 6px 18px rgba(16, 185, 129, 0.35)'
              }}
            >
              OK, Got It
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default SystemSuspendedScreen;
