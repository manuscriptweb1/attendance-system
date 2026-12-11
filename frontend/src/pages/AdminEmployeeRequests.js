import React, { useState, useEffect, useCallback } from 'react';
import Sidebar from '../components/Sidebar';
import api from '../services/api';
import {
  FiSearch, FiShare2, FiXCircle, FiClock,
  FiRefreshCw, FiCopy, FiExternalLink, FiShield, FiArrowLeft, FiFileText, FiEye, FiX
} from 'react-icons/fi';

const resolveFileUrl = (raw) => {
  if (!raw || typeof raw !== 'string') return '';
  if (raw.startsWith('http') || raw.startsWith('data:')) return raw;
  const base = (process.env.REACT_APP_API_URL || '').replace(/\/api\/?$/, '');
  return `${base}${raw.startsWith('/') ? '' : '/'}${raw}`;
};

const STATUS_BADGE = {
  Pending: 'bg-amber-500/15 text-amber-400 border-amber-500/30',
  Shared: 'bg-blue-500/15 text-blue-400 border-blue-500/30',
  Submitted: 'bg-purple-500/15 text-purple-400 border-purple-500/30',
  Approved: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
  Rejected: 'bg-rose-500/15 text-rose-400 border-rose-500/30',
};

export default function AdminEmployeeRequests() {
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
  const [viewSubmissionModal, setViewSubmissionModal] = useState(null);
  const [logDetailModal, setLogDetailModal] = useState(null);
  const [rejectOnboardingModal, setRejectOnboardingModal] = useState(null);
  const [rejectOnboardingReason, setRejectOnboardingReason] = useState('');

  // Onboarding Applications state
  const [onboardingApps, setOnboardingApps] = useState([]);
  const [nextEmployeeId, setNextEmployeeId] = useState('');
  const [selectedOnboarding, setSelectedOnboarding] = useState(null);
  const [activateForm, setActivateForm] = useState({ office_email: '', monthly_salary: '', joining_date: new Date().toISOString().slice(0, 10), review_notes: '' });

  // Inline Audit Log View state (same page with Back button)
  const [selectedRequest, setSelectedRequest] = useState(null);
  const [auditLogs, setAuditLogs] = useState([]);
  const [logsLoading, setLogsLoading] = useState(false);

  const showToast = (type, message) => {
    setToast({ type, message });
    setTimeout(() => setToast(null), 4500);
  };

  const loadRequests = useCallback(async () => {
    try {
      setLoading(true);
      const [reqRes, onbRes] = await Promise.all([
        api.get('/profile-update-requests', { params: { status: statusFilter, search } }),
        api.get('/employee-onboarding').catch(() => ({ data: { applications: [] } }))
      ]);
      if (reqRes.data?.success) {
        setRequests(reqRes.data.requests || []);
        setHasHrAccount(Boolean(reqRes.data.hasHrAccount));
      }
      if (onbRes.data?.success) {
        setOnboardingApps(onbRes.data.applications || []);
        if (onbRes.data.nextEmployeeId) setNextEmployeeId(onbRes.data.nextEmployeeId);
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

  const openAuditLog = async (reqItem) => {
    setSelectedRequest(reqItem);
    try {
      setLogsLoading(true);
      const res = await api.get(`/profile-update-requests/${reqItem.id}/logs`);
      if (res.data?.success) {
        setAuditLogs(res.data.logs || []);
      }
    } catch (err) {
      showToast('error', 'Failed to load audit log.');
    } finally {
      setLogsLoading(false);
    }
  };

  const handleShare = async (reqItem) => {
    try {
      setBusyId(reqItem.id);
      const res = await api.post(`/profile-update-requests/${reqItem.id}/share`);
      if (res.data?.success) {
        setShareModal({
          employeeName: reqItem.employee_name,
          shareUrl: res.data.shareUrl,
          maskedEmail: res.data.maskedEmail,
          emailSent: res.data.emailSent
        });
        showToast('success', res.data.message);
        loadRequests();
        if (selectedRequest?.id === reqItem.id) openAuditLog(reqItem);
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
        if (selectedRequest?.id === reqItem.id) openAuditLog({ ...reqItem, status: 'Approved' });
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
        const targetId = rejectModal.id;
        setRejectModal(null);
        setRejectReason('');
        loadRequests();
        if (selectedRequest?.id === targetId) openAuditLog({ ...selectedRequest, status: 'Rejected' });
      }
    } catch (err) {
      showToast('error', err.response?.data?.message || 'Failed to reject request.');
    } finally {
      setBusyId(null);
    }
  };

  const handleActivateOnboarding = async (e) => {
    e.preventDefault();
    if (!selectedOnboarding) return;
    try {
      setBusyId(`onb-${selectedOnboarding.id}`);
      const res = await api.post(`/employee-onboarding/${selectedOnboarding.id}/activate`, activateForm);
      if (res.data?.success) {
        showToast('success', res.data.message);
        setSelectedOnboarding(null);
        loadRequests();
      }
    } catch (err) {
      showToast('error', err.response?.data?.message || 'Failed to activate employee.');
    } finally {
      setBusyId(null);
    }
  };

  const handleRejectOnboarding = async (app, reasonText = '') => {
    try {
      setBusyId(`onb-${app.id}`);
      const res = await api.post(`/employee-onboarding/${app.id}/reject`, {
        review_notes: reasonText.trim() || 'Rejected by HR/Admin'
      });
      if (res.data?.success) {
        showToast('success', res.data.message);
        setRejectOnboardingModal(null);
        setRejectOnboardingReason('');
        setSelectedOnboarding(null);
        loadRequests();
      }
    } catch (err) {
      showToast('error', 'Failed to reject onboarding.');
    } finally {
      setBusyId(null);
    }
  };

  const renderDiffValue = (val) => {
    if (val === undefined || val === null || val === '') return '—';
    const str = String(val);
    if (str.startsWith('/api/') || str.startsWith('http') || str.startsWith('data:')) {
      return (
        <a
          href={resolveFileUrl(str)}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 text-indigo-400 hover:underline font-semibold"
        >
          <FiExternalLink size={12} /> View File
        </a>
      );
    }
    return str;
  };

  const renderDiffTable = (oldObj, newObj) => {
    const keys = Array.from(
      new Set([...Object.keys(oldObj || {}), ...Object.keys(newObj || {})])
    );
    if (keys.length === 0) return null;
    return (
      <div className="mt-3 overflow-x-auto rounded-xl border border-admin-border">
        <table className="w-full text-xs">
          <thead className="bg-admin-bg text-admin-muted uppercase">
            <tr>
              <th className="text-left px-3 py-2">Field</th>
              <th className="text-left px-3 py-2">Old Value</th>
              <th className="text-left px-3 py-2">Current / New Value</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-admin-border">
            {keys.map((k) => (
              <tr key={k}>
                <td className="px-3 py-2 font-medium capitalize">{k.replace(/_/g, ' ')}</td>
                <td className="px-3 py-2 text-rose-400 break-words">
                  {renderDiffValue(oldObj?.[k])}
                </td>
                <td className="px-3 py-2 text-emerald-400 break-words">
                  {renderDiffValue(newObj?.[k])}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  };

  return (
    <div className="flex h-screen bg-admin-bg text-admin-text">
      <Sidebar />
      <div className="flex-1 overflow-y-auto p-4 lg:px-8 lg:py-6 pt-16 lg:pt-6">
        <div className="w-full max-w-[1600px] mx-auto space-y-6">
          {selectedOnboarding ? (
            /* ─── INLINE EMPLOYEE ONBOARDING REVIEW & ACTIVATION VIEW ─── */
            <>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <button
                    onClick={() => setSelectedOnboarding(null)}
                    className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-admin-surface border border-admin-border hover:bg-admin-elevated text-sm font-semibold"
                  >
                    <FiArrowLeft size={16} />
                    Back to Requests
                  </button>
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h1 className="text-xl font-bold">{selectedOnboarding.name || selectedOnboarding.personal_email}</h1>
                      <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-indigo-500/15 text-indigo-400 border border-indigo-500/30">
                        Employee Onboarding
                      </span>
                    </div>
                    <p className="text-xs text-admin-secondary mt-0.5">
                      {selectedOnboarding.department_name} • {selectedOnboarding.job_role} • Status: <strong>{selectedOnboarding.status}</strong>
                    </p>
                  </div>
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

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div className="lg:col-span-2 bg-admin-surface border border-admin-border rounded-2xl p-5 grid grid-cols-2 sm:grid-cols-3 gap-4 text-xs">
                  <div><p className="text-admin-muted uppercase">Personal Email</p><p className="font-semibold mt-0.5 break-all">{selectedOnboarding.personal_email}</p></div>
                  <div><p className="text-admin-muted uppercase">Mobile</p><p className="font-semibold mt-0.5">{selectedOnboarding.mobile || '—'}</p></div>
                  <div><p className="text-admin-muted uppercase">DOB</p><p className="font-semibold mt-0.5">{selectedOnboarding.date_of_birth || '—'}</p></div>
                  <div><p className="text-admin-muted uppercase">Gender</p><p className="font-semibold mt-0.5">{selectedOnboarding.gender || '—'}</p></div>
                  <div><p className="text-admin-muted uppercase">Blood Group</p><p className="font-semibold mt-0.5">{selectedOnboarding.blood_group || '—'}</p></div>
                  <div><p className="text-admin-muted uppercase">Emergency Contact</p><p className="font-semibold mt-0.5">{selectedOnboarding.emergency_contact_name || '—'} ({selectedOnboarding.emergency_contact_phone || '—'})</p></div>
                  <div className="col-span-2 sm:col-span-3"><p className="text-admin-muted uppercase">Current Address</p><p className="font-semibold mt-0.5">{selectedOnboarding.current_address || '—'}</p></div>
                  <div className="col-span-2 sm:col-span-3"><p className="text-admin-muted uppercase">Permanent Address</p><p className="font-semibold mt-0.5">{selectedOnboarding.permanent_address || '—'}</p></div>
                  <div><p className="text-admin-muted uppercase">Bank Name</p><p className="font-semibold mt-0.5">{selectedOnboarding.bank_name || '—'}</p></div>
                  <div><p className="text-admin-muted uppercase">Account Number</p><p className="font-mono font-semibold mt-0.5">{selectedOnboarding.account_number || '—'}</p></div>
                  <div><p className="text-admin-muted uppercase">IFSC</p><p className="font-mono font-semibold mt-0.5">{selectedOnboarding.ifsc_code || '—'}</p></div>
                  <div><p className="text-admin-muted uppercase">PAN</p><p className="font-mono font-semibold mt-0.5">{selectedOnboarding.pan_card_number || '—'}</p></div>
                  <div><p className="text-admin-muted uppercase">Aadhaar</p><p className="font-mono font-semibold mt-0.5">{selectedOnboarding.aadhar_card_number || '—'}</p></div>
                  <div><p className="text-admin-muted uppercase">Marital Status</p><p className="font-semibold mt-0.5">{selectedOnboarding.marital_status || '—'}</p></div>
                  {(selectedOnboarding.photo_temp_path || (Array.isArray(selectedOnboarding.documents_temp_json) && selectedOnboarding.documents_temp_json.length > 0)) && (
                    <div className="col-span-2 sm:col-span-3 pt-2 border-t border-admin-border space-y-2">
                      <p className="text-admin-muted uppercase">Uploaded Photo & Documents</p>
                      <div className="flex flex-wrap items-center gap-3">
                        {selectedOnboarding.photo_temp_path && (
                          <a href={resolveFileUrl(selectedOnboarding.photo_temp_path)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 p-1.5 rounded-xl border border-admin-border bg-admin-bg hover:border-admin-accent">
                            <img src={resolveFileUrl(selectedOnboarding.photo_temp_path)} alt="Applicant" className="w-10 h-10 rounded-lg object-cover" />
                            <span className="text-xs font-semibold text-admin-text pr-1">Photo</span>
                          </a>
                        )}
                        {Array.isArray(selectedOnboarding.documents_temp_json) && selectedOnboarding.documents_temp_json.map((doc, idx) => (
                          <a key={idx} href={resolveFileUrl(doc.tempUrl)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-admin-border bg-admin-bg text-xs font-semibold text-indigo-400 hover:border-indigo-400">
                            <FiExternalLink size={13} /> {doc.name || `Document ${idx + 1}`}
                          </a>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {selectedOnboarding.status === 'Submitted' ? (
                  <form onSubmit={handleActivateOnboarding} className="bg-admin-surface border border-admin-border rounded-2xl p-5 space-y-4">
                    <h3 className="text-base font-bold">Activate Employee Account</h3>
                    {nextEmployeeId && (
                      <div className="px-3 py-2 rounded-xl bg-indigo-500/10 border border-indigo-500/30 text-xs flex items-center justify-between">
                        <span className="text-admin-secondary font-medium">Assigned Employee ID (Auto):</span>
                        <span className="font-mono font-bold text-indigo-400">{nextEmployeeId}</span>
                      </div>
                    )}
                    <p className="text-xs text-admin-secondary">
                      Assign Office Email & Monthly Salary to auto-generate Employee ID (MTM-XXXX) and password (EmployeeID@DDMMYYYY), create folder, and email credentials to office email.
                    </p>
                    <div>
                      <label className="block text-xs font-semibold text-admin-secondary mb-1">Office Email *</label>
                      <input type="email" required value={activateForm.office_email}
                        onChange={(e) => setActivateForm((p) => ({ ...p, office_email: e.target.value }))}
                        placeholder="name@mstechnomedia.com"
                        className="w-full px-3 py-2 rounded-xl bg-admin-bg border border-admin-border text-sm" />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-admin-secondary mb-1">Monthly Salary (₹) *</label>
                      <input type="number" required min="1" value={activateForm.monthly_salary}
                        onChange={(e) => setActivateForm((p) => ({ ...p, monthly_salary: e.target.value }))}
                        placeholder="e.g. 25000"
                        className="w-full px-3 py-2 rounded-xl bg-admin-bg border border-admin-border text-sm" />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-admin-secondary mb-1">Joining Date</label>
                      <input type="date" value={activateForm.joining_date}
                        onChange={(e) => setActivateForm((p) => ({ ...p, joining_date: e.target.value }))}
                        className="w-full px-3 py-2 rounded-xl bg-admin-bg border border-admin-border text-sm" />
                    </div>
                    <div className="flex gap-2 pt-2">
                      <button type="button" onClick={() => { setRejectOnboardingModal(selectedOnboarding); setRejectOnboardingReason(''); }}
                        disabled={busyId === `onb-${selectedOnboarding.id}`}
                        className="flex-1 py-2.5 rounded-xl bg-rose-500/15 text-rose-400 border border-rose-500/30 text-xs font-semibold">
                        Reject
                      </button>
                      <button type="submit"
                        disabled={busyId === `onb-${selectedOnboarding.id}`}
                        className="flex-1 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold">
                        {busyId === `onb-${selectedOnboarding.id}` ? 'Activating...' : 'Approve & Activate'}
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="bg-admin-surface border border-admin-border rounded-2xl p-5 space-y-2 text-xs">
                    <h3 className="text-sm font-bold">Activation Summary</h3>
                    <p>Status: <strong>{selectedOnboarding.status}</strong></p>
                    {selectedOnboarding.created_employee_id && <p>Employee ID: <strong className="font-mono">{selectedOnboarding.created_employee_id}</strong></p>}
                    {selectedOnboarding.office_email && <p>Office Email: <strong>{selectedOnboarding.office_email}</strong></p>}
                  </div>
                )}
              </div>
            </>
          ) : selectedRequest ? (
            /* ─── INLINE AUDIT LOG VIEW (SAME PAGE WITH BACK BUTTON) ─── */
            <>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <button
                    onClick={() => { setSelectedRequest(null); setAuditLogs([]); }}
                    className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-admin-surface border border-admin-border hover:bg-admin-elevated text-sm font-semibold"
                  >
                    <FiArrowLeft size={16} />
                    Back to Requests
                  </button>
                  <div>
                    <h1 className="text-xl font-bold flex items-center gap-2">
                      <FiFileText className="text-admin-accent" />
                      Audit Log — {selectedRequest.employee_name} ({selectedRequest.employee_id})
                    </h1>
                    <p className="text-xs text-admin-secondary mt-0.5">
                      Category: <strong>{selectedRequest.category || selectedRequest.card_label}</strong> • Status:{' '}
                      <strong>{selectedRequest.status}</strong>
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => openAuditLog(selectedRequest)}
                  className="flex items-center gap-2 px-4 py-2 rounded-xl bg-admin-accent text-white text-sm font-medium self-start sm:self-auto"
                >
                  <FiRefreshCw size={15} className={logsLoading ? 'animate-spin' : ''} />
                  Refresh Logs
                </button>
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

              {logsLoading ? (
                <div className="text-center py-12 text-admin-secondary">Loading audit log...</div>
              ) : auditLogs.length === 0 ? (
                <div className="text-center py-12 bg-admin-surface rounded-2xl border border-admin-border text-admin-secondary">
                  No audit log entries recorded for this request yet.
                </div>
              ) : (
                <div className="bg-admin-surface border border-admin-border rounded-2xl overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="bg-admin-bg text-admin-muted text-xs uppercase border-b border-admin-border">
                        <tr>
                          <th className="text-left px-4 py-3">Timestamp</th>
                          <th className="text-left px-4 py-3">Action</th>
                          <th className="text-left px-4 py-3">Actor</th>
                          <th className="text-left px-4 py-3">Notes & Changes</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-admin-border">
                        {auditLogs.map((log) => (
                          <tr key={log.id} className="hover:bg-admin-bg/50 transition">
                            <td className="px-4 py-3.5 text-xs text-admin-muted whitespace-nowrap">
                              <span className="inline-flex items-center gap-1.5">
                                <FiClock size={13} />
                                {new Date(log.created_at).toLocaleString()}
                              </span>
                            </td>
                            <td className="px-4 py-3.5 whitespace-nowrap">
                              <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-admin-accent/15 text-admin-accent2">
                                {log.action}
                              </span>
                            </td>
                            <td className="px-4 py-3.5 text-xs text-admin-secondary whitespace-nowrap">
                              <strong>{log.actor_name || log.actor_id || log.actor_type}</strong>
                              <span className="text-admin-muted ml-1">({log.actor_type})</span>
                            </td>
                            <td className="px-4 py-3.5 text-xs text-admin-secondary">
                              <div className="flex items-center justify-between gap-3">
                                <span>{log.notes || '—'}</span>
                                {((log.old_data && Object.keys(log.old_data).length > 0) ||
                                  (log.new_data && Object.keys(log.new_data).length > 0)) && (
                                  <button
                                    type="button"
                                    onClick={() => setLogDetailModal(log)}
                                    title="View Submitted Details"
                                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-indigo-500/15 text-indigo-400 border border-indigo-500/30 hover:bg-indigo-500/25 text-xs font-semibold shrink-0"
                                  >
                                    <FiEye size={13} /> View
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </>
          ) : (
            /* ─── REQUESTS LIST VIEW ─── */
            <>
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div>
                  <h1 className="text-2xl font-bold flex items-center gap-2">
                    <FiShield className="text-admin-accent" />
                    Employee Profile Requests
                  </h1>
                  <p className="text-sm text-admin-secondary mt-1">
                    {hasHrAccount
                      ? 'Primary queue routed to HR (Admin can override anytime). Click any request to view its audit log.'
                      : 'No active HR account found — routed to Admin. Click any request to view its audit log.'}
                  </p>
                </div>
                <button
                  onClick={loadRequests}
                  className="flex items-center gap-2 px-4 py-2 rounded-xl bg-admin-accent text-white hover:opacity-90 text-sm font-medium self-start sm:self-auto"
                >
                  <FiRefreshCw size={15} className={loading ? 'animate-spin' : ''} />
                  Refresh
                </button>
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
                  {['All', 'Onboarding', 'Pending', 'Shared', 'Submitted', 'Approved', 'Rejected'].map((st) => (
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
                    placeholder="Search employee ID or name..."
                    className="w-full pl-9 pr-3 py-2 rounded-xl bg-admin-bg border border-admin-border text-sm focus:outline-none focus:border-admin-accent"
                  />
                </div>
              </div>

              {/* Onboarding Applications Section */}
              {onboardingApps.length > 0 && (
                <div className="space-y-3">
                  {onboardingApps
                    .filter((app) => !search || (app.name || '').toLowerCase().includes(search.toLowerCase()) || (app.personal_email || '').toLowerCase().includes(search.toLowerCase()))
                    .map((app) => (
                      <div
                        key={`onb-${app.id}`}
                        onClick={() => {
                          setSelectedOnboarding(app);
                          setActivateForm({
                            office_email: app.office_email || '',
                            monthly_salary: app.monthly_salary || '',
                            joining_date: new Date().toISOString().slice(0, 10),
                            review_notes: ''
                          });
                        }}
                        className="bg-admin-surface border border-indigo-500/30 hover:border-indigo-400 transition cursor-pointer rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div>
                          <div className="flex items-center gap-2.5 flex-wrap">
                            <span className="font-bold text-base">{app.name || app.personal_email}</span>
                            <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-indigo-500/15 text-indigo-400 border border-indigo-500/30">
                              Employee Onboarding
                            </span>
                            <span className={`text-xs font-semibold px-2.5 py-0.5 rounded-full border ${
                              app.status === 'Activated'
                                ? STATUS_BADGE.Approved
                                : app.status === 'Submitted'
                                ? STATUS_BADGE.Submitted
                                : STATUS_BADGE.Pending
                            }`}>
                              {app.status}
                            </span>
                          </div>
                          <p className="text-xs text-admin-secondary mt-1">
                            {app.department_name} • {app.job_role} • {app.personal_email}
                            {app.created_employee_id ? ` • ID: ${app.created_employee_id}` : ''}
                          </p>
                        </div>
                        <span className="text-xs font-semibold text-indigo-400">
                          {app.status === 'Submitted' ? 'Review, Add Salary & Activate →' : 'View Details →'}
                        </span>
                      </div>
                    ))}
                </div>
              )}

              {/* Requests List */}
              <div className="space-y-4">
                {loading ? (
                  <div className="text-center py-12 text-admin-secondary">Loading employee requests...</div>
                ) : statusFilter === 'Onboarding' ? (
                  onboardingApps.length === 0 ? (
                    <div className="text-center py-12 bg-admin-surface rounded-2xl border border-admin-border text-admin-secondary">
                      No onboarding employees found.
                    </div>
                  ) : null
                ) : requests.length === 0 ? (
                  <div className="text-center py-12 bg-admin-surface rounded-2xl border border-admin-border text-admin-secondary">
                    No employee profile requests found.
                  </div>
                ) : (
                  <div className="bg-admin-surface border border-admin-border rounded-2xl overflow-hidden">
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead className="bg-admin-bg text-admin-muted text-xs uppercase border-b border-admin-border">
                          <tr>
                            <th className="text-left px-4 py-3">Employee</th>
                            <th className="text-left px-4 py-3">Category & Reason</th>
                            <th className="text-left px-4 py-3">Submitted / Details</th>
                            <th className="text-left px-4 py-3">Status</th>
                            <th className="text-left px-4 py-3">Date</th>
                            <th className="text-right px-4 py-3">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-admin-border">
                          {requests.map((item) => {
                            const isBusy = busyId === item.id;
                            const badgeCls = STATUS_BADGE[item.status] || STATUS_BADGE.Pending;
                            const hasSubmitted = item.submitted_data && Object.keys(item.submitted_data).length > 0;
                            return (
                              <tr
                                key={item.id}
                                onClick={() => openAuditLog(item)}
                                className="hover:bg-admin-bg/60 transition cursor-pointer"
                              >
                                <td className="px-4 py-3.5 whitespace-nowrap">
                                  <div className="font-bold text-admin-text">{item.employee_name}</div>
                                  <div className="text-xs text-admin-muted font-mono">
                                    {item.employee_id}{item.department_name ? ` • ${item.department_name}` : ''}
                                  </div>
                                </td>
                                <td className="px-4 py-3.5 max-w-xs">
                                  <div className="text-xs font-semibold text-admin-text">{item.category || item.card_label}</div>
                                  {item.reason && (
                                    <div className="text-xs text-admin-secondary truncate" title={item.reason}>
                                      {item.reason}
                                    </div>
                                  )}
                                </td>
                                <td className="px-4 py-3.5 max-w-xs text-xs text-admin-secondary truncate">
                                  {item.status === 'Approved' && hasSubmitted
                                    ? 'Verified & applied — click View icon'
                                    : hasSubmitted || item.status === 'Submitted'
                                    ? 'Form submitted — click View icon to review'
                                    : item.requested_changes && Object.keys(item.requested_changes).length > 0
                                    ? `${Object.keys(item.requested_changes).length} field(s) requested`
                                    : 'Waiting for employee submission'}
                                </td>
                                <td className="px-4 py-3.5 whitespace-nowrap">
                                  <span className={`text-xs font-semibold px-2.5 py-0.5 rounded-full border ${badgeCls}`}>
                                    {item.status}
                                  </span>
                                </td>
                                <td className="px-4 py-3.5 text-xs text-admin-muted whitespace-nowrap">
                                  {item.created_at ? new Date(item.created_at).toLocaleString() : '—'}
                                </td>
                                <td
                                  className="px-4 py-3.5 whitespace-nowrap text-right"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <div className="inline-flex items-center gap-1.5">
                                    {(item.status === 'Submitted' || (hasSubmitted && item.status === 'Approved')) && (
                                      <button
                                        onClick={() => setViewSubmissionModal(item)}
                                        title="View Submitted Form"
                                        className="p-2 rounded-lg bg-indigo-500/15 text-indigo-400 border border-indigo-500/30 hover:bg-indigo-500/25"
                                      >
                                        <FiEye size={14} />
                                      </button>
                                    )}
                                    {(item.status === 'Pending' || item.status === 'Shared') && (
                                      <button
                                        disabled={isBusy}
                                        onClick={() => handleShare(item)}
                                        title="Share OTP Link"
                                        className="p-2 rounded-lg bg-blue-500/15 text-blue-400 border border-blue-500/30 hover:bg-blue-500/25"
                                      >
                                        <FiShare2 size={14} />
                                      </button>
                                    )}
                                    {item.status !== 'Approved' && item.status !== 'Rejected' && (
                                      <button
                                        disabled={isBusy}
                                        onClick={() => { setRejectModal(item); setRejectReason(''); }}
                                        title="Revoke & Reject with Reason"
                                        className="p-2 rounded-lg bg-rose-500/15 text-rose-400 border border-rose-500/30 hover:bg-rose-500/25"
                                      >
                                        <FiXCircle size={14} />
                                      </button>
                                    )}
                                    <button
                                      onClick={() => openAuditLog(item)}
                                      title="View Audit Log"
                                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-admin-bg border border-admin-border hover:bg-admin-elevated text-xs font-semibold"
                                    >
                                      <FiClock size={13} />
                                      Log
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            </>
          )}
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
            <h3 className="text-lg font-bold">Reject Request ({rejectModal.employee_name})</h3>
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

      {/* View Submitted Form Modal */}
      {viewSubmissionModal && (() => {
        const dataObj =
          viewSubmissionModal.submitted_data && Object.keys(viewSubmissionModal.submitted_data).length > 0
            ? viewSubmissionModal.submitted_data
            : viewSubmissionModal.requested_changes || {};
        const photoUrl = dataObj.photo_url || dataObj.profile_photo;
        const docLinks = [
          { label: 'PAN Card', url: dataObj.pan_card_url || dataObj.pan_card_file },
          { label: 'Aadhaar Card', url: dataObj.aadhar_card_url || dataObj.aadhar_card_file },
          { label: 'Bank Passbook', url: dataObj.bank_passbook_url || dataObj.bank_passbook_file },
        ].filter((d) => typeof d.url === 'string' && (d.url.startsWith('/api/') || d.url.startsWith('http') || d.url.startsWith('data:')));
        const textEntries = Object.entries(dataObj).filter(
          ([k, v]) =>
            v !== null &&
            v !== undefined &&
            v !== '' &&
            !['photo_url', 'profile_photo', 'pan_card_url', 'pan_card_file', 'aadhar_card_url', 'aadhar_card_file', 'bank_passbook_url', 'bank_passbook_file'].includes(k)
        );
        return (
          <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
            <div className="bg-admin-surface border border-admin-border rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-4">
              <div className="flex items-center justify-between border-b border-admin-border pb-3">
                <div>
                  <h3 className="text-lg font-bold">Submitted Profile Form — {viewSubmissionModal.employee_name} ({viewSubmissionModal.employee_id})</h3>
                  <p className="text-xs text-admin-secondary mt-0.5">
                    {viewSubmissionModal.request_number} • Status: <strong>{viewSubmissionModal.status}</strong>
                  </p>
                </div>
                <button onClick={() => setViewSubmissionModal(null)} className="p-1.5 rounded-lg text-admin-secondary hover:text-admin-text">
                  <FiX size={18} />
                </button>
              </div>

              {photoUrl && (
                <div className="flex items-center gap-3 p-3 rounded-xl bg-admin-bg border border-admin-border">
                  <img src={resolveFileUrl(photoUrl)} alt="Employee" className="w-16 h-16 rounded-xl object-cover border border-admin-border" />
                  <div className="text-xs">
                    <p className="font-semibold text-admin-text">Profile Photo</p>
                    <a href={resolveFileUrl(photoUrl)} target="_blank" rel="noreferrer" className="text-indigo-400 hover:underline inline-flex items-center gap-1 mt-0.5">
                      <FiExternalLink size={12} /> Open Full Image
                    </a>
                  </div>
                </div>
              )}

              {textEntries.length === 0 ? (
                <div className="p-6 text-center rounded-xl bg-admin-bg border border-admin-border text-xs text-admin-secondary">
                  No submitted details yet.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 rounded-xl bg-admin-bg border border-admin-border text-xs">
                  {textEntries.map(([k, v]) => (
                    <div key={k} className={k.includes('address') ? 'sm:col-span-2' : ''}>
                      <span className="text-admin-muted uppercase block">{k.replace(/_/g, ' ')}</span>
                      <span className="font-semibold text-admin-text break-words">{typeof v === 'object' ? JSON.stringify(v) : String(v)}</span>
                    </div>
                  ))}
                </div>
              )}

              {docLinks.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-bold uppercase text-admin-muted">Attached Documents</p>
                  <div className="flex flex-wrap gap-2">
                    {docLinks.map((d) => (
                      <a
                        key={d.label}
                        href={resolveFileUrl(d.url)}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-admin-bg border border-admin-border text-xs font-semibold text-indigo-400 hover:border-indigo-400"
                      >
                        <FiExternalLink size={13} /> View {d.label}
                      </a>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-admin-border">
                {viewSubmissionModal.status !== 'Approved' && viewSubmissionModal.status !== 'Rejected' && (
                  <>
                    <button
                      disabled={busyId === viewSubmissionModal.id}
                      onClick={() => {
                        const target = viewSubmissionModal;
                        setViewSubmissionModal(null);
                        setRejectModal(target);
                        setRejectReason('');
                      }}
                      className="px-4 py-2 rounded-xl bg-rose-500/15 text-rose-400 border border-rose-500/30 text-xs font-semibold"
                    >
                      Reject
                    </button>
                    <button
                      disabled={busyId === viewSubmissionModal.id}
                      onClick={async () => {
                        const target = viewSubmissionModal;
                        setViewSubmissionModal(null);
                        await handleApprove(target);
                      }}
                      className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold"
                    >
                      Verify & Apply
                    </button>
                  </>
                )}
                <button
                  onClick={() => setViewSubmissionModal(null)}
                  className="px-4 py-2 rounded-xl bg-admin-bg border border-admin-border text-xs font-semibold"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Audit Log Details Pop-Up Modal */}
      {logDetailModal && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-admin-surface border border-admin-border rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-admin-border pb-3">
              <div>
                <h3 className="text-lg font-bold">Submitted Details — {logDetailModal.action}</h3>
                <p className="text-xs text-admin-secondary mt-0.5">
                  {logDetailModal.actor_name || logDetailModal.actor_id || logDetailModal.actor_type} •{' '}
                  {new Date(logDetailModal.created_at).toLocaleString()}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLogDetailModal(null)}
                className="p-1.5 rounded-lg text-admin-secondary hover:text-admin-text"
              >
                <FiX size={18} />
              </button>
            </div>
            {logDetailModal.notes && (
              <p className="text-xs text-admin-secondary">{logDetailModal.notes}</p>
            )}
            {renderDiffTable(logDetailModal.old_data, logDetailModal.new_data)}
            <div className="flex justify-end pt-2 border-t border-admin-border">
              <button
                type="button"
                onClick={() => setLogDetailModal(null)}
                className="px-4 py-2 rounded-xl bg-admin-bg border border-admin-border text-xs font-semibold"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reject Onboarding Modal */}
      {rejectOnboardingModal && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-admin-surface border border-admin-border rounded-2xl max-w-md w-full p-6 space-y-4">
            <h3 className="text-lg font-bold">Reject Onboarding ({rejectOnboardingModal.name || rejectOnboardingModal.personal_email})</h3>
            <textarea
              rows={3}
              value={rejectOnboardingReason}
              onChange={(e) => setRejectOnboardingReason(e.target.value)}
              placeholder="Enter reason for rejection..."
              className="w-full p-3 rounded-xl bg-admin-bg border border-admin-border text-sm focus:outline-none focus:border-admin-accent"
            />
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setRejectOnboardingModal(null)}
                className="px-4 py-2 rounded-xl bg-admin-bg border border-admin-border text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                disabled={busyId === `onb-${rejectOnboardingModal.id}`}
                onClick={() => handleRejectOnboarding(rejectOnboardingModal, rejectOnboardingReason)}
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
