import React, { useState, useEffect } from 'react';
import { QrCode, Plus, Trash2, Smartphone, Percent, CreditCard, Upload, Check, AlertCircle } from 'lucide-react';
import { fetchQRCodes, createQRCode, deleteQRCode, toggleQRCodeStatus } from '../lib/supabase';
import { getCache, setCache, compressImageToDataUrl } from '../lib/queryCache';

function getInitialQRCodes() {
  const mem = getCache('qr_codes');
  if (Array.isArray(mem)) return mem;
  try {
    const stored = localStorage.getItem('09pay_qr_codes');
    if (stored) {
      const parsed = JSON.parse(stored);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch (e) {}
  return null;
}

export function AdminQRList() {
  const initialQRs = getInitialQRCodes();
  const [qrList, setQrList] = useState(() => initialQRs || []);
  const [loading, setLoading] = useState(() => initialQRs === null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Form State
  const [qrName, setQrName] = useState('');
  const [upiId, setUpiId] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');
  const [qrPercent, setQrPercent] = useState('');
  const [qrType, setQrType] = useState('instant'); // 'instant' or 't1'
  const [qrImagePreview, setQrImagePreview] = useState('');

  const loadQRCodes = async (showSpinner = false) => {
    try {
      if (showSpinner) setLoading(true);
      const data = await fetchQRCodes();
      const next = data || [];
      setQrList(next);
      setCache('qr_codes', next);
    } catch (err) {
      setErrorMsg(err.message || 'Failed to load QR codes');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadQRCodes(getInitialQRCodes() === null);
  }, []);

  const handleToggleStatus = async (qr) => {
    const isCurrentlyEnabled = qr.is_enabled !== false && qr.status !== 'inactive' && qr.status !== 'disabled';
    const newStatus = !isCurrentlyEnabled;

    setQrList((prev) =>
      prev.map((item) =>
        String(item.id) === String(qr.id)
          ? { ...item, is_enabled: newStatus, status: newStatus ? 'active' : 'inactive' }
          : item
      )
    );

    try {
      await toggleQRCodeStatus(qr.id, newStatus);
    } catch (err) {
      console.warn('Error toggling QR code status:', err);
    }
  };

  const handleImageChange = async (e) => {
    const file = e.target.files[0];
    if (file) {
      if (file.size > 5 * 1024 * 1024) {
        setErrorMsg('Image size should be less than 5MB');
        return;
      }
      try {
        const compressed = await compressImageToDataUrl(file, { maxDimension: 640, quality: 0.82 });
        setQrImagePreview(compressed);
      } catch {
        setErrorMsg('Failed to process QR image');
      }
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    if (!qrName.trim() || !upiId.trim() || !mobileNumber.trim() || !qrImagePreview) {
      setErrorMsg('Please fill all required fields and upload QR image.');
      return;
    }

    try {
      setSubmitting(true);
      const res = await createQRCode({
        qrName: qrName.trim(),
        upiId: upiId.trim(),
        mobileNumber: mobileNumber.trim(),
        qrPercent: Number(qrPercent) || 0,
        qrType,
        qrImageUrl: qrImagePreview
      });

      if (res.success) {
        setSuccessMsg(`${qrType === 't1' ? 'T+1 QR Code' : 'Instant QR Code'} added successfully!`);
        setQrName('');
        setUpiId('');
        setMobileNumber('');
        setQrPercent('');
        setQrType('instant');
        setQrImagePreview('');
        if (res.qr) {
          setQrList((prev) => {
            const next = [res.qr, ...prev.filter((q) => String(q.id) !== String(res.qr.id))];
            setCache('qr_codes', next);
            return next;
          });
        }
        loadQRCodes(false);
      }
    } catch (err) {
      setErrorMsg(err.message || 'Error saving QR Code');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Are you sure you want to delete this QR Code?')) return;
    try {
      await deleteQRCode(id);
      setQrList((prev) => {
        const next = prev.filter((q) => q.id !== id);
        setCache('qr_codes', next);
        return next;
      });
    } catch (err) {
      alert(err.message || 'Error deleting QR Code');
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
      {/* Page Header */}
      <div className="page-header">
        <div>
          <h1 className="page-title">Manage QR Codes</h1>
          <p className="page-subtitle">Add and maintain Instant QR & T+1 Settlement QR entries for payment processing</p>
        </div>
      </div>

      {errorMsg && (
        <div className="alert-toast error">
          <AlertCircle size={18} />
          <span>{errorMsg}</span>
        </div>
      )}

      {successMsg && (
        <div className="alert-toast success">
          <Check size={18} />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Side-by-Side 2-Section Layout: Add Form (Left) + Registered QR Table (Right) */}
      <div className="qr-manage-split">
        {/* SECTION 1 (LEFT): Add New QR Form Card */}
        <div className="glass-card" style={{ padding: '1.5rem' }}>
          <h3 style={{ fontSize: '1.15rem', fontWeight: 800, marginBottom: '1.25rem', display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <QrCode size={20} style={{ color: 'var(--primary)' }} />
            Add New QR Code Entry
          </h3>

          <form onSubmit={handleSubmit}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.95rem', marginBottom: '1.25rem' }}>
              {/* QR Name */}
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">QR Name</label>
                <div className="input-wrapper">
                  <QrCode className="input-icon" size={17} />
                  <input
                    type="text"
                    className="form-input"
                    placeholder="e.g. Primary GPay QR"
                    value={qrName}
                    onChange={(e) => setQrName(e.target.value)}
                    required
                  />
                </div>
              </div>

              {/* UPI ID */}
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">UPI ID</label>
                <div className="input-wrapper">
                  <CreditCard className="input-icon" size={17} />
                  <input
                    type="text"
                    className="form-input"
                    placeholder="e.g. 09pay@upi"
                    value={upiId}
                    onChange={(e) => setUpiId(e.target.value)}
                    required
                  />
                </div>
              </div>

              {/* Mobile Number & QR Charge % */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Mobile Number</label>
                  <div className="input-wrapper">
                    <Smartphone className="input-icon" size={16} />
                    <input
                      type="tel"
                      className="form-input"
                      placeholder="10-digit mobile"
                      value={mobileNumber}
                      onChange={(e) => setMobileNumber(e.target.value.replace(/\D/g, ''))}
                      maxLength={10}
                      required
                    />
                  </div>
                </div>

                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">QR Charge %</label>
                  <div className="input-wrapper">
                    <Percent className="input-icon" size={16} />
                    <input
                      type="number"
                      step="0.01"
                      className="form-input"
                      placeholder="e.g. 2.00"
                      value={qrPercent}
                      onChange={(e) => setQrPercent(e.target.value)}
                    />
                  </div>
                </div>
              </div>

              {/* QR Type Selector (Instant vs T+1) */}
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">QR Settlement Type</label>
                <select
                  className="form-input no-icon"
                  value={qrType}
                  onChange={(e) => setQrType(e.target.value)}
                  style={{ cursor: 'pointer', fontWeight: 700 }}
                >
                  <option value="instant">Instant QR (Same Day Credit)</option>
                  <option value="t1">T+1 QR (Next Day 11:00 AM Settlement)</option>
                </select>
              </div>
            </div>

            {/* QR Upload Image & Preview */}
            <div className="form-group" style={{ marginBottom: '1.25rem' }}>
              <label className="form-label">Upload QR Code Image</label>
              <div style={{ display: 'flex', gap: '0.85rem', alignItems: 'center', flexWrap: 'wrap' }}>
                <label
                  className="btn-secondary"
                  style={{ cursor: 'pointer', padding: '0.75rem 1rem', borderStyle: 'dashed', borderColor: 'var(--primary)', width: qrImagePreview ? 'auto' : '100%', justifyContent: 'center' }}
                >
                  <Upload size={17} style={{ color: 'var(--primary)' }} />
                  <span>Choose QR Image File</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleImageChange}
                    style={{ display: 'none' }}
                  />
                </label>

                {qrImagePreview && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', background: 'rgba(0,0,0,0.3)', padding: '0.45rem 0.85rem', borderRadius: '10px', border: '1px solid var(--border-color)' }}>
                    <img
                      src={qrImagePreview}
                      alt="QR Preview"
                      style={{ width: 46, height: 46, objectFit: 'contain', borderRadius: '6px', background: 'white', padding: '3px' }}
                    />
                    <span style={{ fontSize: '0.8rem', color: 'var(--accent-emerald)', fontWeight: 600 }}>Loaded!</span>
                  </div>
                )}
              </div>
            </div>

            <button type="submit" className="btn-primary" style={{ width: '100%' }} disabled={submitting}>
              <Plus size={18} />
              {submitting ? 'Saving...' : 'Save QR Code Entry'}
            </button>
          </form>
        </div>

        {/* SECTION 2 (RIGHT): QR List Table Card */}
        <div className="glass-card table-card" style={{ minWidth: 0 }}>
        <div className="table-controls">
          <h3 style={{ fontSize: '1.1rem', fontWeight: 700 }}>Registered QR Codes List ({qrList.length})</h3>
        </div>

        <div className="table-responsive">
          {loading ? (
            <div style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-muted)' }}>
              Loading QR List...
            </div>
          ) : qrList.length === 0 ? (
            <div style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-muted)' }}>
              No QR Codes created yet. Use the form above to add your first QR code!
            </div>
          ) : (
            <table className="custom-table">
              <thead>
                <tr>
                  <th>QR Preview</th>
                  <th>QR Name</th>
                  <th>QR Type</th>
                  <th>UPI ID</th>
                  <th>Mobile Number</th>
                  <th>Charge %</th>
                  <th>Status Toggle</th>
                  <th>Created Date</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {qrList.map((qr) => {
                  const isEnabled = qr.is_enabled !== false && qr.status !== 'inactive' && qr.status !== 'disabled';
                  const isT1 = String(qr.qr_type || 'instant').toLowerCase() === 't1';
                  return (
                    <tr key={qr.id}>
                      <td>
                        <img
                          src={qr.qr_image_url}
                          alt={qr.qr_name}
                          style={{ width: 48, height: 48, objectFit: 'contain', borderRadius: '6px', background: 'white', padding: '3px' }}
                        />
                      </td>
                      <td style={{ fontWeight: 700 }}>{qr.qr_name}</td>
                      <td>
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            padding: '3px 9px',
                            borderRadius: '9999px',
                            fontSize: '0.72rem',
                            fontWeight: 800,
                            background: isT1 ? 'rgba(245, 158, 11, 0.16)' : 'rgba(6, 182, 212, 0.16)',
                            color: isT1 ? '#fbbf24' : '#22d3ee',
                            border: isT1 ? '1px solid rgba(245, 158, 11, 0.4)' : '1px solid rgba(6, 182, 212, 0.4)'
                          }}
                        >
                          {isT1 ? 'T+1 QR (11 AM)' : 'INSTANT QR'}
                        </span>
                      </td>
                      <td style={{ fontFamily: 'var(--font-mono)', color: 'var(--accent-cyan)' }}>{qr.upi_id}</td>
                      <td style={{ fontFamily: 'var(--font-mono)' }}>{qr.mobile_number}</td>
                      <td>
                        <span className="role-tag user">{qr.qr_percent}%</span>
                      </td>
                      <td>
                        <button
                          type="button"
                          onClick={() => handleToggleStatus(qr)}
                          style={{
                            background: isEnabled ? 'linear-gradient(135deg, #10b981, #059669)' : 'rgba(255, 255, 255, 0.1)',
                            border: isEnabled ? '1px solid rgba(16, 185, 129, 0.5)' : '1px solid rgba(255, 255, 255, 0.2)',
                            borderRadius: '20px',
                            padding: '3px 10px 3px 4px',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '6px',
                            cursor: 'pointer',
                            transition: 'all 0.25s ease',
                            boxShadow: isEnabled ? '0 0 12px rgba(16, 185, 129, 0.35)' : 'none'
                          }}
                          title={isEnabled ? 'Click to Turn OFF (Hide from Dropdown)' : 'Click to Turn ON (Show in Dropdown)'}
                        >
                          <div
                            style={{
                              width: '18px',
                              height: '18px',
                              borderRadius: '50%',
                              background: '#ffffff',
                              boxShadow: '0 2px 5px rgba(0,0,0,0.4)',
                              transform: isEnabled ? 'translateX(16px)' : 'translateX(0px)',
                              transition: 'transform 0.25s ease'
                            }}
                          />
                          <span style={{ fontSize: '0.725rem', fontWeight: 800, color: isEnabled ? '#ffffff' : '#94a3b8' }}>
                            {isEnabled ? 'ON' : 'OFF'}
                          </span>
                        </button>
                      </td>
                      <td style={{ fontSize: '0.825rem', color: 'var(--text-muted)' }}>
                        {qr.created_at ? new Date(qr.created_at).toLocaleDateString('en-GB') : 'N/A'}
                      </td>
                      <td>
                        <button
                          className="btn-logout"
                          style={{ padding: '0.4rem 0.75rem', fontSize: '0.8rem' }}
                          onClick={() => handleDelete(qr.id)}
                          title="Delete QR"
                        >
                          <Trash2 size={14} />
                          Delete
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
      </div>
    </div>
  );
}
