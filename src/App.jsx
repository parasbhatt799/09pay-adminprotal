import React, { useState, useEffect } from 'react';
import { Login } from './components/Login';
import { Navbar } from './components/Navbar';
import { RightSidebar } from './components/RightSidebar';
import { AdminDashboard } from './components/AdminDashboard';
import { UserDashboard } from './components/UserDashboard';
import { UserList } from './components/UserList';
import { AdminNetworkCards } from './components/AdminNetworkCards';
import { AdminQRList } from './components/AdminQRList';
import { AdminSetQR } from './components/AdminSetQR';
import { AdminQRRequests } from './components/AdminQRRequests';
import { UserQRPayment } from './components/UserQRPayment';
import { UserPaymentHistory } from './components/UserPaymentHistory';
import { UserBillPayment } from './components/UserBillPayment';
import { UserBillHistory } from './components/UserBillHistory';
import { UserOfflineBillPay } from './components/UserOfflineBillPay';
import { UserCCBillPay } from './components/UserCCBillPay';
import { UserPayout } from './components/UserPayout';
import { UserPayoutHistory } from './components/UserPayoutHistory';
import { UserVerificationHistory } from './components/UserVerificationHistory';
import { UserOfflineBillHistory } from './components/UserOfflineBillHistory';
import { UserCCBillHistory } from './components/UserCCBillHistory';
import { WalletStatement } from './components/WalletStatement';
import { AdminOfflineBillRequests } from './components/AdminOfflineBillRequests';
import { AdminBillRequests } from './components/AdminBillRequests';
import { AdminPayoutRequests } from './components/AdminPayoutRequests';
import { AdminVerificationRequests } from './components/AdminVerificationRequests';
import { AdminCCBillRequests } from './components/AdminCCBillRequests';
import { AdminBankAndSlabManager } from './components/AdminBankAndSlabManager';
import { AdminKYCRequests } from './components/AdminKYCRequests';
import { UserKYCWizard } from './components/UserKYCWizard';
import { FirstLoginPasswordModal } from './components/FirstLoginPasswordModal';
import { MasterDistributorDashboard } from './components/MasterDistributorDashboard';
import { DistributorDashboard } from './components/DistributorDashboard';
import { UserProfileModal } from './components/UserProfileModal';
import { SystemSuspendedScreen } from './components/SystemSuspendedScreen';
import { UserSuspendedScreen } from './components/UserSuspendedScreen';
import {
  fetchUserProfile,
  getSystemStatus,
  saveUserSession,
  loadUserSession,
  clearUserSession,
  getStoredServiceVisibility,
  fetchAllServiceVisibility,
  supabase
} from './lib/supabase';
import { clearAllCache } from './lib/queryCache';
import {
  prefetchAdminWorkspace,
  prefetchUserWorkspace,
  cancelWorkspacePrefetch
} from './lib/prefetch';

const isTabAllowedForServices = (tab, flags) => {
  if (!flags) return true;
  if (tab === 'bill-payment') return flags.liveBill;
  if (tab === 'offline-bill') return flags.offlineBill;
  if (tab === 'cc-bill') return flags.ccBill;
  if (tab === 'payout') return flags.payout;
  return true;
};

const getInitialTab = () => {
  const hash = window.location.hash.replace('#', '').trim();
  if (hash) return hash;
  const params = new URLSearchParams(window.location.search);
  const tabParam = params.get('tab');
  if (tabParam) return tabParam;
  try {
    return localStorage.getItem('09pay_active_tab') || 'dashboard';
  } catch (e) {
    return 'dashboard';
  }
};

export function App() {
  const [currentUser, setCurrentUser] = useState(() => loadUserSession());

  const [activeTab, setActiveTab] = useState(getInitialTab);
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [totalUsersCount, setTotalUsersCount] = useState(0);
  const [openCreateUserTrigger, setOpenCreateUserTrigger] = useState(false);
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);
  const [isSystemSuspended, setIsSystemSuspended] = useState(() => !getSystemStatus().is_active);
  const [serviceVisibility, setServiceVisibility] = useState(() => getStoredServiceVisibility());

  useEffect(() => {
    const handleSystemStatus = () => {
      const status = getSystemStatus();
      setIsSystemSuspended(!status.is_active);
    };

    window.addEventListener('09pay-system-status-changed', handleSystemStatus);
    return () => window.removeEventListener('09pay-system-status-changed', handleSystemStatus);
  }, []);

  useEffect(() => {
    let active = true;
    const syncServices = async () => {
      try {
        const flags = await fetchAllServiceVisibility();
        if (active && flags) {
          setServiceVisibility(flags);
        }
      } catch (e) {}
    };

    syncServices();

    const onLocalToggle = () => setServiceVisibility(getStoredServiceVisibility());
    const events = [
      '09pay-live-bill-settings-updated',
      '09pay-offline-bill-settings-updated',
      '09pay-cc-bill-settings-updated',
      '09pay-payout-settings-updated',
      'storage'
    ];
    events.forEach((ev) => window.addEventListener(ev, onLocalToggle));

    let bc = null;
    try {
      bc = new BroadcastChannel('09pay-sync-channel');
      bc.onmessage = (ev) => {
        if (ev?.data?.type && events.includes(ev.data.type)) {
          syncServices();
        }
      };
    } catch (e) {}

    let channel = null;
    if (supabase) {
      channel = supabase
        .channel('app-services-visibility-rt')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'live_bill_settings' }, syncServices)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'offline_bill_settings' }, syncServices)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'cc_bill_settings' }, syncServices)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'payout_settings' }, syncServices)
        .subscribe();
    }

    return () => {
      active = false;
      events.forEach((ev) => window.removeEventListener(ev, onLocalToggle));
      if (bc) bc.close();
      if (channel && supabase) supabase.removeChannel(channel);
    };
  }, []);

  const handleTabChange = (newTab) => {
    const isEndUser = currentUser && !['admin', 'master_distributor', 'distributor'].includes(currentUser.role);
    const resolvedTab = isEndUser && !isTabAllowedForServices(newTab, serviceVisibility) ? 'dashboard' : newTab;
    setActiveTab(resolvedTab);
    try {
      localStorage.setItem('09pay_active_tab', resolvedTab);
    } catch (e) {}
    if (window.location.hash !== `#${resolvedTab}`) {
      window.history.pushState(null, '', `#${resolvedTab}`);
    }
  };

  useEffect(() => {
    let isCancelled = false;

    const syncProfile = () => {
      const parsed = loadUserSession();
      if (!parsed) {
        if (!isCancelled && currentUser) {
          setCurrentUser(null);
        }
        return;
      }

      if (!isCancelled) {
        setCurrentUser(parsed);
      }

      if (currentUser?.id) {
        fetchUserProfile(currentUser.id)
          .then((updatedUser) => {
            if (!isCancelled && updatedUser && loadUserSession()) {
              setCurrentUser(updatedUser);
              saveUserSession(updatedUser);
            }
          })
          .catch(() => {});
      }
    };

    syncProfile();

    window.addEventListener('09pay-user-updated', syncProfile);
    window.addEventListener('storage', syncProfile);
    return () => {
      isCancelled = true;
      window.removeEventListener('09pay-user-updated', syncProfile);
      window.removeEventListener('storage', syncProfile);
    };
  }, [currentUser?.id]);

  useEffect(() => {
    const syncTabFromUrl = () => {
      const hash = window.location.hash.replace('#', '').trim();
      const params = new URLSearchParams(window.location.search);
      const tabParam = params.get('tab');
      const currentTab = hash || tabParam || localStorage.getItem('09pay_active_tab') || 'dashboard';
      if (currentTab !== activeTab) {
        setActiveTab(currentTab);
      }
    };

    if (currentUser && currentUser.role === 'user' && !isTabAllowedForServices(activeTab, serviceVisibility)) {
      handleTabChange('dashboard');
      return;
    }

    if (currentUser && !window.location.hash && activeTab) {
      window.history.replaceState(null, '', `#${activeTab}`);
    }

    window.addEventListener('hashchange', syncTabFromUrl);
    window.addEventListener('popstate', syncTabFromUrl);
    return () => {
      window.removeEventListener('hashchange', syncTabFromUrl);
      window.removeEventListener('popstate', syncTabFromUrl);
    };
  }, [activeTab, currentUser, serviceVisibility]);

  useEffect(() => {
    if (!currentUser?.id) {
      cancelWorkspacePrefetch();
      return;
    }
    if (currentUser.role === 'admin') {
      prefetchAdminWorkspace();
    } else if (currentUser.role === 'user' && !currentUser.is_first_login && currentUser.kyc_status === 'approved') {
      prefetchUserWorkspace(currentUser.id);
    }
    return () => cancelWorkspacePrefetch();
  }, [currentUser?.id, currentUser?.role, currentUser?.is_first_login, currentUser?.kyc_status]);

  const handleLoginSuccess = (user) => {
    clearAllCache();
    saveUserSession(user);
    setCurrentUser(user);
    const initialRoute = getInitialTab();
    handleTabChange(initialRoute);
  };

  const handleLogout = () => {
    cancelWorkspacePrefetch();
    clearAllCache();
    clearUserSession();
    setCurrentUser(null);
    setActiveTab('dashboard');
    if (window.location.hash) {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }
    setIsSidebarOpen(true);
    window.dispatchEvent(new Event('09pay-user-updated'));
  };

  const handleUserUpdate = (updatedUser) => {
    if (!updatedUser) return;
    // Guard against race conditions: only update if user is still logged in
    if (loadUserSession()) {
      setCurrentUser(updatedUser);
      saveUserSession(updatedUser);
    }
  };

  // 1. If not logged in, always show Login Screen
  if (!currentUser) {
    return <Login onLoginSuccess={handleLoginSuccess} />;
  }

  // 2. System Guard Check: If Super Admin Webhook suspended panel (After Login)
  if (isSystemSuspended) {
    if (currentUser.role === 'admin') {
      return <SystemSuspendedScreen onLogout={handleLogout} onStatusRestored={() => setIsSystemSuspended(false)} />;
    }
    return (
      <UserSuspendedScreen 
        currentUser={currentUser} 
        onLogout={handleLogout} 
        onStatusRestored={() => setIsSystemSuspended(false)} 
      />
    );
  }

  const isAdmin = currentUser.role === 'admin';
  const isMasterDistributor = currentUser.role === 'master_distributor';
  const isDistributor = currentUser.role === 'distributor';
  const isPartner = isMasterDistributor || isDistributor;
  const kycState = String(currentUser.kyc_status || '').toLowerCase();
  const needsKycOnboarding = isPartner
    ? ['not_submitted', 'pending', 'rejected'].includes(kycState)
    : kycState !== 'approved';

  // 3. Mandatory First Login Password Change (For New Users, Distributors & Master Distributors)
  if (!isAdmin && currentUser.is_first_login) {
    return (
      <FirstLoginPasswordModal
        user={currentUser}
        onPasswordChanged={handleUserUpdate}
        onLogout={handleLogout}
      />
    );
  }

  // 4. Mandatory KYC Verification Flow (For Users & Newly Created MD / DS)
  if (!isAdmin && needsKycOnboarding) {
    return (
      <div className="app-container">
        <Navbar
          currentUser={currentUser}
          onToggleSidebar={() => {}}
          onLogout={handleLogout}
          onOpenProfileModal={() => setIsProfileModalOpen(true)}
        />
        <main className="main-content" style={{ padding: '2rem 1rem' }}>
          <UserKYCWizard
            user={currentUser}
            onKYCUpdated={handleUserUpdate}
            onLogout={handleLogout}
          />
        </main>
        <UserProfileModal 
          isOpen={isProfileModalOpen}
          onClose={() => setIsProfileModalOpen(false)}
          user={currentUser}
          onProfileUpdated={handleUserUpdate}
        />
      </div>
    );
  }

  // 5. Master Distributor Dashboard View
  if (isMasterDistributor) {
    return (
      <div className="app-container">
        <Navbar
          currentUser={currentUser}
          onToggleSidebar={() => {}}
          onLogout={handleLogout}
          onOpenProfileModal={() => setIsProfileModalOpen(true)}
        />
        <main className="main-content" style={{ padding: '2rem 1rem' }}>
          <MasterDistributorDashboard currentUser={currentUser} onLogout={handleLogout} />
        </main>
        <UserProfileModal 
          isOpen={isProfileModalOpen}
          onClose={() => setIsProfileModalOpen(false)}
          user={currentUser}
          onProfileUpdated={handleUserUpdate}
        />
      </div>
    );
  }

  // 6. Distributor Dashboard View
  if (isDistributor) {
    return (
      <div className="app-container">
        <Navbar
          currentUser={currentUser}
          onToggleSidebar={() => {}}
          onLogout={handleLogout}
          onOpenProfileModal={() => setIsProfileModalOpen(true)}
        />
        <main className="main-content" style={{ padding: '2rem 1rem' }}>
          <DistributorDashboard currentUser={currentUser} onLogout={handleLogout} />
        </main>
        <UserProfileModal 
          isOpen={isProfileModalOpen}
          onClose={() => setIsProfileModalOpen(false)}
          user={currentUser}
          onProfileUpdated={handleUserUpdate}
        />
      </div>
    );
  }

  return (
    <div className="app-container">
      {/* Top Navbar */}
      <Navbar
        currentUser={currentUser}
        onToggleSidebar={() => setIsSidebarOpen(!isSidebarOpen)}
        onLogout={handleLogout}
        onOpenProfileModal={() => setIsProfileModalOpen(true)}
        onNavigateTab={(tab) => handleTabChange(tab)}
      />

      <div className="app-body">
        {/* Persistent Left Sidebar Menu Panel (Admin Only) */}
        {isAdmin && (
          <RightSidebar
            isOpen={isSidebarOpen}
            onClose={() => setIsSidebarOpen(false)}
            onToggleSidebar={() => setIsSidebarOpen(!isSidebarOpen)}
            currentUser={currentUser}
            activeTab={activeTab}
            setActiveTab={handleTabChange}
            onOpenCreateUser={() => {
              handleTabChange('users');
              setOpenCreateUserTrigger(true);
            }}
            onLogout={handleLogout}
          />
        )}

        {/* Main Content Area */}
        <main className={`main-content ${isAdmin ? (isSidebarOpen ? 'sidebar-open' : 'sidebar-closed') : ''}`}>
          {isAdmin ? (
            activeTab === 'users' ? (
              <UserList 
                currentUser={currentUser}
                onUpdateUserCount={(count) => setTotalUsersCount(count)} 
                openCreateUserTrigger={openCreateUserTrigger}
                setOpenCreateUserTrigger={setOpenCreateUserTrigger}
              />
            ) : activeTab === 'ds-md-network' ? (
              <AdminNetworkCards />
            ) : activeTab === 'kyc-requests' ? (
              <AdminKYCRequests />
            ) : activeTab === 'qr-list' ? (
              <AdminQRList />
            ) : activeTab === 'set-qr' ? (
              <AdminSetQR />
            ) : activeTab === 'qr-requests' ? (
              <AdminQRRequests />
            ) : activeTab === 'offline-requests' ? (
              <AdminOfflineBillRequests />
            ) : activeTab === 'bill-transactions' ? (
              <AdminBillRequests />
            ) : activeTab === 'payout-transactions' ? (
              <AdminPayoutRequests />
            ) : activeTab === 'verification-history' ? (
              <AdminVerificationRequests />
            ) : activeTab === 'cc-bill-transactions' ? (
              <AdminCCBillRequests />
            ) : activeTab === 'wallet-statement' ? (
              <WalletStatement currentUser={currentUser} isAdmin={true} />
            ) : activeTab === 'bank-slabs' ? (
              <AdminBankAndSlabManager />
            ) : activeTab === 'maintenance-pay' ? (
              <SystemSuspendedScreen isEmbedded={true} onStatusRestored={() => handleTabChange('dashboard')} />
            ) : (
              <AdminDashboard 
                onNavigateToUsers={() => handleTabChange('users')} 
                onNavigateTab={(tab) => handleTabChange(tab)}
                totalUsersCount={totalUsersCount}
              />
            )

          ) : (
            activeTab === 'history-cc' ? (
              <UserCCBillHistory
                currentUser={currentUser}
                activeTab={activeTab}
                onNavigateTab={(tab) => handleTabChange(tab)}
                onLogout={handleLogout}
              />
            ) : activeTab === 'history-offline' ? (
              <UserOfflineBillHistory
                currentUser={currentUser}
                activeTab={activeTab}
                onNavigateTab={(tab) => handleTabChange(tab)}
                onLogout={handleLogout}
              />
            ) : activeTab === 'history-verify' ? (
              <UserVerificationHistory
                currentUser={currentUser}
                activeTab={activeTab}
                onNavigateTab={(tab) => handleTabChange(tab)}
                onLogout={handleLogout}
              />
            ) : activeTab === 'history-payout' ? (
              <UserPayoutHistory
                currentUser={currentUser}
                activeTab={activeTab}
                onNavigateTab={(tab) => handleTabChange(tab)}
                onLogout={handleLogout}
              />
            ) : (activeTab === 'history-bill' || activeTab === 'bill-history') ? (
              <UserBillHistory 
                currentUser={currentUser} 
                activeTab={activeTab}
                onNavigateTab={(tab) => handleTabChange(tab)}
                onLogout={handleLogout}
              />
            ) : (activeTab === 'history-qr' || activeTab === 'payment-history') ? (
              <UserPaymentHistory
                currentUser={currentUser} 
                activeTab={activeTab}
                onNavigateTab={(tab) => handleTabChange(tab)}
                onLogout={handleLogout}
              />
            ) : activeTab === 'qr-payment' ? (
              <UserQRPayment 
                currentUser={currentUser} 
                activeTab={activeTab}
                onNavigateTab={(tab) => handleTabChange(tab)}
                onLogout={handleLogout}
              />
            ) : activeTab === 'bill-payment' && serviceVisibility.liveBill ? (
              <UserBillPayment 
                currentUser={currentUser} 
                activeTab={activeTab}
                onNavigateTab={(tab) => handleTabChange(tab)}
                onLogout={handleLogout}
              />
            ) : activeTab === 'offline-bill' && serviceVisibility.offlineBill ? (
              <UserOfflineBillPay
                currentUser={currentUser} 
                activeTab={activeTab}
                onNavigateTab={(tab) => handleTabChange(tab)}
                onLogout={handleLogout}
              />
            ) : activeTab === 'cc-bill' && serviceVisibility.ccBill ? (
              <UserCCBillPay
                currentUser={currentUser}
                activeTab={activeTab}
                onNavigateTab={(tab) => handleTabChange(tab)}
                onLogout={handleLogout}
              />
            ) : activeTab === 'payout' && serviceVisibility.payout ? (
              <UserPayout
                currentUser={currentUser}
                activeTab={activeTab}
                onNavigateTab={(tab) => handleTabChange(tab)}
                onLogout={handleLogout}
              />
            ) : activeTab === 'statement' ? (
              <WalletStatement
                currentUser={currentUser}
                activeTab={activeTab}
                onNavigateTab={(tab) => handleTabChange(tab)}
              />
            ) : (
              <UserDashboard 
                currentUser={currentUser} 
                activeTab={activeTab}
                onNavigateTab={(tab) => handleTabChange(tab)}
                onLogout={handleLogout}
              />
            )
          )}
        </main>
      </div>

      {/* User Account Profile View & Edit Photo Modal */}
      <UserProfileModal 
        isOpen={isProfileModalOpen}
        onClose={() => setIsProfileModalOpen(false)}
        user={currentUser}
        onProfileUpdated={handleUserUpdate}
      />
    </div>
  );
}

export default App;
