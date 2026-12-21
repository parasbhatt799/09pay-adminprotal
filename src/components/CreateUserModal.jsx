import React, { useState, useEffect, useRef } from 'react';
import { 
  X, 
  UserPlus, 
  UserCheck,
  RefreshCw, 
  Copy, 
  Check, 
  Eye, 
  EyeOff, 
  Smartphone, 
  User, 
  Lock, 
  AlertCircle, 
  Percent, 
  Home, 
  Building, 
  Camera, 
  ShieldCheck,
  DollarSign,
  Mail,
  CheckCircle2,
  Share2
} from 'lucide-react';
import { createNewUser } from '../lib/supabase';

// Helper function to generate an 8-digit random numeric password
const generate8DigitPassword = () => {
  const num = Math.floor(10000000 + Math.random() * 90000000);
  return String(num);
};

// Preset Profile Avatars (8 Selected Options - Male Default)
const PRESET_AVATARS = [
  'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=150&auto=format&fit=crop&q=80', // Male (Default)
  'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=150&auto=format&fit=crop&q=80', // Male
  'https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?w=150&auto=format&fit=crop&q=80', // Male
  'https://images.unsplash.com/photo-1560250097-0b93528c311a?w=150&auto=format&fit=crop&q=80', // Male
  'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150&auto=format&fit=crop&q=80', // Female
  'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=150&auto=format&fit=crop&q=80', // Female
  'https://images.unsplash.com/photo-1438761681033-6461ffad8d80?w=150&auto=format&fit=crop&q=80', // Female
  'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?w=150&auto=format&fit=crop&q=80'  // Female
];

export function CreateUserModal({ isOpen, onClose, onUserCreated, creator = null }) {
  const [firstName, setFirstName] = useState('');
  const [middleName, setMiddleName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');
  const [password, setPassword] = useState('');
  
  const getInitialRole = () => {
    if (creator?.role === 'master_distributor') return 'distributor';
    if (creator?.role === 'distributor') return 'user';
    return 'user';
  };

  const [role, setRole] = useState(getInitialRole);
  const [qrChargePercent, setQrChargePercent] = useState('0');
  const [qrT1ChargePercent, setQrT1ChargePercent] = useState('0');
  const [customOfflineCharge, setCustomOfflineCharge] = useState('');
  const [homeAddress, setHomeAddress] = useState('');
  const [firmAddress, setFirmAddress] = useState('');
  const [profilePic, setProfilePic] = useState(PRESET_AVATARS[0]);
  const [reference, setReference] = useState('');
  
  const [showPassword, setShowPassword] = useState(true);
  const [copied, setCopied] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [createdResult, setCreatedResult] = useState(null); // Success Credentials Popup state
  const prevIsOpen = useRef(false);

  // Automatically generate 8-digit password whenever modal is opened
  useEffect(() => {
    if (isOpen && !prevIsOpen.current) {
      setPassword(generate8DigitPassword());
      setFirstName('');
      setMiddleName('');
      setLastName('');
      setEmail('');
      setMobileNumber('');
      setRole(getInitialRole());
      setQrChargePercent('0');
      setQrT1ChargePercent('0');
      setCustomOfflineCharge('');
      setHomeAddress('');
      setFirmAddress('');
      setReference('');
      setProfilePic(PRESET_AVATARS[0]);
      setErrorMsg('');
      setCopied(false);
      setCreatedResult(null);
    }
    prevIsOpen.current = isOpen;
  }, [isOpen]);

  const handleModalClose = () => {
    setCreatedResult(null);
    onClose();
  };




  if (!isOpen) return null;

  const handleRegeneratePassword = () => {
    setPassword(generate8DigitPassword());
    setCopied(false);
  };

  const handleCopyPassword = () => {
    if (password) {
      navigator.clipboard.writeText(password);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  // Custom File Reader for Profile Pic Upload
  const handleFileUpload = (e) => {
    const file = e.target.files[0];
    if (file) {
      if (file.size > 2 * 1024 * 1024) {
        setErrorMsg('Image size should be less than 2MB');
        return;
      }
      const reader = new FileReader();
      reader.onloadend = () => {
        setProfilePic(reader.result);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');

    if (!firstName.trim()) {
      setErrorMsg('Please enter First Name.');
      return;
    }

    if (!mobileNumber.trim() || mobileNumber.trim().length !== 10) {
      setErrorMsg('Please enter a valid 10-digit Mobile Number.');
      return;
    }

    if (!password.trim() || password.trim().length !== 8) {
      setErrorMsg('Password must be exactly 8 digits.');
      return;
    }

    const computedFullName = `${firstName.trim()} ${middleName.trim()} ${lastName.trim()}`.replace(/\s+/g, ' ').trim();

    try {
      setLoading(true);
      const res = await createNewUser({
        fullName: computedFullName,
        firstName: firstName.trim(),
        middleName: middleName.trim(),
        lastName: lastName.trim(),
        email: email.trim(),
        mobileNumber: mobileNumber.trim(),
        password: password.trim(),
        role: role,
        qrChargePercent: Number(qrChargePercent) || 0,
        qrT1ChargePercent: Number(qrT1ChargePercent) || 0,
        customOfflineCharge: customOfflineCharge === '' ? null : Number(customOfflineCharge),
        homeAddress: homeAddress.trim(),
        firmAddress: firmAddress.trim(),
        profilePic: profilePic,
        reference: reference.trim(),
        creator: creator
      });


      if (res.success) {
        onUserCreated(res.user);
        setCreatedResult({
          user: res.user,
          plainPassword: password
        });
      }
    } catch (err) {
      setErrorMsg(err.message || 'Error creating user');
    } finally {
      setLoading(false);
    }
  };

  const handleCopyFullCredentials = async () => {
    if (!createdResult) return;
    const roleLabel = createdResult.user.role === 'master_distributor' ? 'Master Distributor (MD)' 
      : createdResult.user.role === 'distributor' ? 'Distributor (DS)' 
      : createdResult.user.role === 'admin' ? 'System Admin' : 'User (Retailer)';

    const textToCopy = `*09Pay Account Login Credentials*
----------------------------------------
👤 Account Name: ${createdResult.user.full_name}
🏷️ User Code: ${createdResult.user.user_code || 'N/A'}
🛡️ Account Role: ${roleLabel}
📱 Mobile / Login ID: ${createdResult.user.mobile_number}
🔑 Login Password: ${createdResult.plainPassword}

🌐 Login Portal Link: ${window.location.origin}`;

    // Universal copy helper for HTTP / non-HTTPS origins
    let ok = false;
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      try {
        await navigator.clipboard.writeText(textToCopy);
        ok = true;
      } catch (e) {}
    }

    if (!ok) {
      try {
        const textArea = document.createElement('textarea');
        textArea.value = textToCopy;
        textArea.style.position = 'fixed';
        textArea.style.left = '-999999px';
        textArea.style.top = '-999999px';
        document.body.appendChild(textArea);
        textArea.focus();
        textArea.select();
        ok = document.execCommand('copy');
        document.body.removeChild(textArea);
      } catch (err) {}
    }

    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };


  return (
    <div className="modal-overlay" onClick={handleModalClose} style={{ zIndex: 99999 }}>
      {createdResult ? (
        /* SUCCESS CREDENTIALS POPUP VIEW */
        <div 
          className="glass-card modal-content"
          onClick={(e) => e.stopPropagation()}
          style={{ maxWidth: '540px', width: '92%', padding: '2rem', textAlign: 'center' }}
        >
          <div style={{ display: 'inline-flex', padding: '16px', background: 'rgba(16, 185, 129, 0.15)', borderRadius: '50%', color: 'var(--accent-emerald)', marginBottom: '1rem' }}>
            <CheckCircle2 size={44} />
          </div>

          <h3 style={{ fontSize: '1.4rem', fontWeight: 900, marginBottom: '0.3rem', color: 'var(--accent-emerald)' }}>
            Account Created Successfully!
          </h3>
          <p style={{ fontSize: '0.825rem', color: 'var(--text-muted)', marginBottom: '1.25rem' }}>
            Direct login ID and password generated. Click copy to share credentials with the user:
          </p>

          {/* Credentials Display Card */}
          <div 
            style={{ 
              background: 'rgba(15, 23, 42, 0.85)', 
              border: '1px solid rgba(6, 182, 212, 0.35)', 
              borderRadius: '16px', 
              padding: '1.25rem',
              textAlign: 'left',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.75rem',
              marginBottom: '1.25rem'
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px dashed var(--border-color)', paddingBottom: '0.5rem' }}>
              <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Account Name:</span>
              <strong style={{ fontSize: '0.9rem', color: '#fff' }}>{createdResult.user.full_name}</strong>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px dashed var(--border-color)', paddingBottom: '0.5rem' }}>
              <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>User Code:</span>
              <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 700, color: 'var(--accent-cyan)' }}>
                {createdResult.user.user_code || 'N/A'}
              </span>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px dashed var(--border-color)', paddingBottom: '0.5rem' }}>
              <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Mobile Number (ID):</span>
              <strong style={{ fontFamily: 'var(--font-mono)', fontSize: '0.95rem', color: 'var(--accent-cyan)' }}>
                {createdResult.user.mobile_number}
              </strong>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'rgba(16, 185, 129, 0.12)', padding: '8px 12px', borderRadius: '10px', border: '1px solid rgba(16, 185, 129, 0.3)' }}>
              <span style={{ fontSize: '0.8rem', fontWeight: 800, color: 'var(--accent-emerald)' }}>Login Password:</span>
              <strong style={{ fontFamily: 'var(--font-mono)', fontSize: '1.25rem', letterSpacing: '2px', color: 'var(--accent-emerald)' }}>
                {createdResult.plainPassword}
              </strong>
            </div>
          </div>

          {/* Formatted Copy Message Box */}
          <div className="form-group" style={{ marginBottom: '1.25rem', textAlign: 'left' }}>
            <label className="form-label" style={{ fontSize: '0.75rem', fontWeight: 700 }}>
              Formatted Message for User Sharing (Select & Copy):
            </label>
            <textarea
              className="form-input no-scrollbar"
              rows={5}
              readOnly
              onClick={(e) => e.target.select()}
              value={`*09Pay Account Login Credentials*
👤 Name: ${createdResult.user.full_name}
🏷️ User Code: ${createdResult.user.user_code || 'N/A'}
📱 Mobile (ID): ${createdResult.user.mobile_number}
🔑 Password: ${createdResult.plainPassword}

🌐 Login Portal: ${window.location.origin}`}
              style={{ 
                fontFamily: 'var(--font-mono)', 
                fontSize: '0.775rem', 
                background: 'rgba(0, 0, 0, 0.4)', 
                color: 'var(--accent-cyan)',
                padding: '0.65rem',
                borderRadius: '8px',
                resize: 'none'
              }}
            />
          </div>

          {/* Action Buttons */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            <button
              type="button"
              className="btn-primary"
              onClick={handleCopyFullCredentials}
              style={{ justifyContent: 'center', padding: '0.85rem', fontWeight: 800, fontSize: '0.95rem' }}
            >
              {copied ? <Check size={18} /> : <Copy size={18} />}
              {copied ? '✓ Credentials Copied to Clipboard!' : 'Copy Login Credentials'}
            </button>

            <button
              type="button"
              className="btn-secondary"
              onClick={handleModalClose}
              style={{ justifyContent: 'center', padding: '0.75rem' }}
            >
              Done & Close
            </button>
          </div>
        </div>
      ) : (


        /* CREATE USER FORM VIEW */
        <div 
          className="glass-card modal-content no-scrollbar" 
          onClick={(e) => e.stopPropagation()}
          style={{ 
            maxWidth: '980px', 
            width: '95%', 
            maxHeight: '90vh', 
            overflowY: 'auto',
            padding: '2rem'
          }}
        >
          {/* Modal Header */}
          <div className="modal-header" style={{ marginBottom: '1.5rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
              <div style={{ padding: '10px', background: 'rgba(99, 102, 241, 0.2)', borderRadius: '12px', color: 'var(--primary)' }}>
                <UserPlus size={24} />
              </div>
              <div>
                <h3 className="modal-title" style={{ fontSize: '1.35rem', fontWeight: 800 }}>Create New User</h3>
                <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--text-muted)' }}>Enter complete user profile and account details</p>
              </div>
            </div>
            <button className="modal-close" onClick={onClose}>
              <X size={20} />
            </button>
          </div>

          {errorMsg && (
            <div className="alert-toast error" style={{ marginBottom: '1.25rem' }}>
              <AlertCircle size={18} />
              <span>{errorMsg}</span>
            </div>
          )}


        <form onSubmit={handleSubmit}>
          {/* WIDE 2-SECTION SPLIT LAYOUT GRID */}
          <div 
            style={{ 
              display: 'grid', 
              gridTemplateColumns: '330px 1fr', 
              gap: '1.75rem', 
              alignItems: 'start' 
            }}
          >
            {/* LEFT SECTION: Profile Photo, Avatar Gallery & Personal Info (3 Names, Mobile, Email) */}
            <div 
              style={{ 
                background: 'rgba(15, 23, 42, 0.65)', 
                padding: '1.25rem', 
                borderRadius: '16px', 
                border: '1px solid var(--border-color)',
                display: 'flex',
                flexDirection: 'column',
                gap: '1.25rem'
              }}
            >
              {/* Profile Photo Preview & Upload */}
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.75rem' }}>
                <div style={{ position: 'relative' }}>
                  <img 
                    src={profilePic || PRESET_AVATARS[0]} 
                    alt="Profile Preview" 
                    style={{ 
                      width: '96px', 
                      height: '96px', 
                      borderRadius: '50%', 
                      objectFit: 'cover', 
                      border: '3px solid var(--accent-cyan)',
                      boxShadow: '0 0 20px rgba(6, 182, 212, 0.35)'
                    }} 
                  />
                  <label 
                    htmlFor="user-avatar-upload" 
                    style={{ 
                      position: 'absolute', 
                      bottom: 0, 
                      right: 0, 
                      background: 'var(--primary)', 
                      color: '#ffffff', 
                      borderRadius: '50%', 
                      padding: '7px', 
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      boxShadow: '0 2px 8px rgba(0,0,0,0.5)'
                    }}
                    title="Upload Custom Photo"
                  >
                    <Camera size={14} />
                    <input 
                      id="user-avatar-upload" 
                      type="file" 
                      accept="image/*" 
                      onChange={handleFileUpload} 
                      style={{ display: 'none' }} 
                    />
                  </label>
                </div>

                {/* Avatar Presets Gallery */}
                <div style={{ width: '100%' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.4rem' }}>
                    <label className="form-label" style={{ fontWeight: 700, fontSize: '0.775rem', marginBottom: 0 }}>
                      Choose Avatar
                    </label>
                    <span style={{ fontSize: '0.7rem', color: 'var(--accent-cyan)', fontWeight: 600 }}>
                      8 Options
                    </span>
                  </div>

                  <div 
                    className="no-scrollbar"
                    style={{ 
                      display: 'flex', 
                      alignItems: 'center', 
                      justifyContent: 'space-between',
                      gap: '0.3rem', 
                      flexWrap: 'nowrap', 
                      overflowX: 'auto',
                      padding: '0.35rem 0.4rem',
                      background: 'rgba(0, 0, 0, 0.25)',
                      borderRadius: '12px',
                      border: '1px solid rgba(255, 255, 255, 0.05)'
                    }}
                  >
                    {PRESET_AVATARS.map((url, idx) => (
                      <img 
                        key={idx}
                        src={url} 
                        alt={`Avatar ${idx + 1}`}
                        onClick={() => setProfilePic(url)}
                        style={{ 
                          width: '28px', 
                          height: '28px', 
                          borderRadius: '50%', 
                          objectFit: 'cover', 
                          cursor: 'pointer',
                          flexShrink: 0,
                          border: profilePic === url ? '2px solid var(--accent-cyan)' : '1px solid rgba(255, 255, 255, 0.1)',
                          boxShadow: profilePic === url ? '0 0 10px rgba(6, 182, 212, 0.5)' : 'none',
                          opacity: profilePic === url ? 1 : 0.55,
                          transform: profilePic === url ? 'scale(1.15)' : 'scale(1)',
                          transition: 'all 0.2s ease'
                        }} 
                      />
                    ))}
                  </div>
                </div>
              </div>

              <div style={{ borderTop: '1px solid var(--border-color)', paddingTop: '1rem', display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
                <h4 style={{ margin: 0, fontSize: '0.85rem', fontWeight: 800, color: 'var(--accent-cyan)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                  Personal & Contact Info
                </h4>

                {/* First Name */}
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label" style={{ fontSize: '0.8rem' }}>First Name <span style={{ color: 'var(--accent-rose)' }}>*</span></label>
                  <div className="input-wrapper">
                    <User className="input-icon" size={16} />
                    <input
                      type="text"
                      className="form-input"
                      placeholder="Enter first name"
                      value={firstName}
                      onChange={(e) => setFirstName(e.target.value)}
                      required
                    />
                  </div>
                </div>

                {/* Middle Name */}
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label" style={{ fontSize: '0.8rem' }}>Middle Name</label>
                  <div className="input-wrapper">
                    <User className="input-icon" size={16} />
                    <input
                      type="text"
                      className="form-input"
                      placeholder="Enter middle name"
                      value={middleName}
                      onChange={(e) => setMiddleName(e.target.value)}
                    />
                  </div>
                </div>

                {/* Last Name */}
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label" style={{ fontSize: '0.8rem' }}>Last Name</label>
                  <div className="input-wrapper">
                    <User className="input-icon" size={16} />
                    <input
                      type="text"
                      className="form-input"
                      placeholder="Enter last name"
                      value={lastName}
                      onChange={(e) => setLastName(e.target.value)}
                    />
                  </div>
                </div>

                {/* Mobile Number */}
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label" style={{ fontSize: '0.8rem' }}>Mobile Number (Login ID) <span style={{ color: 'var(--accent-rose)' }}>*</span></label>
                  <div className="input-wrapper">
                    <Smartphone className="input-icon" size={16} />
                    <input
                      type="tel"
                      className="form-input"
                      placeholder="10-digit mobile"
                      value={mobileNumber}
                      onChange={(e) => setMobileNumber(e.target.value.replace(/\D/g, ''))}
                      maxLength={10}
                      required
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* RIGHT SECTION: Email, Charges, Addresses, Password & Role */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              {/* Email Address */}
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">Email Address</label>
                <div className="input-wrapper">
                  <Mail className="input-icon" size={18} />
                  <input
                    type="email"
                    className="form-input"
                    placeholder="user@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>
              </div>

              {/* Charge Rates / Markup %: Instant QR, T+1 QR & Custom Offline Charge */}
              {(() => {
                const isMarkupMode = creator?.role === 'master_distributor' || creator?.role === 'distributor';
                const creatorInstant = Number(creator?.qr_charge_percent || 0);
                const creatorT1 = Number(creator?.qr_t1_charge_percent || 0);
                const effInstant = (creatorInstant + Number(qrChargePercent || 0)).toFixed(2);
                const effT1 = (creatorT1 + Number(qrT1ChargePercent || 0)).toFixed(2);

                return (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem' }}>
                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label">
                        {isMarkupMode ? 'Your Instant QR Markup (%)' : 'QR Payment Charge (%)'}
                      </label>
                      <div className="input-wrapper">
                        <Percent className="input-icon" size={18} />
                        <input
                          type="number"
                          className="form-input"
                          placeholder={isMarkupMode ? 'e.g. 0.40 for +0.40%' : 'e.g. 1.5 for 1.5%'}
                          value={qrChargePercent}
                          onChange={(e) => setQrChargePercent(e.target.value)}
                          min="0"
                          max="100"
                          step="any"
                        />
                      </div>
                      <p style={{ fontSize: '0.725rem', color: isMarkupMode ? 'var(--accent-emerald)' : 'var(--text-dim)', marginTop: '0.3rem', fontWeight: isMarkupMode ? 700 : 400 }}>
                        {isMarkupMode
                          ? `Base ${creatorInstant}% + Markup ${Number(qrChargePercent || 0)}% = Total ${effInstant}%`
                          : 'Default Instant QR fee rate (Direct Admin keeps 100%).'}
                      </p>
                    </div>

                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label">
                        {isMarkupMode ? 'Your T+1 QR Markup (%)' : 'T+1 QR Payment Charge (%)'}
                      </label>
                      <div className="input-wrapper">
                        <Percent className="input-icon" size={18} />
                        <input
                          type="number"
                          className="form-input"
                          placeholder={isMarkupMode ? 'e.g. 0.20 for +0.20%' : 'e.g. 1.0 for 1.0%'}
                          value={qrT1ChargePercent}
                          onChange={(e) => setQrT1ChargePercent(e.target.value)}
                          min="0"
                          max="100"
                          step="any"
                        />
                      </div>
                      <p style={{ fontSize: '0.725rem', color: isMarkupMode ? '#fbbf24' : 'var(--text-dim)', marginTop: '0.3rem', fontWeight: isMarkupMode ? 700 : 400 }}>
                        {isMarkupMode
                          ? `T+1 Base ${creatorT1}% + Markup ${Number(qrT1ChargePercent || 0)}% = Total ${effT1}%`
                          : 'T+1 QR fee rate (Next-Day 11 AM settlement).'}
                      </p>
                    </div>

                    {role === 'user' && (!creator || creator.role === 'admin') && (
                      <div className="form-group" style={{ marginBottom: 0 }}>
                        <label className="form-label">Custom Offline Charge (% / ₹)</label>
                        <div className="input-wrapper">
                          <DollarSign className="input-icon" size={18} />
                          <input
                            type="number"
                            className="form-input"
                            placeholder="Leave blank for Slab rules"
                            value={customOfflineCharge}
                            onChange={(e) => setCustomOfflineCharge(e.target.value)}
                            min="0"
                            step="any"
                          />
                        </div>
                        <p style={{ fontSize: '0.725rem', color: 'var(--text-dim)', marginTop: '0.3rem' }}>
                          Overrides Admin Slab rules.
                        </p>
                      </div>
                    )}
                  </div>
                );
              })()}


              {/* Addresses: Home Address & Firm Address (Taller multiline textareas) */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem' }}>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Home Address</label>
                  <div className="input-wrapper" style={{ position: 'relative' }}>
                    <Home className="input-icon" size={18} style={{ top: '0.85rem' }} />
                    <textarea
                      className="form-input no-scrollbar"
                      rows={3}
                      placeholder="Enter residential / home address"
                      value={homeAddress}
                      onChange={(e) => setHomeAddress(e.target.value)}
                      style={{ 
                        minHeight: '75px', 
                        paddingTop: '0.65rem', 
                        paddingLeft: '2.5rem',
                        resize: 'vertical',
                        lineHeight: 1.4
                      }}
                    />
                  </div>
                </div>

                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Firm / Business Address</label>
                  <div className="input-wrapper" style={{ position: 'relative' }}>
                    <Building className="input-icon" size={18} style={{ top: '0.85rem' }} />
                    <textarea
                      className="form-input no-scrollbar"
                      rows={3}
                      placeholder="Enter shop / office / firm address"
                      value={firmAddress}
                      onChange={(e) => setFirmAddress(e.target.value)}
                      style={{ 
                        minHeight: '75px', 
                        paddingTop: '0.65rem', 
                        paddingLeft: '2.5rem',
                        resize: 'vertical',
                        lineHeight: 1.4
                      }}
                    />
                  </div>
                </div>
              </div>

              {/* Account Role & Reference / Referred By (2-Column Grid) */}

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem' }}>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">
                    Account Role 
                    {creator && creator.role !== 'admin' && (
                      <span style={{ fontSize: '0.7rem', color: 'var(--accent-cyan)', marginLeft: '6px', fontWeight: 800 }}>
                        (Locked by Creator Privileges)
                      </span>
                    )}
                  </label>
                  <div className="input-wrapper">
                    <ShieldCheck className="input-icon" size={18} />
                    <select
                      className="form-input"
                      value={role}
                      onChange={(e) => setRole(e.target.value)}
                      disabled={Boolean(creator && creator.role !== 'admin')}
                      style={{ cursor: creator && creator.role !== 'admin' ? 'not-allowed' : 'pointer', opacity: creator && creator.role !== 'admin' ? 0.8 : 1 }}
                    >
                      <option value="user">User (Retailer Access)</option>
                      <option value="distributor">Distributor (DS)</option>
                      <option value="master_distributor">Master Distributor (MD)</option>
                      <option value="admin">Admin (Full Access)</option>
                    </select>
                  </div>
                  {creator?.role === 'master_distributor' && (
                    <p style={{ fontSize: '0.725rem', color: 'var(--accent-cyan)', marginTop: '0.3rem', margin: 0 }}>
                      ⚡ As a Master Distributor, you can only create Distributors.
                    </p>
                  )}
                  {creator?.role === 'distributor' && (
                    <p style={{ fontSize: '0.725rem', color: 'var(--accent-cyan)', marginTop: '0.3rem', margin: 0 }}>
                      ⚡ As a Distributor, you can only create Users (Retailers).
                    </p>
                  )}
                </div>


                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Reference / Referred By</label>
                  <div className="input-wrapper">
                    <UserCheck className="input-icon" size={18} />
                    <input
                      type="text"
                      className="form-input"
                      placeholder="Agent / referrer name or code"
                      value={reference}
                      onChange={(e) => setReference(e.target.value)}
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Action Buttons */}
          <div style={{ display: 'flex', gap: '0.75rem', marginTop: '2rem' }}>
            <button
              type="button"
              className="btn-secondary"
              style={{ flex: 1, justifyContent: 'center', padding: '0.75rem' }}
              onClick={onClose}
              disabled={loading}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="btn-primary"
              style={{ flex: 1, justifyContent: 'center', padding: '0.75rem', fontWeight: 800 }}
              disabled={loading}
            >
              {loading ? 'Creating User...' : 'Create User'}
            </button>
          </div>
        </form>
      </div>
      )}
    </div>
  );
}

