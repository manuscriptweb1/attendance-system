import React, { useState, useEffect } from 'react';
import { useParams } from 'react-router-dom';
import api from '../services/api';
import { FiUserPlus, FiLock, FiCheckCircle, FiAlertCircle, FiUpload, FiLoader } from 'react-icons/fi';

export default function EmployeeOnboardingForm() {
  const { token } = useParams();
  const [loading, setLoading] = useState(true);
  const [appInfo, setAppInfo] = useState(null);
  const [error, setError] = useState('');
  const [popupError, setPopupError] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [photoFile, setPhotoFile] = useState(null);
  const [docFiles, setDocFiles] = useState([]);
  const [form, setForm] = useState({
    name: '',
    mobile: '',
    alternate_phone_number: '',
    date_of_birth: '',
    gender: '',
    blood_group: '',
    marital_status: '',
    current_address: '',
    permanent_address: '',
    emergency_contact_name: '',
    emergency_contact_phone: '',
    emergency_contact_relation: '',
    bank_name: '',
    bank_address: '',
    account_holder_name: '',
    account_number: '',
    ifsc_code: '',
    pan_card_number: '',
    aadhar_card_number: '',
    uan_number: '',
    esic_number: '',
  });

  useEffect(() => {
    (async () => {
      try {
        setLoading(true);
        const res = await api.get(`/employee-onboarding/public/${token}`, { skipServerDown: true });
        if (res.data?.success) {
          setAppInfo(res.data.application);
          if (res.data.application?.status !== 'Invited') {
            setSubmitted(true);
          }
        }
      } catch (err) {
        setError(err.response?.data?.message || 'Invalid or expired onboarding link.');
      } finally {
        setLoading(false);
      }
    })();
  }, [token]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const required = [
      ['name', 'Full Name'],
      ['mobile', 'Mobile Number'],
      ['date_of_birth', 'Date of Birth'],
      ['blood_group', 'Blood Group'],
      ['current_address', 'Current Address'],
      ['permanent_address', 'Permanent Address'],
    ];
    const missing = required.filter(([k]) => !String(form[k] || '').trim()).map(([, label]) => label);
    if (!photoFile) missing.push('Passport Photo');
    if (missing.length > 0) {
      setPopupError(`Please complete all mandatory (*) fields:\n• ${missing.join('\n• ')}`);
      return;
    }
    try {
      setBusy(true);
      setError('');
      const fd = new FormData();
      Object.entries(form).forEach(([k, v]) => {
        if (v !== undefined && v !== null && String(v).trim() !== '') {
          fd.append(k, String(v).trim());
        }
      });
      if (photoFile) {
        if (photoFile.size > 1 * 1024 * 1024) {
          setError('Passport Photo must be 1 MB or less.');
          setBusy(false);
          return;
        }
        fd.append('photo', photoFile);
      }
      for (const f of Array.from(docFiles || [])) {
        const isPdf = f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf');
        if (isPdf && f.size > 2 * 1024 * 1024) {
          setError(`PDF "${f.name}" exceeds the 2 MB maximum limit.`);
          setBusy(false);
          return;
        }
        if (!isPdf && f.size > 1 * 1024 * 1024) {
          setError(`Image "${f.name}" exceeds the 1 MB maximum limit.`);
          setBusy(false);
          return;
        }
        fd.append('documents', f);
      }

      const res = await api.post(`/employee-onboarding/public/${token}/submit`, fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
        skipServerDown: true,
      });
      if (res.data?.success) {
        setSubmitted(true);
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to submit onboarding form.');
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center text-slate-600 text-sm">
        Loading onboarding form...
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 py-8 px-4">
      <div className="max-w-3xl mx-auto bg-white rounded-2xl border border-slate-200 p-6 sm:p-8 shadow-sm space-y-6">
        <div className="flex items-center gap-3 border-b border-slate-100 pb-4">
          <div className="w-11 h-11 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
            <FiUserPlus size={22} />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">Employee Onboarding Form</h1>
            <p className="text-xs text-slate-500">
              Complete your personal, bank, and identity details for HR verification.
            </p>
          </div>
        </div>

        {error && (() => {
          const isPositiveStatus = /approved|submitted|completed/i.test(error);
          return (
            <div
              className={`p-3.5 rounded-xl border text-sm flex items-center gap-2.5 ${
                isPositiveStatus
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                  : 'bg-rose-50 border-rose-200 text-rose-700'
              }`}
            >
              {isPositiveStatus ? (
                <FiCheckCircle className="shrink-0 text-emerald-600" size={18} />
              ) : (
                <FiAlertCircle className="shrink-0 text-rose-600" size={18} />
              )}
              <span>{error}</span>
            </div>
          );
        })()}

        {submitted ? (
          <div className="text-center py-10 space-y-3">
            <FiCheckCircle className="mx-auto text-emerald-500" size={48} />
            <h2 className="text-lg font-bold text-slate-900">Onboarding Form Submitted!</h2>
            <p className="text-sm text-slate-600 max-w-md mx-auto">
              HR/Admin will review your details, assign your salary and official email, and send your login credentials.
            </p>
          </div>
        ) : appInfo ? (
          <form onSubmit={handleSubmit} className="space-y-6">
            {/* Locked Fields */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-50 p-4 rounded-xl border border-slate-200 text-xs">
              <div>
                <span className="text-slate-500 font-semibold flex items-center gap-1">
                  <FiLock size={11} /> Personal Email
                </span>
                <p className="font-bold text-slate-800 mt-1 break-all">{appInfo.personal_email}</p>
              </div>
              <div>
                <span className="text-slate-500 font-semibold flex items-center gap-1">
                  <FiLock size={11} /> Department (Locked)
                </span>
                <p className="font-bold text-slate-800 mt-1">{appInfo.department_name}</p>
              </div>
              <div>
                <span className="text-slate-500 font-semibold flex items-center gap-1">
                  <FiLock size={11} /> Job Role (Locked)
                </span>
                <p className="font-bold text-slate-800 mt-1">{appInfo.job_role}</p>
              </div>
            </div>

            {/* Personal Info */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Full Name *</label>
                <input required type="text" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Mobile Number *</label>
                <input required type="tel" value={form.mobile} onChange={(e) => setForm({ ...form, mobile: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Date of Birth *</label>
                <input required type="date" value={form.date_of_birth} onChange={(e) => setForm({ ...form, date_of_birth: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Alternate Phone</label>
                <input type="tel" value={form.alternate_phone_number} onChange={(e) => setForm({ ...form, alternate_phone_number: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Gender</label>
                <select value={form.gender} onChange={(e) => setForm({ ...form, gender: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm">
                  <option value="">Select</option>
                  <option value="Male">Male</option>
                  <option value="Female">Female</option>
                  <option value="Other">Other</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Blood Group <span className="text-rose-500">*</span></label>
                <select value={form.blood_group} onChange={(e) => setForm({ ...form, blood_group: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white">
                  <option value="">Select Blood Group</option>
                  {['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map((bg) => (
                    <option key={bg} value={bg}>{bg}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Marital Status</label>
                <select value={form.marital_status} onChange={(e) => setForm({ ...form, marital_status: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white">
                  <option value="">Select Marital Status</option>
                  <option value="Married">Married</option>
                  <option value="Single">Single</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-600 mb-1">Current Address</label>
                <input type="text" value={form.current_address} onChange={(e) => setForm({ ...form, current_address: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm" />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-600 mb-1">Permanent Address</label>
                <input type="text" value={form.permanent_address} onChange={(e) => setForm({ ...form, permanent_address: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm" />
              </div>
            </div>

            {/* Emergency & Bank & Govt ID */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Emergency Contact Name</label>
                <input type="text" value={form.emergency_contact_name} onChange={(e) => setForm({ ...form, emergency_contact_name: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Emergency Contact Phone</label>
                <input type="tel" value={form.emergency_contact_phone} onChange={(e) => setForm({ ...form, emergency_contact_phone: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Bank Name</label>
                <input type="text" value={form.bank_name} onChange={(e) => setForm({ ...form, bank_name: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Account Holder Name</label>
                <input type="text" value={form.account_holder_name} onChange={(e) => setForm({ ...form, account_holder_name: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Account Number</label>
                <input type="text" value={form.account_number} onChange={(e) => setForm({ ...form, account_number: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">IFSC Code</label>
                <input type="text" value={form.ifsc_code} onChange={(e) => setForm({ ...form, ifsc_code: e.target.value.toUpperCase() })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">PAN Number</label>
                <input type="text" value={form.pan_card_number} onChange={(e) => setForm({ ...form, pan_card_number: e.target.value.toUpperCase() })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Aadhaar Number (12 digits)</label>
                <input type="text" maxLength={12} value={form.aadhar_card_number} onChange={(e) => setForm({ ...form, aadhar_card_number: e.target.value.replace(/\D/g, '') })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm" />
              </div>
            </div>

            {/* Uploads */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  <FiUpload className="inline mr-1" /> Passport Photo (Max 1 MB)
                </label>
                <div className="flex items-center gap-2 flex-wrap">
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(e) => {
                      const f = e.target.files?.[0] || null;
                      if (f && f.size > 1 * 1024 * 1024) {
                        setError('Passport Photo must be 1 MB or less.');
                        e.target.value = '';
                        setPhotoFile(null);
                        return;
                      }
                      setError('');
                      setPhotoFile(f);
                    }}
                    className="text-xs"
                  />
                  {photoFile && (
                    <button
                      type="button"
                      onClick={(e) => {
                        setPhotoFile(null);
                        const inp = e.currentTarget.previousSibling;
                        if (inp) inp.value = '';
                      }}
                      className="px-2 py-0.5 rounded-md border border-slate-300 bg-slate-100 text-slate-700 text-[11px] font-semibold hover:bg-slate-200"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  <FiUpload className="inline mr-1" /> Documents (Images ≤ 1 MB, PDF ≤ 2 MB)
                </label>
                <div className="flex items-center gap-2 flex-wrap">
                  <input
                    type="file"
                    multiple
                    accept="image/jpeg,image/png,image/webp,.pdf"
                    onChange={(e) => {
                      const files = Array.from(e.target.files || []);
                      for (const f of files) {
                        const isPdf = f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf');
                        if (isPdf && f.size > 2 * 1024 * 1024) {
                          setError(`PDF "${f.name}" must be 2 MB or less.`);
                          e.target.value = '';
                          setDocFiles([]);
                          return;
                        }
                        if (!isPdf && f.size > 1 * 1024 * 1024) {
                          setError(`Image "${f.name}" must be 1 MB or less.`);
                          e.target.value = '';
                          setDocFiles([]);
                          return;
                        }
                      }
                      setError('');
                      setDocFiles(files);
                    }}
                    className="text-xs"
                  />
                  {docFiles.length > 0 && (
                    <button
                      type="button"
                      onClick={(e) => {
                        setDocFiles([]);
                        const inp = e.currentTarget.previousSibling;
                        if (inp) inp.value = '';
                      }}
                      className="px-2 py-0.5 rounded-md border border-slate-300 bg-slate-100 text-slate-700 text-[11px] font-semibold hover:bg-slate-200"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 disabled:opacity-50"
              >
                {busy ? (
                  <>
                    <FiLoader className="animate-spin" size={15} /> Submitting...
                  </>
                ) : (
                  'Submit Onboarding Form'
                )}
              </button>
            </div>
          </form>
        ) : null}
      </div>
      {popupError && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60">
          <div className="w-full max-w-sm bg-white rounded-2xl shadow-xl border border-slate-200 p-5 space-y-3">
            <h3 className="text-base font-bold text-rose-600">Required Details Missing</h3>
            <p className="text-xs sm:text-sm text-slate-700 whitespace-pre-line leading-relaxed">{popupError}</p>
            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={() => setPopupError('')}
                className="px-5 py-2 rounded-xl bg-blue-600 text-white text-xs sm:text-sm font-semibold hover:bg-blue-700"
              >
                OK
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
