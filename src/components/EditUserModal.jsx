import React, { useState, useEffect } from 'react';
import { 
  X, 
  UserCheck, 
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
  Mail
} from 'lucide-react';
import { updateUserProfile, updateChildMarkupRates, isProtectedMainAdmin, isCurrentUserMainAdmin } from '../lib/supabase';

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

export function EditUserModal({ isOpen, onClose, user, onUserUpdated, editor = null }) {
  const isMarkupEditor = editor?.role === 'master_distributor' || editor?.role === 'distributor';
  const isProtectedAdminTarget = isProtectedMainAdmin(user);
  const viewerIsMainAdmin = isCurrentUserMainAdmin(editor);
  const [firstName, setFirstName] = useState('');
  const [middleName, setMiddleName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState('user');
  const [status, setStatus] = useState('active');
  const [qrChargePercent, setQrChargePercent] = useState('0');
  const [qrT1ChargePercent, setQrT1ChargePercent] = useState('0');
  const [customOfflineCharge, setCustomOfflineCharge] = useState('');
  const [homeAddress, setHomeAddress] = useState('');
  const [firmAddress, setFirmAddress] = useState('');
  const [profilePic, setProfilePic] = useState('');
  const [reference, setReference] = useState('');
  
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [overrideNetworkRate, setOverrideNetworkRate] = useState(false);

  const isNetworkManagedUser =
    !isMarkupEditor &&
    user?.role === 'user' &&
    Boolean(user?.assigned_ds_id || user?.assigned_md_id || user?.parent_id);
  const isRateLocked = isNetworkManagedUser && !overrideNetworkRate;

  useEffect(() => {
    if (isOpen && user) {
      setFirstName(user.first_name || '');
      setMiddleName(user.middle_name || '');
      setLastName(user.last_name || '');
      
      if (!user.first_name && user.full_name) {
        const parts = user.full_name.split(' ');
        setFirstName(parts[0] || '');
        setMiddleName(parts.length > 2 ? parts.slice(1, -1).join(' ') : '');
        setLastName(parts.length > 1 ? parts[parts.length - 1] : '');
      }

      setEmail(user.email || '');
      setMobileNumber(user.mobile_number || '');
      setPassword(user.password || '');
      setRole(user.role || 'user');
      setStatus(user.status || 'active');
      if (isMarkupEditor) {
        const instantMarkup =
          user.qr_markup_percent !== undefined && user.qr_markup_percent !== null
            ? Number(user.qr_markup_percent)
            : Math.max(0, Number(user.qr_charge_percent || 0) - Number(editor?.qr_charge_percent || 0));
        const t1Markup =
          user.qr_t1_markup_percent !== undefined && user.qr_t1_markup_percent !== null
            ? Number(user.qr_t1_markup_percent)
            : Math.max(0, Number(user.qr_t1_charge_percent || 0) - Number(editor?.qr_t1_charge_percent || 0));
        setQrChargePercent(String(Number(instantMarkup.toFixed(2))));
        setQrT1ChargePercent(String(Number(t1Markup.toFixed(2))));
      } else {
        setQrChargePercent(String(user.qr_charge_percent ?? 0));
        setQrT1ChargePercent(String(user.qr_t1_charge_percent ?? 0));
      }
      setCustomOfflineCharge(user.custom_offline_charge !== null && user.custom_offline_charge !== undefined ? String(user.custom_offline_charge) : '');
      setHomeAddress(user.home_address || '');
      setFirmAddress(user.firm_address || '');
      setProfilePic(user.profile_pic || PRESET_AVATARS[0]);
      setReference(user.reference || '');
      setOverrideNetworkRate(false);
      setErrorMsg('');
    }
  }, [isOpen, user, isMarkupEditor, editor?.qr_charge_percent, editor?.qr_t1_charge_percent]);

  if (!isOpen || !user) return null;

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

    if (isProtectedAdminTarget && !viewerIsMainAdmin) {
      setErrorMsg('Only Main Admin can edit this protected account.');
      return;
    }

    if (!firstName.trim()) {
      setErrorMsg('Please enter First Name.');
      return;
    }

    if (!mobileNumber.trim() || mobileNumber.trim().length !== 10) {
      setErrorMsg('Please enter a valid 10-digit Mobile Number.');
      return;
    }

    const computedFullName = `${firstName.trim()} ${middleName.trim()} ${lastName.trim()}`.replace(/\s+/g, ' ').trim();

    try {
      setLoading(true);
      if (isMarkupEditor) {
        const instMarkup = Number(qrChargePercent);
        const t1Markup = Number(qrT1ChargePercent);
        if (Number.isNaN(instMarkup) || instMarkup < 0 || Number.isNaN(t1Markup) || t1Markup < 0) {
          setErrorMsg('Markup percentage must be 0 or greater.');
          setLoading(false);
          return;
        }

        const profileFields = {
          full_name: computedFullName,
          first_name: firstName.trim(),
          middle_name: middleName.trim(),
          last_name: lastName.trim(),
          email: email.trim(),
          mobile_number: mobileNumber.trim(),
          password: password.trim(),
          status: status,
          home_address: homeAddress.trim(),
          firm_address: firmAddress.trim(),
          profile_pic: profilePic,
          reference: reference.trim()
        };

        await updateUserProfile(user.id, profileFields);
        const rateRes = await updateChildMarkupRates(user.id, {
          instantMarkup: instMarkup,
          t1Markup: t1Markup,
          parentProfile: editor
        });

        if (rateRes.success) {
          onUserUpdated(rateRes.user || { ...user, ...profileFields });
          onClose();
        }
      } else {
        const updatedData = {
          full_name: computedFullName,
          first_name: firstName.trim(),
          middle_name: middleName.trim(),
          last_name: lastName.trim(),
          email: email.trim(),
          mobile_number: isProtectedAdminTarget ? user.mobile_number : mobileNumber.trim(),
          password: password.trim(),
          role: isProtectedAdminTarget ? 'admin' : role,
          status: isProtectedAdminTarget ? 'active' : status,
          qr_charge_percent: isRateLocked ? Number(user.qr_charge_percent || 0) : Number(qrChargePercent) || 0,
          qr_t1_charge_percent: isRateLocked ? Number(user.qr_t1_charge_percent || 0) : Number(qrT1ChargePercent) || 0,
          custom_offline_charge: customOfflineCharge === '' ? null : Number(customOfflineCharge),
          home_address: homeAddress.trim(),
          firm_address: firmAddress.trim(),
          profile_pic: profilePic,
          reference: reference.trim()
        };

        const res = await updateUserProfile(user.id, updatedData);

        if (res.success) {
          onUserUpdated(res.user);
          onClose();
        }
      }
    } catch (err) {
      setErrorMsg(err.message || 'Error updating user');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose} style={{ zIndex: 99999 }}>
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
            <div style={{ padding: '10px', background: 'rgba(6, 182, 212, 0.2)', borderRadius: '12px', color: 'var(--accent-cyan)' }}>
              <UserCheck size={24} />
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <h3 className="modal-title" style={{ fontSize: '1.35rem', fontWeight: 800 }}>Edit User Profile</h3>
                <span style={{ fontSize: '0.8rem', fontWeight: 800, color: 'var(--accent-cyan)', fontFamily: 'var(--font-mono)', background: 'rgba(6, 182, 212, 0.15)', padding: '2px 8px', borderRadius: '6px', border: '1px solid rgba(6, 182, 212, 0.3)' }}>
                  {(user.user_code ? String(user.user_code).replace(/payverse/gi, '09Pay') : '09Pay_001')}
                </span>
              </div>
              <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--text-muted)' }}>Update profile info, charges, address, and status</p>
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
                    htmlFor="edit-user-avatar-upload" 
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
                      id="edit-user-avatar-upload" 
                      type="file" 
                      accept="image/*" 
                      onChange={handleFileUpload} 
                      style={{ display: 'none' }} 
                    />
                  </label>
                </div>

                {/* Avatar Gallery */}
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
                      placeholder="First name"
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
                      placeholder="Middle name"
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
                      placeholder="Last name"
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
                      disabled={isProtectedAdminTarget}
                      style={{ cursor: isProtectedAdminTarget ? 'not-allowed' : 'text', opacity: isProtectedAdminTarget ? 0.75 : 1 }}
                      required
                    />
                  </div>
                </div>

              </div>
            </div>

            {/* RIGHT SECTION: Email, Charges, Addresses, Password, Role & Status */}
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

              {/* Network User Rate Protection Banner (Prevents accidental Admin overwrite of DS/MD users) */}
              {isNetworkManagedUser && (
                <div
                  style={{
                    padding: '0.75rem 1rem',
                    borderRadius: '12px',
                    background: 'rgba(245, 158, 11, 0.12)',
                    border: '1px solid rgba(245, 158, 11, 0.4)',
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '0.6rem'
                  }}
                >
                  <div style={{ fontSize: '0.775rem', color: '#fcd34d', lineHeight: 1.4 }}>
                    <strong style={{ display: 'block', color: '#fbbf24' }}>⚠ DS / MD Network Retailer Protection</strong>
                    This user belongs to a Distributor/MD. QR rates are locked so they don't get changed by mistake.
                  </div>
                  <label
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                      fontSize: '0.75rem',
                      fontWeight: 700,
                      color: overrideNetworkRate ? '#34d399' : '#fde68a',
                      cursor: 'pointer',
                      background: 'rgba(15, 23, 42, 0.7)',
                      padding: '5px 10px',
                      borderRadius: '8px',
                      border: '1px solid rgba(245, 158, 11, 0.35)'
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={overrideNetworkRate}
                      onChange={(e) => setOverrideNetworkRate(e.target.checked)}
                    />
                    Unlock & Override Rate
                  </label>
                </div>
              )}

              {/* Charge Rates / Markup % */}
              {(() => {
                const editorInstant = Number(editor?.qr_charge_percent || 0);
                const editorT1 = Number(editor?.qr_t1_charge_percent || 0);
                const effInstant = (editorInstant + Number(qrChargePercent || 0)).toFixed(2);
                const effT1 = (editorT1 + Number(qrT1ChargePercent || 0)).toFixed(2);

                return (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem' }}>
                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label">
                        {isMarkupEditor ? 'Your Instant QR Markup (%)' : 'QR Payment Charge (%)'}
                        {isRateLocked && <span style={{ fontSize: '0.7rem', color: '#fbbf24', marginLeft: '6px' }}>(Locked)</span>}
                      </label>
                      <div className="input-wrapper">
                        <Percent className="input-icon" size={18} />
                        <input
                          type="number"
                          className="form-input"
                          placeholder={isMarkupEditor ? 'e.g. 0.40 for +0.40%' : 'e.g. 1.5 for 1.5%'}
                          value={qrChargePercent}
                          onChange={(e) => setQrChargePercent(e.target.value)}
                          disabled={isRateLocked}
                          style={{ opacity: isRateLocked ? 0.55 : 1, cursor: isRateLocked ? 'not-allowed' : 'text' }}
                          min="0"
                          max="100"
                          step="any"
                        />
                      </div>
                      <p style={{ fontSize: '0.725rem', color: isMarkupEditor ? 'var(--accent-emerald)' : 'var(--text-dim)', marginTop: '0.3rem', fontWeight: isMarkupEditor ? 700 : 400 }}>
                        {isMarkupEditor
                          ? `Base ${editorInstant}% + Markup ${Number(qrChargePercent || 0)}% = Effective ${effInstant}%`
                          : 'Default QR fee rate for this user.'}
                      </p>
                    </div>

                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label">
                        {isMarkupEditor ? 'Your T+1 QR Markup (%)' : 'T+1 QR Payment Charge (%)'}
                        {isRateLocked && <span style={{ fontSize: '0.7rem', color: '#fbbf24', marginLeft: '6px' }}>(Locked)</span>}
                      </label>
                      <div className="input-wrapper">
                        <Percent className="input-icon" size={18} />
                        <input
                          type="number"
                          className="form-input"
                          placeholder={isMarkupEditor ? 'e.g. 0.20 for +0.20%' : 'e.g. 1.0 for 1.0%'}
                          value={qrT1ChargePercent}
                          onChange={(e) => setQrT1ChargePercent(e.target.value)}
                          disabled={isRateLocked}
                          style={{ opacity: isRateLocked ? 0.55 : 1, cursor: isRateLocked ? 'not-allowed' : 'text' }}
                          min="0"
                          max="100"
                          step="any"
                        />
                      </div>
                      <p style={{ fontSize: '0.725rem', color: isMarkupEditor ? '#fbbf24' : 'var(--text-dim)', marginTop: '0.3rem', fontWeight: isMarkupEditor ? 700 : 400 }}>
                        {isMarkupEditor
                          ? `T+1 Base ${editorT1}% + Markup ${Number(qrT1ChargePercent || 0)}% = Effective ${effT1}%`
                          : 'T+1 QR fee rate (Next-Day 11 AM settlement).'}
                      </p>
                    </div>

                    {!isMarkupEditor && (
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

              {/* Login Password (Positioned directly above Account Role) */}
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">Login Password</label>
                <div className="input-wrapper">
                  <Lock className="input-icon" size={18} />
                  <input
                    type="text"
                    className="form-input"
                    placeholder="Login Password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                  />
                </div>
              </div>

              {/* Role, Reference & Status Grid */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '1rem' }}>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">
                    Account Role
                    {(isMarkupEditor || isProtectedAdminTarget) && (
                      <span style={{ fontSize: '0.7rem', color: 'var(--accent-cyan)', marginLeft: '6px', fontWeight: 800 }}>
                        (Locked)
                      </span>
                    )}
                  </label>
                  <div className="input-wrapper">
                    <ShieldCheck className="input-icon" size={18} />
                    <select
                      className="form-input"
                      value={isProtectedAdminTarget ? 'admin' : role}
                      onChange={(e) => setRole(e.target.value)}
                      disabled={isMarkupEditor || isProtectedAdminTarget}
                      style={{ cursor: (isMarkupEditor || isProtectedAdminTarget) ? 'not-allowed' : 'pointer', opacity: (isMarkupEditor || isProtectedAdminTarget) ? 0.75 : 1 }}
                    >
                      <option value="user">User (Retailer Access)</option>
                      <option value="distributor">Distributor (DS)</option>
                      <option value="master_distributor">Master Distributor (MD)</option>
                      <option value="admin">Admin (Full Access)</option>
                    </select>
                  </div>
                </div>

                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Reference / Referred By</label>
                  <div className="input-wrapper">
                    <UserCheck className="input-icon" size={18} />
                    <input
                      type="text"
                      className="form-input"
                      placeholder="Agent / referrer name"
                      value={reference}
                      onChange={(e) => setReference(e.target.value)}
                    />
                  </div>
                </div>

                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">
                    Account Status
                    {isProtectedAdminTarget && (
                      <span style={{ fontSize: '0.7rem', color: '#fbbf24', marginLeft: '6px', fontWeight: 800 }}>
                        (Locked)
                      </span>
                    )}
                  </label>
                  <select
                    className="form-input no-icon"
                    value={isProtectedAdminTarget ? 'active' : status}
                    onChange={(e) => setStatus(e.target.value)}
                    disabled={isProtectedAdminTarget}
                    style={{ cursor: isProtectedAdminTarget ? 'not-allowed' : 'pointer', opacity: isProtectedAdminTarget ? 0.75 : 1 }}
                  >
                    <option value="active">Active (Full Access)</option>
                    <option value="suspended">Suspended (Blocked)</option>
                  </select>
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
              {loading ? 'Saving Changes...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
