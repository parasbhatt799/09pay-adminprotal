import React, { useState, useEffect } from 'react';
import { 
  UserPlus, 
  Search, 
  Eye, 
  EyeOff, 
  Copy, 
  Check, 
  Smartphone, 
  Wallet, 
  CheckCircle2, 
  Edit2, 
  Trash2, 
  Power, 
  AlertOctagon,
  Settings,
  ArrowLeftRight,
  Users,
  ShieldAlert,
  Layers,
  Building2,
  Lock
} from 'lucide-react';
import {
  fetchUsersPaginated,
  fetchUsersSummaryStats,
  fetchAdminHierarchyAccounts,
  fetchUserProfilePic,
  updateUserStatus,
  deleteUser,
  isProtectedMainAdmin,
  isCurrentUserMainAdmin,
  supabase
} from '../lib/supabase';
import { CreateUserModal } from './CreateUserModal';

import { EditUserModal } from './EditUserModal';
import { AdminSwitchParentModal } from './AdminSwitchParentModal';
import { PaginationBar } from './PaginationBar';
import { getCache, setCache, makeCacheKey } from '../lib/queryCache';

const USERS_PAGE_SIZE = 25;

const DEFAULT_USER_SUMMARY = {
  total_count: 0,
  active_count: 0,
  suspended_count: 0,
  admin_count: 0,
  user_count: 0,
  distributor_count: 0,
  md_count: 0,
  total_wallet_balance: 0,
  direct_user_count: 0,
  partner_count: 0,
  network_user_count: 0
};

export function UserList({ currentUser = null, onUpdateUserCount, openCreateUserTrigger, setOpenCreateUserTrigger }) {
  const viewerIsMainAdmin = isCurrentUserMainAdmin(currentUser);
  const initialCache = getCache(
    makeCacheKey('admin_users', {
      page: 1,
      role: 'all',
      status: 'all',
      search: '',
      ownership: 'direct_users'
    })
  );
  const [users, setUsers] = useState(() => initialCache?.rows || []);
  const [loading, setLoading] = useState(() => !initialCache);
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [ownershipTab, setOwnershipTab] = useState('direct_users'); // 'direct_users' | 'partners' | 'network_users' | 'all'
  const [roleFilter, setRoleFilter] = useState('all'); // 'all', 'user', 'distributor', 'master_distributor'
  const [statusFilter, setStatusFilter] = useState('all'); // 'all', 'active', 'suspended'
  const [page, setPage] = useState(1);
  const [totalCount, setTotalCount] = useState(() => Number(initialCache?.totalCount || 0));
  const [hierarchyAccounts, setHierarchyAccounts] = useState(() => initialCache?.hierarchyAccounts || []);
  const [summaryStats, setSummaryStats] = useState(() => initialCache?.summaryStats || DEFAULT_USER_SUMMARY);
  
  // Modals state
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState(null);

  // Switch parent modal state
  const [isSwitchModalOpen, setIsSwitchModalOpen] = useState(false);
  const [switchingUser, setSwitchingUser] = useState(null);

  useEffect(() => {
    if (openCreateUserTrigger) {
      setIsCreateModalOpen(true);
      if (setOpenCreateUserTrigger) setOpenCreateUserTrigger(false);
    }
  }, [openCreateUserTrigger]);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(searchQuery);
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [searchQuery]);

  const [visiblePasswords, setVisiblePasswords] = useState({});
  const [copiedId, setCopiedId] = useState(null);

  const loadUsers = async (
    showLoading = false,
    targetPage = page,
    targetRole = roleFilter,
    targetStatus = statusFilter,
    targetSearch = debouncedSearch,
    targetOwnership = ownershipTab
  ) => {
    try {
      const key = makeCacheKey('admin_users', {
        page: targetPage,
        role: targetRole,
        status: targetStatus,
        search: targetSearch,
        ownership: targetOwnership
      });
      const cached = getCache(key);
      if (cached) {
        setUsers(cached.rows || []);
        setTotalCount(Number(cached.totalCount || 0));
        if (cached.hierarchyAccounts) setHierarchyAccounts(cached.hierarchyAccounts);
        if (cached.summaryStats) setSummaryStats(cached.summaryStats);
        setLoading(false);
      } else if (showLoading) {
        setLoading(true);
      }
      const [pageRes, summaryRes, allAccs] = await Promise.all([
        fetchUsersPaginated({
          role: targetRole,
          status: targetStatus,
          search: targetSearch,
          ownership: targetOwnership,
          page: targetPage,
          pageSize: USERS_PAGE_SIZE
        }),
        fetchUsersSummaryStats(),
        fetchAdminHierarchyAccounts().catch(() => [])
      ]);
      const nextRows = pageRes?.rows || [];
      const nextTotal = Number(pageRes?.totalCount || 0);
      setUsers(nextRows);
      setTotalCount(nextTotal);
      setHierarchyAccounts(allAccs || []);
      if (summaryRes) {
        setSummaryStats(summaryRes);
        if (onUpdateUserCount) {
          onUpdateUserCount(Number(summaryRes.total_count || 0));
        }
      } else if (onUpdateUserCount) {
        onUpdateUserCount(nextTotal);
      }
      setCache(key, {
        rows: nextRows,
        totalCount: nextTotal,
        summaryStats: summaryRes || null,
        hierarchyAccounts: allAccs || []
      });
    } catch (err) {
      console.error('Error fetching users:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadUsers(true, page, roleFilter, statusFilter, debouncedSearch, ownershipTab);
  }, [page, roleFilter, statusFilter, debouncedSearch, ownershipTab]);

  useEffect(() => {
    const handleUpdate = () => loadUsers(false, page, roleFilter, statusFilter, debouncedSearch, ownershipTab);
    window.addEventListener('09pay-user-updated', handleUpdate);
    window.addEventListener('storage', handleUpdate);

    let channel = null;
    if (supabase) {
      channel = supabase
        .channel('admin-users-realtime')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'profiles' }, () => {
          handleUpdate();
        })
        .subscribe();
    }

    const pollTimer = setInterval(() => {
      handleUpdate();
    }, 15000);

    return () => {
      window.removeEventListener('09pay-user-updated', handleUpdate);
      window.removeEventListener('storage', handleUpdate);
      clearInterval(pollTimer);
      if (channel && supabase) supabase.removeChannel(channel);
    };
  }, [page, roleFilter, statusFilter, debouncedSearch, ownershipTab]);

  const togglePasswordVisibility = (userId) => {
    setVisiblePasswords((prev) => ({
      ...prev,
      [userId]: !prev[userId]
    }));
  };

  const handleCopy = (text, id) => {
    if (!text) return;
    let ok = false;
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      try {
        navigator.clipboard.writeText(text);
        ok = true;
      } catch (e) {}
    }
    if (!ok) {
      try {
        const textArea = document.createElement('textarea');
        textArea.value = text;
        textArea.style.position = 'fixed';
        textArea.style.left = '-999999px';
        textArea.style.top = '-999999px';
        document.body.appendChild(textArea);
        textArea.focus();
        textArea.select();
        document.execCommand('copy');
        document.body.removeChild(textArea);
      } catch (err) {}
    }
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };


  const handleUserCreated = (newUser) => {
    setUsers((prev) => [newUser, ...prev.slice(0, USERS_PAGE_SIZE - 1)]);
    loadUsers(false, page, roleFilter, statusFilter, debouncedSearch);
  };

  const handleUserUpdated = (updatedUser) => {
    setUsers((prev) => prev.map((u) => u.id === updatedUser.id ? updatedUser : u));
    loadUsers(false, page, roleFilter, statusFilter, debouncedSearch);
  };

  const handleOpenEditModal = async (user) => {
    if (isProtectedMainAdmin(user) && !viewerIsMainAdmin) {
      alert('Only Main Admin can edit this protected account.');
      return;
    }
    let targetUser = user;
    if (user?.has_profile_pic && !user?.profile_pic) {
      const pic = await fetchUserProfilePic(user.id);
      if (pic) {
        targetUser = { ...user, profile_pic: pic };
        setUsers((prev) => prev.map((u) => (u.id === user.id ? targetUser : u)));
      }
    }
    setEditingUser(targetUser);
    setIsEditModalOpen(true);
  };

  const handleToggleSuspend = async (user) => {
    if (isProtectedMainAdmin(user)) {
      alert('Main Admin account is protected and cannot be suspended.');
      return;
    }
    const newStatus = user.status === 'suspended' ? 'active' : 'suspended';
    try {
      const res = await updateUserStatus(user.id, newStatus);
      if (res.success) {
        setUsers((prev) => prev.map((u) => u.id === user.id ? { ...u, status: newStatus } : u));
        loadUsers(false, page, roleFilter, statusFilter, debouncedSearch);
      }
    } catch (err) {
      alert(err.message || 'Failed to update user status');
    }
  };

  const handleDelete = async (user) => {
    if (isProtectedMainAdmin(user)) {
      alert('Main Admin account is protected and cannot be deleted.');
      return;
    }
    if (window.confirm(`Are you sure you want to delete user "${user.full_name}" (${user.mobile_number})?\n\nThis action cannot be undone.`)) {
      try {
        const res = await deleteUser(user.id);
        if (res.success) {
          setUsers((prev) => prev.filter((u) => u.id !== user.id));
          loadUsers(false, page, roleFilter, statusFilter, debouncedSearch);
        }
      } catch (err) {
        alert(err.message || 'Failed to delete user');
      }
    }
  };

  const filteredUsers = users;

  return (
    <div>
      {/* Page Header */}
      <div className="page-header">
        <div>
          <h1 className="page-title">User Management</h1>
          <p className="page-subtitle">
            Manage user accounts, 8-digit passwords, custom QR charge rates, profiles, and wallet balances
          </p>
        </div>

        <div className="header-actions">
          <button className="btn-add" onClick={() => setIsCreateModalOpen(true)}>
            <UserPlus size={18} />
            Create User
          </button>
        </div>
      </div>

      {/* Database-Level User Summary Cards */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
          gap: '1rem',
          marginBottom: '1.25rem'
        }}
      >
        <div className="glass-card" style={{ padding: '1rem 1.25rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
            <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: 700 }}>Total Accounts</span>
            <Users size={16} style={{ color: 'var(--accent-cyan)' }} />
          </div>
          <div style={{ fontSize: '1.4rem', fontWeight: 900, color: 'var(--text-main)' }}>
            {Number(summaryStats.total_count || 0)}
          </div>
          <div style={{ fontSize: '0.72rem', color: 'var(--text-dim)', marginTop: '0.2rem' }}>
            Users: {Number(summaryStats.user_count || 0)} | DS: {Number(summaryStats.distributor_count || 0)} | MD: {Number(summaryStats.md_count || 0)}
          </div>
        </div>

        <div className="glass-card" style={{ padding: '1rem 1.25rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
            <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: 700 }}>Active Accounts</span>
            <CheckCircle2 size={16} style={{ color: 'var(--accent-emerald)' }} />
          </div>
          <div style={{ fontSize: '1.4rem', fontWeight: 900, color: 'var(--accent-emerald)' }}>
            {Number(summaryStats.active_count || 0)}
          </div>
        </div>

        <div className="glass-card" style={{ padding: '1rem 1.25rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
            <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: 700 }}>Suspended Accounts</span>
            <AlertOctagon size={16} style={{ color: 'var(--accent-rose)' }} />
          </div>
          <div style={{ fontSize: '1.4rem', fontWeight: 900, color: 'var(--accent-rose)' }}>
            {Number(summaryStats.suspended_count || 0)}
          </div>
        </div>

        <div className="glass-card" style={{ padding: '1rem 1.25rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
            <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: 700 }}>Total Wallet Liability</span>
            <Wallet size={16} style={{ color: 'var(--accent-purple)' }} />
          </div>
          <div style={{ fontSize: '1.4rem', fontWeight: 900, color: 'var(--text-main)' }}>
            ₹{Number(summaryStats.total_wallet_balance || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
          </div>
        </div>
      </div>

      {/* Main Table Card */}
      <div className="glass-card table-card">
        {/* Ownership Category Tabs (Separates Admin Direct Users vs MD/DS vs DS-created Users) */}
        <div
          style={{
            padding: '1rem 1.25rem 0.85rem 1.25rem',
            borderBottom: '1px solid var(--border-color)',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.75rem'
          }}
        >
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
            {[
              {
                key: 'direct_users',
                label: `Direct Admin Users (${summaryStats.direct_user_count ?? 0})`,
                icon: Users,
                activeBg: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
                activeBorder: '#34d399'
              },
              {
                key: 'partners',
                label: `MD & DS (${summaryStats.partner_count ?? 0})`,
                icon: Layers,
                activeBg: 'linear-gradient(135deg, #8b5cf6 0%, #6366f1 100%)',
                activeBorder: '#a5b4fc'
              },
              {
                key: 'network_users',
                label: `DS / MD Users (${summaryStats.network_user_count ?? 0})`,
                icon: Building2,
                activeBg: 'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)',
                activeBorder: '#fbbf24'
              },
              {
                key: 'all',
                label: `All Accounts (${summaryStats.total_count ?? 0})`,
                icon: null,
                activeBg: 'linear-gradient(135deg, var(--primary) 0%, #4f46e5 100%)',
                activeBorder: '#818cf8'
              }
            ].map((tab) => {
              const IconComp = tab.icon;
              const isActive = ownershipTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => {
                    setOwnershipTab(tab.key);
                    setRoleFilter('all');
                    setPage(1);
                  }}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.45rem',
                    padding: '0.5rem 0.95rem',
                    borderRadius: '10px',
                    fontSize: '0.8rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                    border: isActive ? `1px solid ${tab.activeBorder}` : '1px solid var(--border-color)',
                    background: isActive ? tab.activeBg : 'rgba(15, 23, 42, 0.55)',
                    color: isActive ? '#ffffff' : 'var(--text-muted)',
                    transition: 'all 0.15s ease'
                  }}
                >
                  {IconComp && <IconComp size={14} />}
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {ownershipTab === 'network_users' && (
          <div
            style={{
              margin: '0.85rem 1.25rem 0 1.25rem',
              padding: '0.65rem 1rem',
              borderRadius: '10px',
              background: 'rgba(245, 158, 11, 0.12)',
              border: '1px solid rgba(245, 158, 11, 0.35)',
              color: '#fcd34d',
              fontSize: '0.78rem',
              fontWeight: 600,
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem'
            }}
          >
            <ShieldAlert size={16} style={{ flexShrink: 0, color: '#fbbf24' }} />
            <span>
              Protected DS/MD Network Retailers: Their QR rates are managed by their assigned Distributor/MD and locked by default in Edit modal to prevent accidental rate changes.
            </span>
          </div>
        )}

        {/* Table Controls / Search */}
        <div className="table-controls" style={{ flexWrap: 'wrap', gap: '0.75rem' }}>
          <div className="search-box">
            <div className="input-wrapper">
              <Search className="input-icon" size={18} />
              <input
                type="text"
                className="form-input"
                placeholder="Search by name, mobile, or User ID (e.g. 09Pay_001)..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
            {(ownershipTab === 'all' || ownershipTab === 'partners') && (
              <select
                className="form-input no-icon"
                value={roleFilter}
                onChange={(e) => { setRoleFilter(e.target.value); setPage(1); }}
                style={{ width: 'auto', padding: '0.45rem 0.75rem', fontSize: '0.82rem', cursor: 'pointer' }}
              >
                <option value="all">{ownershipTab === 'partners' ? 'All MD & DS' : 'All Roles'}</option>
                {ownershipTab === 'all' && <option value="user">Users</option>}
                <option value="distributor">Distributors (DS)</option>
                <option value="master_distributor">Master Distributors (MD)</option>
                {ownershipTab === 'all' && <option value="admin">Admins</option>}
              </select>
            )}

            <select
              className="form-input no-icon"
              value={statusFilter}
              onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
              style={{ width: 'auto', padding: '0.45rem 0.75rem', fontSize: '0.82rem', cursor: 'pointer' }}
            >
              <option value="all">All Status</option>
              <option value="active">Active</option>
              <option value="suspended">Suspended</option>
            </select>

            <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
              Matching: <strong style={{ color: 'var(--text-main)' }}>{totalCount}</strong>
            </div>
          </div>
        </div>

        {/* User Table */}
        <div className="table-responsive">
          {loading ? (
            <div style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-muted)' }}>
              Loading users...
            </div>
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
                  <th>Login Password (8-Digit)</th>
                  <th>User QR Charge %</th>
                  <th>T+1 QR Charge %</th>
                  <th>Wallet Balance (₹)</th>
                  <th>Role</th>
                  <th>Status</th>
                  <th style={{ textAlign: 'center' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredUsers.map((user, idx) => {
                  const isPasswordShown = visiblePasswords[user.id];
                  const isCopied = copiedId === user.id;
                  const isSuspended = user.status === 'suspended';
                  const isMainAdminRow = isProtectedMainAdmin(user);
                  const canViewPassword = !isMainAdminRow || viewerIsMainAdmin;
                  const canEditRow = !isMainAdminRow || viewerIsMainAdmin;
                  const displayCode = user.user_code
                    ? String(user.user_code).replace(/payverse/gi, '09Pay')
                    : `09Pay_${String((page - 1) * USERS_PAGE_SIZE + idx + 1).padStart(3, '0')}`;

                  return (
                    <tr key={user.id} style={{ opacity: isSuspended ? 0.75 : 1 }}>
                      <td>
                        <div className="user-cell">
                          <div 
                            className="user-avatar" 
                            style={{ 
                              overflow: 'hidden', 
                              position: 'relative',
                              border: isSuspended ? '1px solid var(--accent-rose)' : '1px solid rgba(255, 255, 255, 0.15)'
                            }}
                          >
                            {user.profile_pic ? (
                              <img 
                                src={user.profile_pic} 
                                alt={user.full_name} 
                                style={{ width: '100%', height: '100%', borderRadius: '50%', objectFit: 'cover' }} 
                              />
                            ) : (
                              user.full_name?.charAt(0)?.toUpperCase() || 'U'
                            )}
                          </div>
                          <div>
                            <div style={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                              {user.full_name}
                            </div>
                            <span 
                              style={{ 
                                fontSize: '0.725rem', 
                                color: 'var(--accent-cyan)', 
                                fontWeight: 800,
                                fontFamily: 'var(--font-mono)',
                                background: 'rgba(6, 182, 212, 0.1)',
                                padding: '1px 6px',
                                borderRadius: '4px',
                                border: '1px solid rgba(6, 182, 212, 0.25)',
                                display: 'inline-block',
                                marginTop: '2px'
                              }}
                            >
                              {displayCode}
                            </span>
                          </div>
                        </div>
                      </td>

                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontFamily: 'var(--font-mono)' }}>
                          <Smartphone size={14} style={{ color: 'var(--accent-cyan)' }} />
                          {user.mobile_number}
                        </div>
                      </td>

                      <td>
                        <div className="password-box">
                          <span>
                            {canViewPassword && isPasswordShown ? user.password : '••••••••'}
                          </span>
                          {canViewPassword ? (
                            <>
                              <button
                                className="btn-icon-sm"
                                onClick={() => togglePasswordVisibility(user.id)}
                                title={isPasswordShown ? 'Hide Password' : 'Show Password'}
                              >
                                {isPasswordShown ? <EyeOff size={14} /> : <Eye size={14} />}
                              </button>
                              <button
                                className="btn-icon-sm"
                                onClick={() => handleCopy(user.password, user.id)}
                                title="Copy Password"
                              >
                                {isCopied ? <Check size={14} style={{ color: 'var(--accent-emerald)' }} /> : <Copy size={14} />}
                              </button>
                            </>
                          ) : (
                            <span
                              title="Main Admin password is protected"
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                                fontSize: '0.7rem',
                                fontWeight: 700,
                                color: '#fbbf24',
                                background: 'rgba(245, 158, 11, 0.14)',
                                border: '1px solid rgba(245, 158, 11, 0.3)',
                                padding: '2px 7px',
                                borderRadius: '6px'
                              }}
                            >
                              <Lock size={11} />
                              Protected
                            </span>
                          )}
                        </div>
                      </td>

                      {/* User QR Charge % (Read-only in list; edit via Edit Modal) */}
                      <td>
                        <span
                          style={{
                            background: 'rgba(139, 92, 246, 0.15)',
                            color: 'var(--accent-purple)',
                            padding: '4px 8px',
                            borderRadius: '6px',
                            fontWeight: 700,
                            fontSize: '0.85rem',
                            display: 'inline-block'
                          }}
                        >
                          {user.qr_charge_percent || 0}%
                        </span>
                      </td>

                      {/* User T+1 QR Charge % (Read-only in list; edit via Edit Modal) */}
                      <td>
                        <span
                          style={{
                            background: 'rgba(245, 158, 11, 0.16)',
                            color: '#fbbf24',
                            padding: '4px 8px',
                            borderRadius: '6px',
                            fontWeight: 700,
                            fontSize: '0.85rem',
                            display: 'inline-block'
                          }}
                        >
                          {user.qr_t1_charge_percent || 0}%
                        </span>
                      </td>

                      {/* User Wallet Balance */}
                      <td>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontWeight: 800, color: 'var(--accent-emerald)' }}>
                          <Wallet size={15} />
                          ₹{Number(user.wallet_balance || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </div>
                        {Number(user.t1_wallet_balance || 0) > 0 && (
                          <div style={{ fontSize: '0.7rem', color: '#fbbf24', fontFamily: 'var(--font-mono)', fontWeight: 700, marginTop: '2px' }}>
                            T+1 Hold: ₹{Number(user.t1_wallet_balance || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                          </div>
                        )}
                      </td>

                      <td>
                        <span className={`role-tag ${user.role === 'admin' ? 'admin' : 'user'}`}>
                          {user.role}
                        </span>
                        {(() => {
                          const parentId =
                            user.role === 'distributor'
                              ? user.assigned_md_id || user.parent_id
                              : user.role === 'user'
                              ? user.assigned_ds_id || user.assigned_md_id || user.parent_id
                              : null;
                          const parentAcc = parentId
                            ? hierarchyAccounts.find((a) => String(a.id) === String(parentId))
                            : null;
                          if (user.role === 'admin') return null;
                          return (
                            <div
                              style={{
                                fontSize: '0.67rem',
                                marginTop: '4px',
                                fontWeight: 700,
                                color: parentId ? '#fbbf24' : '#34d399'
                              }}
                            >
                              {parentId
                                ? `Under: ${parentAcc ? parentAcc.full_name : 'DS/MD'}`
                                : 'Direct Admin'}
                            </div>
                          );
                        })()}
                      </td>

                      <td>
                        <div 
                          style={{ 
                            display: 'inline-flex', 
                            alignItems: 'center', 
                            gap: '5px', 
                            fontSize: '0.8rem', 
                            color: isSuspended ? 'var(--accent-rose)' : 'var(--accent-emerald)', 
                            fontWeight: 700,
                            background: isSuspended ? 'rgba(244, 63, 94, 0.12)' : 'rgba(16, 185, 129, 0.12)',
                            padding: '4px 10px',
                            borderRadius: '20px',
                            border: isSuspended ? '1px solid rgba(244, 63, 94, 0.3)' : '1px solid rgba(16, 185, 129, 0.3)'
                          }}
                        >
                          {isSuspended ? <AlertOctagon size={13} /> : <CheckCircle2 size={13} />}
                          {isSuspended ? 'Suspended' : 'Active'}
                        </div>
                      </td>

                      {/* Actions Column */}
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem' }}>
                          {/* Switch Parent (Distributor / MD) Button */}
                          {(user.role === 'user' || user.role === 'distributor') && (

                            <button
                              className="btn-icon-sm"
                              onClick={() => {
                                setSwitchingUser(user);
                                setIsSwitchModalOpen(true);
                              }}
                              title={user.role === 'user' ? 'Switch Assigned Distributor (DS)' : 'Switch Assigned Master Distributor (MD)'}
                              style={{
                                background: 'rgba(139, 92, 246, 0.15)',
                                border: '1px solid rgba(139, 92, 246, 0.35)',
                                color: 'var(--accent-purple)',
                                padding: '5px 8px',
                                borderRadius: '8px'
                              }}
                            >
                              <ArrowLeftRight size={14} />
                            </button>
                          )}

                          {/* Edit User Button */}
                          {canEditRow && (
                            <button
                              className="btn-icon-sm"
                              onClick={() => handleOpenEditModal(user)}
                              title={isMainAdminRow ? 'Edit Main Admin Profile' : 'Edit User Details'}
                              style={{
                                background: 'rgba(6, 182, 212, 0.15)',
                                border: '1px solid rgba(6, 182, 212, 0.35)',
                                color: 'var(--accent-cyan)',
                                padding: '5px 8px',
                                borderRadius: '8px'
                              }}
                            >
                              <Edit2 size={14} />
                            </button>
                          )}

                          {isMainAdminRow ? (
                            <span
                              title="Main Admin cannot be suspended or deleted"
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '5px',
                                background: 'rgba(245, 158, 11, 0.14)',
                                border: '1px solid rgba(245, 158, 11, 0.35)',
                                color: '#fbbf24',
                                padding: '5px 10px',
                                borderRadius: '8px',
                                fontSize: '0.73rem',
                                fontWeight: 800,
                                whiteSpace: 'nowrap'
                              }}
                            >
                              <Lock size={12} />
                              Main Admin
                            </span>
                          ) : (
                            <>
                              {/* Suspend / Activate Toggle Button */}
                              <button
                                onClick={() => handleToggleSuspend(user)}
                                title={isSuspended ? 'Activate User Account' : 'Suspend User Account'}
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '4px',
                                  background: isSuspended ? 'rgba(16, 185, 129, 0.15)' : 'rgba(245, 158, 11, 0.15)',
                                  border: isSuspended ? '1px solid rgba(16, 185, 129, 0.35)' : '1px solid rgba(245, 158, 11, 0.35)',
                                  color: isSuspended ? 'var(--accent-emerald)' : 'var(--accent-amber)',
                                  padding: '5px 8px',
                                  borderRadius: '8px',
                                  cursor: 'pointer',
                                  fontSize: '0.75rem',
                                  fontWeight: 700,
                                  transition: 'all 0.2s ease'
                                }}
                              >
                                <Power size={13} />
                                {isSuspended ? 'Activate' : 'Suspend'}
                              </button>

                              {/* Delete User Button */}
                              <button
                                className="btn-icon-sm"
                                onClick={() => handleDelete(user)}
                                title="Delete User Account"
                                style={{
                                  background: 'rgba(244, 63, 94, 0.15)',
                                  border: '1px solid rgba(244, 63, 94, 0.35)',
                                  color: 'var(--accent-rose)',
                                  padding: '5px 8px',
                                  borderRadius: '8px'
                                }}
                              >
                                <Trash2 size={14} />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
        <PaginationBar
          page={page}
          pageSize={USERS_PAGE_SIZE}
          totalCount={totalCount}
          onPageChange={setPage}
          loading={loading}
        />
      </div>

      {/* Create User Modal Form */}
      <CreateUserModal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        onUserCreated={handleUserCreated}
      />

      {/* Edit User Modal Form */}
      <EditUserModal
        isOpen={isEditModalOpen}
        onClose={() => {
          setIsEditModalOpen(false);
          setEditingUser(null);
        }}
        user={editingUser}
        editor={currentUser}
        onUserUpdated={handleUserUpdated}
      />

      {/* Admin Switch Parent (DS / MD) Modal */}
      <AdminSwitchParentModal
        isOpen={isSwitchModalOpen}
        onClose={() => {
          setIsSwitchModalOpen(false);
          setSwitchingUser(null);
        }}
        targetAccount={switchingUser}
        allAccounts={users}
        onSwitchSuccess={() => loadUsers(false)}
      />
    </div>
  );
}

