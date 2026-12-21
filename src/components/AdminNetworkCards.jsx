import React, { useEffect, useMemo, useState } from 'react';
import {
  Layers,
  Building2,
  Users,
  TrendingUp,
  Search,
  RefreshCw,
  UserPlus,
  Wallet
} from 'lucide-react';
import {
  fetchAdminHierarchyAccounts,
  fetchCommissionLogs,
  fetchPaymentRequests,
  updateUserStatus,
  supabase
} from '../lib/supabase';
import { HierarchyCardGrid } from './HierarchyCardGrid';
import { NetworkDrilldownModal } from './NetworkDrilldownModal';
import { EditUserModal } from './EditUserModal';
import { AdminSwitchParentModal } from './AdminSwitchParentModal';
import { CreateUserModal } from './CreateUserModal';
import { getCache, setCache } from '../lib/queryCache';

export function AdminNetworkCards() {
  const initialCache = getCache('admin_network_cards');
  const [accounts, setAccounts] = useState(() => initialCache?.accounts || []);
  const [commissionLogs, setCommissionLogs] = useState(() => initialCache?.commissionLogs || []);
  const [paymentRequests, setPaymentRequests] = useState(() => initialCache?.paymentRequests || []);
  const [loading, setLoading] = useState(() => !initialCache);
  const [roleTab, setRoleTab] = useState('all'); // 'all' | 'master_distributor' | 'distributor'
  const [searchQuery, setSearchQuery] = useState('');

  const [editingAccount, setEditingAccount] = useState(null);
  const [managingAccount, setManagingAccount] = useState(null);
  const [switchingAccount, setSwitchingAccount] = useState(null);
  const [isCreateOpen, setIsCreateOpen] = useState(false);

  const loadData = async (showLoading = false) => {
    try {
      if (showLoading && !getCache('admin_network_cards')) setLoading(true);
      const [accs, logs, reqs] = await Promise.all([
        fetchAdminHierarchyAccounts(),
        fetchCommissionLogs(),
        fetchPaymentRequests()
      ]);
      const next = {
        accounts: accs || [],
        commissionLogs: logs || [],
        paymentRequests: reqs || []
      };
      setAccounts(next.accounts);
      setCommissionLogs(next.commissionLogs);
      setPaymentRequests(next.paymentRequests);
      setCache('admin_network_cards', next);
    } catch (err) {
      console.error('Error loading MD/DS network cards:', err);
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
    if (supabase) {
      channel = supabase
        .channel('admin-network-cards-rt')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'profiles' }, handleUpdate)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'commission_logs' }, handleUpdate)
        .subscribe();
    }

    return () => {
      window.removeEventListener('09pay-user-updated', handleUpdate);
      window.removeEventListener('09pay-qr-requests-updated', handleUpdate);
      if (channel && supabase) supabase.removeChannel(channel);
    };
  }, []);

  const handleToggleSuspend = async (acc) => {
    const isSusp = acc.status === 'suspended';
    const nextStatus = isSusp ? 'active' : 'suspended';
    if (!window.confirm(`${isSusp ? 'Activate' : 'Suspend'} "${acc.full_name}"?`)) return;
    try {
      await updateUserStatus(acc.id, nextStatus);
      setAccounts((prev) => prev.map((a) => (a.id === acc.id ? { ...a, status: nextStatus } : a)));
    } catch (err) {
      alert(err.message || 'Failed to update status');
    }
  };

  const mdList = useMemo(
    () => accounts.filter((a) => a.role === 'master_distributor'),
    [accounts]
  );
  const dsList = useMemo(
    () => accounts.filter((a) => a.role === 'distributor'),
    [accounts]
  );
  const networkRetailerCount = useMemo(
    () =>
      accounts.filter(
        (a) => a.role === 'user' && Boolean(a.assigned_ds_id || a.assigned_md_id || a.parent_id)
      ).length,
    [accounts]
  );
  const totalNetworkCommission = useMemo(
    () =>
      commissionLogs.reduce(
        (s, l) => s + Number(l.md_commission_earned || 0) + Number(l.ds_commission_earned || 0),
        0
      ),
    [commissionLogs]
  );

  // ONLY MD and DS accounts in card list (Never regular users or admins)
  const filteredNetworkAccounts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return accounts
      .filter((a) => a.role === 'master_distributor' || a.role === 'distributor')
      .filter((a) => (roleTab === 'all' ? true : a.role === roleTab))
      .filter((a) => {
        if (!q) return true;
        return (
          String(a.full_name || '').toLowerCase().includes(q) ||
          String(a.mobile_number || '').toLowerCase().includes(q) ||
          String(a.user_code || '').toLowerCase().includes(q) ||
          String(a.email || '').toLowerCase().includes(q)
        );
      });
  }, [accounts, roleTab, searchQuery]);

  const cards = useMemo(() => {
    return filteredNetworkAccounts.map((acc) => {
      const accId = String(acc.id);
      const displayCode = acc.user_code
        ? String(acc.user_code).replace(/payverse/gi, '09Pay')
        : '09Pay';
      const subtext = `${acc.mobile_number} • ${displayCode}`;

      if (acc.role === 'master_distributor') {
        const childDs = accounts.filter(
          (a) =>
            a.role === 'distributor' &&
            (String(a.assigned_md_id || '') === accId || String(a.parent_id || '') === accId)
        );
        const dsIds = new Set(childDs.map((d) => String(d.id)));
        const subUsersCount = accounts.filter(
          (a) =>
            a.role === 'user' &&
            (String(a.assigned_md_id || '') === accId ||
              String(a.parent_id || '') === accId ||
              dsIds.has(String(a.assigned_ds_id || a.parent_id || '')))
        ).length;
        const mdComm =
          commissionLogs
            .filter((l) => String(l.md_id || '') === accId)
            .reduce((s, l) => s + Number(l.md_commission_earned || 0), 0) ||
          Number(acc.commission_balance || 0);

        return {
          account: acc,
          roleBadge: 'SUPER DIST',
          roleTone: 'purple',
          subtext,
          primaryBtnLabel: 'Manage Dist',
          stats: [
            { label: 'DISTRIBUTORS', value: childDs.length, icon: Building2, color: '#a5b4fc' },
            { label: 'SUB-USERS', value: subUsersCount, icon: Users, color: '#22d3ee' },
            {
              label: 'COMMISSION',
              value: `₹${mdComm.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`,
              icon: TrendingUp,
              color: '#34d399'
            }
          ],
          rateSummary: (
            <>
              <span>
                Base Rate: <strong style={{ color: '#e2e8f0' }}>{acc.qr_charge_percent || 0}%</strong>{' '}
                <span style={{ color: '#fbbf24' }}>(T+1: {acc.qr_t1_charge_percent || 0}%)</span>
              </span>
              <span>
                Wallet:{' '}
                <strong style={{ color: '#34d399' }}>
                  ₹{Number(acc.wallet_balance || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                </strong>
              </span>
            </>
          )
        };
      }

      // Distributor (DS) Card
      const subUsersCount = accounts.filter(
        (a) =>
          a.role === 'user' &&
          (String(a.assigned_ds_id || '') === accId || String(a.parent_id || '') === accId)
      ).length;
      const dsComm =
        commissionLogs
          .filter((l) => String(l.ds_id || '') === accId)
          .reduce((s, l) => s + Number(l.ds_commission_earned || 0), 0) ||
        Number(acc.commission_balance || 0);
      const parentMd = accounts.find(
        (a) => String(a.id) === String(acc.assigned_md_id || acc.parent_id || '')
      );

      return {
        account: acc,
        roleBadge: 'DISTRIBUTOR',
        roleTone: 'cyan',
        subtext,
        primaryBtnLabel: 'Manage Users',
        stats: [
          { label: 'SUB-USERS', value: subUsersCount, icon: Users, color: '#22d3ee' },
          {
            label: 'DS EARNING',
            value: `₹${dsComm.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`,
            icon: TrendingUp,
            color: '#34d399'
          },
          {
            label: 'WALLET',
            value: `₹${Number(acc.wallet_balance || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`,
            icon: Wallet,
            color: '#c4b5fd'
          }
        ],
        rateSummary: (
          <>
            <span>
              Rate: <strong style={{ color: '#e2e8f0' }}>{acc.qr_charge_percent || 0}%</strong>{' '}
              <span style={{ color: '#fbbf24' }}>(T+1: {acc.qr_t1_charge_percent || 0}%)</span>
            </span>
            <span>
              MD: <strong style={{ color: '#c4b5fd' }}>{parentMd ? parentMd.full_name : 'Direct Admin'}</strong>
            </span>
          </>
        )
      };
    });
  }, [filteredNetworkAccounts, accounts, commissionLogs]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {/* Header */}
      <div className="page-header" style={{ marginBottom: 0 }}>
        <div>
          <h1 className="page-title" style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <Layers size={26} style={{ color: 'var(--accent-purple)' }} />
            MD & DS Network Cards
          </h1>
          <p className="page-subtitle">
            View all Master Distributors & Distributors, sub-user counts, and commission earnings in card view
          </p>
        </div>

        <div className="header-actions" style={{ display: 'flex', gap: '0.65rem' }}>
          <button type="button" className="btn-secondary" onClick={() => loadData(true)} disabled={loading}>
            <RefreshCw size={15} className={loading ? 'spin' : ''} />
            Refresh
          </button>
          <button type="button" className="btn-add" onClick={() => setIsCreateOpen(true)}>
            <UserPlus size={17} />
            Create Account
          </button>
        </div>
      </div>

      {/* Top 4 Summary Cards */}
      <div className="grid-cards" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '1rem' }}>
        <div className="glass-card stat-card" style={{ borderLeft: '4px solid var(--accent-purple)', padding: '1.2rem' }}>
          <div className="stat-header">
            <span className="stat-label">Master Distributors (MD)</span>
            <div className="stat-icon purple"><Layers size={18} /></div>
          </div>
          <div className="stat-value" style={{ color: '#c4b5fd', fontSize: '1.8rem' }}>{mdList.length}</div>
          <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>Super Distributor Partners</div>
        </div>

        <div className="glass-card stat-card" style={{ borderLeft: '4px solid var(--accent-cyan)', padding: '1.2rem' }}>
          <div className="stat-header">
            <span className="stat-label">Distributors (DS)</span>
            <div className="stat-icon cyan"><Building2 size={18} /></div>
          </div>
          <div className="stat-value" style={{ color: 'var(--accent-cyan)', fontSize: '1.8rem' }}>{dsList.length}</div>
          <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>Active Distributor Channels</div>
        </div>

        <div className="glass-card stat-card" style={{ borderLeft: '4px solid var(--accent-emerald)', padding: '1.2rem' }}>
          <div className="stat-header">
            <span className="stat-label">Network Retailers</span>
            <div className="stat-icon emerald"><Users size={18} /></div>
          </div>
          <div className="stat-value" style={{ color: 'var(--accent-emerald)', fontSize: '1.8rem' }}>{networkRetailerCount}</div>
          <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>Users under MD / DS hierarchy</div>
        </div>

        <div className="glass-card stat-card" style={{ borderLeft: '4px solid var(--accent-amber)', padding: '1.2rem' }}>
          <div className="stat-header">
            <span className="stat-label">MD + DS Commission Paid</span>
            <div className="stat-icon amber"><TrendingUp size={18} /></div>
          </div>
          <div className="stat-value" style={{ color: '#fbbf24', fontSize: '1.8rem', fontFamily: 'var(--font-mono)' }}>
            ₹{totalNetworkCommission.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
          </div>
          <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>Total partner commissions</div>
        </div>
      </div>

      {managingAccount ? (
        <NetworkDrilldownModal
          isOpen={true}
          fullPage={true}
          backLabel="Back to MD & DS Cards"
          onClose={() => setManagingAccount(null)}
          account={accounts.find((a) => String(a.id) === String(managingAccount.id)) || managingAccount}
          viewerRole="admin"
          allAccounts={accounts}
          commissionLogs={commissionLogs}
          paymentRequests={paymentRequests}
          onEditAccount={(acc) => setEditingAccount(acc)}
        />
      ) : (
        <>
          {/* Filter Pills + Search */}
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
            <select
              className="form-input no-icon"
              value={roleTab}
              onChange={(e) => setRoleTab(e.target.value)}
              style={{ width: 'auto', padding: '0.45rem 0.75rem', fontSize: '0.82rem', cursor: 'pointer', fontWeight: 700, height: 'auto' }}
            >
              <option value="all">All MD & DS ({mdList.length + dsList.length})</option>
              <option value="master_distributor">Master Distributors ({mdList.length})</option>
              <option value="distributor">Distributors ({dsList.length})</option>
            </select>

            <div className="input-wrapper" style={{ width: '280px', maxWidth: '100%' }}>
              <Search className="input-icon" size={16} />
              <input
                type="text"
                className="form-input"
                placeholder="Search MD or DS by name, mobile, code..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                style={{ fontSize: '0.82rem', padding: '0.48rem 0.75rem 0.48rem 2.25rem' }}
              />
            </div>
          </div>

          {/* Cards Grid (ONLY MD & DS) */}
          <HierarchyCardGrid
            loading={loading}
            emptyMessage="No Master Distributors or Distributors found."
            cards={cards}
            onEdit={(acc) => setEditingAccount(acc)}
            onManage={(acc) => setManagingAccount(acc)}
            onSwitchParent={(acc) => setSwitchingAccount(acc)}
            onToggleSuspend={(acc) => handleToggleSuspend(acc)}
          />
        </>
      )}

      {/* Modals */}
      <CreateUserModal
        isOpen={isCreateOpen}
        onClose={() => setIsCreateOpen(false)}
        onUserCreated={() => loadData(false)}
      />

      <EditUserModal
        isOpen={Boolean(editingAccount)}
        onClose={() => setEditingAccount(null)}
        user={editingAccount}
        onUserUpdated={() => loadData(false)}
      />

      <AdminSwitchParentModal
        isOpen={Boolean(switchingAccount)}
        onClose={() => setSwitchingAccount(null)}
        targetAccount={switchingAccount}
        allAccounts={accounts}
        onSwitchSuccess={() => loadData(false)}
      />
    </div>
  );
}
export default AdminNetworkCards;
