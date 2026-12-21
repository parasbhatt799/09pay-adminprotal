import React, { useState, useEffect } from 'react';
import {
  ShieldCheck,
  RefreshCw,
  Search,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Wallet,
  Landmark
} from 'lucide-react';
import {
  fetchVerificationsPaginated,
  fetchVerificationSummaryStats,
  supabase
} from '../lib/supabase';
import { PaginationBar } from './PaginationBar';
import { DateRangeSelect, CustomDateRangeBar } from './DateRangeFilterDropdown';
import { getCache, setCache, makeCacheKey } from '../lib/queryCache';

const DEFAULT_VERIFY_SUMMARY = {
  total_count: 0,
  success_count: 0,
  failed_count: 0,
  user_fee_total: 0,
  api_fee_total: 0
};

export function AdminVerificationRequests() {
  const initialCache = getCache(
    makeCacheKey('admin_verifications', {
      page: 1,
      status: 'all',
      search: '',
      dateFilter: 'ALL_TIME',
      customStart: '',
      customEnd: ''
    })
  );
  const [verifications, setVerifications] = useState(() => initialCache?.rows || []);
  const [loading, setLoading] = useState(() => !initialCache);
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [dateFilter, setDateFilter] = useState('ALL_TIME');
  const [customStartDate, setCustomStartDate] = useState('');
  const [customEndDate, setCustomEndDate] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 25;
  const [totalCount, setTotalCount] = useState(() => Number(initialCache?.totalCount || 0));
  const [summaryStats, setSummaryStats] = useState(() => initialCache?.summaryStats || DEFAULT_VERIFY_SUMMARY);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(searchQuery);
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [searchQuery]);

  const loadData = async (showLoading = false) => {
    try {
      const key = makeCacheKey('admin_verifications', {
        page,
        status: statusFilter,
        search: debouncedSearch,
        dateFilter,
        customStart: customStartDate,
        customEnd: customEndDate
      });
      const cached = getCache(key);
      if (cached) {
        setVerifications(cached.rows || []);
        setTotalCount(Number(cached.totalCount || 0));
        if (cached.summaryStats) setSummaryStats(cached.summaryStats);
        setLoading(false);
      } else if (showLoading) {
        setLoading(true);
      }
      setErrorMsg('');
      const [pageRes, statsRes] = await Promise.all([
        fetchVerificationsPaginated({
          userId: null,
          status: statusFilter,
          search: debouncedSearch,
          dateFilter,
          customStart: customStartDate,
          customEnd: customEndDate,
          page,
          pageSize
        }),
        fetchVerificationSummaryStats({
          userId: null,
          dateFilter,
          customStart: customStartDate,
          customEnd: customEndDate
        })
      ]);
      const nextRows = pageRes?.rows || [];
      const nextTotal = Number(pageRes?.totalCount || 0);
      setVerifications(nextRows);
      setTotalCount(nextTotal);
      if (statsRes) setSummaryStats(statsRes);
      setCache(key, {
        rows: nextRows,
        totalCount: nextTotal,
        summaryStats: statsRes || null
      });
    } catch (err) {
      setErrorMsg('Failed to load bank verification history.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData(verifications.length === 0);
  }, [page, statusFilter, debouncedSearch, dateFilter, customStartDate, customEndDate]);

  useEffect(() => {
    const handleUpdate = () => loadData(false);
    window.addEventListener('09pay-verifications-updated', handleUpdate);

    let channel = null;
    if (supabase) {
      channel = supabase
        .channel('admin-verifications-realtime')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'payout_verifications' }, handleUpdate)
        .subscribe();
    }

    return () => {
      window.removeEventListener('09pay-verifications-updated', handleUpdate);
      if (channel && supabase) supabase.removeChannel(channel);
    };
  }, [page, statusFilter, debouncedSearch, dateFilter, customStartDate, customEndDate]);

  const filtered = verifications;
  const verifiedCount = Number(summaryStats.success_count || 0);
  const failedCount = Number(summaryStats.failed_count || 0);
  const totalChecks = Number(summaryStats.total_count || 0);
  const totalUserFees = Number(summaryStats.user_fee_total || 0);
  const totalApiFees = Number(summaryStats.api_fee_total || 0);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      <div className="page-header" style={{ marginBottom: 0 }}>
        <div>
          <h1 className="page-title" style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <ShieldCheck size={26} style={{ color: '#a855f7' }} />
            Bank Verification History (Penny Drop)
          </h1>
          <p className="page-subtitle">
            Monitor all users&apos; ₹1 Penny Drop bank account verifications, bank holder names &amp; collected fees
          </p>
        </div>

        <button className="btn-secondary" onClick={() => loadData(true)} disabled={loading} style={{ width: 'auto' }}>
          <RefreshCw size={16} className={loading ? 'spin' : ''} />
          Refresh
        </button>
      </div>

      {errorMsg && (
        <div className="alert-toast error">
          <AlertCircle size={18} />
          <span>{errorMsg}</span>
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1.25rem' }}>
        <div className="glass-card stat-card" style={{ borderLeft: '4px solid var(--accent-emerald)' }}>
          <div className="stat-header">
            <span className="stat-label">Verified Accounts</span>
            <div className="stat-icon emerald"><CheckCircle2 size={20} /></div>
          </div>
          <div className="stat-value" style={{ color: 'var(--accent-emerald)' }}>
            {verifiedCount}
          </div>
          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
            Successful Penny Drop checks
          </div>
        </div>

        <div className="glass-card stat-card" style={{ borderLeft: '4px solid #38bdf8' }}>
          <div className="stat-header">
            <span className="stat-label">Verification Fees Collected</span>
            <div className="stat-icon cyan"><Wallet size={20} /></div>
          </div>
          <div className="stat-value" style={{ color: '#38bdf8' }}>
            ₹{totalUserFees.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
          </div>
          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
            API Cost: ₹{totalApiFees.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
          </div>
        </div>

        <div className="glass-card stat-card" style={{ borderLeft: '4px solid var(--accent-rose)' }}>
          <div className="stat-header">
            <span className="stat-label">Failed Verifications</span>
            <div className="stat-icon rose"><XCircle size={20} /></div>
          </div>
          <div className="stat-value" style={{ color: 'var(--accent-rose)' }}>
            {failedCount}
          </div>
          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
            ₹0.00 fee charged to users
          </div>
        </div>

        <div className="glass-card stat-card" style={{ borderLeft: '4px solid #a855f7' }}>
          <div className="stat-header">
            <span className="stat-label">Total Verification Checks</span>
            <div className="stat-icon purple"><Landmark size={20} /></div>
          </div>
          <div className="stat-value" style={{ color: '#c084fc' }}>
            {totalChecks}
          </div>
          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
            All user verification attempts
          </div>
        </div>
      </div>

      <div className="glass-card" style={{ padding: '1.1rem 1.25rem', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1rem', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.65rem', alignItems: 'center' }}>
            <select
              className="form-input no-icon"
              value={statusFilter}
              onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
              style={{ width: 'auto', padding: '0.45rem 0.75rem', fontSize: '0.82rem', cursor: 'pointer', fontWeight: 700, height: 'auto' }}
            >
              <option value="all">All Status</option>
              <option value="success">Verified</option>
              <option value="failed">Failed</option>
            </select>

            <DateRangeSelect
              value={dateFilter}
              onChange={(val) => { setDateFilter(val); setPage(1); }}
            />
          </div>

          <div className="search-box" style={{ maxWidth: '360px', margin: 0 }}>
            <div className="input-wrapper">
              <Search className="input-icon" size={17} />
              <input
                type="text"
                className="form-input"
                placeholder="Search user, A/C, IFSC, bank, holder name, UTR..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>
          </div>
        </div>

        {dateFilter === 'CUSTOM' && (
          <CustomDateRangeBar
            startDate={customStartDate}
            endDate={customEndDate}
            onStartChange={(val) => { setCustomStartDate(val); setPage(1); }}
            onEndChange={(val) => { setCustomEndDate(val); setPage(1); }}
            onClear={() => { setCustomStartDate(''); setCustomEndDate(''); setPage(1); }}
            style={{ padding: '0.65rem 0.9rem', borderRadius: '10px', border: '1px solid var(--border-color)' }}
          />
        )}
      </div>

      <div className="glass-card table-card">
        <div className="table-responsive">
          {loading ? (
            <div style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-muted)' }}>
              Loading bank verification history...
            </div>
          ) : filtered.length === 0 ? (
            <div style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-muted)' }}>
              No bank verification records found.
            </div>
          ) : (
            <table className="custom-table">
              <thead>
                <tr>
                  <th>User &amp; Date</th>
                  <th>Account &amp; IFSC</th>
                  <th>Name at Bank</th>
                  <th>Ref ID / UTR</th>
                  <th>Fee Charged</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((v) => (
                  <tr key={v.client_reference_id || v.id}>
                    <td>
                      <div style={{ fontWeight: 700 }}>{v.user_name || 'User'}</div>
                      {v.user_mobile && (
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{v.user_mobile}</div>
                      )}
                      <div style={{ fontSize: '0.7rem', color: 'var(--text-dim)' }}>
                        {v.created_at ? new Date(v.created_at).toLocaleString('en-IN') : ''}
                      </div>
                    </td>

                    <td>
                      <div style={{ fontFamily: 'var(--font-mono)', fontWeight: 700, color: 'var(--accent-cyan)' }}>
                        {v.account_number}
                      </div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                        {v.ifsc_code}{v.bank_name ? ` • ${v.bank_name}` : ''}
                      </div>
                    </td>

                    <td>
                      <div style={{ fontWeight: 700, color: '#fff' }}>
                        {v.name_at_bank || '—'}
                      </div>
                      <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                        {v.account_status || (v.status === 'success' ? 'ACTIVE' : 'FAILED')}
                      </div>
                    </td>

                    <td>
                      <div style={{ fontSize: '0.74rem', fontFamily: 'var(--font-mono)', color: 'var(--text-muted)' }}>
                        {v.client_reference_id || v.reference_id || '—'}
                      </div>
                      <div style={{ fontSize: '0.78rem', fontFamily: 'var(--font-mono)', color: v.utr ? 'var(--accent-emerald)' : 'var(--text-dim)' }}>
                        UTR: {v.utr || '—'}
                      </div>
                    </td>

                    <td>
                      <strong style={{ fontFamily: 'var(--font-mono)', color: Number(v.user_charge_deducted || 0) > 0 ? 'var(--accent-amber)' : 'var(--text-muted)' }}>
                        ₹{Number(v.user_charge_deducted || 0).toFixed(2)}
                      </strong>
                      {Number(v.api_charge_deducted || 0) > 0 && (
                        <div style={{ fontSize: '0.68rem', color: 'var(--text-dim)' }}>
                          API: ₹{Number(v.api_charge_deducted).toFixed(2)}
                        </div>
                      )}
                    </td>

                    <td>
                      {v.status === 'success' ? (
                        <span className="status-badge approved"><CheckCircle2 size={13} /> VERIFIED</span>
                      ) : (
                        <span className="status-badge rejected"><XCircle size={13} /> FAILED</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        <PaginationBar page={page} pageSize={pageSize} totalCount={totalCount} loading={loading} onPageChange={setPage} />
      </div>
    </div>
  );
}
