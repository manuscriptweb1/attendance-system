import React, { useState, useEffect } from 'react';
import { useParams } from 'react-router-dom';
import api from '../services/api';
import { formatDate } from '../utils/dateUtils';
import {
  FiShield, FiUser, FiMail, FiPhone, FiMapPin, FiBriefcase,
  FiCreditCard, FiClock, FiAlertCircle
} from 'react-icons/fi';

export default function SharedEmployeeProfile() {
  const { token } = useParams();
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    (async () => {
      try {
        setLoading(true);
        const res = await api.get(`/public/shared-profile/${token}`);
        if (res.data?.success) {
          setData(res.data);
        } else {
          setError(res.data?.message || 'Unable to load shared profile.');
        }
      } catch (err) {
        setError(
          err.response?.data?.message ||
            'This shared profile link is invalid or has expired (15-minute limit).'
        );
      } finally {
        setLoading(false);
      }
    })();
  }, [token]);

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center text-slate-600 text-sm">
        Loading shared employee profile...
      </div>
    );
  }

  if (error || !data?.employee) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-3 shadow-sm">
          <FiAlertCircle className="mx-auto text-rose-500" size={40} />
          <h1 className="text-lg font-bold text-slate-900">Link Unavailable</h1>
          <p className="text-sm text-slate-600">{error}</p>
        </div>
      </div>
    );
  }

  const emp = data.employee;
  const initials = String(emp.name || 'E')
    .split(' ')
    .map((w) => w[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  const Field = ({ label, value, mono = false }) => (
    <div>
      <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">{label}</p>
      <p className={`text-sm font-semibold text-slate-900 mt-0.5 break-all ${mono ? 'font-mono' : ''}`}>
        {value || '—'}
      </p>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 py-8 px-4">
      <div className="max-w-5xl mx-auto space-y-6">
        {/* Read-Only Banner */}
        <div className="flex flex-wrap items-center justify-between gap-3 bg-blue-50 border border-blue-200 rounded-2xl px-5 py-3 text-xs text-blue-800">
          <div className="flex items-center gap-2 font-semibold">
            <FiShield size={15} />
            <span>Read-Only Shared Employee Profile • {data.company?.company_name || 'MTM Attendance'}</span>
          </div>
          <div className="flex items-center gap-1.5 font-medium">
            <FiClock size={13} />
            <span>Expires: {new Date(data.expiresAt).toLocaleTimeString()}</span>
          </div>
        </div>

        {/* Header Card */}
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm flex flex-col sm:flex-row items-center gap-5">
          <div className="w-20 h-20 rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-600 flex items-center justify-center text-white text-2xl font-extrabold shrink-0 overflow-hidden">
            {emp.photo_url ? (
              <img src={emp.photo_url} alt={emp.name} className="w-full h-full object-cover" />
            ) : (
              initials
            )}
          </div>
          <div className="text-center sm:text-left flex-1">
            <div className="flex items-center justify-center sm:justify-start gap-2.5 flex-wrap">
              <h1 className="text-2xl font-extrabold text-slate-900">{emp.name}</h1>
              <span className="text-xs font-mono px-2.5 py-0.5 rounded-lg bg-slate-100 border border-slate-200 text-slate-700">
                {emp.employee_id}
              </span>
              <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                {emp.status || 'Active'}
              </span>
            </div>
            <p className="text-sm text-slate-600 mt-1">
              {emp.job_role} • {emp.department_name}
            </p>
            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-4 mt-2 text-xs text-slate-500">
              <span className="flex items-center gap-1"><FiMail size={13} /> {emp.email || '—'}</span>
              <span className="flex items-center gap-1"><FiPhone size={13} /> {emp.mobile || '—'}</span>
            </div>
          </div>
        </div>

        {/* Details Grid (All Details, Masked ID Proofs) */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4 shadow-sm">
            <h2 className="text-sm font-bold text-slate-800 uppercase tracking-wider flex items-center gap-2 border-b border-slate-100 pb-3">
              <FiUser className="text-blue-600" /> Personal Information
            </h2>
            <div className="grid grid-cols-2 gap-4">
              <Field label="Date of Birth" value={emp.date_of_birth ? formatDate(emp.date_of_birth) : null} />
              <Field label="Gender" value={emp.gender} />
              <Field label="Blood Group" value={emp.blood_group} />
              <Field label="Marital Status" value={emp.marital_status} />
              <Field label="Personal Email" value={emp.personal_email} />
              <Field label="Alternate Phone" value={emp.alternate_phone_number} />
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4 shadow-sm">
            <h2 className="text-sm font-bold text-slate-800 uppercase tracking-wider flex items-center gap-2 border-b border-slate-100 pb-3">
              <FiBriefcase className="text-indigo-600" /> Employment & Emergency
            </h2>
            <div className="grid grid-cols-2 gap-4">
              <Field label="Department" value={emp.department_name} />
              <Field label="Job Role" value={emp.job_role} />
              <Field label="Joining Date" value={emp.joining_date ? formatDate(emp.joining_date) : null} />
              <Field label="Emergency Contact" value={emp.emergency_contact_name} />
              <Field label="Emergency Phone" value={emp.emergency_contact_phone} />
              <Field label="Relation" value={emp.emergency_contact_relation} />
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4 shadow-sm">
            <h2 className="text-sm font-bold text-slate-800 uppercase tracking-wider flex items-center gap-2 border-b border-slate-100 pb-3">
              <FiMapPin className="text-purple-600" /> Address Details
            </h2>
            <div className="space-y-3">
              <Field label="Current Address" value={emp.current_address} />
              <Field label="Permanent Address" value={emp.permanent_address} />
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4 shadow-sm">
            <h2 className="text-sm font-bold text-slate-800 uppercase tracking-wider flex items-center gap-2 border-b border-slate-100 pb-3">
              <FiCreditCard className="text-emerald-600" /> Bank & Masked Identity
            </h2>
            <div className="grid grid-cols-2 gap-4">
              <Field label="Bank Name" value={emp.bank_name} />
              <Field label="Account Holder" value={emp.account_holder_name} />
              <Field label="Account Number" value={emp.account_number_masked} mono />
              <Field label="IFSC Code" value={emp.ifsc_code} mono />
              <Field label="PAN Number" value={emp.pan_card_number_masked} mono />
              <Field label="Aadhaar Number" value={emp.aadhar_card_number_masked} mono />
              <Field label="UAN Number" value={emp.uan_number_masked} mono />
              <Field label="ESIC Number" value={emp.esic_number_masked} mono />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
