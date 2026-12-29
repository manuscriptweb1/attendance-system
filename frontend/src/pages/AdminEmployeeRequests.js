import React, { useState, useEffect, useCallback } from 'react';
import Sidebar from '../components/Sidebar';
import api from '../services/api';
import {
  FiSearch, FiShare2, FiXCircle, FiClock,
  FiRefreshCw, FiCopy, FiExternalLink, FiShield, FiArrowLeft, FiFileText, FiEye, FiX,
  FiCheckCircle, FiCalendar, FiTrash2
} from 'react-icons/fi';

const format24To12Hour = (time24) => {
  if (!time24 || typeof time24 !== 'string') return time24 || '';
  const [hStr, mStr] = time24.trim().split(':');
  const h = parseInt(hStr, 10);
  if (Number.isNaN(h)) return time24;
  const ampm = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 || 12;
  return `${h12}:${(mStr || '00').slice(0, 2)} ${ampm}`;
};

const formatDatePretty = (ymd) => {
  if (!ymd || typeof ymd !== 'string') return ymd || '-';
  const clean = ymd.slice(0, 10);
  const d = new Date(`${clean}T00:00:00`);
  if (Number.isNaN(d.getTime())) return clean;
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
};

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
  Cancelled: 'bg-slate-500/15 text-slate-400 border-slate-500/30',
};

const REQUEST_TYPE_BADGE = {
  leave: 'bg-rose-500/15 text-rose-500 border-rose-500/30',
  half_day: 'bg-amber-500/15 text-amber-500 border-amber-500/30',
  permission: 'bg-sky-500/15 text-sky-500 border-sky-500/30',
  cancel_request: 'bg-purple-500/15 text-purple-500 border-purple-500/30',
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
  const [approveModal, setApproveModal] = useState(null);
  const [approveReason, setApproveReason] = useState('');
  const [rejectModal, setRejectModal] = useState(null);
  const [rejectReason, setRejectReason] = useState('');
  const [viewSubmissionModal, setViewSubmissionModal] = useState(null);
  const [inlineReviewReason, setInlineReviewReason] = useState('');
  const [inlineReviewError, setInlineReviewError] = useState('');
  const [logDetailModal, setLogDetailModal] = useState(null);
  const [rejectOnboardingModal, setRejectOnboardingModal] = useState(null);
  const [rejectOnboardingReason, setRejectOnboardingReason] = useState('');
  const [revokeOnboardingModal, setRevokeOnboardingModal] = useState(null);
  const [revokeOnboardingReason, setRevokeOnboardingReason] = useState('');
  const [sendCorrectionModal, setSendCorrectionModal] = useState(null);
  const [sendCorrectionReason, setSendCorrectionReason] = useState('');
  const [deleteOnboardingModal, setDeleteOnboardingModal] = useState(null);

  // Onboarding Applications state
  const [onboardingApps, setOnboardingApps] = useState([]);
  const [nextEmployeeId, setNextEmployeeId] = useState('');
  const [selectedOnboarding, setSelectedOnboarding] = useState(null);
  const [salaryMode, setSalaryMode] = useState('monthly'); // 'monthly' | 'annual'
  const [activateErrors, setActivateErrors] = useState({});
  const [activateForm, setActivateForm] = useState({
    office_email: '',
    monthly_salary: '',
    annual_salary: '',
    basic_salary: '',
    hra: '',
    special_allowance: '',
    professional_tax: '0',
    tds: '0',
    staff_advance: '0',
    joining_date: new Date().toISOString().slice(0, 10),
    review_notes: ''
  });

  // Leave / Half-Day / Permission Requests state
  const [activeSection, setActiveSection] = useState('attendance_requests'); // 'attendance_requests' | 'profile_requests'
  const [leaveRequests, setLeaveRequests] = useState([]);
  const [leaveTypeFilter, setLeaveTypeFilter] = useState('all');
  const [leaveStatusFilter, setLeaveStatusFilter] = useState('all');
  const [reviewModal, setReviewModal] = useState(null); // { item, action: 'approve' | 'reject' }
  const [reviewComments, setReviewComments] = useState('');
  const [viewLeaveRequest, setViewLeaveRequest] = useState(null);

  // Inline Audit Log View state (same page with Back button)
  const [selectedRequest, setSelectedRequest] = useState(null);
  const [auditLogs, setAuditLogs] = useState([]);
  const [logsLoading, setLogsLoading] = useState(false);

  // Selection & Pagination state for both tables (default 20 records)
  const [selectedLeaveIds, setSelectedLeaveIds] = useState([]);
  const [leavePage, setLeavePage] = useState(1);
  const [leavePageSize, setLeavePageSize] = useState(20);
  const [selectedProfileIds, setSelectedProfileIds] = useState([]);
  const [profilePage, setProfilePage] = useState(1);
  const [profilePageSize, setProfilePageSize] = useState(20);
  const [bulkDeleteModal, setBulkDeleteModal] = useState(null); // { type: 'leave' | 'profile', ids: number[] }
  const [bulkDeleting, setBulkDeleting] = useState(false);

  const showToast = (type, message) => {
    setToast({ type, message });
    setTimeout(() => setToast(null), 4500);
  };

  const loadRequests = useCallback(async () => {
    try {
      setLoading(true);
      const [reqRes, onbRes, leaveRes] = await Promise.all([
        api.get('/profile-update-requests', { params: { status: statusFilter, search } }),
        api.get('/employee-onboarding').catch(() => ({ data: { applications: [] } })),
        api.get('/requests/admin', { params: { status: leaveStatusFilter, request_type: leaveTypeFilter, search } }).catch(() => ({ data: { requests: [] } }))
      ]);
      if (reqRes.data?.success) {
        setRequests(reqRes.data.requests || []);
        setHasHrAccount(Boolean(reqRes.data.hasHrAccount));
      }
      if (onbRes.data?.success) {
        setOnboardingApps(onbRes.data.applications || []);
        if (onbRes.data.nextEmployeeId) setNextEmployeeId(onbRes.data.nextEmployeeId);
      }
      if (leaveRes.data?.success) {
        setLeaveRequests(leaveRes.data.requests || []);
      }
    } catch (err) {
      showToast('error', err.response?.data?.message || 'Failed to load employee requests.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, search, leaveStatusFilter, leaveTypeFilter]);

  useEffect(() => {
    loadRequests();
  }, [loadRequests]);

  useEffect(() => {
    setLeavePage(1);
    setSelectedLeaveIds([]);
  }, [leaveTypeFilter, leaveStatusFilter, search, leavePageSize]);

  useEffect(() => {
    setProfilePage(1);
    setSelectedProfileIds([]);
  }, [statusFilter, search, profilePageSize]);

  const handleBulkDeleteConfirm = async () => {
    if (!bulkDeleteModal?.ids?.length) return;
    try {
      setBulkDeleting(true);
      const endpoint =
        bulkDeleteModal.type === 'leave'
          ? '/requests/bulk-delete'
          : '/profile-update-requests/bulk-delete';
      const res = await api.post(endpoint, { ids: bulkDeleteModal.ids });
      if (res.data?.success) {
        showToast('success', res.data.message || `${bulkDeleteModal.ids.length} record(s) deleted.`);
        if (bulkDeleteModal.type === 'leave') setSelectedLeaveIds([]);
        else setSelectedProfileIds([]);
        setBulkDeleteModal(null);
        loadRequests();
        window.dispatchEvent(new Event('employee-requests-updated'));
      } else {
        showToast('error', res.data?.message || 'Failed to delete selected records.');
      }
    } catch (err) {
      showToast('error', err.response?.data?.message || 'Failed to delete selected records.');
    } finally {
      setBulkDeleting(false);
    }
  };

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

  const handleReviewLeaveRequest = async () => {
    if (!reviewModal?.item) return;
    const { item, action } = reviewModal;
    if (!reviewComments.trim()) {
      showToast('error', `Please enter a reason for ${action === 'approve' ? 'approving' : 'rejecting'} this request.`);
      return;
    }
    try {
      setBusyId(item.id);
      const res = await api.put(`/requests/${item.id}/review`, {
        action,
        comments: reviewComments.trim(),
      });
      if (res.data?.success) {
        setReviewModal(null);
        setReviewComments('');
        showToast('success', res.data.message || `Request ${action}d.`);
        loadRequests();
        window.dispatchEvent(new Event('employee-requests-updated'));
      } else {
        showToast('error', res.data?.message || 'Could not update request.');
      }
    } catch (err) {
      showToast('error', err.response?.data?.message || 'Failed to update request.');
    } finally {
      setBusyId(null);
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

  const handleApproveSubmit = async () => {
    if (!approveModal) return;
    if (!approveReason.trim()) {
      showToast('error', 'Please enter a reason for approving this request.');
      return;
    }
    try {
      setBusyId(approveModal.id);
      const res = await api.post(`/profile-update-requests/${approveModal.id}/approve`, {
        review_notes: approveReason.trim()
      });
      if (res.data?.success) {
        showToast('success', res.data.message);
        const targetId = approveModal.id;
        setApproveModal(null);
        setApproveReason('');
        loadRequests();
        if (selectedRequest?.id === targetId) openAuditLog({ ...selectedRequest, status: 'Approved' });
      }
    } catch (err) {
      showToast('error', err.response?.data?.message || 'Failed to approve request.');
    } finally {
      setBusyId(null);
    }
  };

  const handleRejectSubmit = async () => {
    if (!rejectModal) return;
    if (!rejectReason.trim()) {
      showToast('error', 'Please enter a reason for rejecting this request.');
      return;
    }
    try {
      setBusyId(rejectModal.id);
      const res = await api.post(`/profile-update-requests/${rejectModal.id}/reject`, {
        review_notes: rejectReason.trim()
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

  const handleSalaryAmountChange = (mode, rawVal) => {
    const num = Number(rawVal || 0);
    const monthly = mode === 'annual' ? Number((num / 12).toFixed(2)) : num;
    const annual = mode === 'annual' ? num : Number((num * 12).toFixed(2));
    const basic = monthly > 0 ? Number((monthly * 0.5).toFixed(2)) : '';
    const hra = monthly > 0 ? Number((monthly * 0.2).toFixed(2)) : '';
    const special = monthly > 0 ? Number((monthly - Number(basic || 0) - Number(hra || 0)).toFixed(2)) : '';
    setActivateForm((p) => ({
      ...p,
      monthly_salary: mode === 'monthly' ? rawVal : (monthly > 0 ? String(monthly) : ''),
      annual_salary: mode === 'annual' ? rawVal : (annual > 0 ? String(annual) : ''),
      basic_salary: basic !== '' ? String(basic) : '',
      hra: hra !== '' ? String(hra) : '',
      special_allowance: special !== '' ? String(special) : ''
    }));
    setActivateErrors((p) => ({ ...p, monthly_salary: '', annual_salary: '', basic_salary: '', hra: '', special_allowance: '' }));
  };

  const handleActivateOnboarding = async (e) => {
    e.preventDefault();
    if (!selectedOnboarding) return;
    const errs = {};
    const email = String(activateForm.office_email || '').trim().toLowerCase();
    if (!email) errs.office_email = 'Office Email is required.';
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errs.office_email = 'Please enter a valid Office Email address.';
    else if (email === String(selectedOnboarding.personal_email || '').trim().toLowerCase()) {
      errs.office_email = 'Office Email must be different from Personal Email.';
    }

    const mSal = Number(activateForm.monthly_salary || 0);
    const aSal = Number(activateForm.annual_salary || 0);
    if (salaryMode === 'monthly') {
      if (!activateForm.monthly_salary || Number.isNaN(mSal) || mSal <= 0) {
        errs.monthly_salary = 'Monthly Gross Salary must be greater than 0.';
      }
    } else {
      if (!activateForm.annual_salary || Number.isNaN(aSal) || aSal <= 0) {
        errs.annual_salary = 'Annual Gross Salary must be greater than 0.';
      }
    }

    ['basic_salary', 'hra', 'special_allowance', 'professional_tax', 'tds', 'staff_advance'].forEach((k) => {
      if (activateForm[k] !== '' && Number(activateForm[k]) < 0) {
        errs[k] = 'Value cannot be negative.';
      }
    });
    if (!activateForm.joining_date) {
      errs.joining_date = 'Joining Date is required.';
    }

    if (Object.keys(errs).length > 0) {
      setActivateErrors(errs);
      return;
    }
    setActivateErrors({});

    try {
      setBusyId(`onb-${selectedOnboarding.id}`);
      const res = await api.post(`/employee-onboarding/${selectedOnboarding.id}/activate`, {
        office_email: email,
        monthly_salary: mSal,
        basic_salary: activateForm.basic_salary ? Number(activateForm.basic_salary) : undefined,
        hra: activateForm.hra ? Number(activateForm.hra) : undefined,
        special_allowance: activateForm.special_allowance ? Number(activateForm.special_allowance) : undefined,
        professional_tax: Number(activateForm.professional_tax || 0),
        tds: Number(activateForm.tds || 0),
        staff_advance: Number(activateForm.staff_advance || 0),
        joining_date: activateForm.joining_date,
        review_notes: activateForm.review_notes
      });
      if (res.data?.success) {
        showToast('success', res.data.message);
        setSelectedOnboarding(null);
        loadRequests();
      } else {
        showToast('error', res.data?.message || 'Failed to activate employee.');
      }
    } catch (err) {
      const msg = err.response?.data?.message || 'Failed to activate employee.';
      if (/email/i.test(msg)) setActivateErrors((p) => ({ ...p, office_email: msg }));
      else if (/salary/i.test(msg)) setActivateErrors((p) => ({ ...p, monthly_salary: msg, annual_salary: msg }));
      showToast('error', msg);
    } finally {
      setBusyId(null);
    }
  };

  const handleSendCorrectionOnboarding = async (app, reasonText = '') => {
    if (!app) return;
    const clean = reasonText.trim();
    if (!clean) {
      showToast('error', 'Please enter a reason for sending correction.');
      return;
    }
    try {
      setBusyId(`onb-corr-${app.id}`);
      const res = await api.post(`/employee-onboarding/${app.id}/send-correction`, {
        correction_reason: clean
      });
      if (res.data?.success) {
        showToast('success', res.data.message || 'Correction request sent to candidate.');
        setSendCorrectionModal(null);
        setSendCorrectionReason('');
        setSelectedOnboarding(null);
        loadRequests();
      } else {
        showToast('error', res.data?.message || 'Failed to send correction request.');
      }
    } catch (err) {
      showToast('error', err.response?.data?.message || 'Failed to send correction request.');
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

  const handleRevokeOnboarding = async (app, reasonText = '') => {
    try {
      setBusyId(`onb-${app.id}`);
      const res = await api.post(`/employee-onboarding/${app.id}/revoke`, {
        review_notes: reasonText.trim() || 'Revoked by HR/Admin'
      });
      if (res.data?.success) {
        showToast('success', res.data.message || 'Onboarding link has been revoked.');
        setSelectedOnboarding(null);
        setRevokeOnboardingModal(null);
        setRevokeOnboardingReason('');
        loadRequests();
      } else {
        showToast('error', res.data?.message || 'Failed to revoke onboarding link.');
      }
    } catch (err) {
      showToast('error', err.response?.data?.message || 'Failed to revoke onboarding link.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteOnboarding = async (app) => {
    if (!app) return;
    try {
      setBusyId(`onb-del-${app.id}`);
      const res = await api.delete(`/employee-onboarding/${app.id}`);
      if (res.data?.success) {
        showToast('success', res.data.message || 'Revoked onboarding form deleted.');
        setDeleteOnboardingModal(null);
        if (selectedOnboarding?.id === app.id) setSelectedOnboarding(null);
        loadRequests();
      } else {
        showToast('error', res.data?.message || 'Failed to delete onboarding form.');
      }
    } catch (err) {
      showToast('error', err.response?.data?.message || 'Failed to delete onboarding form.');
    } finally {
      setBusyId(null);
    }
  };

  const parseOnboardingDocs = (raw) => {
    if (!raw) return [];
    if (Array.isArray(raw)) return raw;
    if (typeof raw === 'string') {
      try {
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed : [];
      } catch {
        return [];
      }
    }
    return [];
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
                      {selectedOnboarding.onboarding_number && (
                        <span className="text-xs font-mono font-bold px-2.5 py-0.5 rounded-full bg-admin-surface border border-admin-border text-admin-text">
                          {selectedOnboarding.onboarding_number}
                        </span>
                      )}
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
                <div className="lg:col-span-2 space-y-4 text-xs">
                  {/* Top Candidate Image & Summary Banner */}
                  <div className="bg-admin-surface border border-admin-border rounded-2xl p-5 flex items-center gap-4 flex-wrap">
                    {selectedOnboarding.photo_temp_path ? (
                      <a
                        href={resolveFileUrl(selectedOnboarding.photo_temp_path)}
                        target="_blank"
                        rel="noreferrer"
                        className="shrink-0 group relative"
                        title="Click to view full photo"
                      >
                        <img
                          src={resolveFileUrl(selectedOnboarding.photo_temp_path)}
                          alt={selectedOnboarding.name || 'Candidate'}
                          className="w-20 h-20 rounded-2xl object-cover border-2 border-indigo-500/40 group-hover:border-indigo-400 transition"
                        />
                      </a>
                    ) : (
                      <div className="w-20 h-20 rounded-2xl bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center text-indigo-400 font-bold text-xl shrink-0">
                        {(selectedOnboarding.name || selectedOnboarding.personal_email || 'C').slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h2 className="text-base font-bold text-admin-text">{selectedOnboarding.name || selectedOnboarding.personal_email}</h2>
                        <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${
                          selectedOnboarding.status === 'Activated'
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : selectedOnboarding.status === 'Send Correction'
                            ? 'bg-slate-900 text-white border-slate-900'
                            : selectedOnboarding.status === 'Submitted'
                            ? 'bg-indigo-600 text-white border-indigo-600'
                            : selectedOnboarding.status === 'Revoked' || selectedOnboarding.status === 'Rejected'
                            ? 'bg-rose-600 text-white border-rose-600'
                            : 'bg-slate-700 text-white border-slate-700'
                        }`}>
                          {selectedOnboarding.status}
                        </span>
                      </div>
                      <p className="text-admin-secondary mt-1">
                        {selectedOnboarding.department_name} • {selectedOnboarding.job_role}
                        {selectedOnboarding.onboarding_number ? ` • ${selectedOnboarding.onboarding_number}` : ''}
                      </p>
                      {selectedOnboarding.photo_temp_path && (
                        <a
                          href={resolveFileUrl(selectedOnboarding.photo_temp_path)}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-indigo-400 hover:underline font-semibold mt-1"
                        >
                          <FiExternalLink size={11} /> Open Full Profile Photo
                        </a>
                      )}
                    </div>
                  </div>

                  {/* 1. Personal Info */}
                  <div className="bg-admin-surface border border-admin-border rounded-2xl p-5">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-indigo-400 mb-3">1. Personal Information</h3>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                      <div><p className="text-admin-muted uppercase">Full Name</p><p className="font-semibold mt-0.5">{selectedOnboarding.name || '—'}</p></div>
                      <div><p className="text-admin-muted uppercase">Date of Birth</p><p className="font-semibold mt-0.5">{selectedOnboarding.date_of_birth ? String(selectedOnboarding.date_of_birth).slice(0, 10) : '—'}</p></div>
                      <div><p className="text-admin-muted uppercase">Gender</p><p className="font-semibold mt-0.5">{selectedOnboarding.gender || '—'}</p></div>
                      <div><p className="text-admin-muted uppercase">Blood Group</p><p className="font-semibold mt-0.5">{selectedOnboarding.blood_group || '—'}</p></div>
                      <div><p className="text-admin-muted uppercase">Marital Status</p><p className="font-semibold mt-0.5">{selectedOnboarding.marital_status || '—'}</p></div>
                    </div>
                  </div>

                  {/* 2. Contact Info */}
                  <div className="bg-admin-surface border border-admin-border rounded-2xl p-5">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-indigo-400 mb-3">2. Contact Information</h3>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <div><p className="text-admin-muted uppercase">Personal Email</p><p className="font-semibold mt-0.5 break-all">{selectedOnboarding.personal_email || '—'}</p></div>
                      <div><p className="text-admin-muted uppercase">Mobile Number</p><p className="font-semibold mt-0.5">{selectedOnboarding.mobile || '—'}</p></div>
                      <div><p className="text-admin-muted uppercase">Alternate Phone</p><p className="font-semibold mt-0.5">{selectedOnboarding.alternate_phone_number || '—'}</p></div>
                    </div>
                  </div>

                  {/* 3. Emergency Contact */}
                  <div className="bg-admin-surface border border-admin-border rounded-2xl p-5">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-indigo-400 mb-3">3. Emergency Contact</h3>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <div><p className="text-admin-muted uppercase">Contact Name</p><p className="font-semibold mt-0.5">{selectedOnboarding.emergency_contact_name || '—'}</p></div>
                      <div><p className="text-admin-muted uppercase">Contact Phone</p><p className="font-semibold mt-0.5">{selectedOnboarding.emergency_contact_phone || '—'}</p></div>
                      <div><p className="text-admin-muted uppercase">Relationship</p><p className="font-semibold mt-0.5">{selectedOnboarding.emergency_contact_relation || '—'}</p></div>
                    </div>
                  </div>

                  {/* 4. Address */}
                  <div className="bg-admin-surface border border-admin-border rounded-2xl p-5">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-indigo-400 mb-3">4. Address</h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div><p className="text-admin-muted uppercase">Current Address</p><p className="font-semibold mt-0.5 break-words">{selectedOnboarding.current_address || '—'}</p></div>
                      <div><p className="text-admin-muted uppercase">Permanent Address</p><p className="font-semibold mt-0.5 break-words">{selectedOnboarding.permanent_address || '—'}</p></div>
                    </div>
                  </div>

                  {/* 5. Experience & Education */}
                  <div className="bg-admin-surface border border-admin-border rounded-2xl p-5">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-indigo-400 mb-3">5. Experience &amp; Education</h3>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <div><p className="text-admin-muted uppercase">Highest Qualification</p><p className="font-semibold mt-0.5">{selectedOnboarding.qualification || '—'}</p></div>
                      <div><p className="text-admin-muted uppercase">Experience (Years)</p><p className="font-semibold mt-0.5">{selectedOnboarding.experience_years || '—'}</p></div>
                      <div><p className="text-admin-muted uppercase">Previous Company</p><p className="font-semibold mt-0.5">{selectedOnboarding.previous_company || '—'}</p></div>
                    </div>
                  </div>

                  {/* 6. Govt Identity */}
                  <div className="bg-admin-surface border border-admin-border rounded-2xl p-5">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-indigo-400 mb-3">6. Govt Identity</h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div><p className="text-admin-muted uppercase">PAN Number</p><p className="font-mono font-semibold mt-0.5">{selectedOnboarding.pan_card_number || '—'}</p></div>
                      <div><p className="text-admin-muted uppercase">Aadhaar Number</p><p className="font-mono font-semibold mt-0.5">{selectedOnboarding.aadhar_card_number || '—'}</p></div>
                    </div>
                  </div>

                  {/* 7. Bank Details */}
                  <div className="bg-admin-surface border border-admin-border rounded-2xl p-5">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-indigo-400 mb-3">7. Bank Details</h3>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                      <div><p className="text-admin-muted uppercase">Bank Name</p><p className="font-semibold mt-0.5">{selectedOnboarding.bank_name || '—'}</p></div>
                      <div><p className="text-admin-muted uppercase">Account Holder Name</p><p className="font-semibold mt-0.5">{selectedOnboarding.account_holder_name || '—'}</p></div>
                      <div><p className="text-admin-muted uppercase">Account Number</p><p className="font-mono font-semibold mt-0.5">{selectedOnboarding.account_number || '—'}</p></div>
                      <div><p className="text-admin-muted uppercase">IFSC Code</p><p className="font-mono font-semibold mt-0.5">{selectedOnboarding.ifsc_code || '—'}</p></div>
                      <div><p className="text-admin-muted uppercase">Bank Branch / Address</p><p className="font-semibold mt-0.5">{selectedOnboarding.bank_address || '—'}</p></div>
                      <div><p className="text-admin-muted uppercase">UPI ID</p><p className="font-mono font-semibold mt-0.5">{selectedOnboarding.upi_id || '—'}</p></div>
                    </div>
                  </div>

                  {/* 8. Profile Photo & Uploaded Documents */}
                  <div className="bg-admin-surface border border-admin-border rounded-2xl p-5 space-y-4">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-indigo-400">8. Profile Photo &amp; Uploaded Documents</h3>
                    {(() => {
                      const docs = parseOnboardingDocs(selectedOnboarding.documents_temp_json);
                      const hasPhoto = Boolean(selectedOnboarding.photo_temp_path);
                      return (
                        <div className="space-y-3">
                          <div>
                            <p className="text-admin-muted uppercase mb-1.5">Profile Photo</p>
                            {hasPhoto ? (
                              <a
                                href={resolveFileUrl(selectedOnboarding.photo_temp_path)}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-2.5 p-2 rounded-xl border border-admin-border bg-admin-bg hover:border-admin-accent transition"
                              >
                                <img
                                  src={resolveFileUrl(selectedOnboarding.photo_temp_path)}
                                  alt="Applicant"
                                  className="w-12 h-12 rounded-lg object-cover border border-admin-border"
                                />
                                <span className="text-xs font-semibold text-indigo-400 pr-2 inline-flex items-center gap-1">
                                  <FiExternalLink size={12} /> View Full Photo
                                </span>
                              </a>
                            ) : (
                              <p className="text-admin-secondary italic">No profile photo uploaded yet.</p>
                            )}
                          </div>
                          <div className="pt-2 border-t border-admin-border">
                            <p className="text-admin-muted uppercase mb-1.5">Uploaded Documents ({docs.length})</p>
                            {docs.length > 0 ? (
                              <div className="flex flex-wrap gap-2.5">
                                {docs.map((doc, idx) => {
                                  const fileUrl = resolveFileUrl(doc.tempUrl || doc.url || doc.path || doc.file_url || '');
                                  return (
                                    <a
                                      key={idx}
                                      href={fileUrl}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-admin-border bg-admin-bg text-xs font-semibold text-indigo-400 hover:border-indigo-400 transition"
                                    >
                                      <FiExternalLink size={13} />
                                      {doc.name || doc.originalname || `Document ${idx + 1}`}
                                    </a>
                                  );
                                })}
                              </div>
                            ) : (
                              <p className="text-admin-secondary italic">No documents uploaded yet.</p>
                            )}
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                </div>

                {selectedOnboarding.status === 'Submitted' ? (
                  <form noValidate onSubmit={handleActivateOnboarding} className="bg-admin-surface border border-admin-border rounded-2xl p-5 space-y-4">
                    <h3 className="text-base font-bold">Activate Employee Account</h3>
                    {nextEmployeeId && (
                      <div className="px-3 py-2 rounded-xl bg-indigo-500/10 border border-indigo-500/30 text-xs flex items-center justify-between">
                        <span className="text-admin-secondary font-medium">Assigned Employee ID (Auto):</span>
                        <span className="font-mono font-bold text-indigo-400">{nextEmployeeId}</span>
                      </div>
                    )}
                    <p className="text-xs text-admin-secondary">
                      Assign Office Email, Salary &amp; Payroll Taxes to activate employee into the Employees table and email credentials.
                    </p>
                    <div>
                      <label className="block text-xs font-semibold text-admin-secondary mb-1">Office Email *</label>
                      <input type="email" value={activateForm.office_email}
                        onChange={(e) => {
                          setActivateForm((p) => ({ ...p, office_email: e.target.value }));
                          if (activateErrors.office_email) setActivateErrors((p) => ({ ...p, office_email: '' }));
                        }}
                        placeholder="name@mstechnomedia.com"
                        className={`w-full px-3 py-2 rounded-xl bg-admin-bg border text-sm ${activateErrors.office_email ? 'border-rose-500' : 'border-admin-border'}`} />
                      {activateErrors.office_email && <p className="text-xs font-semibold text-rose-400 mt-1">{activateErrors.office_email}</p>}
                    </div>

                    {/* Salary Mode Toggle: Monthly vs Annual */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-semibold text-admin-secondary">Salary Entry Mode *</label>
                        <div className="inline-flex rounded-lg border border-admin-border bg-admin-bg p-0.5 text-[11px] font-semibold">
                          <button
                            type="button"
                            onClick={() => setSalaryMode('monthly')}
                            className={`px-2.5 py-1 rounded-md transition ${salaryMode === 'monthly' ? 'bg-indigo-600 text-white' : 'text-admin-secondary'}`}
                          >
                            Monthly
                          </button>
                          <button
                            type="button"
                            onClick={() => setSalaryMode('annual')}
                            className={`px-2.5 py-1 rounded-md transition ${salaryMode === 'annual' ? 'bg-indigo-600 text-white' : 'text-admin-secondary'}`}
                          >
                            Annual (CTC)
                          </button>
                        </div>
                      </div>
                      {salaryMode === 'monthly' ? (
                        <div>
                          <label className="block text-[11px] text-admin-muted mb-1">Monthly Gross Salary (₹) *</label>
                          <input type="number" min="1" step="0.01" value={activateForm.monthly_salary}
                            onChange={(e) => handleSalaryAmountChange('monthly', e.target.value)}
                            placeholder="e.g. 25000"
                            className={`w-full px-3 py-2 rounded-xl bg-admin-bg border text-sm ${activateErrors.monthly_salary ? 'border-rose-500' : 'border-admin-border'}`} />
                          {activateErrors.monthly_salary && <p className="text-xs font-semibold text-rose-400 mt-1">{activateErrors.monthly_salary}</p>}
                          {Number(activateForm.monthly_salary || 0) > 0 && (
                            <p className="text-[11px] text-indigo-400 font-semibold mt-1">
                              Annual CTC: ₹{(Number(activateForm.monthly_salary) * 12).toLocaleString('en-IN')} / year
                            </p>
                          )}
                        </div>
                      ) : (
                        <div>
                          <label className="block text-[11px] text-admin-muted mb-1">Annual Gross Salary / CTC (₹) *</label>
                          <input type="number" min="12" step="0.01" value={activateForm.annual_salary}
                            onChange={(e) => handleSalaryAmountChange('annual', e.target.value)}
                            placeholder="e.g. 300000"
                            className={`w-full px-3 py-2 rounded-xl bg-admin-bg border text-sm ${activateErrors.annual_salary ? 'border-rose-500' : 'border-admin-border'}`} />
                          {activateErrors.annual_salary && <p className="text-xs font-semibold text-rose-400 mt-1">{activateErrors.annual_salary}</p>}
                          {Number(activateForm.annual_salary || 0) > 0 && (
                            <p className="text-[11px] text-indigo-400 font-semibold mt-1">
                              Monthly Gross: ₹{Number(activateForm.monthly_salary || 0).toLocaleString('en-IN')} / month
                            </p>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Payroll Earnings & Configured Taxes */}
                    <div className="p-3 rounded-xl bg-admin-bg border border-admin-border space-y-2.5 text-xs">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-indigo-400">Payroll Breakdown &amp; Taxes (Monthly / Annual)</p>
                      <div className="grid grid-cols-2 gap-2.5">
                        {[
                          ['basic_salary', 'Basic Salary (₹)'],
                          ['hra', 'HRA (₹)'],
                          ['special_allowance', 'Special Allowance (₹)'],
                          ['professional_tax', 'Professional Tax (PT) (₹)'],
                          ['tds', 'TDS Tax (₹/mo)'],
                          ['staff_advance', 'Staff Advance / Deductions']
                        ].map(([key, lbl]) => (
                          <div key={key}>
                            <label className="block text-[11px] text-admin-muted mb-0.5">{lbl}</label>
                            <input type="number" step="0.01" min="0" value={activateForm[key]}
                              onChange={(e) => {
                                setActivateForm((p) => ({ ...p, [key]: e.target.value }));
                                if (activateErrors[key]) setActivateErrors((p) => ({ ...p, [key]: '' }));
                              }}
                              className={`w-full px-2.5 py-1.5 rounded-lg bg-admin-surface border text-xs ${activateErrors[key] ? 'border-rose-500' : 'border-admin-border'}`} />
                            {activateErrors[key] && <p className="text-[11px] font-semibold text-rose-400 mt-0.5">{activateErrors[key]}</p>}
                          </div>
                        ))}
                      </div>
                      {Number(activateForm.monthly_salary || 0) > 0 && (() => {
                        const mGross = Number(activateForm.monthly_salary || 0);
                        const mTax = Number(activateForm.professional_tax || 0) + Number(activateForm.tds || 0) + Number(activateForm.staff_advance || 0);
                        const mNet = Math.max(0, mGross - mTax);
                        return (
                          <div className="pt-2 border-t border-admin-border grid grid-cols-2 gap-2 text-[11px]">
                            <div>
                              <span className="text-admin-muted block">Monthly Net Pay</span>
                              <strong className="text-emerald-400">₹{mNet.toLocaleString('en-IN')}</strong>
                              <span className="text-admin-muted block">(Taxes: ₹{mTax.toLocaleString('en-IN')})</span>
                            </div>
                            <div>
                              <span className="text-admin-muted block">Annual Net Pay</span>
                              <strong className="text-emerald-400">₹{(mNet * 12).toLocaleString('en-IN')}</strong>
                              <span className="text-admin-muted block">(Taxes: ₹{(mTax * 12).toLocaleString('en-IN')})</span>
                            </div>
                          </div>
                        );
                      })()}
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-admin-secondary mb-1">Joining Date *</label>
                      <input type="date" value={activateForm.joining_date}
                        onChange={(e) => {
                          setActivateForm((p) => ({ ...p, joining_date: e.target.value }));
                          if (activateErrors.joining_date) setActivateErrors((p) => ({ ...p, joining_date: '' }));
                        }}
                        className={`w-full px-3 py-2 rounded-xl bg-admin-bg border text-sm ${activateErrors.joining_date ? 'border-rose-500' : 'border-admin-border'}`} />
                      {activateErrors.joining_date && <p className="text-xs font-semibold text-rose-400 mt-1">{activateErrors.joining_date}</p>}
                    </div>
                    <div className="space-y-2 pt-2">
                      <button type="submit"
                        disabled={busyId === `onb-${selectedOnboarding.id}`}
                        className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition">
                        {busyId === `onb-${selectedOnboarding.id}` ? 'Activating...' : 'Approve & Activate'}
                      </button>
                      <div className="flex gap-2">
                        <button type="button"
                          onClick={() => { setSendCorrectionModal(selectedOnboarding); setSendCorrectionReason(''); }}
                          disabled={busyId === `onb-${selectedOnboarding.id}` || busyId === `onb-corr-${selectedOnboarding.id}`}
                          className="flex-1 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold transition">
                          Send Correction
                        </button>
                        <button type="button"
                          onClick={() => { setRejectOnboardingModal(selectedOnboarding); setRejectOnboardingReason(''); }}
                          disabled={busyId === `onb-${selectedOnboarding.id}`}
                          className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold transition">
                          Reject
                        </button>
                      </div>
                    </div>
                  </form>
                ) : (
                  <div className="bg-admin-surface border border-admin-border rounded-2xl p-5 space-y-3 text-xs">
                    <h3 className="text-sm font-bold">Activation Summary</h3>
                    {selectedOnboarding.onboarding_number && (
                      <p>Onboarding #: <strong className="font-mono">{selectedOnboarding.onboarding_number}</strong></p>
                    )}
                    <div className="flex items-center gap-2">
                      <span>Status:</span>
                      <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                        selectedOnboarding.status === 'Send Correction'
                          ? 'bg-slate-900 text-white border-slate-900'
                          : selectedOnboarding.status === 'Activated'
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : selectedOnboarding.status === 'Revoked' || selectedOnboarding.status === 'Rejected'
                          ? 'bg-rose-600 text-white border-rose-600'
                          : 'bg-slate-700 text-white border-slate-700'
                      }`}>
                        {selectedOnboarding.status}
                      </span>
                    </div>
                    {selectedOnboarding.status === 'Send Correction' && (
                      <div className="p-3 rounded-xl bg-amber-100 border border-amber-400 text-slate-900 space-y-1">
                        <p className="font-bold">Waiting for Candidate Resubmission</p>
                        <p className="text-[11px] text-slate-800">
                          This form has been sent back for correction. Approval is disabled until the candidate submits the updated form.
                        </p>
                      </div>
                    )}
                    {selectedOnboarding.invited_by_name && (
                      <p>Invited By: <strong>{selectedOnboarding.invited_by_name}</strong></p>
                    )}
                    {selectedOnboarding.expires_at && (
                      <p>Expires At: <strong>{new Date(selectedOnboarding.expires_at).toLocaleString()}</strong></p>
                    )}
                    {selectedOnboarding.created_employee_id && <p>Employee ID: <strong className="font-mono">{selectedOnboarding.created_employee_id}</strong></p>}
                    {selectedOnboarding.office_email && <p>Office Email: <strong>{selectedOnboarding.office_email}</strong></p>}
                    {selectedOnboarding.review_notes && <p>Notes: <strong>{selectedOnboarding.review_notes}</strong></p>}
                    {(selectedOnboarding.status === 'Invited' || selectedOnboarding.status === 'Send Correction') && (
                      <div className="pt-2 border-t border-admin-border">
                        <button
                          type="button"
                          disabled={busyId === `onb-${selectedOnboarding.id}`}
                          onClick={() => { setRevokeOnboardingModal(selectedOnboarding); setRevokeOnboardingReason(''); }}
                          className="w-full py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold transition"
                        >
                          Revoke Onboarding Link
                        </button>
                      </div>
                    )}
                    {selectedOnboarding.status === 'Revoked' && (
                      <div className="pt-2 border-t border-admin-border">
                        <button
                          type="button"
                          disabled={busyId === `onb-del-${selectedOnboarding.id}`}
                          onClick={() => setDeleteOnboardingModal(selectedOnboarding)}
                          className="w-full py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold transition flex items-center justify-center gap-1.5"
                        >
                          <FiTrash2 size={13} /> Delete Revoked Form
                        </button>
                      </div>
                    )}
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
                    Employee Requests
                  </h1>
                  <p className="text-sm text-admin-secondary mt-1">
                    Verify and approve/reject employee Absent, Half-Day, Permission, Profile &amp; Onboarding requests.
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

              {/* Top Section Switcher */}
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={() => setActiveSection('attendance_requests')}
                  className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold border transition ${
                    activeSection === 'attendance_requests'
                      ? 'bg-admin-accent text-white border-admin-accent'
                      : 'bg-admin-surface text-admin-secondary border-admin-border hover:text-admin-text'
                  }`}
                >
                  <FiCalendar size={16} />
                  Absent / Half-Day / Permission
                  {leaveRequests.filter((r) => r.status === 'pending').length > 0 && (
                    <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-amber-500 text-white">
                      {leaveRequests.filter((r) => r.status === 'pending').length}
                    </span>
                  )}
                </button>
                <button
                  onClick={() => setActiveSection('profile_requests')}
                  className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold border transition ${
                    activeSection === 'profile_requests'
                      ? 'bg-admin-accent text-white border-admin-accent'
                      : 'bg-admin-surface text-admin-secondary border-admin-border hover:text-admin-text'
                  }`}
                >
                  <FiFileText size={16} />
                  Profile &amp; Onboarding
                  {requests.filter((r) => ['Pending', 'Submitted'].includes(r.status)).length > 0 && (
                    <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-blue-500 text-white">
                      {requests.filter((r) => ['Pending', 'Submitted'].includes(r.status)).length}
                    </span>
                  )}
                </button>
              </div>

              {activeSection === 'attendance_requests' ? (
                <>
                  {/* Leave / Half-Day / Permission Filters (Single Status Row + Type Dropdown) */}
                  <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between bg-admin-surface p-4 rounded-2xl border border-admin-border">
                    <div className="flex flex-wrap gap-2">
                      {[
                        { id: 'all', label: 'All' },
                        { id: 'pending', label: 'Pending' },
                        { id: 'approved', label: 'Approved' },
                        { id: 'rejected', label: 'Rejected' },
                      ].map((st) => (
                        <button
                          key={st.id}
                          onClick={() => setLeaveStatusFilter(st.id)}
                          className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold border transition ${
                            leaveStatusFilter === st.id
                              ? 'bg-admin-accent text-white border-admin-accent'
                              : 'bg-admin-bg text-admin-secondary border-admin-border hover:text-admin-text'
                          }`}
                        >
                          {st.label}
                        </button>
                      ))}
                    </div>
                    <div className="flex flex-col sm:flex-row gap-2 w-full md:w-auto">
                      <select
                        value={leaveTypeFilter}
                        onChange={(e) => setLeaveTypeFilter(e.target.value)}
                        className="px-3 py-2 rounded-xl bg-admin-bg border border-admin-border text-xs font-semibold text-admin-text focus:outline-none focus:border-admin-accent"
                      >
                        <option value="all">All Types</option>
                        <option value="leave">Absent</option>
                        <option value="half_day">Half-Day</option>
                        <option value="permission">Permission</option>
                        <option value="cancel_request">Cancel Requests</option>
                      </select>
                      <div className="relative w-full sm:w-64">
                        <FiSearch className="absolute left-3 top-1/2 -translate-y-1/2 text-admin-muted" size={16} />
                        <input
                          type="text"
                          value={search}
                          onChange={(e) => setSearch(e.target.value)}
                          placeholder="Search ID, name, or REQ #..."
                          className="w-full pl-9 pr-3 py-2 rounded-xl bg-admin-bg border border-admin-border text-sm focus:outline-none focus:border-admin-accent"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Leave / Half-Day / Permission Table */}
                  {leaveRequests.length === 0 ? (
                    <div className="bg-admin-surface border border-admin-border rounded-2xl p-10 text-center text-admin-muted">
                      No Absent, Half-Day, or Permission requests found.
                    </div>
                  ) : (() => {
                    const totalLeave = leaveRequests.length;
                    const totalLeavePages = Math.max(1, Math.ceil(totalLeave / leavePageSize));
                    const safeLeavePage = Math.min(leavePage, totalLeavePages);
                    const leaveStartIdx = (safeLeavePage - 1) * leavePageSize;
                    const pagedLeaveRequests = leaveRequests.slice(leaveStartIdx, leaveStartIdx + leavePageSize);
                    const allLeavePageSelected =
                      pagedLeaveRequests.length > 0 &&
                      pagedLeaveRequests.every((r) => selectedLeaveIds.includes(r.id));

                    return (
                    <div className="bg-admin-surface border border-admin-border rounded-2xl overflow-hidden">
                      {selectedLeaveIds.length > 0 && (
                        <div className="flex items-center justify-between px-4 py-2.5 bg-rose-500/10 border-b border-rose-500/20">
                          <span className="text-xs font-semibold text-rose-400">
                            {selectedLeaveIds.length} record(s) selected
                          </span>
                          <button
                            onClick={() => setBulkDeleteModal({ type: 'leave', ids: selectedLeaveIds })}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold transition"
                          >
                            <FiTrash2 size={13} />
                            Delete Selected
                          </button>
                        </div>
                      )}
                      <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                          <thead className="bg-admin-bg text-admin-muted text-xs uppercase border-b border-admin-border">
                            <tr>
                              <th className="w-10 px-4 py-3">
                                <input
                                  type="checkbox"
                                  checked={allLeavePageSelected}
                                  onChange={(e) => {
                                    if (e.target.checked) {
                                      const pageIds = pagedLeaveRequests.map((r) => r.id);
                                      setSelectedLeaveIds((prev) => Array.from(new Set([...prev, ...pageIds])));
                                    } else {
                                      const pageSet = new Set(pagedLeaveRequests.map((r) => r.id));
                                      setSelectedLeaveIds((prev) => prev.filter((id) => !pageSet.has(id)));
                                    }
                                  }}
                                  className="w-4 h-4 rounded border-admin-border accent-indigo-600 cursor-pointer"
                                  aria-label="Select all on page"
                                />
                              </th>
                              <th className="text-left px-4 py-3 font-semibold">Request #</th>
                              <th className="text-left px-4 py-3 font-semibold">Employee</th>
                              <th className="text-left px-4 py-3 font-semibold">Type</th>
                              <th className="text-left px-4 py-3 font-semibold">Date &amp; Time</th>
                              <th className="text-left px-4 py-3 font-semibold">Reason</th>
                              <th className="text-left px-4 py-3 font-semibold">Status</th>
                              <th className="text-right px-4 py-3 font-semibold">Actions</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-admin-border">
                            {pagedLeaveRequests.map((item) => {
                              const det = item.request_details || {};
                              const typeLabel =
                                item.request_type === 'leave'
                                  ? 'Absent'
                                  : item.request_type === 'half_day'
                                    ? 'Half-Day'
                                    : item.request_type === 'cancel_request'
                                      ? 'Cancel Request'
                                      : 'Permission';
                              const typeBadgeClass =
                                REQUEST_TYPE_BADGE[item.request_type] ||
                                'bg-indigo-500/15 text-indigo-400 border-indigo-500/30';
                              const statusKey = String(item.status || 'pending').replace(/^\w/, (c) => c.toUpperCase());
                              const dateRange =
                                det.start_date && det.end_date && det.start_date !== det.end_date
                                  ? `${formatDatePretty(det.start_date)} – ${formatDatePretty(det.end_date)}`
                                  : formatDatePretty(det.start_date || det.date);
                              const timeWindow =
                                item.request_type === 'half_day' && det.unavailable_from_time
                                  ? `${format24To12Hour(det.unavailable_from_time)} – ${format24To12Hour(det.unavailable_to_time)}`
                                  : item.request_type === 'permission' && det.from_time
                                    ? `${format24To12Hour(det.from_time)} – ${format24To12Hour(det.to_time)}`
                                    : null;
                              const isChecked = selectedLeaveIds.includes(item.id);

                              return (
                                <tr key={item.id} className={`hover:bg-admin-elevated/40 transition ${isChecked ? 'bg-indigo-500/5' : ''}`}>
                                  <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                                    <input
                                      type="checkbox"
                                      checked={isChecked}
                                      onChange={(e) => {
                                        if (e.target.checked) setSelectedLeaveIds((prev) => [...prev, item.id]);
                                        else setSelectedLeaveIds((prev) => prev.filter((id) => id !== item.id));
                                      }}
                                      className="w-4 h-4 rounded border-admin-border accent-indigo-600 cursor-pointer"
                                      aria-label={`Select ${item.request_number}`}
                                    />
                                  </td>
                                  <td className="px-4 py-3 font-mono text-xs text-admin-muted whitespace-nowrap">
                                    {item.request_number}
                                  </td>
                                  <td className="px-4 py-3 whitespace-nowrap">
                                    <div className="font-semibold text-admin-text">
                                      {item.employee_name || item.employee_id}
                                    </div>
                                    <div className="text-xs text-admin-muted">
                                      {item.employee_id}{item.department_name ? ` • ${item.department_name}` : ''}
                                    </div>
                                  </td>
                                  <td className="px-4 py-3 whitespace-nowrap">
                                    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold border ${typeBadgeClass}`}>
                                      {typeLabel}
                                    </span>
                                  </td>
                                  <td className="px-4 py-3 whitespace-nowrap">
                                    <div className="text-xs font-semibold text-admin-text">{dateRange}</div>
                                    {timeWindow && (
                                      <div className="text-xs text-admin-muted mt-0.5">{timeWindow}</div>
                                    )}
                                  </td>
                                  <td className="px-4 py-3 max-w-xs">
                                    <div className="text-xs font-semibold text-admin-text truncate">{item.title}</div>
                                    <div className="text-xs text-admin-secondary truncate">{item.description}</div>
                                  </td>
                                  <td className="px-4 py-3 whitespace-nowrap">
                                    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold border ${STATUS_BADGE[statusKey] || STATUS_BADGE.Pending}`}>
                                      {statusKey}
                                    </span>
                                  </td>
                                  <td className="px-4 py-3 whitespace-nowrap text-right">
                                    <div className="inline-flex items-center justify-end gap-1.5">
                                      <button
                                        onClick={() => setViewLeaveRequest(item)}
                                        title="View Full Request"
                                        className="p-2 rounded-lg bg-admin-bg border border-admin-border text-admin-secondary hover:text-admin-accent hover:border-admin-accent transition"
                                      >
                                        <FiEye size={15} />
                                      </button>
                                      {item.status === 'pending' && (
                                        <>
                                          <button
                                            onClick={() => { setReviewModal({ item, action: 'approve' }); setReviewComments(''); }}
                                            disabled={busyId === item.id}
                                            title="Approve Request"
                                            className="p-2 rounded-lg bg-emerald-600/15 border border-emerald-500/30 text-emerald-500 hover:bg-emerald-600 hover:text-white transition disabled:opacity-50"
                                          >
                                            <FiCheckCircle size={15} />
                                          </button>
                                          <button
                                            onClick={() => { setReviewModal({ item, action: 'reject' }); setReviewComments(''); }}
                                            disabled={busyId === item.id}
                                            title="Reject Request"
                                            className="p-2 rounded-lg bg-rose-600/15 border border-rose-500/30 text-rose-500 hover:bg-rose-600 hover:text-white transition disabled:opacity-50"
                                          >
                                            <FiXCircle size={15} />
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
                      </div>
                      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 px-4 py-3 bg-admin-bg/60 border-t border-admin-border text-xs text-admin-secondary">
                        <div className="flex items-center gap-2">
                          <span>Rows per page:</span>
                          <select
                            value={leavePageSize}
                            onChange={(e) => setLeavePageSize(Number(e.target.value))}
                            className="px-2 py-1 rounded-lg bg-admin-surface border border-admin-border text-admin-text font-semibold focus:outline-none"
                          >
                            {[20, 25, 50, 75, 100].map((sz) => (
                              <option key={sz} value={sz}>{sz}</option>
                            ))}
                          </select>
                          <span className="ml-2">
                            Showing {leaveStartIdx + 1}–{Math.min(leaveStartIdx + leavePageSize, totalLeave)} of {totalLeave}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            disabled={safeLeavePage <= 1}
                            onClick={() => setLeavePage((p) => Math.max(1, p - 1))}
                            className="px-3 py-1 rounded-lg bg-admin-surface border border-admin-border font-semibold disabled:opacity-40 hover:bg-admin-elevated transition"
                          >
                            Previous
                          </button>
                          <span className="font-semibold text-admin-text">
                            Page {safeLeavePage} of {totalLeavePages}
                          </span>
                          <button
                            disabled={safeLeavePage >= totalLeavePages}
                            onClick={() => setLeavePage((p) => Math.min(totalLeavePages, p + 1))}
                            className="px-3 py-1 rounded-lg bg-admin-surface border border-admin-border font-semibold disabled:opacity-40 hover:bg-admin-elevated transition"
                          >
                            Next
                          </button>
                        </div>
                      </div>
                    </div>
                    );
                  })()}
                </>
              ) : (
                <>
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
                          setSalaryMode('monthly');
                          const mSal = app.monthly_salary ? Number(app.monthly_salary) : '';
                          setActivateForm({
                            office_email: app.office_email || '',
                            monthly_salary: mSal ? String(mSal) : '',
                            annual_salary: mSal ? String(Number((mSal * 12).toFixed(2))) : '',
                            basic_salary: mSal ? String(Number((mSal * 0.5).toFixed(2))) : '',
                            hra: mSal ? String(Number((mSal * 0.2).toFixed(2))) : '',
                            special_allowance: mSal ? String(Number((mSal * 0.3).toFixed(2))) : '',
                            professional_tax: '0',
                            tds: '0',
                            staff_advance: '0',
                            joining_date: new Date().toISOString().slice(0, 10),
                            review_notes: ''
                          });
                        }}
                        className="bg-admin-surface border border-indigo-500/30 hover:border-indigo-400 transition cursor-pointer rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div>
                          <div className="flex items-center gap-2.5 flex-wrap">
                            <span className="font-bold text-base">{app.name || app.personal_email}</span>
                            {app.onboarding_number && (
                              <span className="text-xs font-mono font-bold px-2 py-0.5 rounded-full bg-admin-bg border border-admin-border text-admin-secondary">
                                {app.onboarding_number}
                              </span>
                            )}
                            <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-indigo-500/15 text-indigo-400 border border-indigo-500/30">
                              Employee Onboarding
                            </span>
                            <span className={`text-xs font-semibold px-2.5 py-0.5 rounded-full border ${
                              app.status === 'Activated'
                                ? 'bg-emerald-600 text-white border-emerald-600'
                                : app.status === 'Submitted'
                                ? 'bg-indigo-600 text-white border-indigo-600'
                                : app.status === 'Send Correction'
                                ? 'bg-slate-900 text-white border-slate-900'
                                : app.status === 'Revoked' || app.status === 'Rejected'
                                ? 'bg-rose-600 text-white border-rose-600'
                                : 'bg-slate-700 text-white border-slate-700'
                            }`}>
                              {app.status}
                            </span>
                          </div>
                          <p className="text-xs text-admin-secondary mt-1">
                            {app.department_name} • {app.job_role} • {app.personal_email}
                            {app.created_employee_id ? ` • ID: ${app.created_employee_id}` : ''}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          {(app.status === 'Invited' || app.status === 'Submitted' || app.status === 'Send Correction') && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setRevokeOnboardingModal(app);
                                setRevokeOnboardingReason('');
                              }}
                              className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold transition"
                            >
                              Revoke
                            </button>
                          )}
                          {app.status === 'Revoked' && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setDeleteOnboardingModal(app);
                              }}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold"
                            >
                              <FiTrash2 size={12} /> Delete
                            </button>
                          )}
                          <span className="text-xs font-semibold text-indigo-400">
                            {app.status === 'Submitted' ? 'Review, Add Salary & Activate →' : 'View Details →'}
                          </span>
                        </div>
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
                ) : (() => {
                  const totalProfile = requests.length;
                  const totalProfilePages = Math.max(1, Math.ceil(totalProfile / profilePageSize));
                  const safeProfilePage = Math.min(profilePage, totalProfilePages);
                  const profileStartIdx = (safeProfilePage - 1) * profilePageSize;
                  const pagedProfileRequests = requests.slice(profileStartIdx, profileStartIdx + profilePageSize);
                  const allProfilePageSelected =
                    pagedProfileRequests.length > 0 &&
                    pagedProfileRequests.every((r) => selectedProfileIds.includes(r.id));

                  return (
                  <div className="bg-admin-surface border border-admin-border rounded-2xl overflow-hidden">
                    {selectedProfileIds.length > 0 && (
                      <div className="flex items-center justify-between px-4 py-2.5 bg-rose-500/10 border-b border-rose-500/20">
                        <span className="text-xs font-semibold text-rose-400">
                          {selectedProfileIds.length} record(s) selected
                        </span>
                        <button
                          onClick={() => setBulkDeleteModal({ type: 'profile', ids: selectedProfileIds })}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold transition"
                        >
                          <FiTrash2 size={13} />
                          Delete Selected
                        </button>
                      </div>
                    )}
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead className="bg-admin-bg text-admin-muted text-xs uppercase border-b border-admin-border">
                          <tr>
                            <th className="w-10 px-4 py-3">
                              <input
                                type="checkbox"
                                checked={allProfilePageSelected}
                                onChange={(e) => {
                                  if (e.target.checked) {
                                    const pageIds = pagedProfileRequests.map((r) => r.id);
                                    setSelectedProfileIds((prev) => Array.from(new Set([...prev, ...pageIds])));
                                  } else {
                                    const pageSet = new Set(pagedProfileRequests.map((r) => r.id));
                                    setSelectedProfileIds((prev) => prev.filter((id) => !pageSet.has(id)));
                                  }
                                }}
                                className="w-4 h-4 rounded border-admin-border accent-indigo-600 cursor-pointer"
                                aria-label="Select all on page"
                              />
                            </th>
                            <th className="text-left px-4 py-3">Employee</th>
                            <th className="text-left px-4 py-3">Category & Reason</th>
                            <th className="text-left px-4 py-3">Submitted / Details</th>
                            <th className="text-left px-4 py-3">Status</th>
                            <th className="text-left px-4 py-3">Date</th>
                            <th className="text-right px-4 py-3">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-admin-border">
                          {pagedProfileRequests.map((item) => {
                            const isBusy = busyId === item.id;
                            const badgeCls = STATUS_BADGE[item.status] || STATUS_BADGE.Pending;
                            const hasSubmitted = item.submitted_data && Object.keys(item.submitted_data).length > 0;
                            const isChecked = selectedProfileIds.includes(item.id);
                            return (
                              <tr
                                key={item.id}
                                onClick={() => openAuditLog(item)}
                                className={`hover:bg-admin-bg/60 transition cursor-pointer ${isChecked ? 'bg-indigo-500/5' : ''}`}
                              >
                                <td className="px-4 py-3.5" onClick={(e) => e.stopPropagation()}>
                                  <input
                                    type="checkbox"
                                    checked={isChecked}
                                    onChange={(e) => {
                                      if (e.target.checked) setSelectedProfileIds((prev) => [...prev, item.id]);
                                      else setSelectedProfileIds((prev) => prev.filter((id) => id !== item.id));
                                    }}
                                    className="w-4 h-4 rounded border-admin-border accent-indigo-600 cursor-pointer"
                                    aria-label={`Select ${item.employee_name}`}
                                  />
                                </td>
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
                                    {(item.status === 'Submitted' ||
                                      hasSubmitted ||
                                      (item.requested_changes && Object.keys(item.requested_changes).length > 0)) && (
                                      <button
                                        onClick={() => {
                                          setInlineReviewReason('');
                                          setInlineReviewError('');
                                          setViewSubmissionModal(item);
                                        }}
                                        title="View Request Details"
                                        className="p-2 rounded-lg bg-indigo-500/15 text-indigo-400 border border-indigo-500/30 hover:bg-indigo-500/25"
                                      >
                                        <FiEye size={14} />
                                      </button>
                                    )}
                                    {item.status === 'Shared' && (
                                      <button
                                        disabled={isBusy}
                                        onClick={() => { setRejectModal(item); setRejectReason(''); }}
                                        title="Revoke Link & Reject with Reason"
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
                    <div className="flex flex-col sm:flex-row items-center justify-between gap-3 px-4 py-3 bg-admin-bg/60 border-t border-admin-border text-xs text-admin-secondary">
                      <div className="flex items-center gap-2">
                        <span>Rows per page:</span>
                        <select
                          value={profilePageSize}
                          onChange={(e) => setProfilePageSize(Number(e.target.value))}
                          className="px-2 py-1 rounded-lg bg-admin-surface border border-admin-border text-admin-text font-semibold focus:outline-none"
                        >
                          {[20, 25, 50, 75, 100].map((sz) => (
                            <option key={sz} value={sz}>{sz}</option>
                          ))}
                        </select>
                        <span className="ml-2">
                          Showing {profileStartIdx + 1}–{Math.min(profileStartIdx + profilePageSize, totalProfile)} of {totalProfile}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          disabled={safeProfilePage <= 1}
                          onClick={() => setProfilePage((p) => Math.max(1, p - 1))}
                          className="px-3 py-1 rounded-lg bg-admin-surface border border-admin-border font-semibold disabled:opacity-40 hover:bg-admin-elevated transition"
                        >
                          Previous
                        </button>
                        <span className="font-semibold text-admin-text">
                          Page {safeProfilePage} of {totalProfilePages}
                        </span>
                        <button
                          disabled={safeProfilePage >= totalProfilePages}
                          onClick={() => setProfilePage((p) => Math.min(totalProfilePages, p + 1))}
                          className="px-3 py-1 rounded-lg bg-admin-surface border border-admin-border font-semibold disabled:opacity-40 hover:bg-admin-elevated transition"
                        >
                          Next
                        </button>
                      </div>
                    </div>
                  </div>
                  );
                })()}
              </div>
                </>
              )}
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

      {/* Approve Modal (Profile Update Request) */}
      {approveModal && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-admin-surface border border-admin-border rounded-2xl max-w-md w-full p-6 space-y-4">
            <h3 className="text-lg font-bold">Approve &amp; Apply Request ({approveModal.employee_name})</h3>
            <p className="text-xs text-admin-secondary">
              {approveModal.request_number} • {approveModal.card_label || approveModal.category}
            </p>
            <textarea
              rows={3}
              value={approveReason}
              onChange={(e) => setApproveReason(e.target.value)}
              placeholder="Enter reason for approval (required)..."
              className="w-full p-3 rounded-xl bg-admin-bg border border-admin-border text-sm focus:outline-none focus:border-admin-accent"
            />
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setApproveModal(null)}
                className="px-4 py-2 rounded-xl bg-admin-bg border border-admin-border text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                disabled={busyId === approveModal.id}
                onClick={handleApproveSubmit}
                className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold"
              >
                {busyId === approveModal.id ? 'Applying...' : 'Confirm Approve & Apply'}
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
              placeholder="Enter reason for rejection (required)..."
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
        const prevObj = viewSubmissionModal.previous_values || {};
        const photoUrl = dataObj.photo_url || dataObj.profile_photo;
        const oldPhotoUrl = prevObj.photo_url || prevObj.profile_photo;
        const knownDocUrls = new Set(
          [
            photoUrl,
            dataObj.pan_card_url || dataObj.pan_card_file,
            dataObj.aadhar_card_url || dataObj.aadhar_card_file,
            dataObj.aadhar_front_url,
            dataObj.aadhar_back_url,
            dataObj.bank_passbook_url || dataObj.bank_passbook_file,
          ].filter(Boolean)
        );
        const docComparisons = [
          { label: 'PAN Card', newUrl: dataObj.pan_card_url || dataObj.pan_card_file, oldUrl: prevObj.pan_card_url },
          { label: 'Aadhaar Card (PDF)', newUrl: dataObj.aadhar_card_url || dataObj.aadhar_card_file, oldUrl: prevObj.aadhar_card_url },
          { label: 'Aadhaar Front', newUrl: dataObj.aadhar_front_url, oldUrl: prevObj.aadhar_front_url },
          { label: 'Aadhaar Back', newUrl: dataObj.aadhar_back_url, oldUrl: prevObj.aadhar_back_url },
          { label: 'Bank Passbook', newUrl: dataObj.bank_passbook_url || dataObj.bank_passbook_file, oldUrl: prevObj.bank_passbook_url },
          {
            label: 'Supporting Proof',
            newUrl:
              viewSubmissionModal.document_proof_url && !knownDocUrls.has(viewSubmissionModal.document_proof_url)
                ? viewSubmissionModal.document_proof_url
                : null,
            oldUrl: null,
          },
        ].filter((d) =>
          (typeof d.newUrl === 'string' && (d.newUrl.startsWith('/api/') || d.newUrl.startsWith('http') || d.newUrl.startsWith('data:'))) ||
          (typeof d.oldUrl === 'string' && (d.oldUrl.startsWith('/api/') || d.oldUrl.startsWith('http') || d.oldUrl.startsWith('data:')))
        );
        const textEntries = Object.entries(dataObj).filter(
          ([k, v]) =>
            v !== null &&
            v !== undefined &&
            v !== '' &&
            !['photo_url', 'profile_photo', 'pan_card_url', 'pan_card_file', 'aadhar_card_url', 'aadhar_card_file', 'aadhar_front_url', 'aadhar_back_url', 'bank_passbook_url', 'bank_passbook_file'].includes(k)
        );

        const submitInlineDecision = async (decision) => {
          if (!inlineReviewReason.trim()) {
            setInlineReviewError(`Please enter a reason for ${decision === 'approve' ? 'approving' : 'rejecting'} this request.`);
            return;
          }
          setInlineReviewError('');
          try {
            setBusyId(viewSubmissionModal.id);
            const endpoint =
              decision === 'approve'
                ? `/profile-update-requests/${viewSubmissionModal.id}/approve`
                : `/profile-update-requests/${viewSubmissionModal.id}/reject`;
            const res = await api.post(endpoint, { review_notes: inlineReviewReason.trim() });
            if (res.data?.success) {
              showToast('success', res.data.message);
              const targetId = viewSubmissionModal.id;
              setViewSubmissionModal(null);
              setInlineReviewReason('');
              loadRequests();
              if (selectedRequest?.id === targetId) {
                openAuditLog({ ...selectedRequest, status: decision === 'approve' ? 'Approved' : 'Rejected' });
              }
            }
          } catch (err) {
            showToast('error', err.response?.data?.message || `Failed to ${decision} request.`);
          } finally {
            setBusyId(null);
          }
        };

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

              {viewSubmissionModal.reason && (
                <div className="p-3 rounded-xl bg-admin-bg border border-admin-border text-xs">
                  <span className="text-admin-muted uppercase block font-semibold">Employee Reason</span>
                  <span className="font-semibold text-admin-text">{viewSubmissionModal.reason}</span>
                </div>
              )}

              {(photoUrl || oldPhotoUrl) && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="flex items-center gap-3 p-3 rounded-xl bg-admin-bg border border-admin-border">
                    {oldPhotoUrl ? (
                      <img src={resolveFileUrl(oldPhotoUrl)} alt="Old Profile" className="w-16 h-16 rounded-xl object-cover border border-admin-border" />
                    ) : (
                      <div className="w-16 h-16 rounded-xl bg-admin-surface border border-admin-border flex items-center justify-center text-[10px] text-admin-muted text-center px-1">
                        No Old Photo
                      </div>
                    )}
                    <div className="text-xs">
                      <p className="font-semibold text-admin-muted uppercase">Old Profile Photo</p>
                      {oldPhotoUrl ? (
                        <a href={resolveFileUrl(oldPhotoUrl)} target="_blank" rel="noreferrer" className="text-admin-secondary hover:underline inline-flex items-center gap-1 mt-0.5">
                          <FiExternalLink size={12} /> View Old
                        </a>
                      ) : (
                        <span className="text-admin-muted">None</span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-3 p-3 rounded-xl bg-admin-bg border border-emerald-500/30">
                    {photoUrl ? (
                      <img src={resolveFileUrl(photoUrl)} alt="New Profile" className="w-16 h-16 rounded-xl object-cover border border-emerald-500/30" />
                    ) : null}
                    <div className="text-xs">
                      <p className="font-semibold text-emerald-400 uppercase">New Profile Photo</p>
                      {photoUrl && (
                        <a href={resolveFileUrl(photoUrl)} target="_blank" rel="noreferrer" className="text-indigo-400 hover:underline inline-flex items-center gap-1 mt-0.5">
                          <FiExternalLink size={12} /> Open Full Image
                        </a>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {textEntries.length === 0 && !photoUrl && docComparisons.length === 0 ? (
                <div className="p-6 text-center rounded-xl bg-admin-bg border border-admin-border text-xs text-admin-secondary">
                  No submitted details yet.
                </div>
              ) : textEntries.length > 0 ? (
                <div className="space-y-2">
                  <p className="text-xs font-bold uppercase text-admin-muted">Old vs. New Data Comparison</p>
                  <div className="grid grid-cols-1 gap-2.5">
                    {textEntries.map(([k, v]) => {
                      const oldVal = prevObj[k];
                      const oldDisplay = oldVal !== undefined && oldVal !== null && String(oldVal).trim() !== ''
                        ? (typeof oldVal === 'object' ? JSON.stringify(oldVal) : String(oldVal))
                        : '— (Empty)';
                      const newDisplay = typeof v === 'object' ? JSON.stringify(v) : String(v);
                      return (
                        <div key={k} className="p-3 rounded-xl bg-admin-bg border border-admin-border text-xs">
                          <span className="text-admin-muted uppercase font-bold block mb-1.5">{k.replace(/_/g, ' ')}</span>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <div className="p-2 rounded-lg bg-admin-surface border border-admin-border">
                              <span className="text-[10px] uppercase font-bold text-rose-400 block">Old Data</span>
                              <span className="text-admin-secondary break-words">{oldDisplay}</span>
                            </div>
                            <div className="p-2 rounded-lg bg-admin-surface border border-emerald-500/30">
                              <span className="text-[10px] uppercase font-bold text-emerald-400 block">New Data</span>
                              <span className="font-semibold text-admin-text break-words">{newDisplay}</span>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : null}

              {docComparisons.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-bold uppercase text-admin-muted">Documents (Old vs. New)</p>
                  <div className="space-y-2">
                    {docComparisons.map((d) => (
                      <div key={d.label} className="p-3 rounded-xl bg-admin-bg border border-admin-border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <span className="font-bold text-admin-text">{d.label}</span>
                        <div className="flex flex-wrap items-center gap-2">
                          {d.oldUrl ? (
                            <a
                              href={resolveFileUrl(d.oldUrl)}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-admin-surface border border-admin-border text-xs font-semibold text-rose-400 hover:border-rose-400"
                            >
                              <FiExternalLink size={12} /> Old {d.label}
                            </a>
                          ) : (
                            <span className="px-2.5 py-1 rounded-lg bg-admin-surface border border-admin-border text-[11px] text-admin-muted">
                              No Old File
                            </span>
                          )}
                          {d.newUrl && (
                            <a
                              href={resolveFileUrl(d.newUrl)}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-admin-surface border border-emerald-500/30 text-xs font-semibold text-emerald-400 hover:border-emerald-400"
                            >
                              <FiExternalLink size={12} /> New {d.label}
                            </a>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {viewSubmissionModal.status !== 'Approved' && viewSubmissionModal.status !== 'Rejected' && (
                <div className="space-y-1.5 pt-2 border-t border-admin-border">
                  <label className="block text-xs font-bold uppercase text-admin-muted">
                    HR Decision Reason (Required for Approve or Reject) *
                  </label>
                  <textarea
                    rows={2}
                    value={inlineReviewReason}
                    onChange={(e) => {
                      setInlineReviewReason(e.target.value);
                      if (inlineReviewError) setInlineReviewError('');
                    }}
                    placeholder="Enter reason for approving or rejecting this request..."
                    className="w-full p-3 rounded-xl bg-admin-bg border border-admin-border text-sm focus:outline-none focus:border-admin-accent"
                  />
                  {inlineReviewError && (
                    <p className="text-xs font-semibold text-rose-400">{inlineReviewError}</p>
                  )}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-admin-border">
                {viewSubmissionModal.status !== 'Approved' && viewSubmissionModal.status !== 'Rejected' && (
                  <>
                    <button
                      disabled={busyId === viewSubmissionModal.id}
                      onClick={() => submitInlineDecision('reject')}
                      className="px-4 py-2 rounded-xl bg-rose-500/15 text-rose-400 border border-rose-500/30 text-xs font-semibold disabled:opacity-50"
                    >
                      {busyId === viewSubmissionModal.id ? 'Processing...' : 'Reject'}
                    </button>
                    <button
                      disabled={busyId === viewSubmissionModal.id}
                      onClick={() => submitInlineDecision('approve')}
                      className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold disabled:opacity-50"
                    >
                      {busyId === viewSubmissionModal.id ? 'Applying...' : 'Verify & Apply'}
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

      {/* View Full Leave / Half-Day / Permission Request Modal */}
      {viewLeaveRequest && (() => {
        const det = viewLeaveRequest.request_details || {};
        const typeLabel =
          viewLeaveRequest.request_type === 'leave'
            ? 'Absent'
            : viewLeaveRequest.request_type === 'half_day'
              ? 'Half-Day'
              : viewLeaveRequest.request_type === 'cancel_request'
                ? 'Cancel Request'
                : 'Permission';
        const typeBadgeClass =
          REQUEST_TYPE_BADGE[viewLeaveRequest.request_type] ||
          'bg-indigo-500/15 text-indigo-400 border-indigo-500/30';
        const statusKey = String(viewLeaveRequest.status || 'pending').replace(/^\w/, (c) => c.toUpperCase());
        const dateRange =
          det.start_date && det.end_date && det.start_date !== det.end_date
            ? `${formatDatePretty(det.start_date)} to ${formatDatePretty(det.end_date)} (${det.days_count || 1} working days)`
            : formatDatePretty(det.start_date || det.date);
        const timeWindow =
          viewLeaveRequest.request_type === 'half_day' && det.unavailable_from_time
            ? `${format24To12Hour(det.unavailable_from_time)} – ${format24To12Hour(det.unavailable_to_time)}`
            : viewLeaveRequest.request_type === 'permission' && det.from_time
              ? `${format24To12Hour(det.from_time)} – ${format24To12Hour(det.to_time)} (${det.duration_minutes || Math.round((Number(det.hours_needed) || 0) * 60)} mins)`
              : null;

        return (
          <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
            <div className="bg-admin-surface border border-admin-border rounded-2xl max-w-lg w-full max-h-[88vh] overflow-y-auto p-6 space-y-4">
              <div className="flex items-center justify-between gap-3 border-b border-admin-border pb-3">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono text-sm font-bold text-admin-text">{viewLeaveRequest.request_number}</span>
                  <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold border ${typeBadgeClass}`}>
                    {typeLabel}
                  </span>
                  <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold border ${STATUS_BADGE[statusKey] || STATUS_BADGE.Pending}`}>
                    {statusKey}
                  </span>
                </div>
                <button
                  onClick={() => setViewLeaveRequest(null)}
                  className="p-1.5 rounded-lg bg-admin-bg border border-admin-border text-admin-muted hover:text-admin-text"
                >
                  <FiX size={16} />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-admin-bg border border-admin-border">
                  <div className="text-admin-muted uppercase font-semibold mb-1">Employee</div>
                  <div className="font-bold text-sm text-admin-text">{viewLeaveRequest.employee_name || viewLeaveRequest.employee_id}</div>
                  <div className="text-admin-secondary mt-0.5">
                    {viewLeaveRequest.employee_id}
                    {viewLeaveRequest.department_name ? ` • ${viewLeaveRequest.department_name}` : ''}
                    {viewLeaveRequest.job_role ? ` • ${viewLeaveRequest.job_role}` : ''}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-admin-bg border border-admin-border">
                  <div className="text-admin-muted uppercase font-semibold mb-1">Schedule</div>
                  <div className="font-bold text-sm text-admin-text">{dateRange}</div>
                  {timeWindow && <div className="text-admin-secondary mt-0.5">{timeWindow}</div>}
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-admin-bg border border-admin-border space-y-1.5">
                <div className="text-xs text-admin-muted uppercase font-semibold">Subject &amp; Description</div>
                <div className="text-sm font-bold text-admin-text">{viewLeaveRequest.title}</div>
                <div className="text-xs text-admin-secondary whitespace-pre-wrap leading-relaxed">{viewLeaveRequest.description}</div>
              </div>

              {viewLeaveRequest.reviewed_by_name && (
                <div className="p-3.5 rounded-xl bg-admin-bg border border-admin-border text-xs space-y-1">
                  <div className="text-admin-muted uppercase font-semibold">Verification Details</div>
                  <div className="text-admin-text font-semibold">
                    {viewLeaveRequest.reviewed_by_name} ({String(viewLeaveRequest.reviewed_by_role || 'admin').toUpperCase()})
                  </div>
                  {viewLeaveRequest.review_comments && (
                    <div className="text-admin-secondary">Note: {viewLeaveRequest.review_comments}</div>
                  )}
                </div>
              )}

              {Array.isArray(viewLeaveRequest.audit_logs) && viewLeaveRequest.audit_logs.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs text-admin-muted uppercase font-semibold">Activity Timeline</div>
                  <div className="space-y-2">
                    {viewLeaveRequest.audit_logs.map((log, i) => (
                      <div key={i} className="p-2.5 rounded-xl bg-admin-bg border border-admin-border text-xs flex items-start justify-between gap-2">
                        <div>
                          <div className="font-bold text-admin-text capitalize">{String(log.action || '').replace(/_/g, ' ')}</div>
                          <div className="text-admin-secondary">{log.actor_name} ({String(log.actor_role || '').toUpperCase()})</div>
                          {log.comments && <div className="text-admin-muted mt-0.5">"{log.comments}"</div>}
                        </div>
                        <div className="text-[11px] text-admin-muted whitespace-nowrap">
                          {log.timestamp ? new Date(log.timestamp).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true }) : ''}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-admin-border">
                {viewLeaveRequest.status === 'pending' && (
                  <>
                    <button
                      onClick={() => { const it = viewLeaveRequest; setViewLeaveRequest(null); setReviewModal({ item: it, action: 'approve' }); setReviewComments(''); }}
                      className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-600 hover:bg-emerald-500/25 text-xs font-semibold transition"
                    >
                      <FiCheckCircle size={14} /> Approve
                    </button>
                    <button
                      onClick={() => { const it = viewLeaveRequest; setViewLeaveRequest(null); setReviewModal({ item: it, action: 'reject' }); setReviewComments(''); }}
                      className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-600 hover:bg-rose-500/25 text-xs font-semibold transition"
                    >
                      <FiXCircle size={14} /> Reject
                    </button>
                  </>
                )}
                <button
                  onClick={() => setViewLeaveRequest(null)}
                  className="px-4 py-2 rounded-xl bg-admin-bg border border-admin-border text-xs font-semibold"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Approve / Reject Leave, Half-Day, Permission Modal */}
      {reviewModal && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-admin-surface border border-admin-border rounded-2xl max-w-md w-full p-6 space-y-4">
            <h3 className="text-lg font-bold">
              {reviewModal.action === 'approve' ? 'Approve' : 'Reject'} {reviewModal.item.request_number}
            </h3>
            <p className="text-xs text-admin-secondary">
              Employee: <strong>{reviewModal.item.employee_name} ({reviewModal.item.employee_id})</strong>
              <br />
              {reviewModal.item.title}
            </p>
            <textarea
              rows={3}
              value={reviewComments}
              onChange={(e) => setReviewComments(e.target.value)}
              placeholder={
                reviewModal.action === 'approve'
                  ? 'Enter reason for approval (required)...'
                  : 'Enter reason for rejection (required)...'
              }
              className="w-full p-3 rounded-xl bg-admin-bg border border-admin-border text-sm focus:outline-none focus:border-admin-accent"
            />
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setReviewModal(null)}
                className="px-4 py-2 rounded-xl bg-admin-bg border border-admin-border text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                disabled={busyId === reviewModal.item.id}
                onClick={handleReviewLeaveRequest}
                className={`px-4 py-2 rounded-xl border text-xs font-semibold transition ${
                  reviewModal.action === 'approve'
                    ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-600 hover:bg-emerald-500/25'
                    : 'bg-rose-500/15 border-rose-500/30 text-rose-600 hover:bg-rose-500/25'
                }`}
              >
                {busyId === reviewModal.item.id
                  ? 'Processing...'
                  : reviewModal.action === 'approve'
                    ? 'Confirm Approve'
                    : 'Confirm Reject'}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Revoke Onboarding Link Modal */}
      {revokeOnboardingModal && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-admin-surface border border-admin-border rounded-2xl max-w-md w-full p-6 space-y-4">
            <h3 className="text-lg font-bold text-rose-400">
              Revoke Onboarding Link ({revokeOnboardingModal.onboarding_number || revokeOnboardingModal.personal_email})
            </h3>
            <p className="text-xs text-admin-secondary">
              Once revoked, the employee will see &ldquo;Link is Revoked&rdquo; and will no longer be able to access or submit this onboarding form.
            </p>
            <textarea
              rows={2}
              value={revokeOnboardingReason}
              onChange={(e) => setRevokeOnboardingReason(e.target.value)}
              placeholder="Reason for revoking link (optional)..."
              className="w-full p-3 rounded-xl bg-admin-bg border border-admin-border text-sm focus:outline-none focus:border-admin-accent"
            />
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setRevokeOnboardingModal(null)}
                className="px-4 py-2 rounded-xl bg-admin-bg border border-admin-border text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                disabled={busyId === `onb-${revokeOnboardingModal.id}`}
                onClick={() => handleRevokeOnboarding(revokeOnboardingModal, revokeOnboardingReason)}
                className="px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-semibold"
              >
                {busyId === `onb-${revokeOnboardingModal.id}` ? 'Revoking...' : 'Confirm Revoke'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Send Correction Onboarding Modal */}
      {sendCorrectionModal && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-admin-surface border border-admin-border rounded-2xl max-w-md w-full p-6 space-y-4">
            <h3 className="text-lg font-bold text-amber-400">
              Send Onboarding Form for Correction ({sendCorrectionModal.onboarding_number || sendCorrectionModal.personal_email})
            </h3>
            <p className="text-xs text-admin-secondary">
              The onboarding form link will be emailed back to <strong>{sendCorrectionModal.personal_email}</strong> with your correction reason. Approval will be blocked until the candidate submits the updated form.
            </p>
            <textarea
              rows={3}
              value={sendCorrectionReason}
              onChange={(e) => setSendCorrectionReason(e.target.value)}
              placeholder="Enter reason for correction (required)..."
              className="w-full p-3 rounded-xl bg-admin-bg border border-admin-border text-sm focus:outline-none focus:border-amber-400"
            />
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setSendCorrectionModal(null)}
                className="px-4 py-2 rounded-xl bg-admin-bg border border-admin-border text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                disabled={busyId === `onb-corr-${sendCorrectionModal.id}`}
                onClick={() => handleSendCorrectionOnboarding(sendCorrectionModal, sendCorrectionReason)}
                className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold"
              >
                {busyId === `onb-corr-${sendCorrectionModal.id}` ? 'Sending...' : 'Send Correction Email'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Revoked Onboarding Modal */}
      {deleteOnboardingModal && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-admin-surface border border-admin-border rounded-2xl max-w-md w-full p-6 space-y-4">
            <h3 className="text-lg font-bold text-rose-400">
              Delete Revoked Onboarding Form ({deleteOnboardingModal.onboarding_number || deleteOnboardingModal.personal_email})
            </h3>
            <p className="text-xs text-admin-secondary">
              Are you sure you want to permanently delete this revoked onboarding application? This action cannot be undone.
            </p>
            <div className="flex justify-end gap-2">
              <button
                disabled={busyId === `onb-del-${deleteOnboardingModal.id}`}
                onClick={() => setDeleteOnboardingModal(null)}
                className="px-4 py-2 rounded-xl bg-admin-bg border border-admin-border text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                disabled={busyId === `onb-del-${deleteOnboardingModal.id}`}
                onClick={() => handleDeleteOnboarding(deleteOnboardingModal)}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold"
              >
                {busyId === `onb-del-${deleteOnboardingModal.id}` ? 'Deleting...' : 'Confirm Delete'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bulk Delete Confirmation Modal */}
      {bulkDeleteModal && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-admin-surface border border-admin-border rounded-2xl max-w-md w-full p-6 space-y-4">
            <h3 className="text-lg font-bold text-rose-400">Delete Selected Records</h3>
            <p className="text-xs text-admin-secondary">
              Are you sure you want to permanently delete <strong>{bulkDeleteModal.ids.length}</strong> selected{' '}
              {bulkDeleteModal.type === 'leave' ? 'request' : 'profile request'} record(s)? This action cannot be undone.
            </p>
            <div className="flex justify-end gap-2">
              <button
                disabled={bulkDeleting}
                onClick={() => setBulkDeleteModal(null)}
                className="px-4 py-2 rounded-xl bg-admin-bg border border-admin-border text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                disabled={bulkDeleting}
                onClick={handleBulkDeleteConfirm}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold"
              >
                {bulkDeleting ? 'Deleting...' : 'Confirm Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
