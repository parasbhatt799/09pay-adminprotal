import React, { useState, useEffect } from 'react';
import { 
  ShieldCheck, 
  Search, 
  Eye, 
  EyeOff,
  CheckCircle, 
  XCircle, 
  Clock, 
  User, 
  Smartphone, 
  FileText, 
  CreditCard, 
  Building, 
  Home, 
  RefreshCw,
  X,
  AlertCircle
} from 'lucide-react';
import { fetchKYCRequestsPaginated, fetchKYCSummaryStats, fetchKYCDocumentImages, approveKYCRequest, rejectKYCRequest, supabase } from '../lib/supabase';
import { RejectionModal } from './RejectionModal';
import InteractiveImageModal from './InteractiveImageModal';
import { PaginationBar } from './PaginationBar';
import { getCache, setCache, makeCacheKey } from '../lib/queryCache';

const KYC_PAGE_SIZE = 25;

const DEFAULT_KYC_SUMMARY = {
  total_count: 0,
  pending_count: 0,
  approved_count: 0,
  rejected_count: 0
};

export function AdminKYCRequests() {
  const initialCache = getCache(makeCacheKey('admin_kyc', { page: 1, status: 'pending', search: '' }));
  const [requests, setRequests] = useState(() => initialCache?.rows || []);
  const [loading, setLoading] = useState(() => !initialCache);
  const [expandedReasonId, setExpandedReasonId] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [activeTabFilter, setActiveTabFilter] = useState('pending'); // 'pending', 'approved', 'rejected', 'all'
  const [page, setPage] = useState(1);
  const [totalCount, setTotalCount] = useState(() => Number(initialCache?.totalCount || 0));
  const [summaryStats, setSummaryStats] = useState(() => initialCache?.summaryStats || DEFAULT_KYC_SUMMARY);
  const [loadingDocId, setLoadingDocId] = useState(null);

  // Selected request for detail inspection modal
  const [inspectingReq, setInspectingReq] = useState(null);
  const [loadingInspectImages, setLoadingInspectImages] = useState(false);

  // Rejection modal state
  const [rejectingReq, setRejectingReq] = useState(null);
  const [isRejectionModalOpen, setIsRejectionModalOpen] = useState(false);

  // Interactive single image modal state
  const [viewingImageUrl, setViewingImageUrl] = useState(null);
  const [viewingImageTitle, setViewingImageTitle] = useState('');

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(searchQuery);
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [searchQuery]);

  const loadRequests = async (showLoading = false, targetPage = page, targetTab = activeTabFilter, targetSearch = debouncedSearch) => {
    try {
      const key = makeCacheKey('admin_kyc', { page: targetPage, status: targetTab, search: targetSearch });
      const cached = getCache(key);
      if (cached) {
        setRequests(cached.rows || []);
        setTotalCount(Number(cached.totalCount || 0));
        if (cached.summaryStats) setSummaryStats(cached.summaryStats);
        setLoading(false);
      } else if (showLoading) {
        setLoading(true);
      }
      const [pageRes, summaryRes] = await Promise.all([
        fetchKYCRequestsPaginated({
          status: targetTab,
          search: targetSearch,
          page: targetPage,
          pageSize: KYC_PAGE_SIZE
        }),
        fetchKYCSummaryStats()
      ]);
      const nextRows = pageRes?.rows || [];
      const nextTotal = Number(pageRes?.totalCount || 0);
      setRequests(nextRows);
      setTotalCount(nextTotal);
      if (summaryRes) setSummaryStats(summaryRes);
      setCache(key, { rows: nextRows, totalCount: nextTotal, summaryStats: summaryRes || null });
    } catch (err) {
      console.error('Error fetching KYC requests:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRequests(true, page, activeTabFilter, debouncedSearch);
  }, [page, activeTabFilter, debouncedSearch]);

  useEffect(() => {
    const handleUpdate = () => loadRequests(false, page, activeTabFilter, debouncedSearch);
    window.addEventListener('09pay-kyc-requests-updated', handleUpdate);
    window.addEventListener('09pay-user-updated', handleUpdate);

    let channel = null;
    if (supabase) {
      channel = supabase
        .channel('admin-kyc-realtime')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'kyc_requests' }, () => {
          handleUpdate();
        })
        .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'profiles' }, () => {
          handleUpdate();
        })
        .subscribe();
    }

    try {
      const bc = new BroadcastChannel('09pay_realtime_kyc');
      bc.onmessage = () => handleUpdate();
      return () => {
        bc.close();
        window.removeEventListener('09pay-kyc-requests-updated', handleUpdate);
        window.removeEventListener('09pay-user-updated', handleUpdate);
        if (channel && supabase) supabase.removeChannel(channel);
      };
    } catch (e) {
      return () => {
        window.removeEventListener('09pay-kyc-requests-updated', handleUpdate);
        window.removeEventListener('09pay-user-updated', handleUpdate);
        if (channel && supabase) supabase.removeChannel(channel);
      };
    }
  }, [page, activeTabFilter, debouncedSearch]);

  const openSingleDocument = async (req, field, title) => {
    if (req[field]) {
      setViewingImageUrl(req[field]);
      setViewingImageTitle(title);
      return;
    }
    try {
      setLoadingDocId(`${req.id}-${field}`);
      const imgs = await fetchKYCDocumentImages(req.id);
      if (imgs) {
        setRequests(prev => prev.map(r => (String(r.id) === String(req.id) ? { ...r, ...imgs } : r)));
        if (imgs[field]) {
          setViewingImageUrl(imgs[field]);
          setViewingImageTitle(title);
        } else {
          alert('Document image not uploaded for this request.');
        }
      }
    } catch (err) {
      alert('Failed to load document image.');
    } finally {
      setLoadingDocId(null);
    }
  };

  const openInspectModal = async (req) => {
    setInspectingReq(req);
    const hasLoadedAll = req.selfie_pic || req.pan_card_pic || req.aadhaar_front_pic || req.aadhaar_back_pic || req.cheque_pic;
    if (hasLoadedAll) return;

    try {
      setLoadingInspectImages(true);
      const imgs = await fetchKYCDocumentImages(req.id);
      if (imgs) {
        setRequests(prev => prev.map(r => (String(r.id) === String(req.id) ? { ...r, ...imgs } : r)));
        setInspectingReq(prev => (prev && String(prev.id) === String(req.id) ? { ...prev, ...imgs } : prev));
      }
    } catch (err) {
      console.error('Error loading KYC document images:', err);
    } finally {
      setLoadingInspectImages(false);
    }
  };

  const handleApprove = async (req) => {
    if (window.confirm(`Are you sure you want to APPROVE KYC for user "${req.user_name}"?\nThis will activate their dashboard in real-time.`)) {
      try {
        await approveKYCRequest(req.id);
        if (inspectingReq?.id === req.id) setInspectingReq(null);
        loadRequests(false);
      } catch (err) {
        alert(err.message || 'Failed to approve KYC request.');
      }
    }
  };

  const handleConfirmReject = async (req, remark) => {
    try {
      await rejectKYCRequest(req.id, remark);
      if (inspectingReq?.id === req.id) setInspectingReq(null);
      loadRequests(false);
    } catch (err) {
      alert(err.message || 'Failed to reject KYC request.');
    }
  };

  const openRejectModal = (req) => {
    setRejectingReq(req);
    setIsRejectionModalOpen(true);
  };

  // Counts from Database Summary RPC
  const pendingCount = Number(summaryStats.pending_count || 0);
  const approvedCount = Number(summaryStats.approved_count || 0);
  const rejectedCount = Number(summaryStats.rejected_count || 0);
  const allRequestsCount = Number(summaryStats.total_count || 0);

  const filteredRequests = requests;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {/* Page Header */}
      <div className="page-header" style={{ marginBottom: 0 }}>
        <div>
          <h1 className="page-title" style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <ShieldCheck size={28} style={{ color: 'var(--accent-cyan)' }} />
            KYC Verification Requests
          </h1>
          <p className="page-subtitle">
            Review user submitted Selfie, PAN Card, Aadhaar Card, and Cancelled Cheque documents for account activation
          </p>
        </div>

        <div className="header-actions">
          <button className="btn-secondary" onClick={() => loadRequests(true)} title="Refresh KYC Requests">
            <RefreshCw size={16} />
            Refresh
          </button>
        </div>
      </div>

      {/* Filter Tabs & Search Bar */}
      <div className="glass-card" style={{ padding: '1.25rem' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '1rem' }}>
          {/* Status Filter Dropdown */}
          <select
            className="form-input no-icon"
            value={activeTabFilter}
            onChange={(e) => { setActiveTabFilter(e.target.value); setPage(1); }}
            style={{ width: 'auto', padding: '0.45rem 0.75rem', fontSize: '0.82rem', cursor: 'pointer', fontWeight: 700, height: 'auto' }}
          >
            <option value="pending">Pending Verification ({pendingCount})</option>
            <option value="approved">Approved ({approvedCount})</option>
            <option value="rejected">Rejected ({rejectedCount})</option>
            <option value="all">All Requests ({allRequestsCount})</option>
          </select>

          {/* Search Box */}
          <div className="search-box" style={{ maxWidth: '320px', margin: 0 }}>
            <div className="input-wrapper">
              <Search className="input-icon" size={18} />
              <input
                type="text"
                className="form-input"
                placeholder="Search by name, mobile, PAN, or Aadhaar..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Main Requests Table Card */}
      <div className="glass-card table-card">
        <div className="table-responsive">
          {loading ? (
            <div style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-muted)' }}>
              Loading KYC requests...
            </div>
          ) : filteredRequests.length === 0 ? (
            <div style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-muted)' }}>
              {searchQuery ? 'No matching KYC requests found.' : `No ${activeTabFilter} KYC requests at this time.`}
            </div>
          ) : (
            <table className="custom-table">
              <thead>
                <tr>
                  <th>User Profile</th>
                  <th>Mobile Number</th>
                  <th>Submitted Documents</th>
                  <th>PAN & Aadhaar No.</th>
                  <th>Submitted At</th>
                  <th>Status</th>
                  <th style={{ minWidth: '180px' }}>Reason</th>
                  <th style={{ textAlign: 'center' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredRequests.map((req) => {
                  const isPending = req.status === 'pending';
                  const isApproved = req.status === 'approved';
                  const isRejected = req.status === 'rejected';

                  return (
                    <tr key={req.id}>
                      <td>
                        <div className="user-cell">
                          <div 
                            className="user-avatar" 
                            style={{ 
                              width: '42px', 
                              height: '42px', 
                              borderRadius: '50%', 
                              overflow: 'hidden', 
                              border: '2px solid var(--accent-cyan)' 
                            }}
                          >
                            {req.selfie_pic ? (
                              <img src={req.selfie_pic} alt={req.user_name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                            ) : (
                              req.user_name?.charAt(0)?.toUpperCase() || 'U'
                            )}
                          </div>
                          <div>
                            <div style={{ fontWeight: 800, display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                              <span>{req.user_name}</span>
                              {(() => {
                                const r = String(req.user_role || 'user').toLowerCase();
                                if (r === 'master_distributor') {
                                  return (
                                    <span style={{ fontSize: '0.65rem', fontWeight: 800, padding: '2px 7px', borderRadius: '6px', background: 'rgba(139, 92, 246, 0.18)', color: '#c4b5fd', border: '1px solid rgba(139, 92, 246, 0.35)' }}>
                                      MD
                                    </span>
                                  );
                                }
                                if (r === 'distributor') {
                                  return (
                                    <span style={{ fontSize: '0.65rem', fontWeight: 800, padding: '2px 7px', borderRadius: '6px', background: 'rgba(245, 158, 11, 0.16)', color: '#fbbf24', border: '1px solid rgba(245, 158, 11, 0.35)' }}>
                                      DS
                                    </span>
                                  );
                                }
                                return (
                                  <span style={{ fontSize: '0.65rem', fontWeight: 800, padding: '2px 7px', borderRadius: '6px', background: 'rgba(6, 182, 212, 0.14)', color: 'var(--accent-cyan)', border: '1px solid rgba(6, 182, 212, 0.3)' }}>
                                    USER
                                  </span>
                                );
                              })()}
                            </div>
                            <span style={{ fontSize: '0.725rem', color: 'var(--text-muted)' }}>
                              {req.first_name} {req.last_name}
                            </span>
                          </div>
                        </div>
                      </td>

                      <td>
                        <div style={{ fontFamily: 'var(--font-mono)', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                          <Smartphone size={14} style={{ color: 'var(--accent-cyan)' }} />
                          {req.user_mobile}
                        </div>
                      </td>

                      <td>
                        <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                          {(req.has_selfie || req.selfie_pic) && (
                            <span 
                              style={{ cursor: 'pointer', background: 'rgba(6, 182, 212, 0.15)', color: 'var(--accent-cyan)', padding: '2px 8px', borderRadius: '6px', fontSize: '0.725rem', fontWeight: 700 }}
                              onClick={() => openSingleDocument(req, 'selfie_pic', `Selfie - ${req.user_name}`)}
                              title="Click to view Selfie photo"
                            >
                              {loadingDocId === `${req.id}-selfie_pic` ? 'Loading...' : '📷 Selfie'}
                            </span>
                          )}
                          {(req.has_pan_pic || req.pan_card_pic) && (
                            <span 
                              style={{ cursor: 'pointer', background: 'rgba(99, 102, 241, 0.15)', color: 'var(--primary)', padding: '2px 8px', borderRadius: '6px', fontSize: '0.725rem', fontWeight: 700 }}
                              onClick={() => openSingleDocument(req, 'pan_card_pic', `PAN Card - ${req.user_name}`)}
                              title="Click to view PAN Card photo"
                            >
                              {loadingDocId === `${req.id}-pan_card_pic` ? 'Loading...' : '💳 PAN'}
                            </span>
                          )}
                          {(req.has_aadhaar_front || req.aadhaar_front_pic) && (
                            <span 
                              style={{ cursor: 'pointer', background: 'rgba(16, 185, 129, 0.15)', color: 'var(--accent-emerald)', padding: '2px 8px', borderRadius: '6px', fontSize: '0.725rem', fontWeight: 700 }}
                              onClick={() => openSingleDocument(req, 'aadhaar_front_pic', `Aadhaar Front - ${req.user_name}`)}
                              title="Click to view Aadhaar Front photo"
                            >
                              {loadingDocId === `${req.id}-aadhaar_front_pic` ? 'Loading...' : '🪪 Aadhaar'}
                            </span>
                          )}
                          {(req.has_cheque || req.cheque_pic) && (
                            <span 
                              style={{ cursor: 'pointer', background: 'rgba(245, 158, 11, 0.15)', color: 'var(--accent-amber)', padding: '2px 8px', borderRadius: '6px', fontSize: '0.725rem', fontWeight: 700 }}
                              onClick={() => openSingleDocument(req, 'cheque_pic', `Cancelled Cheque - ${req.user_name}`)}
                              title="Click to view Cancelled Cheque photo"
                            >
                              {loadingDocId === `${req.id}-cheque_pic` ? 'Loading...' : '📝 Cheque'}
                            </span>
                          )}
                        </div>
                      </td>

                      <td>
                        <div style={{ fontSize: '0.775rem', fontFamily: 'var(--font-mono)' }}>
                          <div>PAN: <strong>{req.pan_number || 'N/A'}</strong></div>
                          <div>Aadhaar: <strong>{req.aadhaar_number || 'N/A'}</strong></div>
                        </div>
                      </td>

                      <td style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                        {req.created_at ? new Date(req.created_at).toLocaleString('en-IN') : 'N/A'}
                      </td>

                      <td>
                        <span 
                          style={{ 
                            display: 'inline-flex', 
                            alignItems: 'center', 
                            gap: '4px',
                            padding: '4px 10px', 
                            borderRadius: '12px', 
                            fontSize: '0.75rem', 
                            fontWeight: 800,
                            background: isApproved 
                              ? 'rgba(16, 185, 129, 0.15)' 
                              : isRejected 
                                ? 'rgba(244, 63, 94, 0.15)' 
                                : 'rgba(245, 158, 11, 0.15)',
                            color: isApproved 
                              ? 'var(--accent-emerald)' 
                              : isRejected 
                                ? 'var(--accent-rose)' 
                                : 'var(--accent-amber)',
                            border: isApproved 
                              ? '1px solid rgba(16, 185, 129, 0.3)' 
                              : isRejected 
                                ? '1px solid rgba(244, 63, 94, 0.3)' 
                                : '1px solid rgba(245, 158, 11, 0.3)'
                          }}
                        >
                          {isApproved && <CheckCircle size={13} />}
                          {isRejected && <XCircle size={13} />}
                          {isPending && <Clock size={13} />}
                          {req.status?.toUpperCase()}
                        </span>
                      </td>

                      <td>
                        {isRejected && req.rejection_reason ? (
                          expandedReasonId === req.id ? (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                              <button 
                                type="button" 
                                onClick={() => setExpandedReasonId(null)}
                                style={{ 
                                  background: 'rgba(239, 68, 68, 0.2)', 
                                  color: '#f87171', 
                                  border: '1px solid rgba(239, 68, 68, 0.4)', 
                                  borderRadius: '6px', 
                                  padding: '2px 8px', 
                                  fontSize: '0.725rem', 
                                  fontWeight: 700, 
                                  cursor: 'pointer',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '4px',
                                  width: 'fit-content'
                                }}
                              >
                                <EyeOff size={11} /> Hide Reason
                              </button>
                              <div style={{ fontSize: '0.75rem', color: '#f87171', background: 'rgba(239, 68, 68, 0.12)', border: '1px solid rgba(239, 68, 68, 0.35)', padding: '6px 10px', borderRadius: '8px', marginTop: '4px', minWidth: '220px', maxWidth: '320px', whiteSpace: 'normal', wordBreak: 'break-word', lineHeight: '1.4', fontWeight: 600, boxSizing: 'border-box' }}>
                                {req.rejection_reason}
                              </div>
                            </div>
                          ) : (
                            <button 
                              type="button" 
                              onClick={() => setExpandedReasonId(req.id)}
                              style={{ 
                                background: 'rgba(239, 68, 68, 0.15)', 
                                color: '#f87171', 
                                border: '1px solid rgba(239, 68, 68, 0.35)', 
                                borderRadius: '6px', 
                                padding: '3px 9px', 
                                fontSize: '0.725rem', 
                                fontWeight: 700, 
                                cursor: 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                                transition: 'all 0.2s ease'
                              }}
                              title="Click to view rejection reason"
                            >
                              <Eye size={12} /> View Reason
                            </button>
                          )
                        ) : (
                          <span style={{ color: 'var(--text-dim)', fontSize: '0.8rem' }}>-</span>
                        )}
                      </td>

                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.4rem' }}>
                          {/* Review Details Modal Button */}
                          <button
                            className="btn-secondary"
                            onClick={() => openInspectModal(req)}
                            title="Inspect complete KYC documents & addresses"
                            style={{ padding: '0.4rem 0.75rem', fontSize: '0.775rem', fontWeight: 700 }}
                          >
                            <Eye size={14} />
                            Review
                          </button>

                          {isPending && (
                            <>
                              <button
                                className="btn-primary"
                                onClick={() => handleApprove(req)}
                                title="Approve KYC & Activate Dashboard"
                                style={{ 
                                  padding: '0.4rem 0.75rem', 
                                  fontSize: '0.775rem', 
                                  fontWeight: 800,
                                  background: 'linear-gradient(135deg, var(--accent-emerald) 0%, #059669 100%)',
                                  border: 'none'
                                }}
                              >
                                <CheckCircle size={14} />
                                Approve
                              </button>

                              <button
                                className="btn-danger"
                                onClick={() => openRejectModal(req)}
                                title="Reject KYC Request"
                                style={{ 
                                  padding: '0.4rem 0.75rem', 
                                  fontSize: '0.775rem', 
                                  fontWeight: 800,
                                  background: 'var(--accent-rose)',
                                  color: '#ffffff',
                                  border: 'none',
                                  borderRadius: '8px'
                                }}
                              >
                                <XCircle size={14} />
                                Reject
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
          pageSize={KYC_PAGE_SIZE}
          totalCount={totalCount}
          onPageChange={setPage}
          loading={loading}
        />
      </div>

      {/* FULL KYC INSPECTION DETAIL MODAL */}
      {inspectingReq && (
        <div className="modal-overlay" onClick={() => setInspectingReq(null)} style={{ zIndex: 99999 }}>
          <div 
            className="glass-card modal-content no-scrollbar" 
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: '900px', width: '95%', maxHeight: '90vh', overflowY: 'auto', padding: '2rem' }}
          >
            {/* Modal Header */}
            <div className="modal-header" style={{ marginBottom: '1.5rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                <div style={{ padding: '10px', background: 'rgba(6, 182, 212, 0.2)', borderRadius: '12px', color: 'var(--accent-cyan)' }}>
                  <ShieldCheck size={24} />
                </div>
                <div>
                  <h3 className="modal-title" style={{ fontSize: '1.3rem', fontWeight: 800 }}>
                    KYC Document Inspection: {inspectingReq.user_name}
                  </h3>
                  <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                    Review submitted identity photos, PAN, Aadhaar, and Cheque details
                  </p>
                </div>
              </div>
              <button className="modal-close" onClick={() => setInspectingReq(null)}>
                <X size={20} />
              </button>
            </div>

            {/* Applicant Summary */}
            <div style={{ background: 'rgba(15, 23, 42, 0.7)', padding: '1.25rem', borderRadius: '14px', border: '1px solid var(--border-color)', marginBottom: '1.5rem' }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem', fontSize: '0.85rem' }}>
                <div>
                  <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.75rem' }}>FULL NAME</span>
                  <strong style={{ fontSize: '1rem', color: '#ffffff' }}>{inspectingReq.user_name}</strong>
                </div>
                <div>
                  <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.75rem' }}>MOBILE NUMBER</span>
                  <strong style={{ fontFamily: 'var(--font-mono)' }}>{inspectingReq.user_mobile}</strong>
                </div>
                <div>
                  <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.75rem' }}>PAN NUMBER</span>
                  <strong style={{ fontFamily: 'var(--font-mono)', color: 'var(--accent-cyan)' }}>{inspectingReq.pan_number || 'N/A'}</strong>
                </div>
                <div>
                  <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.75rem' }}>AADHAAR NUMBER</span>
                  <strong style={{ fontFamily: 'var(--font-mono)', color: 'var(--accent-emerald)' }}>{inspectingReq.aadhaar_number || 'N/A'}</strong>
                </div>
              </div>

              <div style={{ borderTop: '1px solid var(--border-color)', marginTop: '1rem', paddingTop: '0.75rem', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', fontSize: '0.825rem' }}>
                <div>
                  <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.75rem' }}>RESIDENTIAL HOME ADDRESS</span>
                  <p style={{ margin: '0.2rem 0 0 0', fontWeight: 600 }}>{inspectingReq.home_address || 'N/A'}</p>
                </div>
                <div>
                  <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.75rem' }}>FIRM / BUSINESS ADDRESS</span>
                  <p style={{ margin: '0.2rem 0 0 0', fontWeight: 600 }}>{inspectingReq.firm_address || 'N/A'}</p>
                </div>
              </div>
            </div>

            {/* 4 UPLOADED DOCUMENT PHOTO CARDS GRID */}
            {loadingInspectImages && (
              <div style={{ padding: '0.75rem 1rem', marginBottom: '1rem', borderRadius: '10px', background: 'rgba(6, 182, 212, 0.12)', border: '1px solid rgba(6, 182, 212, 0.3)', color: 'var(--accent-cyan)', fontSize: '0.85rem', fontWeight: 700, textAlign: 'center' }}>
                Loading KYC document photos...
              </div>
            )}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem', marginBottom: '1.75rem' }}>
              {/* 1. Selfie Photo */}
              <div style={{ background: 'rgba(0,0,0,0.3)', padding: '1rem', borderRadius: '14px', border: '1px solid var(--border-color)', textAlign: 'center' }}>
                <span style={{ fontWeight: 800, fontSize: '0.85rem', color: 'var(--accent-cyan)', display: 'block', marginBottom: '0.5rem' }}>
                  1. Selfie (Profile Photo)
                </span>
                {inspectingReq.selfie_pic ? (
                  <img 
                    src={inspectingReq.selfie_pic} 
                    alt="Selfie" 
                    onClick={() => {
                      setViewingImageUrl(inspectingReq.selfie_pic);
                      setViewingImageTitle(`Selfie - ${inspectingReq.user_name}`);
                    }}
                    style={{ width: '100%', height: '140px', objectFit: 'cover', borderRadius: '10px', cursor: 'pointer', border: '1px solid var(--accent-cyan)' }} 
                  />
                ) : (
                  <div style={{ height: '140px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)' }}>No Image</div>
                )}
                <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '0.3rem', display: 'block' }}>Click image to zoom</span>
              </div>

              {/* 2. PAN Card Photo */}
              <div style={{ background: 'rgba(0,0,0,0.3)', padding: '1rem', borderRadius: '14px', border: '1px solid var(--border-color)', textAlign: 'center' }}>
                <span style={{ fontWeight: 800, fontSize: '0.85rem', color: 'var(--primary)', display: 'block', marginBottom: '0.5rem' }}>
                  2. PAN Card Photo
                </span>
                {inspectingReq.pan_card_pic ? (
                  <img 
                    src={inspectingReq.pan_card_pic} 
                    alt="PAN Card" 
                    onClick={() => {
                      setViewingImageUrl(inspectingReq.pan_card_pic);
                      setViewingImageTitle(`PAN Card - ${inspectingReq.user_name}`);
                    }}
                    style={{ width: '100%', height: '140px', objectFit: 'contain', borderRadius: '10px', cursor: 'pointer', border: '1px solid var(--primary)' }} 
                  />
                ) : (
                  <div style={{ height: '140px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)' }}>No Image</div>
                )}
                <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '0.3rem', display: 'block' }}>Click image to zoom</span>
              </div>

              {/* 3. Aadhaar Front Photo */}
              <div style={{ background: 'rgba(0,0,0,0.3)', padding: '1rem', borderRadius: '14px', border: '1px solid var(--border-color)', textAlign: 'center' }}>
                <span style={{ fontWeight: 800, fontSize: '0.85rem', color: 'var(--accent-emerald)', display: 'block', marginBottom: '0.5rem' }}>
                  3. Aadhaar Front Photo
                </span>
                {inspectingReq.aadhaar_front_pic ? (
                  <img 
                    src={inspectingReq.aadhaar_front_pic} 
                    alt="Aadhaar Front" 
                    onClick={() => {
                      setViewingImageUrl(inspectingReq.aadhaar_front_pic);
                      setViewingImageTitle(`Aadhaar Front - ${inspectingReq.user_name}`);
                    }}
                    style={{ width: '100%', height: '140px', objectFit: 'contain', borderRadius: '10px', cursor: 'pointer', border: '1px solid var(--accent-emerald)' }} 
                  />
                ) : (
                  <div style={{ height: '140px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)' }}>No Image</div>
                )}
                <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '0.3rem', display: 'block' }}>Click image to zoom</span>
              </div>

              {/* 4. Aadhaar Back Photo */}
              <div style={{ background: 'rgba(0,0,0,0.3)', padding: '1rem', borderRadius: '14px', border: '1px solid var(--border-color)', textAlign: 'center' }}>
                <span style={{ fontWeight: 800, fontSize: '0.85rem', color: 'var(--accent-emerald)', display: 'block', marginBottom: '0.5rem' }}>
                  3. Aadhaar Back Photo
                </span>
                {inspectingReq.aadhaar_back_pic ? (
                  <img 
                    src={inspectingReq.aadhaar_back_pic} 
                    alt="Aadhaar Back" 
                    onClick={() => {
                      setViewingImageUrl(inspectingReq.aadhaar_back_pic);
                      setViewingImageTitle(`Aadhaar Back - ${inspectingReq.user_name}`);
                    }}
                    style={{ width: '100%', height: '140px', objectFit: 'contain', borderRadius: '10px', cursor: 'pointer', border: '1px solid var(--accent-emerald)' }} 
                  />
                ) : (
                  <div style={{ height: '140px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)' }}>No Image</div>
                )}
                <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '0.3rem', display: 'block' }}>Click image to zoom</span>
              </div>

              {/* 5. Cancelled Cheque Photo */}
              <div style={{ background: 'rgba(0,0,0,0.3)', padding: '1rem', borderRadius: '14px', border: '1px solid var(--border-color)', textAlign: 'center', gridColumn: 'span 2' }}>
                <span style={{ fontWeight: 800, fontSize: '0.85rem', color: 'var(--accent-amber)', display: 'block', marginBottom: '0.5rem' }}>
                  4. Bank Cancelled Cheque Photo
                </span>
                {inspectingReq.cheque_pic ? (
                  <img 
                    src={inspectingReq.cheque_pic} 
                    alt="Cancelled Cheque" 
                    onClick={() => {
                      setViewingImageUrl(inspectingReq.cheque_pic);
                      setViewingImageTitle(`Cancelled Cheque - ${inspectingReq.user_name}`);
                    }}
                    style={{ width: '100%', height: '150px', objectFit: 'contain', borderRadius: '10px', cursor: 'pointer', border: '1px solid var(--accent-amber)' }} 
                  />
                ) : (
                  <div style={{ height: '150px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)' }}>No Image</div>
                )}
                <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '0.3rem', display: 'block' }}>Click image to zoom</span>
              </div>
            </div>

            {/* Action Bar inside Detail Modal */}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '1rem', borderTop: '1px solid var(--border-color)', paddingTop: '1.25rem' }}>
              <button className="btn-secondary" onClick={() => setInspectingReq(null)} style={{ padding: '0.6rem 1.25rem' }}>
                Close
              </button>

              {inspectingReq.status === 'pending' && (
                <>
                  <button 
                    className="btn-danger" 
                    onClick={() => openRejectModal(inspectingReq)}
                    style={{ padding: '0.6rem 1.25rem', background: 'var(--accent-rose)', color: '#fff', border: 'none', borderRadius: '10px', fontWeight: 800 }}
                  >
                    <XCircle size={16} />
                    Reject KYC
                  </button>

                  <button 
                    className="btn-primary" 
                    onClick={() => handleApprove(inspectingReq)}
                    style={{ padding: '0.6rem 1.5rem', fontWeight: 900, background: 'linear-gradient(135deg, var(--accent-emerald) 0%, #059669 100%)', border: 'none' }}
                  >
                    <CheckCircle size={16} />
                    Approve KYC & Activate Account
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Dynamic Rejection Reasons Modal */}
      <RejectionModal
        isOpen={isRejectionModalOpen}
        onClose={() => {
          setIsRejectionModalOpen(false);
          setRejectingReq(null);
        }}
        category="kyc"
        targetItem={rejectingReq ? { user_name: rejectingReq.user_name, ...rejectingReq } : null}
        onConfirm={handleConfirmReject}
        title="Reject KYC Verification Request"
      />

      {/* Single Interactive Zoom Image Viewer Modal */}
      <InteractiveImageModal
        imageUrl={viewingImageUrl}
        title={viewingImageTitle}
        onClose={() => setViewingImageUrl(null)}
      />
    </div>
  );
}

export default AdminKYCRequests;
