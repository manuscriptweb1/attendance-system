import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import Sidebar from '../components/Sidebar';
import api from '../services/api';
import {
  FiSearch, FiShare2, FiCheckCircle, FiXCircle, FiClock,
  FiFileText, FiRefreshCw, FiCopy, FiExternalLink, FiShield
} from 'react-icons/fi';

const STATUS_BADGE = {
  Pending: 'bg-amber-500/15 text-amber-400 border-amber-500/30',
  Shared: 'bg-blue-500/15 text-blue-400 border-blue-500/30',
  Submitted: 'bg-purple-500/15 text-purple-400 border-purple-500/30',
  Approved: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
  Rejected: 'bg-rose-500/15 text-rose-400 border-rose-500/30',
};

export default function AdminEmployeeRequests() {
  const navigate = useNavigate();
  const [requests, setRequests] = useState([]);
  const [hasHrAccount, setHasHrAccount] = useState(false);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('All');
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [toast, setToast] = useState(null);
  const [shareModal, setShareModal] = useState(null);
  const [rejectModal, setRejectModal] = useState(null);
  const [rejectReason, setRejectReason] = useState('');

  const showToast = (type, message) => {
    setToast({ type, message });
    setTimeout(() => setToast(null), 4500);
  };

  const loadRequests = useCallback(async () => {
    try {
      setLoading(true);
      const res = await api.get('/profile-update-requests', {
        params: { status: statusFilter, search }
      });
      if (res.data?.success) {
        setRequests(res.data.requests || []);
        setHasHrAccount(Boolean(res.data.hasHrAccount));
      }
    } catch (err) {
      showToast('error', err.response?.data?.message || 'Failed to load employee requests.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, search]);

  useEffect(() => {
    loadRequests();
  }, [loadRequests]);

  const handleShare = async (reqItem) => {
    try {
      setBusyId(reqItem.id);
      const res = await api.post(`/profile-update-requests/${reqItem.id}/share`);
      if (res.data?.success) {
        setShareModal({
          requestNumber: reqItem.request_number,
          employeeName: reqItem.employee_name,
          shareUrl: res.data.shareUrl,
          maskedEmail: res.data.maskedEmail,
          emailSent: res.data.emailSent
        });
        showToast('success', res.data.message);
        loadRequests();
      }
    } catch (err) {
      showToast('error', err.response?.data?.message || 'Failed to share profile link.');
    } finally {
      setBusyId(null);
    }
  };

  const handleApprove = async (reqItem) => {
    try {
      setBusyId(reqItem.id);
      const res = await api.post(`/profile-update-requests/${reqItem.id}/approve`, {
        review_notes: 'Verified and applied in one click'
      });
      if (res.data?.success) {
        showToast('success', res.data.message);
        loadRequests();
      }
    } catch (err) {
      showToast('error', err.response?.data?.message || 'Failed to approve request.');
    } finally {
      setBusyId(null);
    }
  };

  const handleRejectSubmit = async () => {
    if (!rejectModal) return;
    try {
      setBusyId(rejectModal.id);
      const res = await api.post(`/profile-update-requests/${rejectModal.id}/reject`, {
        review_notes: rejectReason.trim() || 'Rejected by reviewer'
      });
      if (res.data?.success) {
        showToast('success', res.data.message);
        setRejectModal(null);
        setRejectReason('');
        loadRequests();
      }
    } catch (err) {
      showToast('error', err.response?.data?.message || 'Failed to reject request.');
    } finally {
      setBusyId(null);
    }
  };

  const renderDataPreview = (obj) => {
    if (!obj || typeof obj !== 'object' || Object.keys(obj).length === 0) return '—';
    return Object.entries(obj)
      .filter(([, v]) => v !== null && v !== undefined && v !== '')
      .map(([k, v]) => `${k.replace(/_/g, ' ')}: ${typeof v === 'object' ? JSON.stringify(v) : v}`)
      .join(' | ');
  };

  return (
    <div className="flex h-screen bg-admin-bg text-admin-text">
      <Sidebar />
      <div className="flex-1 overflow-y-auto p-4 lg:p-8 pt-16 lg:pt-8">
        <div className="max-w-7xl mx-auto space-y-6">
          {/* Header */}
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold flex items-center gap-2">
                <FiShield className="text-admin-accent" />
                Employee Profile Requests
              </h1>
              <p className="text-sm text-admin-secondary mt-1">
                {hasHrAccount
                  ? 'Primary queue routed to HR (Admin can override anytime).'
                  : 'No active HR account found — routed to Admin.'}
              </p>
            </div>
            <div className="flex items-center gap-3">
              <button
                onClick={() => navigate('/admin/employee-requests/logs')}
                className="flex items-center gap-2 px-4 py-2 rounded-xl bg-admin-surface border border-admin-border hover:bg-admin-elevated text-sm font-medium"
              >
                <FiFileText size={16} />
                Request Logs
              </button>
              <button
                onClick={loadRequests}
                className="flex items-center gap-2 px-4 py-2 rounded-xl bg-admin-accent text-white hover:opacity-90 text-sm font-medium"
              >
                <FiRefreshCw size={15} className={loading ? 'animate-spin' : ''} />
                Refresh
              </button>
            </div>
          </div>

          {toast && (
            <div className={`px-4 py-3 rounded-xl border text-sm font-medium ${
              toast.type === 'error'
                ? 'bg-rose-500/10 border-rose-500/30 text-rose-400'
                : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
            }`}>
              {toast.message}
            </div>
          )}

          {/* Filters */}
          <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between bg-admin-surface p-4 rounded-2xl border border-admin-border">
            <div className="flex flex-wrap gap-2">
              {['All', 'Pending', 'Shared', 'Submitted', 'Approved', 'Rejected'].map((st) => (
                <button
                  key={st}
                  onClick={() => setStatusFilter(st)}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold border transition ${
                    statusFilter === st
                      ? 'bg-admin-accent text-white border-admin-accent'
                      : 'bg-admin-bg text-admin-secondary border-admin-border hover:text-admin-text'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
            <div className="relative w-full md:w-72">
              <FiSearch className="absolute left-3 top-1/2 -translate-y-1/2 text-admin-muted" size={16} />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search ID, name, request #..."
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-admin-bg border border-admin-border text-sm focus:outline-none focus:border-admin-accent"
              />
            </div>
          </div>

          {/* Requests List */}
          <div className="space-y-4">
            {loading ? (
              <div className="text-center py-12 text-admin-secondary">Loading employee requests...</div>
            ) : requests.length === 0 ? (
              <div className="text-center py-12 bg-admin-surface rounded-2xl border border-admin-border text-admin-secondary">
                No employee profile requests found.
              </div>
            ) : (
              requests.map((item) => {
                const isBusy = busyId === item.id;
                const badgeCls = STATUS_BADGE[item.status] || STATUS_BADGE.Pending;
                const hasSubmitted = item.submitted_data && Object.keys(item.submitted_data).length > 0;
                return (
                  <div
                    key={item.id}
                    className="bg-admin-surface border border-admin-border rounded-2xl p-5 space-y-4"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2.5 flex-wrap">
                          <span className="font-mono text-xs px-2.5 py-1 rounded-lg bg-admin-bg border border-admin-border">
                            {item.request_number}
                          </span>
                          <span className="font-bold text-base">{item.employee_name}</span>
                          <span className="text-xs text-admin-muted">({item.employee_id})</span>
                          <span className={`text-xs font-semibold px-2.5 py-0.5 rounded-full border ${badgeCls}`}>
                            {item.status}
                          </span>
                        </div>
                        <p className="text-xs text-admin-secondary mt-1">
                          Category: <strong>{item.category || item.card_label}</strong>
                          {item.department_name ? ` • ${item.department_name}` : ''}
                          {item.created_at ? ` • ${new Date(item.created_at).toLocaleString()}` : ''}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {item.status !== 'Approved' && item.status !== 'Rejected' && (
                          <>
                            <button
                              disabled={isBusy}
                              onClick={() => handleShare(item)}
                              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-500/15 text-blue-400 border border-blue-500/30 hover:bg-blue-500/25 text-xs font-semibold"
                            >
                              <FiShare2 size={14} />
                              Share OTP Link
                            </button>
                            <button
                              disabled={isBusy}
                              onClick={() => handleApprove(item)}
                              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 hover:bg-emerald-500/25 text-xs font-semibold"
                            >
                              <FiCheckCircle size={14} />
                              Approve & Apply
                            </button>
                            <button
                              disabled={isBusy}
                              onClick={() => { setRejectModal(item); setRejectReason(''); }}
                              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-500/15 text-rose-400 border border-rose-500/30 hover:bg-rose-500/25 text-xs font-semibold"
                            >
                              <FiXCircle size={14} />
                              Reject
                            </button>
                          </>
                        )}
                        <button
                          onClick={() => navigate(`/admin/employee-requests/logs?request_id=${item.id}`)}
                          className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-admin-bg border border-admin-border hover:bg-admin-elevated text-xs font-semibold"
                        >
                          <FiClock size={14} />
                          Logs
                        </button>
                      </div>
                    </div>

                    {item.reason && (
                      <div className="text-sm bg-admin-bg/70 px-3.5 py-2.5 rounded-xl border border-admin-border">
                        <span className="text-admin-muted font-medium">Reason: </span>
                        {item.reason}
                      </div>
                    )}

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                      <div className="p-3 rounded-xl bg-admin-bg border border-admin-border">
                        <div className="font-semibold text-admin-muted uppercase mb-1">Initial Requested Details</div>
                        <div className="text-admin-text break-words">{renderDataPreview(item.requested_changes)}</div>
                      </div>
                      <div className="p-3 rounded-xl bg-admin-bg border border-admin-border">
                        <div className="font-semibold text-admin-muted uppercase mb-1">
                          {hasSubmitted ? 'Employee Submitted Details (OTP Verified)' : 'Submitted Details'}
                        </div>
                        <div className="text-admin-text break-words">
                          {hasSubmitted ? renderDataPreview(item.submitted_data) : 'Waiting for employee submission'}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Share Modal */}
      {shareModal && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-admin-surface border border-admin-border rounded-2xl max-w-md w-full p-6 space-y-4">
            <h3 className="text-lg font-bold">OTP Profile Link Shared</h3>
            <p className="text-sm text-admin-secondary">
              {shareModal.emailSent
                ? `A 6-digit OTP and secure link were emailed to ${shareModal.maskedEmail} for ${shareModal.employeeName}.`
                : `Share link generated for ${shareModal.employeeName}. Copy and send it to the employee:`}
            </p>
            <div className="p-3 rounded-xl bg-admin-bg border border-admin-border text-xs font-mono break-all">
              {shareModal.shareUrl}
            </div>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => {
                  navigator.clipboard?.writeText(shareModal.shareUrl);
                  showToast('success', 'Link copied to clipboard');
                }}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-admin-bg border border-admin-border text-xs font-semibold"
              >
                <FiCopy size={14} /> Copy Link
              </button>
              <a
                href={shareModal.shareUrl}
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-admin-bg border border-admin-border text-xs font-semibold"
              >
                <FiExternalLink size={14} /> Open
              </a>
              <button
                onClick={() => setShareModal(null)}
                className="px-4 py-2 rounded-xl bg-admin-accent text-white text-xs font-semibold"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reject Modal */}
      {rejectModal && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-admin-surface border border-admin-border rounded-2xl max-w-md w-full p-6 space-y-4">
            <h3 className="text-lg font-bold">Reject Request {rejectModal.request_number}</h3>
            <textarea
              rows={3}
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="Enter reason for rejection..."
              className="w-full p-3 rounded-xl bg-admin-bg border border-admin-border text-sm focus:outline-none focus:border-admin-accent"
            />
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setRejectModal(null)}
                className="px-4 py-2 rounded-xl bg-admin-bg border border-admin-border text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                onClick={handleRejectSubmit}
                className="px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-semibold"
              >
                Confirm Reject
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
