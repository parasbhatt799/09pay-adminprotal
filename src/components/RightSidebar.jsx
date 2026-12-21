import React from 'react';
import { 
  LayoutDashboard, 
  Users, 
  UserPlus, 
  QrCode,
  Send,
  Inbox,
  Wallet, 
  LogOut, 
  ChevronRight,
  ChevronLeft,
  Building2,
  Layers,
  ShieldCheck,
  CreditCard,
  Receipt,
  FileSpreadsheet
} from 'lucide-react';

export function RightSidebar({ 
  isOpen, 
  onClose,
  onToggleSidebar, 
  currentUser, 
  activeTab, 
  setActiveTab, 
  onOpenCreateUser, 
  onLogout 
}) {
  const isAdmin = currentUser?.role === 'admin';

  const handleToggle = () => {
    if (onToggleSidebar) {
      onToggleSidebar();
    } else if (onClose) {
      onClose();
    }
  };

  return (
    <>
      {/* Mobile Backdrop Overlay */}
      <div 
        className={`sidebar-overlay ${isOpen ? 'active' : ''}`} 
        onClick={onClose} 
      />

      {/* Floating Edge Arrow Trigger when Collapsed */}
      {!isOpen && (
        <button
          type="button"
          className="sidebar-expand-arrow-btn"
          onClick={handleToggle}
          title="Expand Navigation Sidebar"
        >
          <ChevronRight size={18} />
        </button>
      )}

      <aside className={`right-sidebar-panel ${isOpen ? 'expanded' : 'collapsed'}`}>
        {/* Navigation Section */}
        <div className="sidebar-section">
          <div className="sidebar-header" style={{ marginBottom: '1rem', paddingBottom: '0.75rem' }}>
            <span className="sidebar-section-title" style={{ margin: 0 }}>Navigation Menu</span>
            <button
              type="button"
              className="sidebar-collapse-btn"
              onClick={handleToggle}
              title="Collapse Sidebar"
            >
              <ChevronLeft size={18} />
            </button>
          </div>

          <button
            className={`sidebar-menu-btn ${activeTab === 'dashboard' ? 'active' : ''}`}
            onClick={() => setActiveTab('dashboard')}
          >
            <LayoutDashboard size={18} />
            <span>Dashboard</span>
            <ChevronRight size={16} className="menu-arrow" />
          </button>

          {isAdmin ? (
            <>
              <button
                className={`sidebar-menu-btn ${activeTab === 'users' ? 'active' : ''}`}
                onClick={() => setActiveTab('users')}
              >
                <Users size={18} />
                <span>User Management</span>
                <ChevronRight size={16} className="menu-arrow" />
              </button>

              <button
                className={`sidebar-menu-btn ${activeTab === 'ds-md-network' ? 'active' : ''}`}
                onClick={() => setActiveTab('ds-md-network')}
              >
                <Layers size={18} style={{ color: 'var(--accent-purple)' }} />
                <span>MD & DS Network</span>
                <ChevronRight size={16} className="menu-arrow" />
              </button>

              <button
                className={`sidebar-menu-btn ${activeTab === 'kyc-requests' ? 'active' : ''}`}
                onClick={() => setActiveTab('kyc-requests')}
              >
                <ShieldCheck size={18} style={{ color: 'var(--accent-cyan)' }} />
                <span>KYC Requests</span>
                <ChevronRight size={16} className="menu-arrow" />
              </button>

              <button
                className={`sidebar-menu-btn ${activeTab === 'qr-list' ? 'active' : ''}`}
                onClick={() => setActiveTab('qr-list')}
              >
                <QrCode size={18} />
                <span>QR List</span>
                <ChevronRight size={16} className="menu-arrow" />
              </button>


              <button
                className={`sidebar-menu-btn ${activeTab === 'set-qr' ? 'active' : ''}`}
                onClick={() => setActiveTab('set-qr')}
              >
                <Send size={18} />
                <span>Set Active QR</span>
                <ChevronRight size={16} className="menu-arrow" />
              </button>

              <button
                className={`sidebar-menu-btn ${activeTab === 'qr-requests' ? 'active' : ''}`}
                onClick={() => setActiveTab('qr-requests')}
              >
                <Inbox size={18} />
                <span>QR Requests</span>
                <ChevronRight size={16} className="menu-arrow" />
              </button>

              <button
                className={`sidebar-menu-btn ${activeTab === 'offline-requests' ? 'active' : ''}`}
                onClick={() => setActiveTab('offline-requests')}
              >
                <Building2 size={18} style={{ color: 'var(--accent-cyan)' }} />
                <span>Offline Bill Requests</span>
                <ChevronRight size={16} className="menu-arrow" />
              </button>

              <button
                className={`sidebar-menu-btn ${activeTab === 'bill-transactions' ? 'active' : ''}`}
                onClick={() => setActiveTab('bill-transactions')}
              >
                <Receipt size={18} style={{ color: '#818cf8' }} />
                <span>Bill Pay History</span>
                <ChevronRight size={16} className="menu-arrow" />
              </button>

              <button
                className={`sidebar-menu-btn ${activeTab === 'payout-transactions' ? 'active' : ''}`}
                onClick={() => setActiveTab('payout-transactions')}
              >
                <Send size={18} style={{ color: '#38bdf8' }} />
                <span>Bank Payout History</span>
                <ChevronRight size={16} className="menu-arrow" />
              </button>

              <button
                className={`sidebar-menu-btn ${activeTab === 'verification-history' ? 'active' : ''}`}
                onClick={() => setActiveTab('verification-history')}
              >
                <ShieldCheck size={18} style={{ color: '#a855f7' }} />
                <span>Bank Verify History</span>
                <ChevronRight size={16} className="menu-arrow" />
              </button>

              <button
                className={`sidebar-menu-btn ${activeTab === 'cc-bill-transactions' ? 'active' : ''}`}
                onClick={() => setActiveTab('cc-bill-transactions')}
              >
                <CreditCard size={18} style={{ color: '#c084fc' }} />
                <span>CC Bill History</span>
                <ChevronRight size={16} className="menu-arrow" />
              </button>

              <button
                className={`sidebar-menu-btn ${activeTab === 'wallet-statement' ? 'active' : ''}`}
                onClick={() => setActiveTab('wallet-statement')}
              >
                <FileSpreadsheet size={18} style={{ color: '#2dd4bf' }} />
                <span>Wallet Statement</span>
                <ChevronRight size={16} className="menu-arrow" />
              </button>

              <button
                className={`sidebar-menu-btn ${activeTab === 'maintenance-pay' ? 'active' : ''}`}
                onClick={() => setActiveTab('maintenance-pay')}
              >
                <ShieldCheck size={18} style={{ color: 'var(--accent-emerald)' }} />
                <span>AMC Renewal / Pay</span>
                <ChevronRight size={16} className="menu-arrow" />
              </button>

              <button
                className={`sidebar-menu-btn ${activeTab === 'bank-slabs' ? 'active' : ''}`}
                onClick={() => setActiveTab('bank-slabs')}
              >
                <Layers size={18} style={{ color: 'var(--accent-amber)' }} />
                <span>Settings</span>
                <ChevronRight size={16} className="menu-arrow" />
              </button>

            </>
          ) : (
            <>
              <button
                className={`sidebar-menu-btn ${activeTab === 'qr-payment' ? 'active' : ''}`}
                onClick={() => setActiveTab('qr-payment')}
              >
                <QrCode size={18} style={{ color: 'var(--accent-cyan)' }} />
                <span>Make QR Payment</span>
                <ChevronRight size={16} className="menu-arrow" />
              </button>

              <button 
                className={`sidebar-menu-btn ${activeTab === 'dashboard' ? 'active' : ''}`}
                onClick={() => setActiveTab('dashboard')}
              >
                <Wallet size={18} />
                <span>My Wallet & History</span>
                <ChevronRight size={16} className="menu-arrow" />
              </button>
            </>
          )}
        </div>
      </aside>
    </>
  );
}
