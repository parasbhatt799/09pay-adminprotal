import React, { useState, useEffect } from 'react';
import { 
  X, 
  UserCheck, 
  Smartphone, 
  User, 
  Percent, 
  Home, 
  Building, 
  Camera, 
  ShieldCheck,
  DollarSign,
  Mail,
  CheckCircle,
  AlertCircle,
  Tag,
  Activity
} from 'lucide-react';
import { updateUserProfile } from '../lib/supabase';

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

export function UserProfileModal({ isOpen, onClose, user, onProfileUpdated }) {
  const [profilePic, setProfilePic] = useState('');
  const [saving, setSaving] = useState(false);
  const [successMsg, setSuccessMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (isOpen && user) {
      setProfilePic(user.profile_pic || PRESET_AVATARS[0]);
      setSuccessMsg('');
      setErrorMsg('');
    }
  }, [isOpen, user]);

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

  const handleSavePhoto = async () => {
    setSuccessMsg('');
    setErrorMsg('');

    try {
      setSaving(true);
      const res = await updateUserProfile(user.id, { profile_pic: profilePic });
      
      if (res.success) {
        const updatedUser = { ...user, profile_pic: profilePic };
        onProfileUpdated(updatedUser);
        setSuccessMsg('Profile picture updated successfully!');
        setTimeout(() => setSuccessMsg(''), 3000);
      }
    } catch (err) {
      setErrorMsg(err.message || 'Failed to update profile picture');
    } finally {
      setSaving(false);
    }
  };

  // Name splitting helper
  let firstName = user.first_name || '';
  let middleName = user.middle_name || '';
  let lastName = user.last_name || '';

  if (!firstName && user.full_name) {
    const parts = user.full_name.split(' ');
    firstName = parts[0] || '';
    middleName = parts.length > 2 ? parts.slice(1, -1).join(' ') : '';
    lastName = parts.length > 1 ? parts[parts.length - 1] : '';
  }

  const isPhotoChanged = profilePic !== (user.profile_pic || PRESET_AVATARS[0]);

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
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                <h3 className="modal-title" style={{ fontSize: '1.35rem', fontWeight: 800 }}>My Profile Card</h3>
                <span 
                  style={{ 
                    background: 'linear-gradient(135deg, rgba(6, 182, 212, 0.2) 0%, rgba(59, 130, 246, 0.2) 100%)',
                    border: '1px solid var(--accent-cyan)',
                    color: 'var(--accent-cyan)',
                    fontSize: '0.8rem',
                    fontWeight: 800,
                    padding: '0.2rem 0.65rem',
                    borderRadius: '8px',
                    letterSpacing: '0.5px',
                    fontFamily: 'var(--font-mono)'
                  }}
                >
                  {(user.user_code ? String(user.user_code).replace(/payverse/gi, '09Pay') : '09Pay_001')}
                </span>
                <span className={`role-tag ${user.role === 'admin' ? 'admin' : 'user'}`}>
                  {user.role || 'user'}
                </span>
              </div>
              <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                Account information & personal profile picture settings
              </p>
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

        {successMsg && (
          <div className="alert-toast success" style={{ marginBottom: '1.25rem', background: 'rgba(16, 185, 129, 0.15)', border: '1px solid rgba(16, 185, 129, 0.4)', color: 'var(--accent-emerald)' }}>
            <CheckCircle size={18} />
            <span>{successMsg}</span>
          </div>
        )}

        {/* WIDE 2-SECTION DISPLAY LAYOUT GRID */}
        <div 
          style={{ 
            display: 'grid', 
            gridTemplateColumns: '330px 1fr', 
            gap: '1.75rem', 
            alignItems: 'start' 
          }}
        >
          {/* LEFT SECTION: Profile Picture Customizer + Personal Info Badges */}
          <div 
            style={{ 
              background: 'rgba(15, 23, 42, 0.75)', 
              padding: '1.25rem', 
              borderRadius: '16px', 
              border: '1px solid var(--border-color)',
              display: 'flex',
              flexDirection: 'column',
              gap: '1.25rem'
            }}
          >
            {/* Profile Photo Preview & Camera Upload (Editable) */}
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.75rem' }}>
              <div style={{ position: 'relative' }}>
                <img 
                  src={profilePic || PRESET_AVATARS[0]} 
                  alt="Profile Preview" 
                  style={{ 
                    width: '100px', 
                    height: '100px', 
                    borderRadius: '50%', 
                    objectFit: 'cover', 
                    border: '3px solid var(--accent-cyan)',
                    boxShadow: '0 0 22px rgba(6, 182, 212, 0.4)'
                  }} 
                />
                <label 
                  htmlFor="user-profile-avatar-upload" 
                  style={{ 
                    position: 'absolute', 
                    bottom: 0, 
                    right: 0, 
                    background: 'var(--primary)', 
                    color: '#ffffff', 
                    borderRadius: '50%', 
                    padding: '8px', 
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    boxShadow: '0 2px 8px rgba(0,0,0,0.5)',
                    transition: 'transform 0.2s ease'
                  }}
                  title="Upload Custom Photo"
                >
                  <Camera size={15} />
                  <input 
                    id="user-profile-avatar-upload" 
                    type="file" 
                    accept="image/*" 
                    onChange={handleFileUpload} 
                    style={{ display: 'none' }} 
                  />
                </label>
              </div>

              {/* Avatar Gallery (Editable) */}
              <div style={{ width: '100%' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.4rem' }}>
                  <label className="form-label" style={{ fontWeight: 700, fontSize: '0.775rem', marginBottom: 0 }}>
                    Change Avatar Photo
                  </label>
                  <span style={{ fontSize: '0.7rem', color: 'var(--accent-cyan)', fontWeight: 600 }}>
                    8 Avatars
                  </span>
                </div>

                <div 
                  className="no-scrollbar"
                  style={{ 
                    display: 'flex', 
                    alignItems: 'center', 
                    justify: 'space-between',
                    gap: '0.3rem', 
                    flexWrap: 'nowrap', 
                    overflowX: 'auto',
                    padding: '0.35rem 0.4rem',
                    background: 'rgba(0, 0, 0, 0.3)',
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

            {/* Read-Only Personal Details Badges */}
            <div style={{ borderTop: '1px solid var(--border-color)', paddingTop: '1rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              <h4 style={{ margin: 0, fontSize: '0.8rem', fontWeight: 800, color: 'var(--accent-cyan)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                Personal Information
              </h4>

              {/* Unique User ID Code Badge */}
              <div 
                style={{ 
                  background: 'rgba(6, 182, 212, 0.1)', 
                  border: '1px solid rgba(6, 182, 212, 0.3)', 
                  padding: '0.65rem 0.85rem', 
                  borderRadius: '12px' 
                }}
              >
                <span style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--accent-cyan)', display: 'flex', alignItems: 'center', gap: '0.35rem', marginBottom: '0.2rem' }}>
                  <Tag size={13} style={{ color: 'var(--accent-cyan)' }} /> Unique User ID
                </span>
                <span style={{ fontSize: '0.95rem', fontWeight: 900, color: 'var(--accent-cyan)', fontFamily: 'var(--font-mono)' }}>
                  {(user.user_code ? String(user.user_code).replace(/payverse/gi, '09Pay') : '09Pay_001')}
                </span>
              </div>

              {/* Full Name Badge */}
              <div 
                style={{ 
                  background: 'rgba(255, 255, 255, 0.03)', 
                  border: '1px solid rgba(255, 255, 255, 0.07)', 
                  padding: '0.65rem 0.85rem', 
                  borderRadius: '12px' 
                }}
              >
                <span style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '0.35rem', marginBottom: '0.2rem' }}>
                  <User size={13} style={{ color: 'var(--accent-cyan)' }} /> Full Name
                </span>
                <span style={{ fontSize: '0.9rem', fontWeight: 800, color: '#ffffff' }}>
                  {`${firstName} ${middleName} ${lastName}`.replace(/\s+/g, ' ').trim() || user.full_name || '-'}
                </span>
              </div>

              {/* Mobile Number Badge */}
              <div 
                style={{ 
                  background: 'rgba(255, 255, 255, 0.03)', 
                  border: '1px solid rgba(255, 255, 255, 0.07)', 
                  padding: '0.65rem 0.85rem', 
                  borderRadius: '12px' 
                }}
              >
                <span style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '0.35rem', marginBottom: '0.2rem' }}>
                  <Smartphone size={13} style={{ color: 'var(--accent-emerald)' }} /> Mobile Number (Login ID)
                </span>
                <span style={{ fontSize: '0.9rem', fontWeight: 800, color: 'var(--accent-emerald)', fontFamily: 'var(--font-mono)' }}>
                  {user.mobile_number || '-'}
                </span>
              </div>
            </div>
          </div>

          {/* RIGHT SECTION: Display Badges for Email, Charges, Addresses, Role, Reference & Status */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            {/* Email Address Display Badge */}
            <div 
              style={{ 
                background: 'rgba(255, 255, 255, 0.03)', 
                border: '1px solid rgba(255, 255, 255, 0.07)', 
                padding: '0.75rem 1rem', 
                borderRadius: '12px' 
              }}
            >
              <span style={{ fontSize: '0.725rem', fontWeight: 700, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '0.4rem', marginBottom: '0.25rem' }}>
                <Mail size={14} style={{ color: 'var(--accent-cyan)' }} /> Email Address
              </span>
              <span style={{ fontSize: '0.95rem', fontWeight: 700, color: user.email ? '#ffffff' : 'var(--text-dim)' }}>
                {user.email || 'Not Provided'}
              </span>
            </div>

            {/* Charge Rates Display Grid */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem' }}>
              <div 
                style={{ 
                  background: 'rgba(255, 255, 255, 0.03)', 
                  border: '1px solid rgba(255, 255, 255, 0.07)', 
                  padding: '0.75rem 1rem', 
                  borderRadius: '12px' 
                }}
              >
                <span style={{ fontSize: '0.725rem', fontWeight: 700, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '0.4rem', marginBottom: '0.25rem' }}>
                  <Percent size={14} style={{ color: 'var(--accent-emerald)' }} /> Assigned QR Charge (%)
                </span>
                <span style={{ fontSize: '1rem', fontWeight: 900, color: 'var(--accent-emerald)', fontFamily: 'var(--font-mono)' }}>
                  {user.qr_charge_percent ?? 0}%
                </span>
              </div>

              <div 
                style={{ 
                  background: 'rgba(255, 255, 255, 0.03)', 
                  border: '1px solid rgba(255, 255, 255, 0.07)', 
                  padding: '0.75rem 1rem', 
                  borderRadius: '12px' 
                }}
              >
                <span style={{ fontSize: '0.725rem', fontWeight: 700, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '0.4rem', marginBottom: '0.25rem' }}>
                  <DollarSign size={14} style={{ color: 'var(--accent-amber)' }} /> Custom Offline Charge Override
                </span>
                <span style={{ fontSize: '0.95rem', fontWeight: 800, color: user.custom_offline_charge !== null && user.custom_offline_charge !== undefined ? '#ffffff' : 'var(--text-dim)' }}>
                  {user.custom_offline_charge !== null && user.custom_offline_charge !== undefined ? `${user.custom_offline_charge}` : 'Slab Rules (Default)'}
                </span>
              </div>
            </div>

            {/* Addresses Display Grid */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem' }}>
              <div 
                style={{ 
                  background: 'rgba(255, 255, 255, 0.03)', 
                  border: '1px solid rgba(255, 255, 255, 0.07)', 
                  padding: '0.75rem 1rem', 
                  borderRadius: '12px',
                  minHeight: '80px'
                }}
              >
                <span style={{ fontSize: '0.725rem', fontWeight: 700, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '0.4rem', marginBottom: '0.35rem' }}>
                  <Home size={14} style={{ color: 'var(--accent-cyan)' }} /> Home Address
                </span>
                <p style={{ margin: 0, fontSize: '0.875rem', fontWeight: 600, color: user.home_address ? '#ffffff' : 'var(--text-dim)', lineHeight: 1.45 }}>
                  {user.home_address || 'Not Provided'}
                </p>
              </div>

              <div 
                style={{ 
                  background: 'rgba(255, 255, 255, 0.03)', 
                  border: '1px solid rgba(255, 255, 255, 0.07)', 
                  padding: '0.75rem 1rem', 
                  borderRadius: '12px',
                  minHeight: '80px'
                }}
              >
                <span style={{ fontSize: '0.725rem', fontWeight: 700, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '0.4rem', marginBottom: '0.35rem' }}>
                  <Building size={14} style={{ color: 'var(--accent-purple)' }} /> Firm / Business Address
                </span>
                <p style={{ margin: 0, fontSize: '0.875rem', fontWeight: 600, color: user.firm_address ? '#ffffff' : 'var(--text-dim)', lineHeight: 1.45 }}>
                  {user.firm_address || 'Not Provided'}
                </p>
              </div>
            </div>

            {/* Account Role, Reference & Account Status Display Grid */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '1rem' }}>
              <div 
                style={{ 
                  background: 'rgba(255, 255, 255, 0.03)', 
                  border: '1px solid rgba(255, 255, 255, 0.07)', 
                  padding: '0.75rem 1rem', 
                  borderRadius: '12px' 
                }}
              >
                <span style={{ fontSize: '0.725rem', fontWeight: 700, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '0.4rem', marginBottom: '0.25rem' }}>
                  <ShieldCheck size={14} style={{ color: 'var(--accent-cyan)' }} /> Account Role
                </span>
                <span style={{ fontSize: '0.9rem', fontWeight: 800, color: '#ffffff' }}>
                  {user.role === 'admin' ? 'Admin (Full Access)' : 'User (Standard Access)'}
                </span>
              </div>

              <div 
                style={{ 
                  background: 'rgba(255, 255, 255, 0.03)', 
                  border: '1px solid rgba(255, 255, 255, 0.07)', 
                  padding: '0.75rem 1rem', 
                  borderRadius: '12px' 
                }}
              >
                <span style={{ fontSize: '0.725rem', fontWeight: 700, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '0.4rem', marginBottom: '0.25rem' }}>
                  <Tag size={14} style={{ color: 'var(--accent-amber)' }} /> Reference / Referred By
                </span>
                <span style={{ fontSize: '0.9rem', fontWeight: 800, color: user.reference ? '#ffffff' : 'var(--text-dim)' }}>
                  {user.reference || 'None'}
                </span>
              </div>

              <div 
                style={{ 
                  background: 'rgba(255, 255, 255, 0.03)', 
                  border: '1px solid rgba(255, 255, 255, 0.07)', 
                  padding: '0.75rem 1rem', 
                  borderRadius: '12px' 
                }}
              >
                <span style={{ fontSize: '0.725rem', fontWeight: 700, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '0.4rem', marginBottom: '0.25rem' }}>
                  <Activity size={14} style={{ color: user.status === 'active' ? 'var(--accent-emerald)' : 'var(--accent-rose)' }} /> Account Status
                </span>
                <span style={{ fontSize: '0.9rem', fontWeight: 900, color: user.status === 'active' ? 'var(--accent-emerald)' : 'var(--accent-rose)' }}>
                  {user.status === 'active' ? 'Active (Full Access)' : 'Suspended (Blocked)'}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Action Footer */}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '2rem' }}>
          {isPhotoChanged && (
            <button
              type="button"
              className="btn-primary"
              onClick={handleSavePhoto}
              disabled={saving}
              style={{ padding: '0.7rem 1.5rem', fontWeight: 800 }}
            >
              {saving ? 'Saving Photo...' : 'Save Profile Picture'}
            </button>
          )}

          <button
            type="button"
            className="btn-secondary"
            onClick={onClose}
            style={{ padding: '0.7rem 1.5rem' }}
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
