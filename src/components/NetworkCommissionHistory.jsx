import React, { useMemo, useState } from 'react';
import {
  Clock,
  Zap,
  Search,
  CheckCircle2,
  XCircle,
  AlertOctagon,
  Filter,
  Calendar
} from 'lucide-react';

function matchDateFilter(dateVal, dateFilter, customStart, customEnd) {
  if (!dateFilter || dateFilter === 'ALL_TIME') return true;
  if (!dateVal) return false;
  const dt = new Date(dateVal);
  if (isNaN(dt.getTime())) return false;

  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);

  if (dateFilter === 'TODAY') {
    return dt >= startOfToday && dt <= endOfToday;
  }
  if (dateFilter === 'YESTERDAY') {
    const startYest = new Date(startOfToday);
    startYest.setDate(startYest.getDate() - 1);
    const endYest = new Date(endOfToday);
    endYest.setDate(endYest.getDate() - 1);
    return dt >= startYest && dt <= endYest;
  }
  if (dateFilter === 'LAST_7_DAYS') {
    const start = new Date(startOfToday);
    start.setDate(start.getDate() - 6);
    return dt >= start && dt <= endOfToday;
  }
  if (dateFilter === 'LAST_30_DAYS') {
    const start = new Date(startOfToday);
    start.setDate(start.getDate() - 29);
    return dt >= start && dt <= endOfToday;
  }
  if (dateFilter === 'THIS_MONTH') {
    return dt.getMonth() === now.getMonth() && dt.getFullYear() === now.getFullYear();
  }
  if (dateFilter === 'LAST_MONTH') {
    const lm = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    return dt.getMonth() === lm.getMonth() && dt.getFullYear() === lm.getFullYear();
  }
  if (dateFilter === 'CUSTOM') {
    if (customStart) {
      const s = new Date(customStart + 'T00:00:00');
      if (dt < s) return false;
    }
    if (customEnd) {
      const e = new Date(customEnd + 'T23:59:59.999');
      if (dt > e) return false;
    }
    return true;
  }
  return true;
}

export function NetworkCommissionHistory({
  role = 'distributor',
  profile,
  commissionLogs = [],
  networkRequests = [],
  networkUsers = [],
  distributors = [],
  loading = false
}) {
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'approved' | 'rejected' | 'pending'
  const [qrTypeFilter, setQrTypeFilter] = useState('all'); // 'all' | 'instant' | 't1'
  const [dateFilter, setDateFilter] = useState('ALL_TIME'); // 'ALL_TIME' | 'TODAY' | 'YESTERDAY' | 'LAST_7_DAYS' | 'LAST_30_DAYS' | 'THIS_MONTH' | 'LAST_MONTH' | 'CUSTOM'
  const [customStartDate, setCustomStartDate] = useState('');
  const [customEndDate, setCustomEndDate] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  const isMD = role === 'master_distributor';

  const combinedRows = useMemo(() => {
    const reqMap = new Map();
    (networkRequests || []).forEach((r) => {
      if (r?.id) reqMap.set(String(r.id), r);
    });

    const userMap = new Map();
    (networkUsers || []).forEach((u) => {
      if (u?.id) userMap.set(String(u.id), u);
    });

    const dsMap = new Map();
    (distributors || []).forEach((d) => {
      if (d?.id) dsMap.set(String(d.id), d);
    });

    const seenReqIds = new Set();

    const approvedRows = (commissionLogs || []).map((log) => {
      const reqId = log.payment_request_id ? String(log.payment_request_id) : '';
      if (reqId) seenReqIds.add(reqId);
      const matchedReq = reqId ? reqMap.get(reqId) : null;
      const qrType = String(matchedReq?.qr_type || log.qr_type || 'instant').toLowerCase() === 't1' ? 't1' : 'instant';
      const commEarned = isMD ? Number(log.md_commission_earned || 0) : Number(log.ds_commission_earned || 0);

      return {
        rowKey: `log_${log.id}`,
        created_at: log.created_at,
        user_name: log.user_name,
        user_mobile: log.user_mobile,
        utr_number: matchedReq?.utr_number || log.utr_number || '',
        qr_type: qrType,
        settlement_status: matchedReq?.settlement_status || log.settlement_status || 'settled',
        amount: Number(log.amount || 0),
        user_charge_percent: Number(log.user_charge_percent || 0),
        ds_charge_percent: Number(log.ds_charge_percent || 0),
        md_charge_percent: Number(log.md_charge_percent || 0),
        commission_earned: commEarned,
        status: 'approved',
        remark: ''
      };
    });

    const extraRequestRows = (networkRequests || [])
      .filter((req) => {
        if (!req?.id) return false;
        const st = String(req.status || '').toLowerCase();
        if (st === 'approved' && seenReqIds.has(String(req.id))) return false;
        return st === 'rejected' || st === 'pending';
      })
      .map((req) => {
        const st = String(req.status || '').toLowerCase();
        const isT1 = String(req.qr_type || 'instant').toLowerCase() === 't1';
        const matchedUser = userMap.get(String(req.user_id || ''));
        const userPct = Number(
          req.charge_percent ??
          (isT1 ? matchedUser?.qr_t1_charge_percent : matchedUser?.qr_charge_percent) ??
          0
        );

        let dsPct = 0;
        let mdPct = 0;
        if (isMD) {
          mdPct = Number((isT1 ? profile?.qr_t1_charge_percent : profile?.qr_charge_percent) || 0);
          const dsObj = dsMap.get(String(matchedUser?.assigned_ds_id || matchedUser?.parent_id || ''));
          dsPct = dsObj
            ? Number((isT1 ? dsObj.qr_t1_charge_percent : dsObj.qr_charge_percent) || 0)
            : userPct;
        } else {
          dsPct = Number((isT1 ? profile?.qr_t1_charge_percent : profile?.qr_charge_percent) || 0);
        }

        return {
          rowKey: `req_${req.id}`,
          created_at: req.created_at,
          user_name: req.user_name || matchedUser?.full_name || 'Retailer User',
          user_mobile: req.user_mobile || matchedUser?.mobile_number || '',
          utr_number: req.utr_number || '',
          qr_type: isT1 ? 't1' : 'instant',
          settlement_status: req.settlement_status || 'settled',
          amount: Number(req.amount || 0),
          user_charge_percent: userPct,
          ds_charge_percent: dsPct,
          md_charge_percent: mdPct,
          commission_earned: 0,
          status: st,
          remark: req.remark || ''
        };
      });

    return [...approvedRows, ...extraRequestRows].sort(
      (a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0)
    );
  }, [commissionLogs, networkRequests, networkUsers, distributors, isMD, profile]);

  const dateFilteredRows = useMemo(
    () => combinedRows.filter((r) => matchDateFilter(r.created_at, dateFilter, customStartDate, customEndDate)),
    [combinedRows, dateFilter, customStartDate, customEndDate]
  );

  const counts = useMemo(() => {
    let approved = 0;
    let rejected = 0;
    let pending = 0;
    let t1 = 0;
    dateFilteredRows.forEach((r) => {
      if (r.status === 'approved') approved += 1;
      else if (r.status === 'rejected') rejected += 1;
      else if (r.status === 'pending') pending += 1;
      if (r.qr_type === 't1') t1 += 1;
    });
    return { all: dateFilteredRows.length, approved, rejected, pending, t1 };
  }, [dateFilteredRows]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return dateFilteredRows.filter((row) => {
      if (statusFilter !== 'all' && row.status !== statusFilter) return false;
      if (qrTypeFilter !== 'all' && row.qr_type !== qrTypeFilter) return false;
      if (q) {
        const hit =
          String(row.user_name || '').toLowerCase().includes(q) ||
          String(row.user_mobile || '').toLowerCase().includes(q) ||
          String(row.utr_number || '').toLowerCase().includes(q) ||
          String(row.remark || '').toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [dateFilteredRows, statusFilter, qrTypeFilter, searchQuery]);

  return (
    <div className="glass-card table-card">
      {/* Filter & Search Bar */}
      <div
        style={{
          padding: '1rem 1.25rem',
          borderBottom: '1px solid var(--border-color)',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.85rem'
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.6rem' }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
            <Filter size={14} style={{ color: 'var(--accent-purple)' }} />
            <select
              className="form-input no-icon"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              style={{
                width: 'auto',
                padding: '0.38rem 0.8rem',
                fontSize: '0.785rem',
                fontWeight: 700,
                height: 'auto'
              }}
            >
              <option value="all">All Status ({counts.all})</option>
              <option value="approved">Approved ({counts.approved})</option>
              <option value="rejected">Rejected ({counts.rejected})</option>
              {counts.pending > 0 && <option value="pending">Pending ({counts.pending})</option>}
            </select>
          </div>

          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.35rem',
              paddingLeft: '0.6rem',
              borderLeft: '1px solid var(--border-color)'
            }}
          >
            <select
              className="form-input no-icon"
              value={qrTypeFilter}
              onChange={(e) => setQrTypeFilter(e.target.value)}
              style={{
                width: 'auto',
                padding: '0.38rem 0.8rem',
                fontSize: '0.785rem',
                fontWeight: 700,
                height: 'auto'
              }}
            >
              <option value="all">All QR Types</option>
              <option value="instant">Instant QR</option>
              <option value="t1">T+1 QR ({counts.t1})</option>
            </select>
          </div>

          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.35rem',
              paddingLeft: '0.6rem',
              borderLeft: '1px solid var(--border-color)'
            }}
          >
            <Calendar size={14} style={{ color: 'var(--accent-cyan)' }} />
            <select
              className="form-input no-icon"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              style={{
                width: 'auto',
                padding: '0.38rem 0.8rem',
                fontSize: '0.785rem',
                fontWeight: 700,
                height: 'auto'
              }}
            >
              <option value="ALL_TIME">All Time</option>
              <option value="TODAY">Today</option>
              <option value="YESTERDAY">Yesterday</option>
              <option value="LAST_7_DAYS">Last 7 Days</option>
              <option value="LAST_30_DAYS">Last 30 Days</option>
              <option value="THIS_MONTH">This Month</option>
              <option value="LAST_MONTH">Last Month</option>
              <option value="CUSTOM">Custom Date Range</option>
            </select>
          </div>
        </div>

        <div className="input-wrapper" style={{ width: '250px', maxWidth: '100%' }}>
          <Search className="input-icon" size={16} />
          <input
            type="text"
            className="form-input"
            placeholder="Search user, mobile, UTR..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            style={{ fontSize: '0.8rem', padding: '0.45rem 0.75rem 0.45rem 2.2rem' }}
          />
        </div>
      </div>

      {/* Custom Date Range Pickers */}
      {dateFilter === 'CUSTOM' && (
        <div
          style={{
            padding: '0.7rem 1.25rem',
            borderBottom: '1px solid var(--border-color)',
            background: 'rgba(15, 23, 42, 0.55)',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: '0.85rem'
          }}
        >
          <span style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--accent-cyan)', display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
            <Calendar size={14} />
            Custom Date Range:
          </span>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.78rem' }}>
            <span style={{ color: 'var(--text-muted)' }}>From:</span>
            <input
              type="date"
              className="form-input no-icon"
              value={customStartDate}
              onChange={(e) => setCustomStartDate(e.target.value)}
              style={{ padding: '0.3rem 0.6rem', fontSize: '0.78rem', width: 'auto', height: 'auto' }}
            />
          </div>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.78rem' }}>
            <span style={{ color: 'var(--text-muted)' }}>To:</span>
            <input
              type="date"
              className="form-input no-icon"
              value={customEndDate}
              onChange={(e) => setCustomEndDate(e.target.value)}
              style={{ padding: '0.3rem 0.6rem', fontSize: '0.78rem', width: 'auto', height: 'auto' }}
            />
          </div>
          {(customStartDate || customEndDate) && (
            <button
              type="button"
              onClick={() => {
                setCustomStartDate('');
                setCustomEndDate('');
              }}
              style={{
                padding: '0.28rem 0.65rem',
                borderRadius: '6px',
                border: '1px solid var(--border-color)',
                background: 'rgba(255,255,255,0.04)',
                color: 'var(--text-muted)',
                fontSize: '0.74rem',
                fontWeight: 700,
                cursor: 'pointer'
              }}
            >
              Clear
            </button>
          )}
        </div>
      )}

      {/* Table */}
      <div className="table-responsive">
        {loading ? (
          <div style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-muted)' }}>
            Loading commission history...
          </div>
        ) : filteredRows.length === 0 ? (
          <div style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-muted)' }}>
            {combinedRows.length === 0
              ? 'No commission logs or QR transactions recorded yet.'
              : 'No matching entries for the selected filter.'}
          </div>
        ) : (
          <table className="custom-table">
            <thead>
              <tr>
                <th>Date & Time</th>
                <th>{isMD ? 'Customer User' : 'Retailer User'}</th>
                <th>QR Type</th>
                <th>Transaction Amount</th>
                <th>User Charge %</th>
                <th>{isMD ? 'Distributor Rate' : 'Your DS Rate'}</th>
                {isMD && <th>MD Rate</th>}
                <th>{isMD ? 'Your MD Commission (₹)' : 'Your DS Commission (₹)'}</th>
                <th>Status</th>
                <th style={{ minWidth: '200px' }}>Rejection Reason</th>
              </tr>
            </thead>
            <tbody>
              {filteredRows.map((row) => {
                const isT1 = row.qr_type === 't1';
                const isApproved = row.status === 'approved';
                const isRejected = row.status === 'rejected';
                const isHoldingT1 = isT1 && isApproved && row.settlement_status === 'holding';

                return (
                  <tr key={row.rowKey}>
                    <td style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                      <div>{row.created_at ? new Date(row.created_at).toLocaleString('en-IN') : 'N/A'}</div>
                      {row.utr_number && (
                        <div
                          style={{
                            marginTop: '3px',
                            fontFamily: 'var(--font-mono)',
                            fontSize: '0.7rem',
                            color: 'var(--accent-cyan)'
                          }}
                        >
                          UTR: {row.utr_number}
                        </div>
                      )}
                    </td>

                    <td>
                      <div style={{ fontWeight: 700 }}>{row.user_name}</div>
                      <span style={{ fontSize: '0.725rem', color: 'var(--text-muted)' }}>{row.user_mobile}</span>
                    </td>

                    <td>
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                          padding: '3px 9px',
                          borderRadius: '9999px',
                          fontSize: '0.71rem',
                          fontWeight: 800,
                          background: isT1 ? 'rgba(245, 158, 11, 0.16)' : 'rgba(6, 182, 212, 0.16)',
                          color: isT1 ? '#fbbf24' : '#22d3ee',
                          border: isT1 ? '1px solid rgba(245, 158, 11, 0.4)' : '1px solid rgba(6, 182, 212, 0.4)',
                          whiteSpace: 'nowrap'
                        }}
                      >
                        {isT1 ? <Clock size={11} /> : <Zap size={11} />}
                        {isT1 ? 'T+1 QR' : 'INSTANT QR'}
                      </span>
                      {isT1 && isApproved && (
                        <div
                          style={{
                            fontSize: '0.67rem',
                            marginTop: '3px',
                            fontWeight: 700,
                            color: isHoldingT1 ? '#fbbf24' : 'var(--accent-emerald)'
                          }}
                        >
                          {isHoldingT1 ? 'T+1 Holding (11 AM)' : 'Settled'}
                        </div>
                      )}
                    </td>

                    <td style={{ fontFamily: 'var(--font-mono)', fontWeight: 800 }}>
                      ₹{Number(row.amount || 0).toLocaleString('en-IN')}
                    </td>

                    <td>{row.user_charge_percent}%</td>
                    <td>{row.ds_charge_percent}%</td>
                    {isMD && <td>{row.md_charge_percent}%</td>}

                    <td>
                      {isApproved ? (
                        <strong style={{ color: 'var(--accent-emerald)', fontFamily: 'var(--font-mono)', fontSize: '1rem' }}>
                          +₹{Number(row.commission_earned || 0).toFixed(2)}
                        </strong>
                      ) : (
                        <span style={{ color: 'var(--text-dim)', fontFamily: 'var(--font-mono)', fontSize: '0.85rem' }}>
                          ₹0.00
                        </span>
                      )}
                    </td>

                    <td>
                      {isApproved ? (
                        <span className="status-badge approved">
                          <CheckCircle2 size={12} /> APPROVED
                        </span>
                      ) : isRejected ? (
                        <span className="status-badge rejected">
                          <XCircle size={12} /> REJECTED
                        </span>
                      ) : (
                        <span className="status-badge pending">
                          <Clock size={12} /> PENDING
                        </span>
                      )}
                    </td>

                    <td>
                      {isRejected ? (
                        <div
                          style={{
                            display: 'inline-flex',
                            alignItems: 'flex-start',
                            gap: '6px',
                            fontSize: '0.76rem',
                            color: '#fda4af',
                            background: 'rgba(244, 63, 94, 0.12)',
                            border: '1px solid rgba(244, 63, 94, 0.35)',
                            padding: '6px 10px',
                            borderRadius: '8px',
                            maxWidth: '280px',
                            whiteSpace: 'normal',
                            wordBreak: 'break-word',
                            lineHeight: 1.4,
                            fontWeight: 600
                          }}
                        >
                          <AlertOctagon size={13} style={{ flexShrink: 0, marginTop: '2px', color: '#fb7185' }} />
                          <span>{row.remark || 'Rejected by Admin (No remark provided)'}</span>
                        </div>
                      ) : (
                        <span style={{ color: 'var(--text-dim)', fontSize: '0.8rem' }}>—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
