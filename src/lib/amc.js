// src/lib/amc.js
// Utility helper for AMC Expiry and 3-Day Grace Period Countdown

const SUPERADMIN_SERVER_URL = (import.meta.env.VITE_SUPERADMIN_SERVER_URL || 'https://visapay.in').trim().replace(/\/+$/, '');
const CLIENT_ID = (import.meta.env.VITE_CLIENT_ID || '09pay_client_001').trim();

/**
 * Get AMC Expiry Date from localStorage or default fallback (2 days from now for testing warning state)
 */
export function getAmcExpiryDate() {
  try {
    const stored = localStorage.getItem('09pay_amc_expiry');
    if (stored) {
      const d = new Date(stored);
      if (!isNaN(d.getTime())) return d;
    }
  } catch (e) {}

  // Default initial date: 2 days from now (so 3-day warning is active & visible immediately)
  const defaultDate = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000 + 4 * 60 * 60 * 1000);
  try {
    localStorage.setItem('09pay_amc_expiry', defaultDate.toISOString());
  } catch (e) {}
  return defaultDate;
}

/**
 * Update AMC Expiry Date in localStorage and notify listeners
 */
export function setAmcExpiryDate(dateOrString) {
  if (!dateOrString) return;
  const d = new Date(dateOrString);
  if (!isNaN(d.getTime())) {
    localStorage.setItem('09pay_amc_expiry', d.toISOString());
    window.dispatchEvent(new CustomEvent('09pay-amc-updated', { detail: d.toISOString() }));
  }
}

/**
 * Fetch live AMC Expiry date from Super Admin Server
 */
export async function fetchAmcStatusFromSuperAdmin() {
  const originUrl = window.location.origin.toLowerCase();
  const hostnameStr = window.location.hostname.toLowerCase();
  const serverUrlsToTry = ['/superadmin-api', SUPERADMIN_SERVER_URL];
  const identifiersToTry = [CLIENT_ID, originUrl, hostnameStr, '09Pay', '09pay_client_001', 'Payverse', 'payverse_client_001'];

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
          if (data && (data.expires_at || data.expiry_date || data.expiresAt)) {
            const expDate = data.expires_at || data.expiry_date || data.expiresAt;
            setAmcExpiryDate(expDate);
            return data;
          }
        }
      } catch (e) {}
    }
  }

  // Fallback: Fetch /api/clients
  for (const baseUrl of serverUrlsToTry) {
    try {
      const resClients = await fetch(`${baseUrl}/api/clients`);
      if (resClients.ok) {
        const clients = await resClients.json();
        const list = Array.isArray(clients) ? clients : (clients.clients || clients.data || [clients]);
        const matched = list.find(c => {
          const cDomain = (c.domain_url || c.domain || c.host || '').toLowerCase();
          const cName = (c.panel_name || c.client_name || c.name || '').toLowerCase();
          const cId = String(c.id || c.client_id || '').toLowerCase();
          const targetClientId = CLIENT_ID.toLowerCase();
          return cDomain.includes(hostnameStr) || cName.includes('09pay') || cName.includes('payverse') || cId === targetClientId;
        }) || list[0];

        if (matched && (matched.expires_at || matched.expiry_date || matched.expiresAt)) {
          const expDate = matched.expires_at || matched.expiry_date || matched.expiresAt;
          setAmcExpiryDate(expDate);
          return matched;
        }
      }
    } catch (e) {}
  }

  return null;
}

/**
 * Calculate full AMC status and Countdown metrics:
 * - 3 days before expiry: Pre-expiry warning active
 * - 0 to 3 days after expiry: Grace period active
 * - > 3 days after expiry: Grace period expired
 */
export function calculateAmcCountdown(expiryDateObj) {
  const expDate = expiryDateObj || getAmcExpiryDate();
  const expTime = expDate.getTime();
  
  // 3 Days Grace Period = 3 * 24 * 60 * 60 * 1000 ms
  const GRACE_MS = 3 * 24 * 60 * 60 * 1000;
  const graceEndTime = expTime + GRACE_MS;
  const now = Date.now();

  const msToExpiry = expTime - now;
  const msToGraceEnd = graceEndTime - now;

  const daysToExpiry = msToExpiry / (1000 * 60 * 60 * 24);

  // Trigger condition: Expiry date is 3 days or less away OR expiry has passed
  const isWarningActive = daysToExpiry <= 3;
  const isExpired = msToExpiry <= 0;
  const isGraceActive = isExpired && msToGraceEnd > 0;
  const isGraceExpired = msToGraceEnd <= 0;

  // Determine target time remaining for countdown clock
  let targetMs = 0;
  let phase = 'normal'; // 'normal' | 'warning' | 'grace' | 'expired'

  if (isGraceExpired) {
    phase = 'expired';
    targetMs = 0;
  } else if (isGraceActive) {
    phase = 'grace';
    targetMs = msToGraceEnd;
  } else if (isWarningActive) {
    phase = 'warning';
    targetMs = msToExpiry;
  }

  // Format targetMs into DDd HHh MMm SSs
  const totalSecs = Math.max(0, Math.floor(targetMs / 1000));
  const days = Math.floor(totalSecs / (24 * 3600));
  const hours = Math.floor((totalSecs % (24 * 3600)) / 3600);
  const minutes = Math.floor((totalSecs % 3600) / 60);
  const seconds = totalSecs % 60;

  const formattedTime = `${String(days).padStart(2, '0')}d ${String(hours).padStart(2, '0')}h ${String(minutes).padStart(2, '0')}m ${String(seconds).padStart(2, '0')}s`;

  return {
    expDate,
    formattedExpiryDate: expDate.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }),
    daysToExpiry: Math.ceil(daysToExpiry),
    isWarningActive,
    isExpired,
    isGraceActive,
    isGraceExpired,
    shouldShowCountdown: isWarningActive || isExpired || isGraceActive || isGraceExpired,
    phase,
    targetMs,
    formattedTime,
    days,
    hours,
    minutes,
    seconds
  };
}
