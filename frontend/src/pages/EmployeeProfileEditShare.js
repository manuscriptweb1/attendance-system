import React, { useState, useEffect } from 'react';
import { useParams } from 'react-router-dom';
import api from '../services/api';
import { FiShield, FiCheckCircle, FiMail, FiRefreshCw, FiUpload, FiArrowRight, FiArrowLeft, FiUser } from 'react-icons/fi';

const STEPS = [
  { id: 1, title: 'Personal & Photo' },
  { id: 2, title: 'Address' },
  { id: 3, title: 'Bank Details' },
  { id: 4, title: 'Identity & Files' },
];

const STEP_FIELDS = {
  1: [
    { key: 'name', label: 'Full Name' },
    { key: 'mobile', label: 'Mobile Number' },
    { key: 'personal_email', label: 'Personal Email' },
    { key: 'date_of_birth', label: 'Date of Birth (YYYY-MM-DD)' },
    { key: 'blood_group', label: 'Blood Group' },
    { key: 'marital_status', label: 'Marital Status' },
    { key: 'emergency_contact_name', label: 'Emergency Contact Name' },
    { key: 'emergency_contact_phone', label: 'Emergency Contact Phone' },
    { key: 'emergency_contact_relation', label: 'Emergency Contact Relation' },
  ],
  2: [
    { key: 'current_address', label: 'Current Address' },
    { key: 'permanent_address', label: 'Permanent Address' },
  ],
  3: [
    { key: 'bank_name', label: 'Bank Name' },
    { key: 'account_holder_name', label: 'Account Holder Name' },
    { key: 'account_number', label: 'Bank Account Number' },
    { key: 'ifsc_code', label: 'IFSC Code' },
  ],
  4: [
    { key: 'pan_card_number', label: 'PAN Number' },
    { key: 'aadhar_card_number', label: 'Aadhaar Number' },
  ],
};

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
  const [step, setStep] = useState(1);
  const [uploadLimits, setUploadLimits] = useState({ imageMaxSizeMb: 1, pdfMaxSizeMb: 2, supportedFileTypes: 'jpg,jpeg,png,pdf' });

  useEffect(() => {
    api.get('/settings/upload-limits').then((res) => {
      if (res.data?.success && res.data.uploadLimits) {
        setUploadLimits(res.data.uploadLimits);
      }
    }).catch(() => {});
  }, []);

  const handleFilePick = (fieldKey, file, isImageOnly = false) => {
    if (!file) return;
    setError('');
    const ext = (file.name.split('.').pop() || '').toLowerCase();
    const allowed = (uploadLimits.supportedFileTypes || 'jpg,jpeg,png,pdf')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    const imageExts = ['jpg', 'jpeg', 'png', 'webp'];
    if (isImageOnly && !imageExts.includes(ext)) {
      setError(`Unsupported profile photo format (.${ext}). Allowed: ${imageExts.join(', ').toUpperCase()}`);
      return;
    }
    if (!isImageOnly && !allowed.includes(ext)) {
      setError(`Unsupported file type (.${ext}). Supported files: ${allowed.join(', ').toUpperCase()}`);
      return;
    }
    const isPdf = ext === 'pdf';
    const maxMb = isPdf ? Number(uploadLimits.pdfMaxSizeMb || 2) : Number(uploadLimits.imageMaxSizeMb || 1);
    if (file.size > maxMb * 1024 * 1024) {
      setError(`${isPdf ? 'PDF' : 'Image'} file size exceeds the ${maxMb} MB limit (${(file.size / (1024 * 1024)).toFixed(2)} MB).`);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setFormData((prev) => {
        const next = {
          ...prev,
          [fieldKey]: reader.result,
          [`${fieldKey}_name`]: file.name,
        };
        if ((fieldKey === 'aadhar_front' || fieldKey === 'aadhar_back') && next.aadhar_front && next.aadhar_back) {
          const img1 = new Image();
          const img2 = new Image();
          img1.onload = () => {
            img2.onload = () => {
              const w = Math.max(img1.width, img2.width, 600);
              const h1 = (img1.height / img1.width) * w;
              const h2 = (img2.height / img2.width) * w;
              const canvas = document.createElement('canvas');
              canvas.width = w;
              canvas.height = h1 + h2 + 20;
              const ctx = canvas.getContext('2d');
              ctx.fillStyle = '#ffffff';
              ctx.fillRect(0, 0, canvas.width, canvas.height);
              ctx.drawImage(img1, 0, 0, w, h1);
              ctx.drawImage(img2, 0, h1 + 20, w, h2);
              const merged = canvas.toDataURL('image/jpeg', 0.88);
              setFormData((p) => ({
                ...p,
                aadhar_card_file: merged,
                aadhar_card_file_name: 'aadhar_front_back_merged.jpg',
              }));
            };
            img2.src = next.aadhar_back;
          };
          img1.src = next.aadhar_front;
        }
        return next;
      });
    };
    reader.readAsDataURL(file);
  };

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
          <form onSubmit={handleSubmit} className="space-y-5">
            {/* Stepper - Mobile Friendly */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pb-3 border-b border-slate-100">
              {STEPS.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setStep(s.id)}
                  className={`flex-1 py-2 px-2 rounded-xl text-xs font-semibold transition-all ${
                    step === s.id
                      ? 'bg-blue-600 text-white shadow-sm'
                      : step > s.id
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      : 'bg-slate-100 text-slate-500'
                  }`}
                >
                  {s.id}. {s.title}
                </button>
              ))}
            </div>

            {step === 1 && (
              <div className="flex items-center gap-4 p-3 rounded-xl bg-slate-50 border border-slate-200">
                <div className="w-16 h-16 rounded-xl bg-white border border-slate-200 overflow-hidden flex items-center justify-center shrink-0">
                  {formData.profile_photo ? (
                    <img src={formData.profile_photo} alt="Profile" className="w-full h-full object-cover" />
                  ) : (
                    <FiUser size={24} className="text-slate-400" />
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-semibold text-slate-700">Profile Photo</p>
                  <p className="text-[11px] text-slate-500 mb-2">Max {uploadLimits.imageMaxSizeMb} MB (JPG, PNG)</p>
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer">
                    <FiUpload size={13} /> Choose Photo
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/jpg"
                      className="hidden"
                      onChange={(e) => handleFilePick('profile_photo', e.target.files?.[0], true)}
                    />
                  </label>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {(STEP_FIELDS[step] || []).map((f) => (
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

            {step === 3 && (
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                <label className="block text-xs font-semibold text-slate-700">Bank Passbook / Cancelled Cheque Image</label>
                <p className="text-[11px] text-slate-500">
                  Max {uploadLimits.imageMaxSizeMb} MB (JPG, PNG)
                </p>
                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer">
                    <FiUpload size={13} /> Choose File
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/jpg"
                      className="hidden"
                      onChange={(e) => handleFilePick('bank_passbook_file', e.target.files?.[0], true)}
                    />
                  </label>
                  {(formData.bank_passbook_file_name || formData.bank_passbook_url) && (
                    <span className="text-xs text-emerald-700 font-medium truncate">
                      {formData.bank_passbook_file_name || 'Bank document attached'}
                    </span>
                  )}
                </div>
              </div>
            )}

            {step === 4 && (
              <div className="space-y-3">
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                  <label className="block text-xs font-semibold text-slate-700">PAN Card Document</label>
                  <p className="text-[11px] text-slate-500">
                    Supported: {(uploadLimits.supportedFileTypes || 'jpg,jpeg,png,pdf').toUpperCase()} • Image max {uploadLimits.imageMaxSizeMb} MB, PDF max {uploadLimits.pdfMaxSizeMb} MB
                  </p>
                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer">
                      <FiUpload size={13} /> Choose PAN File
                      <input
                        type="file"
                        accept=".jpg,.jpeg,.png,.pdf"
                        className="hidden"
                        onChange={(e) => handleFilePick('pan_card_file', e.target.files?.[0], false)}
                      />
                    </label>
                    {(formData.pan_card_file_name || formData.pan_card_url) && (
                      <span className="text-xs text-emerald-700 font-medium truncate">
                        {formData.pan_card_file_name || 'PAN attached'}
                      </span>
                    )}
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                  <label className="block text-xs font-semibold text-slate-700">Aadhaar Card (Front & Back — Auto Merged)</label>
                  <p className="text-[11px] text-slate-500">
                    Upload Front and Back images (max {uploadLimits.imageMaxSizeMb} MB each). They will be merged automatically.
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                    <label className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg bg-white border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer">
                      <FiUpload size={13} /> {formData.aadhar_front_name ? 'Front ✓' : 'Choose Front'}
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/jpg"
                        className="hidden"
                        onChange={(e) => handleFilePick('aadhar_front', e.target.files?.[0], true)}
                      />
                    </label>
                    <label className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg bg-white border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer">
                      <FiUpload size={13} /> {formData.aadhar_back_name ? 'Back ✓' : 'Choose Back'}
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/jpg"
                        className="hidden"
                        onChange={(e) => handleFilePick('aadhar_back', e.target.files?.[0], true)}
                      />
                    </label>
                  </div>
                  {(formData.aadhar_card_file_name || formData.aadhar_card_url) && (
                    <p className="text-xs text-emerald-700 font-medium">
                      ✓ {formData.aadhar_card_file_name || 'Aadhaar Front & Back merged'}
                    </p>
                  )}
                </div>
              </div>
            )}

            <div className="flex items-center justify-between pt-2">
              <button
                type="button"
                disabled={step === 1}
                onClick={() => setStep((s) => Math.max(1, s - 1))}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-300 text-slate-700 text-sm font-semibold hover:bg-slate-50 disabled:opacity-40"
              >
                <FiArrowLeft size={14} /> Previous
              </button>
              {step < 4 ? (
                <button
                  type="button"
                  onClick={() => setStep((s) => Math.min(4, s + 1))}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700"
                >
                  Next <FiArrowRight size={14} />
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={busy}
                  className="px-6 py-2.5 rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 disabled:opacity-50"
                >
                  Submit Updated Profile to HR
                </button>
              )}
            </div>
          </form>
        ) : null}
      </div>
    </div>
  );
}
