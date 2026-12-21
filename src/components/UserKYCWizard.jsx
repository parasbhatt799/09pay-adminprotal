import React, { useState, useEffect } from 'react';
import { 
  User, 
  Smartphone, 
  Camera, 
  FileText, 
  CreditCard, 
  Building, 
  Home, 
  CheckCircle, 
  AlertCircle, 
  ArrowRight, 
  ArrowLeft, 
  Upload, 
  ShieldCheck, 
  Clock, 
  RefreshCw, 
  Image as ImageIcon,
  Check,
  X,
  LogOut
} from 'lucide-react';
import { submitKYCRequest, fetchUserProfile, supabase } from '../lib/supabase';

export function UserKYCWizard({ user, onKYCUpdated, onLogout }) {
  const [currentStep, setCurrentStep] = useState(1);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Form Fields State
  const [firstName, setFirstName] = useState(user?.first_name || '');
  const [middleName, setMiddleName] = useState(user?.middle_name || '');
  const [lastName, setLastName] = useState(user?.last_name || '');
  const [homeAddress, setHomeAddress] = useState(user?.home_address || '');
  const [firmAddress, setFirmAddress] = useState(user?.firm_address || '');
  const [selfiePic, setSelfiePic] = useState(user?.profile_pic || '');
  
  const [panNumber, setPanNumber] = useState(user?.pan_number || '');
  const [panCardPic, setPanCardPic] = useState(user?.pan_card_pic || '');

  const [aadhaarNumber, setAadhaarNumber] = useState(user?.aadhaar_number || '');
  const [aadhaarFrontPic, setAadhaarFrontPic] = useState(user?.aadhaar_front_pic || '');
  const [aadhaarBackPic, setAadhaarBackPic] = useState(user?.aadhaar_back_pic || '');

  const [chequePic, setChequePic] = useState(user?.cheque_pic || '');

  const [userProfile, setUserProfile] = useState(user);

  // Sync profile data and listen for real-time KYC status changes
  const refreshProfile = async () => {
    if (!localStorage.getItem('09pay_user')) return;
    if (user?.id) {
      try {
        const updated = await fetchUserProfile(user.id);
        if (updated && localStorage.getItem('09pay_user')) {
          setUserProfile(updated);
          if (onKYCUpdated) onKYCUpdated(updated);
        }
      } catch (e) {}
    }
  };

  useEffect(() => {
    setUserProfile(user);
  }, [user]);

  useEffect(() => {
    if (!supabase || !user?.id) return;

    const channel = supabase
      .channel('user-kyc-realtime')
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'profiles' }, (payload) => {
        if (!localStorage.getItem('09pay_user')) return;
        if (payload.new && payload.new.id === user.id) {
          setUserProfile(payload.new);
          if (onKYCUpdated) onKYCUpdated(payload.new);
        }
      })
      .subscribe();

    const handleRealtimeBroadcast = (e) => {
      if (e.detail?.type === 'KYC_APPROVED' || e.detail?.type === 'KYC_REJECTED') {
        refreshProfile();
      }
    };

    window.addEventListener('09pay-user-updated', refreshProfile);
    window.addEventListener('09pay-kyc-requests-updated', refreshProfile);

    try {
      const bc = new BroadcastChannel('09pay_realtime_kyc');
      bc.onmessage = (msg) => {
        if (msg.data?.payload?.userId === user.id) {
          refreshProfile();
        }
      };
      return () => {
        bc.close();
        window.removeEventListener('09pay-user-updated', refreshProfile);
        window.removeEventListener('09pay-kyc-requests-updated', refreshProfile);
        if (channel && supabase) supabase.removeChannel(channel);
      };
    } catch (e) {
      return () => {
        window.removeEventListener('09pay-user-updated', refreshProfile);
        window.removeEventListener('09pay-kyc-requests-updated', refreshProfile);
        if (channel && supabase) supabase.removeChannel(channel);
      };
    }
  }, [user?.id]);

  // Image Upload Helper
  const handleImageFileChange = (e, setterFn) => {
    const file = e.target.files[0];
    if (file) {
      if (file.size > 5 * 1024 * 1024) {
        setErrorMsg('Image file size should be under 5MB');
        return;
      }
      const reader = new FileReader();
      reader.onloadend = () => {
        setterFn(reader.result);
        setErrorMsg('');
      };
      reader.readAsDataURL(file);
    }
  };

  // Step Validation & Navigation
  const handleNextStep = () => {
    setErrorMsg('');
    if (currentStep === 1) {
      if (!selfiePic) {
        setErrorMsg('Please upload a clear Selfie photo.');
        return;
      }
      if (!firstName.trim()) {
        setErrorMsg('Please enter your First Name.');
        return;
      }
      if (!homeAddress.trim()) {
        setErrorMsg('Please enter your Home Address.');
        return;
      }
      if (!firmAddress.trim()) {
        setErrorMsg('Please enter your Firm / Business Address.');
        return;
      }
    } else if (currentStep === 2) {
      if (!panCardPic) {
        setErrorMsg('Please upload a photo of your PAN Card.');
        return;
      }
      if (!panNumber.trim() || panNumber.trim().length < 10) {
        setErrorMsg('Please enter a valid 10-character PAN Card number.');
        return;
      }
    } else if (currentStep === 3) {
      if (!aadhaarFrontPic) {
        setErrorMsg('Please upload Aadhaar Card Front photo.');
        return;
      }
      if (!aadhaarBackPic) {
        setErrorMsg('Please upload Aadhaar Card Back photo.');
        return;
      }
      if (!aadhaarNumber.trim() || aadhaarNumber.trim().length < 12) {
        setErrorMsg('Please enter a valid 12-digit Aadhaar Card number.');
        return;
      }
    }
    setCurrentStep((prev) => Math.min(prev + 1, 4));
  };

  const handlePrevStep = () => {
    setErrorMsg('');
    setCurrentStep((prev) => Math.max(prev - 1, 1));
  };

  // Final KYC Submission
  const handleSubmitKYC = async (e) => {
    e.preventDefault();
    setErrorMsg('');

    if (!chequePic) {
      setErrorMsg('Please upload Cancelled Cheque photo to complete step 4.');
      return;
    }

    try {
      setLoading(true);
      const res = await submitKYCRequest({
        userId: user.id,
        userName: `${firstName} ${middleName} ${lastName}`.trim() || user.full_name,
        userMobile: user.mobile_number,
        firstName: firstName.trim(),
        middleName: middleName.trim(),
        lastName: lastName.trim(),
        homeAddress: homeAddress.trim(),
        firmAddress: firmAddress.trim(),
        selfiePic: selfiePic, // Selfie photo automatically saved as profile picture!
        panNumber: panNumber.trim().toUpperCase(),
        panCardPic: panCardPic,
        aadhaarNumber: aadhaarNumber.trim(),
        aadhaarFrontPic: aadhaarFrontPic,
        aadhaarBackPic: aadhaarBackPic,
        chequePic: chequePic
      });

      if (res.success) {
        refreshProfile();
      }
    } catch (err) {
      setErrorMsg(err.message || 'Failed to submit KYC verification request.');
    } finally {
      setLoading(false);
    }
  };

  const kycStatus = userProfile?.kyc_status || 'not_submitted';

  // 1. PENDING STATUS VIEW
  if (kycStatus === 'pending') {
    return (
      <div className="kyc-container" style={{ minHeight: '80vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '2rem 1rem' }}>
        <div 
          className="glass-card" 
          style={{ 
            maxWidth: '600px', 
            width: '100%', 
            padding: '2.5rem', 
            textAlign: 'center',
            borderLeft: '4px solid var(--accent-amber)',
            background: 'linear-gradient(135deg, rgba(245, 158, 11, 0.08) 0%, rgba(15, 23, 42, 0.95) 100%)'
          }}
        >
          <div 
            style={{ 
              display: 'inline-flex', 
              padding: '20px', 
              background: 'rgba(245, 158, 11, 0.15)', 
              borderRadius: '50%', 
              color: 'var(--accent-amber)',
              marginBottom: '1.25rem',
              boxShadow: '0 0 30px rgba(245, 158, 11, 0.25)'
            }}
          >
            <Clock size={48} />
          </div>

          <h2 style={{ fontSize: '1.65rem', fontWeight: 900, margin: '0 0 0.5rem 0', color: '#ffffff' }}>
            KYC Verification Under Review
          </h2>

          <div 
            style={{ 
              display: 'inline-flex', 
              alignItems: 'center', 
              gap: '6px', 
              background: 'rgba(245, 158, 11, 0.15)', 
              color: 'var(--accent-amber)',
              padding: '6px 14px',
              borderRadius: '20px',
              fontWeight: 800,
              fontSize: '0.825rem',
              marginBottom: '1.25rem',
              border: '1px solid rgba(245, 158, 11, 0.3)'
            }}
          >
            <RefreshCw size={14} className="spinning-icon" />
            Status: Pending Admin Approval
          </div>

          <p style={{ fontSize: '0.925rem', color: 'var(--text-muted)', lineHeight: '1.6', marginBottom: '1.75rem' }}>
            Thank you for submitting your KYC documents. Our Admin verification team is reviewing your Selfie, PAN Card, Aadhaar Card, and Cancelled Cheque. Once approved, your 09Pay dashboard will automatically activate in real-time.
          </p>

          <div style={{ padding: '1.25rem', background: 'rgba(0,0,0,0.3)', borderRadius: '14px', border: '1px solid var(--border-color)', textAlign: 'left', marginBottom: '1.75rem' }}>
            <h4 style={{ margin: '0 0 0.6rem 0', fontSize: '0.875rem', fontWeight: 800, color: 'var(--accent-cyan)' }}>
              Submitted Information Summary:
            </h4>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem', fontSize: '0.8rem', color: 'var(--text-main)' }}>
              <div><strong>Applicant:</strong> {userProfile?.full_name || 'User'}</div>
              <div><strong>Mobile:</strong> {userProfile?.mobile_number}</div>
              <div><strong>PAN Number:</strong> {userProfile?.pan_number || 'Submitted'}</div>
              <div><strong>Aadhaar:</strong> {userProfile?.aadhaar_number || 'Submitted'}</div>
            </div>
          </div>

          <div style={{ display: 'flex', gap: '1rem', justifyContent: 'center' }}>
            <button className="btn-secondary" onClick={refreshProfile} style={{ padding: '0.65rem 1.5rem', fontWeight: 700 }}>
              <RefreshCw size={16} />
              Check Status Now
            </button>
            {onLogout && (
              <button className="btn-secondary" onClick={onLogout} style={{ padding: '0.65rem 1.5rem' }}>
                <LogOut size={16} />
                Logout
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  // 2. REJECTED STATUS VIEW
  if (kycStatus === 'rejected') {
    return (
      <div className="kyc-container" style={{ minHeight: '80vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '2rem 1rem' }}>
        <div 
          className="glass-card" 
          style={{ 
            maxWidth: '600px', 
            width: '100%', 
            padding: '2.5rem', 
            textAlign: 'center',
            borderLeft: '4px solid var(--accent-rose)',
            background: 'linear-gradient(135deg, rgba(244, 63, 94, 0.08) 0%, rgba(15, 23, 42, 0.95) 100%)'
          }}
        >
          <div 
            style={{ 
              display: 'inline-flex', 
              padding: '20px', 
              background: 'rgba(244, 63, 94, 0.15)', 
              borderRadius: '50%', 
              color: 'var(--accent-rose)',
              marginBottom: '1.25rem',
              boxShadow: '0 0 30px rgba(244, 63, 94, 0.25)'
            }}
          >
            <AlertCircle size={48} />
          </div>

          <h2 style={{ fontSize: '1.65rem', fontWeight: 900, margin: '0 0 0.5rem 0', color: '#ffffff' }}>
            KYC Verification Rejected
          </h2>

          <div 
            style={{ 
              padding: '1rem 1.25rem', 
              background: 'rgba(244, 63, 94, 0.12)', 
              borderRadius: '12px', 
              border: '1px solid rgba(244, 63, 94, 0.3)',
              color: '#fecdd3',
              textAlign: 'left',
              marginBottom: '1.75rem'
            }}
          >
            <strong style={{ display: 'block', fontSize: '0.85rem', color: 'var(--accent-rose)', marginBottom: '0.25rem' }}>
              Rejection Reason from Admin:
            </strong>
            <p style={{ margin: 0, fontSize: '0.9rem', fontWeight: 600 }}>
              "{userProfile?.kyc_rejection_reason || 'Document validation failed. Please upload clear document photos.'}"
            </p>
          </div>

          <p style={{ fontSize: '0.9rem', color: 'var(--text-muted)', lineHeight: '1.5', marginBottom: '1.75rem' }}>
            Please re-submit your KYC details with clear photos of your Selfie, PAN Card, Aadhaar Card, and Cancelled Cheque.
          </p>

          <div style={{ display: 'flex', gap: '1rem', justifyContent: 'center' }}>
            <button 
              className="btn-primary" 
              onClick={() => {
                setCurrentStep(1);
                // Temporarily allow editing wizard
                setUserProfile({ ...userProfile, kyc_status: 'not_submitted' });
              }} 
              style={{ padding: '0.75rem 2rem', fontWeight: 800 }}
            >
              <RefreshCw size={18} />
              Re-submit KYC Verification Now
            </button>
            {onLogout && (
              <button className="btn-secondary" onClick={onLogout} style={{ padding: '0.75rem 1.5rem' }}>
                <LogOut size={16} />
                Logout
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  // 3. 4-STEP KYC WIZARD VIEW ('not_submitted' or re-submission)
  return (
    <div className="kyc-wizard-wrapper" style={{ maxWidth: '850px', margin: '0 auto', padding: '1.5rem 1rem' }}>
      {/* Header Banner */}
      <div className="glass-card" style={{ padding: '1.75rem', marginBottom: '1.5rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.25rem' }}>
            <ShieldCheck size={24} style={{ color: 'var(--accent-cyan)' }} />
            <h2 style={{ margin: 0, fontSize: '1.4rem', fontWeight: 900 }}>Mandatory User KYC Verification</h2>
          </div>
          <p style={{ margin: 0, fontSize: '0.825rem', color: 'var(--text-muted)' }}>
            Complete the 4-step identity verification process to activate your account
          </p>
        </div>
        {onLogout && (
          <button className="btn-secondary" onClick={onLogout} style={{ padding: '0.45rem 0.9rem', fontSize: '0.8rem' }}>
            <LogOut size={14} />
            Logout
          </button>
        )}
      </div>

      {/* Progress Stepper Bar */}
      <div className="glass-card" style={{ padding: '1.25rem', marginBottom: '1.5rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', position: 'relative' }}>
          {/* Connector Line */}
          <div 
            style={{ 
              position: 'absolute', 
              top: '18px', 
              left: '10%', 
              right: '10%', 
              height: '3px', 
              background: 'rgba(255, 255, 255, 0.1)', 
              zIndex: 1 
            }} 
          />
          <div 
            style={{ 
              position: 'absolute', 
              top: '18px', 
              left: '10%', 
              width: `${((currentStep - 1) / 3) * 80}%`, 
              height: '3px', 
              background: 'var(--accent-cyan)', 
              zIndex: 2,
              transition: 'width 0.3s ease'
            }} 
          />

          {/* Stepper Nodes */}
          {[
            { step: 1, label: 'Selfie & Details' },
            { step: 2, label: 'PAN Card' },
            { step: 3, label: 'Aadhaar Card' },
            { step: 4, label: 'Cancelled Cheque' }
          ].map((item) => {
            const isCompleted = currentStep > item.step;
            const isActive = currentStep === item.step;
            return (
              <div 
                key={item.step} 
                style={{ 
                  display: 'flex', 
                  flexDirection: 'column', 
                  alignItems: 'center', 
                  zIndex: 3, 
                  cursor: isCompleted ? 'pointer' : 'default' 
                }}
                onClick={() => isCompleted && setCurrentStep(item.step)}
              >
                <div 
                  style={{ 
                    width: '36px', 
                    height: '36px', 
                    borderRadius: '50%', 
                    display: 'flex', 
                    alignItems: 'center', 
                    justifyContent: 'center',
                    fontWeight: 800,
                    fontSize: '0.875rem',
                    background: isCompleted 
                      ? 'var(--accent-emerald)' 
                      : isActive 
                        ? 'var(--accent-cyan)' 
                        : 'rgba(15, 23, 42, 0.9)',
                    color: isCompleted || isActive ? '#ffffff' : 'var(--text-muted)',
                    border: isActive 
                      ? '3px solid rgba(6, 182, 212, 0.4)' 
                      : '2px solid rgba(255, 255, 255, 0.15)',
                    boxShadow: isActive ? '0 0 15px rgba(6, 182, 212, 0.5)' : 'none',
                    transition: 'all 0.3s ease'
                  }}
                >
                  {isCompleted ? <Check size={18} /> : item.step}
                </div>
                <span 
                  style={{ 
                    fontSize: '0.75rem', 
                    marginTop: '0.4rem', 
                    fontWeight: isActive ? 800 : 600,
                    color: isActive ? 'var(--accent-cyan)' : (isCompleted ? 'var(--accent-emerald)' : 'var(--text-muted)')
                  }}
                >
                  {item.label}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {errorMsg && (
        <div className="alert-toast error" style={{ marginBottom: '1.25rem' }}>
          <AlertCircle size={18} />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* STEP FORM CONTENT */}
      <div className="glass-card" style={{ padding: '2rem' }}>
        {/* STEP 1: Selfie & Personal Details */}
        {currentStep === 1 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
            <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 800, color: 'var(--accent-cyan)', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Camera size={20} />
              Step 1: Selfie Upload & Personal Details
            </h3>

            {/* Selfie Photo Upload Box */}
            <div 
              style={{ 
                background: 'rgba(15, 23, 42, 0.65)', 
                padding: '1.5rem', 
                borderRadius: '16px', 
                border: '1px dashed var(--accent-cyan)',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '1rem'
              }}
            >
              <div style={{ textAlign: 'center' }}>
                <span style={{ fontWeight: 700, fontSize: '0.9rem', color: '#ffffff' }}>
                  Selfie Photo Upload <span style={{ color: 'var(--accent-rose)' }}>*</span>
                </span>
                <p style={{ margin: '0.2rem 0 0 0', fontSize: '0.75rem', color: 'var(--accent-cyan)', fontWeight: 600 }}>
                  ⚡ Note: Uploaded selfie photo will automatically be set as your profile picture!
                </p>
              </div>

              <div style={{ position: 'relative' }}>
                {selfiePic ? (
                  <img 
                    src={selfiePic} 
                    alt="Selfie Preview" 
                    style={{ 
                      width: '120px', 
                      height: '120px', 
                      borderRadius: '50%', 
                      objectFit: 'cover', 
                      border: '3px solid var(--accent-cyan)',
                      boxShadow: '0 0 20px rgba(6, 182, 212, 0.4)'
                    }} 
                  />
                ) : (
                  <div 
                    style={{ 
                      width: '120px', 
                      height: '120px', 
                      borderRadius: '50%', 
                      background: 'rgba(0,0,0,0.4)', 
                      display: 'flex', 
                      alignItems: 'center', 
                      justifyContent: 'center',
                      border: '2px dashed var(--border-color)',
                      color: 'var(--text-muted)'
                    }}
                  >
                    <Camera size={40} />
                  </div>
                )}
              </div>

              <label className="btn-secondary" style={{ cursor: 'pointer', padding: '0.5rem 1.25rem', fontSize: '0.85rem' }}>
                <Upload size={16} />
                {selfiePic ? 'Change Selfie Photo' : 'Upload Selfie Photo'}
                <input 
                  type="file" 
                  accept="image/*" 
                  onChange={(e) => handleImageFileChange(e, setSelfiePic)} 
                  style={{ display: 'none' }} 
                />
              </label>
            </div>

            {/* Input Fields */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem' }}>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">First Name <span style={{ color: 'var(--accent-rose)' }}>*</span></label>
                <div className="input-wrapper">
                  <User className="input-icon" size={18} />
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

              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">Middle Name</label>
                <div className="input-wrapper">
                  <User className="input-icon" size={18} />
                  <input
                    type="text"
                    className="form-input"
                    placeholder="Enter middle name"
                    value={middleName}
                    onChange={(e) => setMiddleName(e.target.value)}
                  />
                </div>
              </div>

              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">Last Name</label>
                <div className="input-wrapper">
                  <User className="input-icon" size={18} />
                  <input
                    type="text"
                    className="form-input"
                    placeholder="Enter last name"
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                  />
                </div>
              </div>
            </div>

            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">Mobile Number (Registered)</label>
              <div className="input-wrapper">
                <Smartphone className="input-icon" size={18} />
                <input
                  type="text"
                  className="form-input"
                  value={user?.mobile_number || ''}
                  readOnly
                  disabled
                  style={{ opacity: 0.7, background: 'rgba(0,0,0,0.3)', fontWeight: 700 }}
                />
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1rem' }}>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">Home Address <span style={{ color: 'var(--accent-rose)' }}>*</span></label>
                <div className="input-wrapper" style={{ position: 'relative' }}>
                  <Home className="input-icon" size={18} style={{ top: '0.85rem' }} />
                  <textarea
                    className="form-input"
                    rows={3}
                    placeholder="Enter full home address"
                    value={homeAddress}
                    onChange={(e) => setHomeAddress(e.target.value)}
                    required
                    style={{ minHeight: '80px', paddingTop: '0.65rem', paddingLeft: '2.5rem', resize: 'vertical' }}
                  />
                </div>
              </div>

              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">Firm / Business Address <span style={{ color: 'var(--accent-rose)' }}>*</span></label>
                <div className="input-wrapper" style={{ position: 'relative' }}>
                  <Building className="input-icon" size={18} style={{ top: '0.85rem' }} />
                  <textarea
                    className="form-input"
                    rows={3}
                    placeholder="Enter full firm or business address"
                    value={firmAddress}
                    onChange={(e) => setFirmAddress(e.target.value)}
                    required
                    style={{ minHeight: '80px', paddingTop: '0.65rem', paddingLeft: '2.5rem', resize: 'vertical' }}
                  />
                </div>
              </div>
            </div>
          </div>
        )}

        {/* STEP 2: PAN Card Upload */}
        {currentStep === 2 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
            <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 800, color: 'var(--accent-cyan)', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <CreditCard size={20} />
              Step 2: PAN Card Upload & Document Details
            </h3>

            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">PAN Card Number <span style={{ color: 'var(--accent-rose)' }}>*</span></label>
              <div className="input-wrapper">
                <FileText className="input-icon" size={18} />
                <input
                  type="text"
                  className="form-input"
                  placeholder="e.g. ABCDE1234F"
                  value={panNumber}
                  onChange={(e) => setPanNumber(e.target.value.toUpperCase())}
                  maxLength={10}
                  required
                  style={{ textTransform: 'uppercase', fontFamily: 'var(--font-mono)', letterSpacing: '1px', fontWeight: 700 }}
                />
              </div>
            </div>

            <div 
              style={{ 
                background: 'rgba(15, 23, 42, 0.65)', 
                padding: '1.5rem', 
                borderRadius: '16px', 
                border: '1px dashed var(--border-color)',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '1rem'
              }}
            >
              <span style={{ fontWeight: 700, fontSize: '0.9rem', color: '#ffffff' }}>
                PAN Card Photo (Front View) <span style={{ color: 'var(--accent-rose)' }}>*</span>
              </span>

              {panCardPic ? (
                <div style={{ position: 'relative', width: '100%', maxWidth: '360px' }}>
                  <img 
                    src={panCardPic} 
                    alt="PAN Card Preview" 
                    style={{ width: '100%', maxHeight: '200px', objectFit: 'contain', borderRadius: '10px', border: '1px solid var(--accent-cyan)' }} 
                  />
                </div>
              ) : (
                <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                  <ImageIcon size={48} style={{ opacity: 0.4 }} />
                  <p style={{ margin: '0.5rem 0 0 0', fontSize: '0.8rem' }}>Upload front photo of your physical PAN Card</p>
                </div>
              )}

              <label className="btn-secondary" style={{ cursor: 'pointer', padding: '0.5rem 1.25rem', fontSize: '0.85rem' }}>
                <Upload size={16} />
                {panCardPic ? 'Change PAN Photo' : 'Upload PAN Card Photo'}
                <input 
                  type="file" 
                  accept="image/*" 
                  onChange={(e) => handleImageFileChange(e, setPanCardPic)} 
                  style={{ display: 'none' }} 
                />
              </label>
            </div>
          </div>
        )}

        {/* STEP 3: Aadhaar Card Upload (Front & Back) */}
        {currentStep === 3 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
            <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 800, color: 'var(--accent-cyan)', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <CreditCard size={20} />
              Step 3: Aadhaar Card (Front & Back Upload)
            </h3>

            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">Aadhaar Card Number (12 Digits) <span style={{ color: 'var(--accent-rose)' }}>*</span></label>
              <div className="input-wrapper">
                <FileText className="input-icon" size={18} />
                <input
                  type="text"
                  className="form-input"
                  placeholder="Enter 12-digit Aadhaar number"
                  value={aadhaarNumber}
                  onChange={(e) => setAadhaarNumber(e.target.value.replace(/\D/g, ''))}
                  maxLength={12}
                  required
                  style={{ fontFamily: 'var(--font-mono)', letterSpacing: '1px', fontWeight: 700 }}
                />
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '1.25rem' }}>
              {/* Aadhaar Front */}
              <div 
                style={{ 
                  background: 'rgba(15, 23, 42, 0.65)', 
                  padding: '1.25rem', 
                  borderRadius: '16px', 
                  border: '1px dashed var(--border-color)',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: '0.75rem'
                }}
              >
                <span style={{ fontWeight: 700, fontSize: '0.85rem', color: '#ffffff' }}>
                  Aadhaar Card FRONT Photo <span style={{ color: 'var(--accent-rose)' }}>*</span>
                </span>

                {aadhaarFrontPic ? (
                  <img 
                    src={aadhaarFrontPic} 
                    alt="Aadhaar Front Preview" 
                    style={{ width: '100%', maxHeight: '150px', objectFit: 'contain', borderRadius: '8px', border: '1px solid var(--accent-cyan)' }} 
                  />
                ) : (
                  <div style={{ padding: '1.5rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                    <ImageIcon size={40} style={{ opacity: 0.4 }} />
                    <p style={{ margin: '0.3rem 0 0 0', fontSize: '0.75rem' }}>Upload Front View</p>
                  </div>
                )}

                <label className="btn-secondary" style={{ cursor: 'pointer', padding: '0.45rem 1rem', fontSize: '0.8rem' }}>
                  <Upload size={14} />
                  {aadhaarFrontPic ? 'Change Front' : 'Upload Front Photo'}
                  <input 
                    type="file" 
                    accept="image/*" 
                    onChange={(e) => handleImageFileChange(e, setAadhaarFrontPic)} 
                    style={{ display: 'none' }} 
                  />
                </label>
              </div>

              {/* Aadhaar Back */}
              <div 
                style={{ 
                  background: 'rgba(15, 23, 42, 0.65)', 
                  padding: '1.25rem', 
                  borderRadius: '16px', 
                  border: '1px dashed var(--border-color)',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: '0.75rem'
                }}
              >
                <span style={{ fontWeight: 700, fontSize: '0.85rem', color: '#ffffff' }}>
                  Aadhaar Card BACK Photo <span style={{ color: 'var(--accent-rose)' }}>*</span>
                </span>

                {aadhaarBackPic ? (
                  <img 
                    src={aadhaarBackPic} 
                    alt="Aadhaar Back Preview" 
                    style={{ width: '100%', maxHeight: '150px', objectFit: 'contain', borderRadius: '8px', border: '1px solid var(--accent-cyan)' }} 
                  />
                ) : (
                  <div style={{ padding: '1.5rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                    <ImageIcon size={40} style={{ opacity: 0.4 }} />
                    <p style={{ margin: '0.3rem 0 0 0', fontSize: '0.75rem' }}>Upload Back View</p>
                  </div>
                )}

                <label className="btn-secondary" style={{ cursor: 'pointer', padding: '0.45rem 1rem', fontSize: '0.8rem' }}>
                  <Upload size={14} />
                  {aadhaarBackPic ? 'Change Back' : 'Upload Back Photo'}
                  <input 
                    type="file" 
                    accept="image/*" 
                    onChange={(e) => handleImageFileChange(e, setAadhaarBackPic)} 
                    style={{ display: 'none' }} 
                  />
                </label>
              </div>
            </div>
          </div>
        )}

        {/* STEP 4: Cancelled Cheque Photo Upload & Review */}
        {currentStep === 4 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
            <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 800, color: 'var(--accent-cyan)', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <FileText size={20} />
              Step 4: Cancelled Cheque Upload & Final Review
            </h3>

            <div 
              style={{ 
                background: 'rgba(15, 23, 42, 0.65)', 
                padding: '1.5rem', 
                borderRadius: '16px', 
                border: '1px dashed var(--accent-cyan)',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '1rem'
              }}
            >
              <span style={{ fontWeight: 700, fontSize: '0.9rem', color: '#ffffff' }}>
                Bank Cancelled Cheque Photo <span style={{ color: 'var(--accent-rose)' }}>*</span>
              </span>

              {chequePic ? (
                <div style={{ position: 'relative', width: '100%', maxWidth: '360px' }}>
                  <img 
                    src={chequePic} 
                    alt="Cancelled Cheque Preview" 
                    style={{ width: '100%', maxHeight: '180px', objectFit: 'contain', borderRadius: '10px', border: '1px solid var(--accent-cyan)' }} 
                  />
                </div>
              ) : (
                <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                  <ImageIcon size={48} style={{ opacity: 0.4 }} />
                  <p style={{ margin: '0.5rem 0 0 0', fontSize: '0.8rem' }}>Upload photo of Bank Cancelled Cheque</p>
                </div>
              )}

              <label className="btn-secondary" style={{ cursor: 'pointer', padding: '0.5rem 1.25rem', fontSize: '0.85rem' }}>
                <Upload size={16} />
                {chequePic ? 'Change Cheque Photo' : 'Upload Cheque Photo'}
                <input 
                  type="file" 
                  accept="image/*" 
                  onChange={(e) => handleImageFileChange(e, setChequePic)} 
                  style={{ display: 'none' }} 
                />
              </label>
            </div>

            {/* Summary Review Card */}
            <div style={{ background: 'rgba(0,0,0,0.3)', padding: '1.25rem', borderRadius: '14px', border: '1px solid var(--border-color)' }}>
              <h4 style={{ margin: '0 0 0.75rem 0', fontSize: '0.9rem', fontWeight: 800, color: 'var(--accent-emerald)', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <ShieldCheck size={16} />
                Documents Uploaded Summary
              </h4>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.75rem', fontSize: '0.8rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', color: selfiePic ? 'var(--accent-emerald)' : 'var(--accent-rose)' }}>
                  {selfiePic ? <Check size={16} /> : <X size={16} />}
                  <span>1. Selfie (Profile Pic)</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', color: panCardPic ? 'var(--accent-emerald)' : 'var(--accent-rose)' }}>
                  {panCardPic ? <Check size={16} /> : <X size={16} />}
                  <span>2. PAN Card ({panNumber})</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', color: (aadhaarFrontPic && aadhaarBackPic) ? 'var(--accent-emerald)' : 'var(--accent-rose)' }}>
                  {(aadhaarFrontPic && aadhaarBackPic) ? <Check size={16} /> : <X size={16} />}
                  <span>3. Aadhaar Front & Back</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', color: chequePic ? 'var(--accent-emerald)' : 'var(--accent-rose)' }}>
                  {chequePic ? <Check size={16} /> : <X size={16} />}
                  <span>4. Cancelled Cheque</span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* BOTTOM ACTION BUTTONS */}
        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '2rem', borderTop: '1px solid var(--border-color)', paddingTop: '1.25rem' }}>
          {currentStep > 1 ? (
            <button className="btn-secondary" onClick={handlePrevStep} style={{ padding: '0.65rem 1.5rem' }}>
              <ArrowLeft size={16} />
              Previous Step
            </button>
          ) : (
            <div />
          )}

          {currentStep < 4 ? (
            <button className="btn-primary" onClick={handleNextStep} style={{ padding: '0.65rem 1.75rem', fontWeight: 800 }}>
              Next Step ({currentStep + 1}/4)
              <ArrowRight size={16} />
            </button>
          ) : (
            <button 
              className="btn-primary" 
              onClick={handleSubmitKYC} 
              disabled={loading}
              style={{ 
                padding: '0.75rem 2rem', 
                fontWeight: 900, 
                background: 'linear-gradient(135deg, var(--accent-emerald) 0%, #059669 100%)',
                boxShadow: '0 4px 15px rgba(16, 185, 129, 0.4)',
                border: 'none'
              }}
            >
              {loading ? 'Submitting Request...' : 'Submit KYC for Admin Approval'}
              <CheckCircle size={18} />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export default UserKYCWizard;
