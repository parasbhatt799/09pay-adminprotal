import React, { useState, useRef, useLayoutEffect } from 'react';
import {
  Smartphone,
  Lock,
  ArrowRight,
  AlertCircle,
  ShieldCheck,
  Eye,
  EyeOff,
  IndianRupee,
  CreditCard,
  Landmark,
  Zap,
  Receipt,
  CheckCircle2
} from 'lucide-react';
import { authenticateUser } from '../lib/supabase';

/**
 * Generates an exact pixel SVG path matching the top-left notched corner
 * and bottom-right stepped cutout glassmorphic card geometry.
 */
function buildNotchedCardPath(w, h) {
  const width = Math.max(w, 260);
  const height = Math.max(h, 360);
  const R = 24;   // outer corner radius
  const N = 54;   // top-left cutout depth
  const rn = 18;  // top-left notch fillet radius
  const B = 52;   // bottom-right cutout step height
  const splitX = Math.round(width * 0.56);

  return [
    `M ${N + rn} 0`,
    `L ${width - R} 0`,
    `A ${R} ${R} 0 0 1 ${width} ${R}`,
    `L ${width} ${height - B - R}`,
    `A ${R} ${R} 0 0 1 ${width - R} ${height - B}`,
    `L ${splitX + R} ${height - B}`,
    `A ${R} ${R} 0 0 0 ${splitX} ${height - B + R}`,
    `L ${splitX} ${height - R}`,
    `A ${R} ${R} 0 0 1 ${splitX - R} ${height}`,
    `L ${R} ${height}`,
    `A ${R} ${R} 0 0 1 0 ${height - R}`,
    `L 0 ${N + rn}`,
    `A ${rn} ${rn} 0 0 1 ${rn} ${N}`,
    `L ${N - rn} ${N}`,
    `A ${rn} ${rn} 0 0 0 ${N} ${N - rn}`,
    `L ${N} ${rn}`,
    `A ${rn} ${rn} 0 0 1 ${N + rn} 0`,
    'Z'
  ].join(' ');
}

/**
 * Generates an exact CAD-concentric inset path (14px uniform gap)
 * for the bottom amber block matching the card's cutout geometry.
 */
function buildYellowFooterPath(fw, fh, cardW) {
  const width = Math.max(fw, 220);
  const height = Math.max(fh, 104);
  const gap = 14;
  const B = 52;
  const Rt = 18;
  const Rb = 12;
  const Rc = 24 + gap; // concentric with outer R=24 concave curve (38px)
  const cardSplitX = Math.round(Math.max(cardW, width + gap * 2) * 0.56);
  const innerSplitX = Math.max(Rt + Rb + 20, cardSplitX - gap * 2);

  return [
    `M ${Rt} 0`,
    `L ${width - Rt} 0`,
    `A ${Rt} ${Rt} 0 0 1 ${width} ${Rt}`,
    `L ${width} ${height - B - Rb}`,
    `A ${Rb} ${Rb} 0 0 1 ${width - Rb} ${height - B}`,
    `L ${innerSplitX + Rc} ${height - B}`,
    `A ${Rc} ${Rc} 0 0 0 ${innerSplitX} ${height - B + Rc}`,
    `L ${innerSplitX} ${height - Rb}`,
    `A ${Rb} ${Rb} 0 0 1 ${innerSplitX - Rb} ${height}`,
    `L ${Rb} ${height}`,
    `A ${Rb} ${Rb} 0 0 1 0 ${height - Rb}`,
    `L 0 ${Rt}`,
    `A ${Rt} ${Rt} 0 0 1 ${Rt} 0`,
    'Z'
  ].join(' ');
}

export function Login({ onLoginSuccess }) {
  const [mobileNumber, setMobileNumber] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [loading, setLoading] = useState(false);

  const cardRef = useRef(null);
  const footerRef = useRef(null);
  const [dims, setDims] = useState({ w: 430, h: 640 });
  const [footerDims, setFooterDims] = useState({ w: 402, h: 122 });

  useLayoutEffect(() => {
    const el = cardRef.current;
    const fEl = footerRef.current;
    if (!el) return;

    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setDims({ w: Math.round(rect.width), h: Math.round(rect.height) });
      }
      if (fEl) {
        const fRect = fEl.getBoundingClientRect();
        if (fRect.width > 0 && fRect.height > 0) {
          setFooterDims({ w: Math.round(fRect.width), h: Math.round(fRect.height) });
        }
      }
    };

    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    if (fEl) ro.observe(fEl);
    return () => ro.disconnect();
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');

    if (!mobileNumber.trim() || !password.trim()) {
      setErrorMsg('Please enter both Mobile Number and Password.');
      return;
    }

    if (mobileNumber.length < 10) {
      setErrorMsg('Please enter a valid 10-digit mobile number.');
      return;
    }

    try {
      setLoading(true);
      const res = await authenticateUser({
        mobileNumber: mobileNumber.trim(),
        password: password.trim()
      });

      onLoginSuccess(res.user);
    } catch (err) {
      setErrorMsg(err.message || 'Login failed. Please check your credentials.');
    } finally {
      setLoading(false);
    }
  };

  const cardPath = buildNotchedCardPath(dims.w, dims.h);
  const footerPath = buildYellowFooterPath(footerDims.w, footerDims.h, dims.w);

  const floatingBadges = [
    {
      Icon: IndianRupee,
      label: 'INR Settlement',
      pos: { top: '16%', left: '9%' },
      accent: 'rgba(6, 182, 212, 0.35)',
      iconColor: 'rgba(56, 189, 248, 0.72)',
      anim: 'loginFloatA 7s ease-in-out infinite',
      rot: '-6deg'
    },
    {
      Icon: CheckCircle2,
      label: 'Verified KYC',
      pos: { top: '48%', left: '5.5%' },
      accent: 'rgba(99, 102, 241, 0.32)',
      iconColor: 'rgba(129, 140, 248, 0.72)',
      anim: 'loginFloatB 8.5s ease-in-out infinite',
      rot: '5deg'
    },
    {
      Icon: ShieldCheck,
      label: '256-Bit Secured',
      pos: { bottom: '15%', left: '11%' },
      accent: 'rgba(245, 158, 11, 0.3)',
      iconColor: 'rgba(251, 191, 36, 0.72)',
      anim: 'loginFloatA 9s ease-in-out infinite 0.8s',
      rot: '-4deg'
    },
    {
      Icon: CreditCard,
      label: 'Card & Bill Pay',
      pos: { top: '17%', right: '10%' },
      accent: 'rgba(99, 102, 241, 0.34)',
      iconColor: 'rgba(129, 140, 248, 0.75)',
      anim: 'loginFloatB 7.5s ease-in-out infinite 0.5s',
      rot: '6deg'
    },
    {
      Icon: Landmark,
      label: 'Bank Payouts',
      pos: { top: '49%', right: '5.5%' },
      accent: 'rgba(245, 158, 11, 0.3)',
      iconColor: 'rgba(251, 191, 36, 0.72)',
      anim: 'loginFloatA 8s ease-in-out infinite 1.2s',
      rot: '-5deg'
    },
    {
      Icon: Zap,
      label: 'Instant BBPS',
      pos: { bottom: '16%', right: '11%' },
      accent: 'rgba(6, 182, 212, 0.34)',
      iconColor: 'rgba(56, 189, 248, 0.75)',
      anim: 'loginFloatB 9.2s ease-in-out infinite 0.3s',
      rot: '4deg'
    }
  ];

  return (
    <div className="auth-wrapper" style={{ position: 'relative', minHeight: '100vh' }}>
      {/* Full-Viewport Background: Concentric Payment Rings + Floating Faint Fintech Icons */}
      <div
        aria-hidden="true"
        style={{
          position: 'fixed',
          inset: 0,
          overflow: 'hidden',
          pointerEvents: 'none',
          zIndex: 0
        }}
      >
        {/* Subtle Ambient Fintech Depth Glows */}
        <div
          style={{
            position: 'absolute',
            top: '-12%',
            left: '-6%',
            width: '440px',
            height: '440px',
            borderRadius: '50%',
            background: 'radial-gradient(circle, rgba(6, 182, 212, 0.14) 0%, transparent 70%)',
            filter: 'blur(40px)'
          }}
        />
        <div
          style={{
            position: 'absolute',
            bottom: '-14%',
            right: '-6%',
            width: '480px',
            height: '480px',
            borderRadius: '50%',
            background: 'radial-gradient(circle, rgba(245, 158, 11, 0.12) 0%, transparent 70%)',
            filter: 'blur(44px)'
          }}
        />

        {/* Concentric Orbital Payment Rings centered behind card */}
        <div
          style={{
            position: 'absolute',
            top: '50%',
            left: '50%',
            width: '560px',
            height: '560px',
            borderRadius: '50%',
            border: '1px solid rgba(56, 189, 248, 0.12)',
            animation: 'loginOrbit 48s linear infinite'
          }}
        >
          <span
            style={{
              position: 'absolute',
              top: '-4px',
              left: '50%',
              width: '8px',
              height: '8px',
              borderRadius: '50%',
              background: 'rgba(56, 189, 248, 0.65)',
              boxShadow: '0 0 12px rgba(56, 189, 248, 0.7)'
            }}
          />
        </div>

        <div
          style={{
            position: 'absolute',
            top: '50%',
            left: '50%',
            width: '780px',
            height: '780px',
            borderRadius: '50%',
            border: '1px dashed rgba(129, 140, 248, 0.13)',
            animation: 'loginOrbitReverse 68s linear infinite'
          }}
        >
          <span
            style={{
              position: 'absolute',
              bottom: '12%',
              right: '14%',
              width: '7px',
              height: '7px',
              borderRadius: '50%',
              background: 'rgba(251, 191, 36, 0.65)',
              boxShadow: '0 0 12px rgba(251, 191, 36, 0.7)'
            }}
          />
        </div>

        <div
          style={{
            position: 'absolute',
            top: '50%',
            left: '50%',
            width: '1040px',
            height: '1040px',
            borderRadius: '50%',
            border: '1px solid rgba(255, 255, 255, 0.05)',
            transform: 'translate(-50%, -50%)'
          }}
        />

        {/* Faint Floating Fintech Glass Badges (Left & Right Wings on Desktop) */}
        <div className="login-bg-wings">
          {floatingBadges.map((item) => {
            const IconComp = item.Icon;
            return (
              <div
                key={item.label}
                style={{
                  position: 'absolute',
                  ...item.pos,
                  '--r': item.rot,
                  animation: item.anim,
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.6rem',
                  padding: '0.55rem 0.85rem',
                  borderRadius: '16px',
                  background: 'rgba(15, 23, 54, 0.42)',
                  backdropFilter: 'blur(10px)',
                  WebkitBackdropFilter: 'blur(10px)',
                  border: `1px solid ${item.accent}`,
                  boxShadow: '0 8px 28px rgba(0, 0, 0, 0.22)',
                  opacity: 0.58
                }}
              >
                <div
                  style={{
                    width: '30px',
                    height: '30px',
                    borderRadius: '10px',
                    background: 'rgba(255, 255, 255, 0.05)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center'
                  }}
                >
                  <IconComp size={16} style={{ color: item.iconColor }} />
                </div>
                <span
                  style={{
                    fontSize: '0.72rem',
                    fontWeight: 500,
                    color: 'rgba(226, 232, 240, 0.72)',
                    letterSpacing: '0.02em',
                    whiteSpace: 'nowrap'
                  }}
                >
                  {item.label}
                </span>
              </div>
            );
          })}

          {/* Subtle Decorative Receipt Icon Ring Top-Center-Left */}
          <div
            style={{
              position: 'absolute',
              top: '31%',
              left: '16%',
              width: '36px',
              height: '36px',
              borderRadius: '50%',
              border: '1px solid rgba(56, 189, 248, 0.16)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              opacity: 0.4,
              animation: 'loginFloatB 10s ease-in-out infinite'
            }}
          >
            <Receipt size={15} style={{ color: 'rgba(56, 189, 248, 0.7)' }} />
          </div>
        </div>
      </div>

      {/* Centered Notched Login Card Wrapper */}
      <div
        style={{
          position: 'relative',
          width: '100%',
          maxWidth: '440px',
          zIndex: 2
        }}
      >
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            inset: '-18px',
            background:
              'radial-gradient(circle at 20% 20%, rgba(56, 189, 248, 0.22), transparent 55%), radial-gradient(circle at 80% 85%, rgba(99, 102, 241, 0.28), transparent 60%)',
            filter: 'blur(26px)',
            pointerEvents: 'none',
            zIndex: 0
          }}
        />

        {/* Top-Left Cutout Accent Badge */}
        <div
          title="09Pay Secure Portal"
          style={{
            position: 'absolute',
            top: '3px',
            left: '3px',
            width: '42px',
            height: '42px',
            borderRadius: '50%',
            background: 'linear-gradient(135deg, #fbbf24 0%, #f59e0b 100%)',
            boxShadow: '0 4px 16px rgba(245, 158, 11, 0.45)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 5,
            border: '2px solid rgba(255, 255, 255, 0.35)'
          }}
        >
          <ShieldCheck size={20} color="#0f172a" strokeWidth={2.5} />
        </div>

        {/* Main Notched Glassmorphic Card */}
        <div
          ref={cardRef}
          style={{
            position: 'relative',
            width: '100%',
            zIndex: 2
          }}
        >
          {/* Clipped Glass Surface */}
          <div
            style={{
              clipPath: `path('${cardPath}')`,
              WebkitClipPath: `path('${cardPath}')`,
              background:
                'linear-gradient(160deg, rgba(30, 44, 118, 0.86) 0%, rgba(20, 29, 82, 0.92) 55%, rgba(16, 22, 64, 0.95) 100%)',
              backdropFilter: 'blur(22px)',
              WebkitBackdropFilter: 'blur(22px)',
              padding: '2.1rem 14px 14px 14px',
              display: 'flex',
              flexDirection: 'column'
            }}
          >
            <div style={{ padding: '0 0.95rem' }}>
              {/* Header & Logo */}
              <div className="auth-header" style={{ marginBottom: '1.35rem' }}>
                <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '0.65rem' }}>
                  <img
                    src="/09pay-logo.png?v=2"
                    alt="09Pay - Smart Payments. Better Tomorrow."
                    style={{
                      height: '72px',
                      width: 'auto',
                      maxWidth: '280px',
                      objectFit: 'contain',
                      display: 'block'
                    }}
                  />
                </div>

                <h1 style={{ fontSize: '1.65rem', marginBottom: '0.25rem', color: '#ffffff' }}>Login</h1>
                <p style={{ fontSize: '0.84rem', color: 'rgba(226, 232, 240, 0.78)' }}>
                  Sign in to access your account dashboard
                </p>
              </div>

              {errorMsg && (
                <div className="alert-toast error" style={{ marginBottom: '1rem' }}>
                  <AlertCircle size={18} />
                  <span>{errorMsg}</span>
                </div>
              )}

              {/* Login Form */}
              <form onSubmit={handleSubmit}>
                <div className="form-group" style={{ marginBottom: '1rem' }}>
                  <label className="form-label" style={{ color: 'rgba(226, 232, 240, 0.9)' }}>
                    Mobile Number
                  </label>
                  <div className="input-wrapper">
                    <Smartphone className="input-icon" size={17} style={{ color: 'rgba(226, 232, 240, 0.65)' }} />
                    <input
                      type="tel"
                      className="form-input login-notch-input"
                      placeholder="Enter 10-digit mobile number"
                      value={mobileNumber}
                      onChange={(e) => setMobileNumber(e.target.value)}
                      maxLength={10}
                      required
                      style={{
                        borderRadius: '9999px',
                        background: 'rgba(255, 255, 255, 0.14)',
                        border: '1px solid rgba(255, 255, 255, 0.22)',
                        color: '#ffffff'
                      }}
                    />
                  </div>
                </div>

                <div className="form-group" style={{ marginBottom: '1.25rem' }}>
                  <label className="form-label" style={{ color: 'rgba(226, 232, 240, 0.9)' }}>
                    Password
                  </label>
                  <div className="input-wrapper">
                    <Lock className="input-icon" size={17} style={{ color: 'rgba(226, 232, 240, 0.65)' }} />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      className="form-input login-notch-input"
                      placeholder="Enter password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                      style={{
                        borderRadius: '9999px',
                        background: 'rgba(255, 255, 255, 0.14)',
                        border: '1px solid rgba(255, 255, 255, 0.22)',
                        color: '#ffffff',
                        paddingRight: '2.75rem'
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      style={{
                        position: 'absolute',
                        right: '0.9rem',
                        background: 'transparent',
                        border: 'none',
                        color: 'rgba(226, 232, 240, 0.72)',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        padding: '4px'
                      }}
                    >
                      {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  className="btn-primary"
                  disabled={loading}
                  style={{
                    borderRadius: '9999px',
                    background: '#ffffff',
                    color: '#172056',
                    fontWeight: 800,
                    fontSize: '0.95rem',
                    boxShadow: '0 8px 22px rgba(0, 0, 0, 0.25)',
                    border: 'none'
                  }}
                >
                  {loading ? 'Authenticating...' : (
                    <>
                      Login
                      <ArrowRight size={18} />
                    </>
                  )}
                </button>
              </form>
            </div>

            {/* Bottom Stepped Amber Footer Card (uniform 14px inset around every edge & cutout curve) */}
            <div
              ref={footerRef}
              style={{
                marginTop: '1.35rem',
                minHeight: '116px',
                clipPath: `path('${footerPath}')`,
                WebkitClipPath: `path('${footerPath}')`,
                background: 'linear-gradient(135deg, #fde047 0%, #fbbf24 52%, #f59e0b 100%)',
                padding: '0.95rem 1.2rem 0.85rem 1.2rem',
                color: '#111c59',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between'
              }}
            >
              <div>
                <div
                  style={{
                    display: 'inline-block',
                    fontFamily: "'JetBrains Mono', monospace",
                    fontSize: '0.64rem',
                    fontWeight: 600,
                    textTransform: 'uppercase',
                    letterSpacing: '0.12em',
                    color: '#172554',
                    background: 'rgba(255, 255, 255, 0.5)',
                    padding: '2px 8px',
                    borderRadius: '9999px',
                    marginBottom: '0.35rem'
                  }}
                >
                  09Pay Fintech Portal
                </div>
                <div
                  style={{
                    fontFamily: "'Outfit', 'Plus Jakarta Sans', sans-serif",
                    fontSize: '1.16rem',
                    fontWeight: 600,
                    lineHeight: 1.25,
                    color: '#0f1c5c',
                    letterSpacing: '0.005em'
                  }}
                >
                  Smart Payments.{' '}
                  <span
                    style={{
                      fontFamily: "'Playfair Display', Georgia, serif",
                      fontStyle: 'italic',
                      fontWeight: 600,
                      color: '#0369a1'
                    }}
                  >
                    Better Tomorrow.
                  </span>
                </div>
              </div>

              {/* Left Footer Tab Text (stays cleanly in bottom-left unclipped zone) */}
              <div
                style={{
                  marginTop: '0.7rem',
                  width: '52%',
                  lineHeight: 1.35
                }}
              >
                <div
                  style={{
                    fontFamily: "'Outfit', 'Plus Jakarta Sans', sans-serif",
                    fontSize: '0.78rem',
                    fontWeight: 600,
                    color: '#111c59',
                    letterSpacing: '0.015em'
                  }}
                >
                  Fast • Secure • Reliable
                </div>
                <div
                  style={{
                    fontFamily: "'JetBrains Mono', monospace",
                    fontSize: '0.65rem',
                    fontWeight: 500,
                    color: '#1e3a8a'
                  }}
                >
                  BBPS • Payouts • CC Pay
                </div>
              </div>
            </div>
          </div>

          {/* Crisp Perimeter Border Overlay following the notched SVG path */}
          <svg
            width={dims.w}
            height={dims.h}
            viewBox={`0 0 ${dims.w} ${dims.h}`}
            aria-hidden="true"
            style={{
              position: 'absolute',
              inset: 0,
              width: '100%',
              height: '100%',
              overflow: 'visible',
              pointerEvents: 'none',
              zIndex: 4
            }}
          >
            <defs>
              <linearGradient id="loginNotchBorderGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="rgba(129, 140, 248, 0.9)" />
                <stop offset="50%" stopColor="rgba(56, 189, 248, 0.65)" />
                <stop offset="100%" stopColor="rgba(251, 191, 36, 0.75)" />
              </linearGradient>
            </defs>
            <path
              d={cardPath}
              fill="none"
              stroke="url(#loginNotchBorderGrad)"
              strokeWidth="1.75"
            />
          </svg>
        </div>
      </div>
    </div>
  );
}
