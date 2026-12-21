import React, { useState, useEffect } from 'react';
import { 
  Users, 
  UserPlus, 
  Edit2, 
  Search, 
  RefreshCw, 
  Smartphone, 
  History,
  Send,
  LayoutGrid,
  List,
  Wallet,
  TrendingUp,
  QrCode,
  FileSpreadsheet
} from 'lucide-react';
import {
  fetchDistributorChildren,
  fetchCommissionLogs,
  fetchNetworkQRRequests,
  fetchUserProfile,
  supabase
} from '../lib/supabase';
import { CreateUserModal } from './CreateUserModal';
import { EditUserModal } from './EditUserModal';
import { UserPayout } from './UserPayout';
import { WalletStatement } from './WalletStatement';
import { NetworkCommissionHistory } from './NetworkCommissionHistory';
import { NetworkPanelShell } from './NetworkPanelShell';
import { HierarchyCardGrid } from './HierarchyCardGrid';
import { NetworkDrilldownModal } from './NetworkDrilldownModal';

export function DistributorDashboard({ currentUser, onLogout }) {
  const [profile, setProfile] = useState(currentUser);
  const [userList, setUserList] = useState([]);
  const [commissionLogs, setCommissionLogs] = useState([]);
  const [networkRequests, setNetworkRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTab, setActiveTab] = useState('users'); // 'users' or 'commission'

  // Create, Edit & Drilldown Modals
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [editingRetailer, setEditingRetailer] = useState(null);
  const [managingUser, setManagingUser] = useState(null);
  const [viewMode, setViewMode] = useState('cards'); // 'cards' | 'table'

  const loadData = async (showLoading = false) => {
    try {
      if (showLoading) setLoading(true);
      if (currentUser?.id) {
        const [updatedProf, users, logs] = await Promise.all([
          fetchUserProfile(currentUser.id),
          fetchDistributorChildren(currentUser.id),
          fetchCommissionLogs(currentUser.id)
        ]);

        if (updatedProf) setProfile(updatedProf);
        const resolvedUsers = (users || []).filter(u => u?.role === 'user');
        setUserList(resolvedUsers);
        setCommissionLogs(logs || []);

        const reqs = await fetchNetworkQRRequests({
          userIds: resolvedUsers.map(u => u.id)
        });
        setNetworkRequests(reqs || []);
      }
    } catch (err) {
      console.error('Error loading DS dashboard:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData(true);

    const handleUpdate = () => loadData(false);
    window.addEventListener('09pay-user-updated', handleUpdate);
    window.addEventListener('09pay-qr-requests-updated', handleUpdate);

    let channel = null;
    if (supabase && currentUser?.id) {
      channel = supabase
        .channel('ds-dashboard-realtime')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'profiles' }, () => {
          loadData(false);
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'commission_logs' }, () => {
          loadData(false);
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'payment_requests' }, () => {
          loadData(false);
        })
        .subscribe();
    }

    return () => {
      window.removeEventListener('09pay-user-updated', handleUpdate);
      window.removeEventListener('09pay-qr-requests-updated', handleUpdate);
      if (channel && supabase) supabase.removeChannel(channel);
    };
  }, [currentUser?.id]);

  const filteredUsers = userList.filter(u => {
    const q = searchQuery.toLowerCase().trim();
    return (
      u.full_name?.toLowerCase().includes(q) ||
      u.mobile_number?.includes(q) ||
      u.user_code?.toLowerCase().includes(q)
    );
  });

  const totalEarnings = profile?.commission_balance || commissionLogs.reduce((sum, l) => sum + (l.ds_commission_earned || 0), 0);
  const rejectedCount = networkRequests.filter(r => r.status === 'rejected').length;
  const pendingCount = networkRequests.filter(r => r.status === 'pending').length;
  const t1Count = commissionLogs.filter(l => String(l.qr_type || 'instant').toLowerCase() === 't1').length +
    networkRequests.filter(r => (r.status === 'rejected' || r.status === 'pending') && String(r.qr_type || 'instant').toLowerCase() === 't1').length;

  return (
    <>
      <NetworkPanelShell
        role="distributor"
        profile={profile}
        totalEarnings={totalEarnings}
        memberCount={userList.length}
        approvedCount={commissionLogs.length}
        rejectedCount={rejectedCount}
        t1Count={t1Count}
        activeTab={activeTab}
        onTabChange={(t) => {
          setActiveTab(t);
          setManagingUser(null);
        }}
        headerAction={
          <button className="btn-add" onClick={() => setIsCreateModalOpen(true)}>
            <UserPlus size={18} />
            Create User (Retailer)
          </button>
        }
        navTabs={[
          { key: 'users', label: `My Retailers (${userList.length})`, icon: Users },
          { key: 'commission', label: `Commission History (${commissionLogs.length + rejectedCount + pendingCount})`, icon: History },
          { key: 'payout', label: 'Bank Payout', icon: Send },
          { key: 'statement', label: 'Wallet Statement', icon: FileSpreadsheet }
        ]}
      >
        {/* TAB 1: RETAILERS (FULL-PAGE ACTIVITY, CARDS, OR TABLE) */}
        {activeTab === 'users' && (
          managingUser ? (
            <NetworkDrilldownModal
              isOpen={true}
              fullPage={true}
              backLabel="Back to My Retailers"
              onClose={() => setManagingUser(null)}
              account={userList.find((u) => String(u.id) === String(managingUser.id)) || managingUser}
              viewerRole="distributor"
              allAccounts={userList}
              commissionLogs={commissionLogs}
              paymentRequests={networkRequests}
              onEditAccount={(acc) => setEditingRetailer(acc)}
            />
          ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <div
              className="glass-card"
              style={{
                padding: '1rem 1.25rem',
                display: 'flex',
                flexWrap: 'wrap',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '0.85rem'
              }}
            >
              <div>
                <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <Users size={18} style={{ color: 'var(--accent-cyan)' }} />
                  My Retailers ({filteredUsers.length})
                </h3>
                <p style={{ margin: '0.2rem 0 0 0', fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                  View retailer wallet balances, QR volume, DS profits & edit Instant / T+1 markups
                </p>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
                <div className="input-wrapper" style={{ width: '235px', maxWidth: '100%' }}>
                  <Search className="input-icon" size={16} />
                  <input
                    type="text"
                    className="form-input"
                    placeholder="Search name, mobile, code..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    style={{ fontSize: '0.8rem', padding: '0.45rem 0.75rem 0.45rem 2.2rem' }}
                  />
                </div>

                {/* Cards / Table Switcher */}
                <div style={{ display: 'inline-flex', background: 'rgba(15, 23, 42, 0.7)', border: '1px solid var(--border-color)', borderRadius: '10px', padding: '3px' }}>
                  <button
                    type="button"
                    onClick={() => setViewMode('cards')}
                    title="Card View"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                      padding: '0.35rem 0.65rem',
                      borderRadius: '7px',
                      border: 'none',
                      cursor: 'pointer',
                      fontSize: '0.75rem',
                      fontWeight: 700,
                      background: viewMode === 'cards' ? 'var(--primary)' : 'transparent',
                      color: viewMode === 'cards' ? '#fff' : 'var(--text-muted)'
                    }}
                  >
                    <LayoutGrid size={13} /> Cards
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('table')}
                    title="Table View"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                      padding: '0.35rem 0.65rem',
                      borderRadius: '7px',
                      border: 'none',
                      cursor: 'pointer',
                      fontSize: '0.75rem',
                      fontWeight: 700,
                      background: viewMode === 'table' ? 'var(--primary)' : 'transparent',
                      color: viewMode === 'table' ? '#fff' : 'var(--text-muted)'
                    }}
                  >
                    <List size={13} /> Table
                  </button>
                </div>

                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => loadData(true)}
                  disabled={loading}
                  title="Refresh"
                  style={{ width: 'auto', padding: '0.45rem 0.75rem' }}
                >
                  <RefreshCw size={14} className={loading ? 'spin' : ''} />
                </button>
              </div>
            </div>

            {viewMode === 'cards' ? (
              <HierarchyCardGrid
                loading={loading}
                emptyMessage={searchQuery ? 'No matching users found.' : 'No users created yet. Click "Create User" to add one!'}
                onEdit={(acc) => setEditingRetailer(acc)}
                onManage={(acc) => setManagingUser(acc)}
                cards={filteredUsers.map((u) => {
                  const uId = String(u.id);
                  const uLogs = commissionLogs.filter((l) => String(l.user_id || '') === uId);
                  const dsProfit = uLogs.reduce((s, l) => s + Number(l.ds_commission_earned || 0), 0);
                  const approvedVol =
                    uLogs.length > 0
                      ? uLogs.reduce((s, l) => s + Number(l.amount || 0), 0)
                      : networkRequests
                          .filter((r) => String(r.user_id || '') === uId && r.status === 'approved')
                          .reduce((s, r) => s + Number(r.amount || 0), 0);

                  const uRate = Number(u.qr_charge_percent || 0);
                  const uT1Rate = Number(u.qr_t1_charge_percent || 0);
                  const dsRate = Number(profile?.qr_charge_percent || 0);
                  const dsT1Rate = Number(profile?.qr_t1_charge_percent || 0);
                  const instantMarkupVal =
                    u.qr_markup_percent !== undefined && u.qr_markup_percent !== null
                      ? Number(u.qr_markup_percent)
                      : Math.max(0, uRate - dsRate);
                  const t1MarkupVal =
                    u.qr_t1_markup_percent !== undefined && u.qr_t1_markup_percent !== null
                      ? Number(u.qr_t1_markup_percent)
                      : Math.max(0, uT1Rate - dsT1Rate);

                  return {
                    account: u,
                    roleBadge: 'RETAILER',
                    roleTone: 'emerald',
                    subtext: `${u.mobile_number} • ${u.user_code || 'N/A'}`,
                    primaryBtnLabel: 'View Activity',
                    stats: [
                      { label: 'WALLET', value: `₹${Number(u.wallet_balance || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`, icon: Wallet, color: '#34d399' },
                      { label: 'APPROVED QR', value: `₹${approvedVol.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`, icon: QrCode, color: '#22d3ee' },
                      { label: 'DS PROFIT', value: `₹${dsProfit.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`, icon: TrendingUp, color: '#c4b5fd' }
                    ],
                    rateSummary: (
                      <>
                        <span>
                          User Rate: <strong style={{ color: '#e2e8f0' }}>{uRate}%</strong>{' '}
                          <span style={{ color: '#fbbf24' }}>(T+1: {uT1Rate}%)</span>
                        </span>
                        <span>
                          DS Markup: <strong style={{ color: '#34d399' }}>+{instantMarkupVal.toFixed(2)}%</strong>{' '}
                          <span style={{ color: '#fbbf24' }}>(T+1: +{t1MarkupVal.toFixed(2)}%)</span>
                        </span>
                      </>
                    )
                  };
                })}
              />
            ) : (
            <div className="glass-card table-card">
            <div className="table-responsive">
            {loading ? (
              <div style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-muted)' }}>Loading users...</div>
            ) : filteredUsers.length === 0 ? (
              <div style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                {searchQuery ? 'No matching users found.' : 'No users created yet. Click "Create User" to add one!'}
              </div>
            ) : (
              <table className="custom-table">
                <thead>
                  <tr>
                    <th>User Details</th>
                    <th>Mobile Number</th>
                    <th>User Code</th>
                    <th>User Final Charge (%)</th>
                    <th>Your DS Markup Profit (%)</th>
                    <th>Wallet Balance (₹)</th>
                    <th>Status</th>
                    <th style={{ textAlign: 'center' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredUsers.map((u) => {
                    const uRate = Number(u.qr_charge_percent || 0);
                    const uT1Rate = Number(u.qr_t1_charge_percent || 0);
                    const dsRate = Number(profile?.qr_charge_percent || 0);
                    const dsT1Rate = Number(profile?.qr_t1_charge_percent || 0);
                    const instantMarkupVal =
                      u.qr_markup_percent !== undefined && u.qr_markup_percent !== null
                        ? Number(u.qr_markup_percent)
                        : Math.max(0, uRate - dsRate);
                    const t1MarkupVal =
                      u.qr_t1_markup_percent !== undefined && u.qr_t1_markup_percent !== null
                        ? Number(u.qr_t1_markup_percent)
                        : Math.max(0, uT1Rate - dsT1Rate);
                    const markupProfit = instantMarkupVal.toFixed(2);

                    return (
                      <tr key={u.id}>
                        <td>
                          <div className="user-cell">
                            <div className="user-avatar" style={{ border: '1px solid var(--accent-cyan)' }}>
                              {u.profile_pic ? (
                                <img src={u.profile_pic} alt={u.full_name} style={{ width: '100%', height: '100%', borderRadius: '50%', objectFit: 'cover' }} />
                              ) : (
                                u.full_name?.charAt(0)?.toUpperCase() || 'U'
                              )}
                            </div>
                            <div>
                              <div style={{ fontWeight: 800 }}>{u.full_name}</div>
                              <span style={{ fontSize: '0.725rem', color: 'var(--accent-cyan)', fontWeight: 700 }}>Retailer User</span>
                            </div>
                          </div>
                        </td>

                        <td>
                          <div style={{ fontFamily: 'var(--font-mono)', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                            <Smartphone size={14} style={{ color: 'var(--accent-cyan)' }} />
                            {u.mobile_number}
                          </div>
                        </td>

                        <td>
                          <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.75rem', background: 'rgba(6, 182, 212, 0.1)', color: 'var(--accent-cyan)', padding: '2px 6px', borderRadius: '4px', border: '1px solid rgba(6, 182, 212, 0.2)' }}>
                            {u.user_code || 'N/A'}
                          </span>
                        </td>

                        <td>
                          <strong style={{ color: 'var(--accent-cyan)', fontSize: '0.95rem' }}>
                            {uRate}%
                          </strong>
                          <div style={{ fontSize: '0.7rem', color: '#fbbf24', fontWeight: 700, marginTop: '2px' }}>
                            T+1: {u.qr_t1_charge_percent || 0}%
                          </div>
                        </td>

                        <td>
                          <span style={{ background: 'rgba(16, 185, 129, 0.15)', color: 'var(--accent-emerald)', padding: '3px 8px', borderRadius: '6px', fontWeight: 800, fontSize: '0.825rem' }}>
                            +{markupProfit}%
                          </span>
                          <div style={{ fontSize: '0.68rem', color: '#fbbf24', fontWeight: 700, marginTop: '3px' }}>
                            T+1: +{t1MarkupVal.toFixed(2)}%
                          </div>
                        </td>

                        <td>
                          <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 700, color: 'var(--accent-emerald)' }}>
                            ₹{Number(u.wallet_balance || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                          </span>
                        </td>

                        <td>
                          <span style={{ fontSize: '0.75rem', padding: '3px 8px', borderRadius: '10px', background: u.status === 'suspended' ? 'rgba(244, 63, 94, 0.15)' : 'rgba(16, 185, 129, 0.15)', color: u.status === 'suspended' ? 'var(--accent-rose)' : 'var(--accent-emerald)', fontWeight: 800 }}>
                            {u.status?.toUpperCase()}
                          </span>
                        </td>

                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem' }}>
                            <button
                              type="button"
                              className="btn-icon-sm"
                              onClick={() => setEditingRetailer(u)}
                              title="Edit Retailer Details & Markup %"
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '5px',
                                background: 'rgba(6, 182, 212, 0.15)',
                                border: '1px solid rgba(6, 182, 212, 0.35)',
                                color: 'var(--accent-cyan)',
                                padding: '5px 10px',
                                borderRadius: '8px',
                                fontSize: '0.75rem',
                                fontWeight: 700,
                                cursor: 'pointer'
                              }}
                            >
                              <Edit2 size={13} />
                              Edit
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
            </div>
            </div>
            )}
          </div>
          )
        )}

      {/* TAB 2: COMMISSION HISTORY TABLE (With T+1 Tag & Rejection Reasons) */}
      {activeTab === 'commission' && (
        <NetworkCommissionHistory
          role="distributor"
          profile={profile}
          commissionLogs={commissionLogs}
          networkRequests={networkRequests}
          networkUsers={userList}
          loading={loading}
        />
      )}

      {/* TAB 3: BANK PAYOUT */}
      {activeTab === 'payout' && (
        <UserPayout currentUser={profile} embedded={true} />
      )}

      {/* TAB 4: WALLET STATEMENT */}
      {activeTab === 'statement' && (
        <WalletStatement currentUser={profile} embedded={true} />
      )}
      </NetworkPanelShell>

      {/* Create User Modal (Restricted to User Creation) */}
      <CreateUserModal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        onUserCreated={(newUser) => {
          if (newUser?.role === 'user') {
            setUserList(prev => [newUser, ...prev]);
          }
        }}
        creator={profile}
      />
      {/* Edit Retailer Modal (Same as Admin Edit Modal + DS Markup) */}
      <EditUserModal
        isOpen={Boolean(editingRetailer)}
        onClose={() => setEditingRetailer(null)}
        user={editingRetailer}
        editor={profile}
        onUserUpdated={(updatedUser) => {
          setUserList(prev => prev.map(u => (u.id === updatedUser.id ? { ...u, ...updatedUser } : u)));
          loadData(false);
        }}
      />
    </>
  );
}

export default DistributorDashboard;
