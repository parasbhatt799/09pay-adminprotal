import React from 'react';
import { ShieldAlert, RefreshCw, LogOut } from 'lucide-react';

export class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null, errorInfo: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    console.error('09Pay Global Error Boundary caught an error:', error, errorInfo);
    this.setState({ errorInfo });
  }

  handleReset = () => {
    try {
      localStorage.removeItem('09pay_active_qr');
      localStorage.removeItem('09pay_qr_service_online');
    } catch (e) {}
    window.location.reload();
  };

  handleHardReset = () => {
    try {
      localStorage.clear();
    } catch (e) {}
    window.location.href = '/';
  };

  render() {
    if (this.state.hasError) {
      return (
        <div 
          style={{ 
            minHeight: '100vh', 
            display: 'flex', 
            alignItems: 'center', 
            justifyContent: 'center',
            background: '#0f172a', 
            color: '#f8fafc',
            fontFamily: 'Inter, system-ui, sans-serif',
            padding: '2rem'
          }}
        >
          <div 
            style={{ 
              maxWidth: '520px', 
              width: '100%', 
              background: 'rgba(30, 41, 59, 0.8)', 
              border: '1px solid rgba(239, 68, 68, 0.4)', 
              borderRadius: '24px', 
              padding: '2.5rem',
              textAlign: 'center',
              boxShadow: '0 20px 50px rgba(0, 0, 0, 0.5)',
              backdropFilter: 'blur(16px)'
            }}
          >
            <div 
              style={{ 
                width: 70, 
                height: 70, 
                borderRadius: '50%', 
                background: 'rgba(239, 68, 68, 0.15)', 
                border: '1px solid rgba(239, 68, 68, 0.4)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                margin: '0 auto 1.5rem auto',
                color: '#ef4444'
              }}
            >
              <ShieldAlert size={36} />
            </div>

            <h2 style={{ fontSize: '1.6rem', fontWeight: 800, marginBottom: '0.75rem', color: '#ffffff' }}>
              Something Went Wrong
            </h2>

            <p style={{ color: '#94a3b8', fontSize: '0.925rem', lineHeight: '1.6', marginBottom: '1.75rem' }}>
              An unexpected display error occurred while updating the screen. Click below to refresh your session or clear cache.
            </p>

            {this.state.error?.message && (
              <div 
                style={{ 
                  background: 'rgba(0, 0, 0, 0.4)', 
                  padding: '10px 14px', 
                  borderRadius: '10px', 
                  fontSize: '0.8rem', 
                  color: '#f87171',
                  fontFamily: 'monospace',
                  marginBottom: '1.75rem',
                  wordBreak: 'break-word',
                  textAlign: 'left'
                }}
              >
                Error: {this.state.error.message}
              </div>
            )}

            <div style={{ display: 'flex', gap: '0.85rem', justifyContent: 'center', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={this.handleReset}
                style={{
                  background: 'linear-gradient(135deg, #6366f1, #4f46e5)',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: '12px',
                  padding: '0.75rem 1.5rem',
                  fontWeight: 700,
                  fontSize: '0.9rem',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.5rem'
                }}
              >
                <RefreshCw size={16} />
                Refresh Page
              </button>

              <button
                type="button"
                onClick={this.handleHardReset}
                style={{
                  background: 'rgba(255, 255, 255, 0.1)',
                  color: '#cbd5e1',
                  border: '1px solid rgba(255, 255, 255, 0.2)',
                  borderRadius: '12px',
                  padding: '0.75rem 1.25rem',
                  fontWeight: 600,
                  fontSize: '0.9rem',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.5rem'
                }}
              >
                <LogOut size={16} />
                Clear Cache & Logout
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
