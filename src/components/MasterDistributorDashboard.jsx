import React, { useState, useEffect } from 'react';
import { 
  Users, 
  UserPlus, 
  Edit2, 
  Search, 
  RefreshCw, 
  Smartphone, 
  Layers,
  History,
  Send,
  LayoutGrid,
  List,
  Wallet,
  TrendingUp,
  FileSpreadsheet
} from 'lucide-react';
import {
  fetchMDChildren,
  fetchMDNetworkUsers,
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

export function MasterDistributorDashboard({ currentUser, onLogout }) {
  const [profile, setProfile] = useState(currentUser);
  const [distributors, setDistributors] = useState([]);
  const [networkUsers, setNetworkUsers] = useState([]);
  const [commissionLogs, setCommissionLogs] = useState([]);
  const [networkRequests, setNetworkRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTab, setActiveTab] = useState('distributors'); // 'distributors' or 'commission'

  // Create, Edit & Drilldown Modals
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [editingDs, setEditingDs] = useState(null);
  const [managingDs, setManagingDs] = useState(null);
  const [viewMode, setViewMode] = useState('cards'); // 'cards' | 'table'

  const loadData = async (showLoading = false) => {
    try {
      if (showLoading) setLoading(true);
      if (currentUser?.id) {
        const [updatedProf, dsList, logs] = await Promise.all([
          fetchUserProfile(currentUser.id),
          fetchMDChildren(currentUser.id),
          fetchCommissionLogs(currentUser.id)
        ]);

        if (updatedProf) setProfile(updatedProf);
        const resolvedDs = (dsList || []).filter(d => d?.role === 'distributor');
        setDistributors(resolvedDs);
        setCommissionLogs(logs || []);

        const netUsers = await fetchMDNetworkUsers(currentUser.id, resolvedDs);
        setNetworkUsers(netUsers || []);

        const userIds = [
          ...new Set([
            ...(netUsers || []).map(u => u.id),
            ...(logs || []).map(l => l.user_id).filter(Boolean)
          ])
        ];
        const reqs = await fetchNetworkQRRequests({ userIds });
        setNetworkRequests(reqs || []);
      }
    } catch (err) {
      console.error('Error loading MD dashboard:', err);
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
        .channel('md-dashboard-realtime')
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

  const filteredDistributors = distributors.filter(d => {
    const q = searchQuery.toLowerCase().trim();
    return (
      d.full_name?.toLowerCase().includes(q) ||
      d.mobile_number?.includes(q) ||
      d.user_code?.toLowerCase().includes(q)
    );
  });

  const totalEarnings = profile?.commission_balance || commissionLogs.reduce((sum, l) => sum + (l.md_commission_earned || 0), 0);
  const rejectedCount = networkRequests.filter(r => r.status === 'rejected').length;
  const pendingCount = networkRequests.filter(r => r.status === 'pending').length;
  const t1Count = commissionLogs.filter(l => String(l.qr_type || 'instant').toLowerCase() === 't1').length +
    networkRequests.filter(r => (r.status === 'rejected' || r.status === 'pending') && String(r.qr_type || 'instant').toLowerCase() === 't1').length;

  return (
    <>
      <NetworkPanelShell
        role="master_distributor"
        profile={profile}
        totalEarnings={totalEarnings}
        memberCount={distributors.length}
        approvedCount={commissionLogs.length}
        rejectedCount={rejectedCount}
        t1Count={t1Count}
        activeTab={activeTab}
        onTabChange={(t) => {
          setActiveTab(t);
          setManagingDs(null);
        }}
        headerAction={
          <button className="btn-add" onClick={() => setIsCreateModalOpen(true)}>
            <UserPlus size={18} />
            Create Distributor
          </button>
        }
        navTabs={[
          { key: 'distributors', label: `My Distributors (${distributors.length})`, icon: Users },
          { key: 'commission', label: `Commission History (${commissionLogs.length + rejectedCount + pendingCount})`, icon: History },
          { key: 'payout', label: 'Bank Payout', icon: Send },
          { key: 'statement', label: 'Wallet Statement', icon: FileSpreadsheet }
        ]}
      >
        {/* TAB 1: DISTRIBUTORS (FULL-PAGE DRILLDOWN, CARDS, OR TABLE) */}
        {activeTab === 'distributors' && (
          managingDs ? (
            <NetworkDrilldownModal
              isOpen={true}
              fullPage={true}
              backLabel="Back to My Distributors"
              onClose={() => setManagingDs(null)}
              account={distributors.find((d) => String(d.id) === String(managingDs.id)) || managingDs}
              viewerRole="master_distributor"
              allAccounts={[...distributors, ...networkUsers]}
              commissionLogs={commissionLogs}
              paymentRequests={networkRequests}
              onEditAccount={(acc) => setEditingDs(acc)}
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
                  <Layers size={18} style={{ color: 'var(--accent-purple)' }} />
                  My Distributors ({filteredDistributors.length})
                </h3>
                <p style={{ margin: '0.2rem 0 0 0', fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                  View sub-users, DS earnings, MD profit & manage Instant / T+1 markups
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
                emptyMessage={searchQuery ? 'No matching distributors found.' : 'No distributors created yet. Click "Create Distributor" to add one!'}
                onEdit={(acc) => setEditingDs(acc)}
                onManage={(acc) => setManagingDs(acc)}
                cards={filteredDistributors.map((ds) => {
                  const dsId = String(ds.id);
                  const subCount = networkUsers.filter(
                    (u) => String(u.assigned_ds_id || '') === dsId || String(u.parent_id || '') === dsId
                  ).length;
                  const dsLogs = commissionLogs.filter((l) => String(l.ds_id || '') === dsId);
                  const dsEarned = dsLogs.reduce((s, l) => s + Number(l.ds_commission_earned || 0), 0) || Number(ds.commission_balance || 0);
                  const mdProfit = dsLogs.reduce((s, l) => s + Number(l.md_commission_earned || 0), 0);

                  const dsRate = Number(ds.qr_charge_percent || 0);
                  const dsT1Rate = Number(ds.qr_t1_charge_percent || 0);
                  const mdRate = Number(profile?.qr_charge_percent || 0);
                  const mdT1Rate = Number(profile?.qr_t1_charge_percent || 0);
                  const instantMarkupVal =
                    ds.qr_markup_percent !== undefined && ds.qr_markup_percent !== null
                      ? Number(ds.qr_markup_percent)
                      : Math.max(0, dsRate - mdRate);
                  const t1MarkupVal =
                    ds.qr_t1_markup_percent !== undefined && ds.qr_t1_markup_percent !== null
                      ? Number(ds.qr_t1_markup_percent)
                      : Math.max(0, dsT1Rate - mdT1Rate);

                  return {
                    account: ds,
                    roleBadge: 'DISTRIBUTOR',
                    roleTone: 'cyan',
                    subtext: `${ds.mobile_number} • ${ds.user_code || 'N/A'}`,
                    primaryBtnLabel: 'Manage Users',
                    stats: [
                      { label: 'SUB-USERS', value: subCount, icon: Users, color: '#22d3ee' },
                      { label: 'DS EARNING', value: `₹${dsEarned.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`, icon: Wallet, color: '#34d399' },
                      { label: 'MD PROFIT', value: `₹${mdProfit.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`, icon: TrendingUp, color: '#c4b5fd' }
                    ],
                    rateSummary: (
                      <>
                        <span>
                          DS Rate: <strong style={{ color: '#e2e8f0' }}>{dsRate}%</strong>{' '}
                          <span style={{ color: '#fbbf24' }}>(T+1: {dsT1Rate}%)</span>
                        </span>
                        <span>
                          MD Markup: <strong style={{ color: '#34d399' }}>+{instantMarkupVal.toFixed(2)}%</strong>{' '}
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
              <div style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-muted)' }}>Loading distributors...</div>
            ) : filteredDistributors.length === 0 ? (
              <div style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                {searchQuery ? 'No matching distributors found.' : 'No distributors created yet. Click "Create Distributor" to add one!'}
              </div>
            ) : (
              <table className="custom-table">
                <thead>
                  <tr>
                    <th>Distributor Details</th>
                    <th>Mobile Number</th>
                    <th>User Code</th>
                    <th>DS Effective Rate (%)</th>
                    <th>Your MD Markup Profit (%)</th>
                    <th>Wallet Balance (₹)</th>
                    <th>Status</th>
                    <th style={{ textAlign: 'center' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredDistributors.map((ds) => {
                    const dsRate = Number(ds.qr_charge_percent || 0);
                    const dsT1Rate = Number(ds.qr_t1_charge_percent || 0);
                    const mdRate = Number(profile?.qr_charge_percent || 0);
                    const mdT1Rate = Number(profile?.qr_t1_charge_percent || 0);
                    const instantMarkupVal =
                      ds.qr_markup_percent !== undefined && ds.qr_markup_percent !== null
                        ? Number(ds.qr_markup_percent)
                        : Math.max(0, dsRate - mdRate);
                    const t1MarkupVal =
                      ds.qr_t1_markup_percent !== undefined && ds.qr_t1_markup_percent !== null
                        ? Number(ds.qr_t1_markup_percent)
                        : Math.max(0, dsT1Rate - mdT1Rate);
                    const markupProfit = instantMarkupVal.toFixed(2);

                    return (
                      <tr key={ds.id}>
                        <td>
                          <div className="user-cell">
                            <div className="user-avatar" style={{ border: '1px solid var(--accent-purple)' }}>
                              {ds.profile_pic ? (
                                <img src={ds.profile_pic} alt={ds.full_name} style={{ width: '100%', height: '100%', borderRadius: '50%', objectFit: 'cover' }} />
                              ) : (
                                ds.full_name?.charAt(0)?.toUpperCase() || 'D'
                              )}
                            </div>
                            <div>
                              <div style={{ fontWeight: 800 }}>{ds.full_name}</div>
                              <span style={{ fontSize: '0.725rem', color: 'var(--accent-purple)', fontWeight: 700 }}>Distributor (DS)</span>
                            </div>
                          </div>
                        </td>

                        <td>
                          <div style={{ fontFamily: 'var(--font-mono)', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                            <Smartphone size={14} style={{ color: 'var(--accent-cyan)' }} />
                            {ds.mobile_number}
                          </div>
                        </td>

                        <td>
                          <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.75rem', background: 'rgba(6, 182, 212, 0.1)', color: 'var(--accent-cyan)', padding: '2px 6px', borderRadius: '4px', border: '1px solid rgba(6, 182, 212, 0.2)' }}>
                            {ds.user_code || 'N/A'}
                          </span>
                        </td>

                        <td>
                          <strong style={{ color: 'var(--accent-purple)', fontSize: '0.95rem' }}>
                            {dsRate}%
                          </strong>
                          <div style={{ fontSize: '0.7rem', color: '#fbbf24', fontWeight: 700, marginTop: '2px' }}>
                            T+1: {ds.qr_t1_charge_percent || 0}%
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
                            ₹{Number(ds.wallet_balance || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                          </span>
                        </td>

                        <td>
                          <span style={{ fontSize: '0.75rem', padding: '3px 8px', borderRadius: '10px', background: 'rgba(16, 185, 129, 0.15)', color: 'var(--accent-emerald)', fontWeight: 800 }}>
                            {ds.status?.toUpperCase()}
                          </span>
                        </td>

                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem' }}>
                            <button
                              type="button"
                              className="btn-icon-sm"
                              onClick={() => setEditingDs(ds)}
                              title="Edit Distributor Details & Markup %"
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
          role="master_distributor"
          profile={profile}
          commissionLogs={commissionLogs}
          networkRequests={networkRequests}
          networkUsers={networkUsers}
          distributors={distributors}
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

      {/* Create User Modal (Restricted to Distributor Creation) */}
      <CreateUserModal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        onUserCreated={(newDs) => {
          if (newDs?.role === 'distributor') {
            setDistributors(prev => [newDs, ...prev]);
          }
        }}
        creator={profile}
      />
      {/* Edit Distributor Modal (Same as Admin Edit Modal + MD Markup) */}
      <EditUserModal
        isOpen={Boolean(editingDs)}
        onClose={() => setEditingDs(null)}
        user={editingDs}
        editor={profile}
        onUserUpdated={(updatedDs) => {
          setDistributors(prev => prev.map(d => (d.id === updatedDs.id ? { ...d, ...updatedDs } : d)));
          loadData(false);
        }}
      />
    </>
  );
}

export default MasterDistributorDashboard;
