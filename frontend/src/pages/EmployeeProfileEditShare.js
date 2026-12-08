import React, { useState, useEffect } from 'react';
import { useParams } from 'react-router-dom';
import api from '../services/api';
import { FiShield, FiCheckCircle, FiMail, FiRefreshCw } from 'react-icons/fi';

const EDITABLE_FIELDS = [
  { key: 'name', label: 'Full Name' },
  { key: 'mobile', label: 'Mobile Number' },
  { key: 'personal_email', label: 'Personal Email' },
  { key: 'date_of_birth', label: 'Date of Birth (YYYY-MM-DD)' },
  { key: 'blood_group', label: 'Blood Group' },
  { key: 'marital_status', label: 'Marital Status' },
  { key: 'emergency_contact_name', label: 'Emergency Contact Name' },
  { key: 'emergency_contact_phone', label: 'Emergency Contact Phone' },
  { key: 'emergency_contact_relation', label: 'Emergency Contact Relation' },
  { key: 'current_address', label: 'Current Address' },
  { key: 'permanent_address', label: 'Permanent Address' },
  { key: 'bank_name', label: 'Bank Name' },
  { key: 'account_holder_name', label: 'Account Holder Name' },
  { key: 'account_number', label: 'Bank Account Number' },
  { key: 'ifsc_code', label: 'IFSC Code' },
  { key: 'pan_card_number', label: 'PAN Number' },
  { key: 'aadhar_card_number', label: 'Aadhaar Number' },
];

export default function EmployeeProfileEditShare() {
  const { token } = useParams();
  const [loading, setLoading] = useState(true);
  const [info, setInfo] = useState(null);
  const [error, setError] = useState('');
  const [otp, setOtp] = useState('');
  const [verified, setVerified] = useState(false);
  const [formData, setFormData] = useState({});
  const [busy, setBusy] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');

  useEffect(() => {
    (async () => {
      try {
        setLoading(true);
        const res = await api.get(`/profile-update-requests/public/${token}`);
        if (res.data?.success) {
          setInfo(res.data.request);
        }
      } catch (err) {
        setError(err.response?.data?.message || 'Invalid or expired link.');
      } finally {
        setLoading(false);
      }
    })();
  }, [token]);

  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    try {
      setBusy(true);
      setError('');
      const res = await api.post(`/profile-update-requests/public/${token}/verify-otp`, { otp });
      if (res.data?.success) {
        setVerified(true);
        setFormData({ ...(res.data.profile || {}), ...(res.data.requested_changes || {}) });
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Invalid OTP.');
    } finally {
      setBusy(false);
    }
  };

  const handleResendOtp = async () => {
    try {
      setBusy(true);
      setError('');
      const res = await api.post(`/profile-update-requests/public/${token}/send-otp`);
      setStatusMsg(res.data?.message || 'OTP sent.');
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to resend OTP.');
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      setBusy(true);
      setError('');
      const res = await api.post(`/profile-update-requests/public/${token}/submit`, {
        submitted_data: formData
      });
      if (res.data?.success) {
        setSubmitted(true);
        setStatusMsg(res.data.message);
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to submit profile.');
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-slate-600">
        Verifying secure link...
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 py-10 px-4">
      <div className="max-w-2xl mx-auto bg-white rounded-2xl shadow-sm border border-slate-200 p-6 sm:p-8 space-y-6">
        <div className="flex items-center gap-3 border-b border-slate-100 pb-4">
          <div className="w-11 h-11 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
            <FiShield size={22} />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">Secure Profile Update</h1>
            {info && (
              <p className="text-xs text-slate-500">
                Request {info.request_number} • {info.employee_name} ({info.employee_id})
              </p>
            )}
          </div>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm">
            {error}
          </div>
        )}
        {statusMsg && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-sm">
            {statusMsg}
          </div>
        )}

        {submitted ? (
          <div className="text-center py-8 space-y-3">
            <FiCheckCircle className="mx-auto text-emerald-500" size={44} />
            <h2 className="text-lg font-bold text-slate-900">Profile Submitted to HR</h2>
            <p className="text-sm text-slate-600">
              Your updated details have been sent to HR for verification and one-click approval.
            </p>
          </div>
        ) : !verified && info ? (
          <form onSubmit={handleVerifyOtp} className="space-y-4">
            <p className="text-sm text-slate-600 flex items-center gap-2">
              <FiMail className="text-blue-600" />
              Enter the 6-digit OTP sent to <strong>{info.masked_email}</strong>
            </p>
            <input
              type="text"
              maxLength={6}
              value={otp}
              onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))}
              placeholder="Enter 6-digit OTP"
              className="w-full px-4 py-3 rounded-xl border border-slate-300 text-center text-lg font-mono tracking-widest focus:outline-none focus:border-blue-500"
              required
            />
            <div className="flex items-center justify-between gap-3">
              <button
                type="button"
                disabled={busy}
                onClick={handleResendOtp}
                className="flex items-center gap-1.5 text-xs font-semibold text-blue-600 hover:underline"
              >
                <FiRefreshCw size={13} /> Resend OTP
              </button>
              <button
                type="submit"
                disabled={busy || otp.length < 6}
                className="px-6 py-2.5 rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 disabled:opacity-50"
              >
                Verify & Unlock Form
              </button>
            </div>
          </form>
        ) : verified ? (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {EDITABLE_FIELDS.map((f) => (
                <div key={f.key} className={f.key.includes('address') ? 'sm:col-span-2' : ''}>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">{f.label}</label>
                  <input
                    type="text"
                    value={formData[f.key] || ''}
                    onChange={(e) => setFormData((prev) => ({ ...prev, [f.key]: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-blue-500"
                  />
                </div>
              ))}
            </div>
            <div className="flex justify-end pt-2">
              <button
                type="submit"
                disabled={busy}
                className="px-6 py-2.5 rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 disabled:opacity-50"
              >
                Submit Updated Profile to HR
              </button>
            </div>
          </form>
        ) : null}
      </div>
    </div>
  );
}
