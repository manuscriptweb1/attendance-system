import React, { useState, useEffect, useRef } from 'react';
import { useParams } from 'react-router-dom';
import api from '../services/api';
import { FiShield, FiCheckCircle, FiAlertCircle, FiMail, FiRefreshCw, FiUpload, FiArrowRight, FiArrowLeft, FiUser, FiLoader } from 'react-icons/fi';

const STEPS = [
  { id: 1, title: 'Personal & Photo' },
  { id: 2, title: 'Address' },
  { id: 3, title: 'Bank Details' },
  { id: 4, title: 'Identity & Files' },
  { id: 5, title: 'Preview & Submit' },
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
    { key: 'confirm_account_number', label: 'Confirm Bank Account Number' },
    { key: 'ifsc_code', label: 'IFSC Code' },
  ],
  4: [
    { key: 'pan_card_number', label: 'PAN Number' },
    { key: 'aadhar_card_number', label: 'Aadhaar Number' },
  ],
};

const resolveFileUrl = (raw) => {
  if (!raw || typeof raw !== 'string') return '';
  if (raw.startsWith('http') || raw.startsWith('data:')) return raw;
  const base = (process.env.REACT_APP_API_URL || '').replace(/\/api\/?$/, '');
  return `${base}${raw.startsWith('/') ? '' : '/'}${raw}`;
};

export default function EmployeeProfileEditShare() {
  const { token } = useParams();
  const [loading, setLoading] = useState(true);
  const [info, setInfo] = useState(null);
  const [error, setError] = useState('');
  const [otp, setOtp] = useState('');
  const [verified, setVerified] = useState(false);
  const [sessionToken, setSessionToken] = useState(() => localStorage.getItem(`form_session_${token}`) || '');
  const [savingDraft, setSavingDraft] = useState(false);
  const [formData, setFormData] = useState({});
  const [busy, setBusy] = useState(false);
  const [resendingOtp, setResendingOtp] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [step, setStep] = useState(1);
  const [uploadLimits, setUploadLimits] = useState({ imageMaxSizeMb: 1, pdfMaxSizeMb: 5, supportedFileTypes: 'jpg,jpeg,png,pdf' });
  const [aadharUploadMode, setAadharUploadMode] = useState('images');
  const [fieldErrors, setFieldErrors] = useState({});
  const [popupError, setPopupError] = useState('');
  const [cropSrc, setCropSrc] = useState(null);
  const [cropZoom, setCropZoom] = useState(1);
  const [cropX, setCropX] = useState(0);
  const [cropY, setCropY] = useState(0);
  const errorRef = useRef(null);
  const formDataRef = useRef(formData);
  const isDirtyRef = useRef(false);

  useEffect(() => {
    formDataRef.current = formData;
    if (verified && !submitted) {
      isDirtyRef.current = true;
      try {
        const lightweight = { ...formData };
        ['profile_photo', 'pan_card_file', 'aadhar_card_file', 'bank_passbook_file'].forEach((k) => {
          if (typeof lightweight[k] === 'string' && lightweight[k].startsWith('data:')) {
            delete lightweight[k];
          }
        });
        localStorage.setItem(`form_draft_${token}`, JSON.stringify(lightweight));
      } catch {
        // ignore storage quota errors
      }
    }
  }, [formData, verified, submitted, token]);

  useEffect(() => {
    if (error) {
      errorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [error]);

  useEffect(() => {
    if (!statusMsg) return;
    const timer = setTimeout(() => setStatusMsg(''), 3000);
    return () => clearTimeout(timer);
  }, [statusMsg]);

  useEffect(() => {
    api.get('/settings/upload-limits', { skipServerDown: true }).then((res) => {
      if (res.data?.success && res.data.uploadLimits) {
        setUploadLimits(res.data.uploadLimits);
      }
    }).catch(() => {});
  }, []);

  const clearFileField = (fieldKey) => {
    setFieldErrors((prev) => ({ ...prev, [fieldKey]: '' }));
    setFormData((prev) => {
      const next = { ...prev, [fieldKey]: '', [`${fieldKey}_name`]: '' };
      if (fieldKey === 'profile_photo') next.photo_url = '';
      if (fieldKey === 'bank_passbook_file') next.bank_passbook_url = '';
      if (fieldKey === 'pan_card_file') next.pan_card_url = '';
      if (fieldKey === 'aadhar_front' || fieldKey === 'aadhar_back' || fieldKey === 'aadhar_card_file') {
        next.aadhar_front = '';
        next.aadhar_front_name = '';
        next.aadhar_back = '';
        next.aadhar_back_name = '';
        next.aadhar_card_file = '';
        next.aadhar_card_file_name = '';
        next.aadhar_card_url = '';
      }
      return next;
    });
  };

  const handleFilePick = (fieldKey, file, isImageOnly = false, inputEl = null) => {
    if (!file) return;
    setError('');
    setFieldErrors((prev) => ({ ...prev, [fieldKey]: '' }));
    const clearInvalid = (msg) => {
      if (inputEl) inputEl.value = '';
      clearFileField(fieldKey);
      setFieldErrors((prev) => ({ ...prev, [fieldKey]: msg }));
    };
    const ext = (file.name.split('.').pop() || '').toLowerCase();
    const allowed = (uploadLimits.supportedFileTypes || 'jpg,jpeg,png,pdf')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    const imageExts = ['jpg', 'jpeg', 'png', 'webp'];
    if (isImageOnly && !imageExts.includes(ext)) {
      clearInvalid(`Unsupported format (.${ext}). Allowed: ${imageExts.join(', ').toUpperCase()}`);
      return;
    }
    if (!isImageOnly && !allowed.includes(ext)) {
      clearInvalid(`Unsupported file (.${ext}). Supported: ${allowed.join(', ').toUpperCase()}`);
      return;
    }
    const isPdf = ext === 'pdf';
    const isIdentityDoc = ['pan_card_file', 'aadhar_card_file', 'aadhar_front', 'aadhar_back'].includes(fieldKey);
    const maxMb = isPdf
      ? Math.max(Number(uploadLimits.pdfMaxSizeMb || 5), 5)
      : isIdentityDoc
        ? Math.max(Number(uploadLimits.imageMaxSizeMb || 5), 5)
        : Number(uploadLimits.imageMaxSizeMb || 1);
    if (file.size > maxMb * 1024 * 1024) {
      clearInvalid(`File exceeds ${maxMb} MB limit (${(file.size / (1024 * 1024)).toFixed(2)} MB).`);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (fieldKey === 'profile_photo') {
        setCropZoom(1);
        setCropX(0);
        setCropY(0);
        setCropSrc(reader.result);
        return;
      }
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
              const w = Math.max(img1.width, img2.width, 1200);
              const h1 = (img1.height / img1.width) * w;
              const h2 = (img2.height / img2.width) * w;
              const canvas = document.createElement('canvas');
              canvas.width = w;
              canvas.height = h1 + h2 + 20;
              const ctx = canvas.getContext('2d');
              ctx.fillStyle = '#ffffff';
              ctx.fillRect(0, 0, canvas.width, canvas.height);
              ctx.imageSmoothingEnabled = true;
              ctx.imageSmoothingQuality = 'high';
              ctx.drawImage(img1, 0, 0, w, h1);
              ctx.drawImage(img2, 0, h1 + 20, w, h2);
              const merged = canvas.toDataURL('image/jpeg', 0.96);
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
        const res = await api.get(`/profile-update-requests/public/${token}`, {
          skipServerDown: true,
        });
        if (res.data?.success) {
          setInfo(res.data.request);
          if (res.data.request?.status === 'Submitted' || res.data.request?.status === 'Approved') {
            setSubmitted(true);
          }
        }
      } catch (err) {
        setError(err.response?.data?.message || 'Unable to load link. Please check your connection and refresh.');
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
      const res = await api.post(
        `/profile-update-requests/public/${token}/verify-otp`,
        { otp },
        { skipServerDown: true }
      );
      if (res.data?.success) {
        if (res.data.session_token) {
          localStorage.setItem(`form_session_${token}`, res.data.session_token);
          setSessionToken(res.data.session_token);
        }
        setVerified(true);
        setStatusMsg('OTP verified. Please complete your profile details.');
        setFormData({
          ...(res.data.profile || {}),
          ...(res.data.requested_changes || {}),
          ...(res.data.draft_data || {}),
        });
        isDirtyRef.current = false;
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Invalid OTP.');
    } finally {
      setBusy(false);
    }
  };

  const handleResendOtp = async () => {
    try {
      setResendingOtp(true);
      setError('');
      const res = await api.post(`/profile-update-requests/public/${token}/send-otp`, {}, { skipServerDown: true });
      setStatusMsg(res.data?.message || 'OTP sent.');
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to resend OTP.');
    } finally {
      setResendingOtp(false);
    }
  };

  const checkSession = async () => {
    const activeTok = sessionToken || localStorage.getItem(`form_session_${token}`);
    if (!activeTok) {
      setVerified(false);
      setError('Session is not valid. Please verify OTP.');
      return false;
    }
    try {
      await api.post(`/profile-update-requests/public/${token}/validate-session`, {}, {
        headers: { 'x-form-session': activeTok },
        skipServerDown: true,
      });
      return true;
    } catch (err) {
      const code = err.response?.data?.errorCode;
      if (code === 'SESSION_OTHER_DEVICE') {
        setError('Session failed: this form was opened on another device.');
      } else if (err.response?.status === 401 || err.response?.status === 404 || code === 'SESSION_INVALID') {
        localStorage.removeItem(`form_session_${token}`);
        setSessionToken('');
        setVerified(false);
        setError(err.response?.data?.message || 'Session expired. Please verify OTP again.');
      } else {
        setError(err.response?.data?.message || 'Unable to verify session. Please try again.');
      }
      return false;
    }
  };

  const handleSaveDraft = async (silent = false) => {
    const activeTok = sessionToken || localStorage.getItem(`form_session_${token}`);
    if (!activeTok) return;
    try {
      if (!silent) setSavingDraft(true);
      const res = await api.post(
        `/profile-update-requests/public/${token}/save-draft`,
        { draft_data: formDataRef.current, send_email: !silent },
        { headers: { 'x-form-session': activeTok }, skipServerDown: true }
      );
      if (res.data?.success && res.data.draft_data) {
        isDirtyRef.current = false;
        setFormData((prev) => ({ ...prev, ...res.data.draft_data }));
        if (!silent) setStatusMsg(res.data.message || 'Saved! A continue link has been sent to your email.');
      }
    } catch (err) {
      const code = err.response?.data?.errorCode;
      if (code === 'SESSION_OTHER_DEVICE') {
        setError('Session failed: this form was opened on another device.');
      } else if (err.response?.status === 401) {
        localStorage.removeItem(`form_session_${token}`);
        setSessionToken('');
        setVerified(false);
        setError('Session is not valid.');
      } else if (!silent) {
        setError(err.response?.data?.message || 'Failed to save draft.');
      }
    } finally {
      if (!silent) setSavingDraft(false);
    }
  };

  useEffect(() => {
    if (!verified || submitted || !sessionToken) return;
    const timer = setInterval(() => {
      if (isDirtyRef.current && document.visibilityState === 'visible') {
        void handleSaveDraft(true);
      }
    }, 30000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [verified, submitted, sessionToken]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (step < 5) {
      handleNextStep();
      return;
    }
    const ok = await checkSession();
    if (!ok) return;
    const activeTok = sessionToken || localStorage.getItem(`form_session_${token}`);
    try {
      setBusy(true);
      setError('');
      const res = await api.post(
        `/profile-update-requests/public/${token}/submit`,
        { submitted_data: formData },
        { headers: { 'x-form-session': activeTok }, skipServerDown: true }
      );
      if (res.data?.success) {
        localStorage.removeItem(`form_session_${token}`);
        localStorage.removeItem(`form_draft_${token}`);
        setSubmitted(true);
        setStatusMsg(res.data.message);
      }
    } catch (err) {
      const code = err.response?.data?.errorCode;
      if (code === 'SESSION_OTHER_DEVICE') {
        setError('Session failed: this form was opened on another device.');
      } else if (err.response?.status === 401) {
        localStorage.removeItem(`form_session_${token}`);
        setSessionToken('');
        setVerified(false);
        setError(err.response?.data?.message || 'Session is not valid.');
      } else {
        setError(err.response?.data?.message || 'Failed to submit profile.');
      }
    } finally {
      setBusy(false);
    }
  };

  const applyCroppedPhoto = () => {
    if (!cropSrc) return;
    const img = new Image();
    img.onload = () => {
      const targetW = 900;
      const targetH = 1200;
      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, targetW, targetH);
      const baseScale = Math.max(targetW / img.width, targetH / img.height);
      const scale = baseScale * cropZoom;
      const drawW = img.width * scale;
      const drawH = img.height * scale;
      const dx = (targetW - drawW) / 2 + cropX * 5;
      const dy = (targetH - drawH) / 2 + cropY * 5;
      ctx.drawImage(img, dx, dy, drawW, drawH);
      const cropped = canvas.toDataURL('image/jpeg', 1.0);
      setFormData((prev) => ({
        ...prev,
        profile_photo: cropped,
        profile_photo_name: 'passport_photo.jpg',
      }));
      setCropSrc(null);
    };
    img.src = cropSrc;
  };

  const validateStep = (s) => {
    const missing = [];
    (STEP_FIELDS[s] || []).forEach((f) => {
      if (!String(formData[f.key] || '').trim()) missing.push(f.label);
    });
    if (s === 1 && !(formData.profile_photo || formData.photo_url)) {
      missing.push('Profile Photo');
    }
    if (s === 3) {
      if (String(formData.account_number || '').trim() !== String(formData.confirm_account_number || '').trim()) {
        setPopupError('Bank Account Number and Confirm Bank Account Number do not match.');
        return false;
      }
      if (!(formData.bank_passbook_file || formData.bank_passbook_url)) {
        missing.push('Bank Passbook / Cancelled Cheque Image');
      }
    }
    if (s === 4) {
      if (!(formData.pan_card_file || formData.pan_card_url)) missing.push('PAN Card Document');
      if (!(formData.aadhar_card_file || formData.aadhar_card_url)) missing.push('Aadhaar Card (Front & Back)');
    }
    if (missing.length > 0) {
      setPopupError(`Please complete all mandatory (*) fields:\n• ${missing.join('\n• ')}`);
      return false;
    }
    return true;
  };

  const handleNextStep = () => {
    if (validateStep(step)) {
      if (isDirtyRef.current) {
        void handleSaveDraft(true);
      }
      setStep((s) => Math.min(5, s + 1));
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
    <div className="min-h-screen bg-slate-50 py-6 sm:py-10 px-3 sm:px-4 overflow-x-hidden">
      <div className="max-w-2xl mx-auto bg-white rounded-2xl shadow-sm border border-slate-200 p-4 sm:p-8 space-y-5 overflow-hidden">
        <div className="flex items-center gap-3 border-b border-slate-100 pb-4 min-w-0">
          <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
            <FiShield size={22} />
          </div>
          <div className="min-w-0 flex-1">
            <h1 className="text-lg sm:text-xl font-bold text-slate-900">Secure Profile Update</h1>
            {info && (
              <p className="text-xs text-slate-500 break-words">
                Request {info.request_number} • {info.employee_name} ({info.employee_id})
              </p>
            )}
          </div>
          {verified && !submitted && (
            <button
              type="button"
              disabled={savingDraft || busy}
              onClick={() => handleSaveDraft(false)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 bg-slate-100 text-slate-700 text-xs sm:text-sm font-semibold hover:bg-slate-200 disabled:opacity-50 shrink-0"
            >
              {savingDraft ? (
                <>
                  <FiLoader className="animate-spin" size={14} /> Saving...
                </>
              ) : (
                'Save'
              )}
            </button>
          )}
        </div>

        {error && (() => {
          const isPositiveStatus = /approved|submitted|completed/i.test(error);
          return (
            <div
              ref={errorRef}
              className={`p-3.5 rounded-xl border text-sm break-words flex items-center gap-2.5 ${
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
            <p className="text-sm text-slate-600">
              {info.share_verified
                ? <>Click <strong>Send New OTP</strong> below to receive a fresh 6-digit OTP at <span className="font-semibold text-slate-900">{info.masked_email}</span> and continue your form.</>
                : <>Enter the 6-digit OTP sent to <span className="font-semibold text-slate-900">{info.masked_email}</span></>}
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
                disabled={busy || resendingOtp}
                onClick={handleResendOtp}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 hover:underline disabled:opacity-50"
              >
                {resendingOtp ? (
                  <>
                    <FiLoader className="animate-spin" size={13} /> Sending...
                  </>
                ) : (
                  <>
                    <FiRefreshCw size={13} /> {info.share_verified ? 'Send New OTP' : 'Resend OTP'}
                  </>
                )}
              </button>
              <button
                type="submit"
                disabled={busy || resendingOtp || otp.length < 6}
                className="inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 disabled:opacity-50"
              >
                {busy ? (
                  <>
                    <FiLoader className="animate-spin" size={15} /> Verifying...
                  </>
                ) : (
                  'Verify & Unlock Form'
                )}
              </button>
            </div>
          </form>
        ) : verified ? (
          <form onSubmit={handleSubmit} className="space-y-5">
            {/* Stepper - Mobile Friendly */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 pb-3 border-b border-slate-100">
              {STEPS.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    if (s.id <= step || validateStep(step)) setStep(s.id);
                  }}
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
                  {(formData.profile_photo || formData.photo_url) ? (
                    <img src={resolveFileUrl(formData.profile_photo || formData.photo_url)} alt="Profile" className="w-full h-full object-cover" />
                  ) : (
                    <FiUser size={24} className="text-slate-400" />
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-semibold text-slate-700">Profile Photo <span className="text-rose-500">*</span></p>
                  <p className="text-[11px] text-slate-500 mb-2">Passport size (3:4) • Max {uploadLimits.imageMaxSizeMb} MB (JPG, PNG)</p>
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer">
                      <FiUpload size={13} /> Choose & Crop Photo
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/jpg"
                        className="hidden"
                        onChange={(e) => handleFilePick('profile_photo', e.target.files?.[0], true, e.target)}
                      />
                    </label>
                    {(formData.profile_photo || formData.photo_url) && (
                      <button
                        type="button"
                        onClick={() => clearFileField('profile_photo')}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-slate-100 text-slate-700 text-xs font-semibold hover:bg-slate-200"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                  {fieldErrors.profile_photo && (
                    <p className="text-xs text-rose-600 font-medium mt-1.5">{fieldErrors.profile_photo}</p>
                  )}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {(STEP_FIELDS[step] || []).map((f) => (
                <div key={f.key} className={f.key.includes('address') ? 'sm:col-span-2' : ''}>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    {f.label} <span className="text-rose-500">*</span>
                  </label>
                  {f.key === 'blood_group' ? (
                    <select
                      value={formData[f.key] || ''}
                      onChange={(e) => setFormData((prev) => ({ ...prev, [f.key]: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:border-blue-500"
                    >
                      <option value="">Select Blood Group</option>
                      {['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map((bg) => (
                        <option key={bg} value={bg}>{bg}</option>
                      ))}
                    </select>
                  ) : f.key === 'marital_status' ? (
                    <select
                      value={formData[f.key] || ''}
                      onChange={(e) => setFormData((prev) => ({ ...prev, [f.key]: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:border-blue-500"
                    >
                      <option value="">Select Marital Status</option>
                      <option value="Married">Married</option>
                      <option value="Single">Single</option>
                    </select>
                  ) : (
                    <>
                      <input
                        type={f.key === 'account_number' ? 'password' : 'text'}
                        autoComplete={f.key === 'account_number' || f.key === 'confirm_account_number' ? 'off' : undefined}
                        value={formData[f.key] || ''}
                        onChange={(e) => setFormData((prev) => ({ ...prev, [f.key]: e.target.value }))}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-blue-500"
                      />
                      {f.key === 'confirm_account_number' &&
                        formData.confirm_account_number &&
                        formData.account_number &&
                        String(formData.account_number).trim() !== String(formData.confirm_account_number).trim() && (
                          <p className="text-xs text-rose-600 font-medium mt-1">Bank Account Numbers do not match.</p>
                        )}
                    </>
                  )}
                </div>
              ))}
            </div>

            {step === 3 && (
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                <label className="block text-xs font-semibold text-slate-700">Bank Passbook / Cancelled Cheque Image <span className="text-rose-500">*</span></label>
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
                      onChange={(e) => handleFilePick('bank_passbook_file', e.target.files?.[0], true, e.target)}
                    />
                  </label>
                  {(formData.bank_passbook_file_name || formData.bank_passbook_url) && (
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-xs text-emerald-700 font-medium truncate">
                        {formData.bank_passbook_file_name || 'Bank document attached'}
                      </span>
                      <button
                        type="button"
                        onClick={() => clearFileField('bank_passbook_file')}
                        className="px-2 py-0.5 rounded-md border border-slate-300 bg-slate-100 text-slate-700 text-[11px] font-semibold hover:bg-slate-200 shrink-0"
                      >
                        Clear
                      </button>
                    </div>
                  )}
                </div>
                {fieldErrors.bank_passbook_file && (
                  <p className="text-xs text-rose-600 font-medium">{fieldErrors.bank_passbook_file}</p>
                )}
              </div>
            )}

            {step === 4 && (
              <div className="space-y-3">
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                  <label className="block text-xs font-semibold text-slate-700">PAN Card Document <span className="text-rose-500">*</span></label>
                  <p className="text-[11px] text-slate-500">
                    Supported: {(uploadLimits.supportedFileTypes || 'jpg,jpeg,png,pdf').toUpperCase()} • Max {Math.max(Number(uploadLimits.pdfMaxSizeMb || 5), 5)} MB
                  </p>
                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer">
                      <FiUpload size={13} /> Choose PAN File
                      <input
                        type="file"
                        accept=".jpg,.jpeg,.png,.pdf"
                        className="hidden"
                        onChange={(e) => handleFilePick('pan_card_file', e.target.files?.[0], false, e.target)}
                      />
                    </label>
                    {(formData.pan_card_file_name || formData.pan_card_url) && (
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-xs text-emerald-700 font-medium truncate">
                          {formData.pan_card_file_name || 'PAN attached'}
                        </span>
                        <button
                          type="button"
                          onClick={() => clearFileField('pan_card_file')}
                          className="px-2 py-0.5 rounded-md border border-slate-300 bg-slate-100 text-slate-700 text-[11px] font-semibold hover:bg-slate-200 shrink-0"
                        >
                          Clear
                        </button>
                      </div>
                    )}
                  </div>
                  {(formData.pan_card_file || formData.pan_card_url) && (() => {
                    const panSrc = formData.pan_card_file || resolveFileUrl(formData.pan_card_url);
                    const isPanPdf = String(panSrc).startsWith('data:application/pdf') || /\.pdf(\?|$)/i.test(String(panSrc));
                    return isPanPdf ? (
                      <div className="mt-2 rounded-lg border border-slate-200 bg-white p-2">
                        <iframe title="PAN Preview" src={panSrc} className="w-full h-44 rounded border border-slate-100" />
                      </div>
                    ) : (
                      <div className="mt-2 rounded-lg border border-slate-200 bg-white p-2 flex justify-center">
                        <img src={panSrc} alt="PAN Preview" className="max-h-44 rounded object-contain" />
                      </div>
                    );
                  })()}
                  {fieldErrors.pan_card_file && (
                    <p className="text-xs text-rose-600 font-medium">{fieldErrors.pan_card_file}</p>
                  )}
                </div>

                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="block text-xs font-semibold text-slate-700">Aadhaar Card <span className="text-rose-500">*</span></label>
                    <div className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5 text-[11px] font-semibold">
                      <button
                        type="button"
                        onClick={() => setAadharUploadMode('images')}
                        className={`px-2.5 py-1 rounded-md transition ${aadharUploadMode === 'images' ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-slate-100'}`}
                      >
                        Front & Back Images
                      </button>
                      <button
                        type="button"
                        onClick={() => setAadharUploadMode('pdf')}
                        className={`px-2.5 py-1 rounded-md transition ${aadharUploadMode === 'pdf' ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-slate-100'}`}
                      >
                        Upload PDF
                      </button>
                    </div>
                  </div>
                  {aadharUploadMode === 'images' ? (
                    <>
                      <p className="text-[11px] text-slate-500">
                        Upload Front and Back images (max {Math.max(Number(uploadLimits.imageMaxSizeMb || 5), 5)} MB each). They will be merged automatically.
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                        <label className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg bg-white border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer">
                          <FiUpload size={13} /> {formData.aadhar_front_name ? 'Front ✓' : 'Choose Front'}
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/jpg"
                            className="hidden"
                            onChange={(e) => handleFilePick('aadhar_front', e.target.files?.[0], true, e.target)}
                          />
                        </label>
                        <label className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg bg-white border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer">
                          <FiUpload size={13} /> {formData.aadhar_back_name ? 'Back ✓' : 'Choose Back'}
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/jpg"
                            className="hidden"
                            onChange={(e) => handleFilePick('aadhar_back', e.target.files?.[0], true, e.target)}
                          />
                        </label>
                      </div>
                    </>
                  ) : (
                    <>
                      <p className="text-[11px] text-slate-500">
                        Upload Aadhaar Card as a single PDF (max {Math.max(Number(uploadLimits.pdfMaxSizeMb || 5), 5)} MB).
                      </p>
                      <div className="flex flex-wrap items-center gap-3 pt-1">
                        <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer">
                          <FiUpload size={13} /> Choose Aadhaar PDF
                          <input
                            type="file"
                            accept=".pdf,application/pdf"
                            className="hidden"
                            onChange={(e) => {
                              setFormData((prev) => ({
                                ...prev,
                                aadhar_front: '',
                                aadhar_front_name: '',
                                aadhar_back: '',
                                aadhar_back_name: '',
                              }));
                              handleFilePick('aadhar_card_file', e.target.files?.[0], false, e.target);
                            }}
                          />
                        </label>
                      </div>
                    </>
                  )}
                  {(formData.aadhar_card_file_name || formData.aadhar_card_url || formData.aadhar_front_name || formData.aadhar_back_name) && (
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs text-emerald-700 font-medium">
                        ✓ {formData.aadhar_card_file_name || (formData.aadhar_card_url ? 'Aadhaar attached' : 'Selected — choose both sides to merge')}
                      </p>
                      <button
                        type="button"
                        onClick={() => clearFileField('aadhar_card_file')}
                        className="px-2 py-0.5 rounded-md border border-slate-300 bg-slate-100 text-slate-700 text-[11px] font-semibold hover:bg-slate-200 shrink-0"
                      >
                        Clear
                      </button>
                    </div>
                  )}
                  {(formData.aadhar_card_file || formData.aadhar_card_url) && (() => {
                    const aadharSrc = formData.aadhar_card_file || resolveFileUrl(formData.aadhar_card_url);
                    const isAadharPdf = String(aadharSrc).startsWith('data:application/pdf') || /\.pdf(\?|$)/i.test(String(aadharSrc));
                    return isAadharPdf ? (
                      <div className="mt-2 rounded-lg border border-slate-200 bg-white p-2">
                        <iframe title="Aadhaar Preview" src={aadharSrc} className="w-full h-44 rounded border border-slate-100" />
                      </div>
                    ) : (
                      <div className="mt-2 rounded-lg border border-slate-200 bg-white p-2 flex justify-center">
                        <img src={aadharSrc} alt="Aadhaar Preview" className="max-h-44 rounded object-contain" />
                      </div>
                    );
                  })()}
                  {(fieldErrors.aadhar_front || fieldErrors.aadhar_back || fieldErrors.aadhar_card_file) && (
                    <p className="text-xs text-rose-600 font-medium">{fieldErrors.aadhar_front || fieldErrors.aadhar_back || fieldErrors.aadhar_card_file}</p>
                  )}
                </div>
              </div>
            )}

            {step === 5 && (
              <div className="space-y-4">
                <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-200 text-xs text-blue-800">
                  Please review all your entered details and attached documents below before clicking <strong>Submit to HR</strong>.
                </div>

                <div className="flex items-center gap-4 p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="w-16 h-16 rounded-xl bg-white border border-slate-200 overflow-hidden flex items-center justify-center shrink-0">
                    {(formData.profile_photo || formData.photo_url) ? (
                      <img src={resolveFileUrl(formData.profile_photo || formData.photo_url)} alt="Profile" className="w-full h-full object-cover" />
                    ) : (
                      <FiUser size={24} className="text-slate-400" />
                    )}
                  </div>
                  <div className="text-xs space-y-1">
                    <p className="font-bold text-slate-900 text-sm">{formData.name || '—'}</p>
                    <p className="text-slate-600">{formData.personal_email || '—'} • {formData.mobile || '—'}</p>
                  </div>
                </div>

                {[1, 2, 3, 4].map((sec) => (
                  <div key={sec} className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                        {STEPS.find((x) => x.id === sec)?.title}
                      </h4>
                      <button
                        type="button"
                        onClick={() => setStep(sec)}
                        className="text-[11px] font-semibold text-blue-600 hover:underline"
                      >
                        Edit
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                      {(STEP_FIELDS[sec] || []).map((f) => (
                        <div key={f.key} className={f.key.includes('address') ? 'sm:col-span-2' : ''}>
                          <span className="text-slate-500 block">{f.label}</span>
                          <span className="font-semibold text-slate-900 break-words">{formData[f.key] || '—'}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}

                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5 text-xs">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">Attached Documents</h4>
                  <p className="text-slate-700">• Bank Passbook: <strong>{(formData.bank_passbook_file || formData.bank_passbook_url) ? (formData.bank_passbook_file_name || 'Attached') : 'Missing'}</strong></p>
                  <p className="text-slate-700">• PAN Card: <strong>{(formData.pan_card_file || formData.pan_card_url) ? (formData.pan_card_file_name || 'Attached') : 'Missing'}</strong></p>
                  <p className="text-slate-700">• Aadhaar Card: <strong>{(formData.aadhar_card_file || formData.aadhar_card_url) ? (formData.aadhar_card_file_name || 'Attached') : 'Missing'}</strong></p>
                </div>
              </div>
            )}

            <div className="flex items-center justify-between gap-2 pt-3">
              <button
                type="button"
                disabled={step === 1}
                onClick={() => setStep((s) => Math.max(1, s - 1))}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-300 text-slate-700 text-xs sm:text-sm font-semibold hover:bg-slate-50 disabled:opacity-40"
              >
                <FiArrowLeft size={14} /> Previous
              </button>
              {step < 5 ? (
                <button
                  key="next-step-btn"
                  type="button"
                  onClick={handleNextStep}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-blue-600 text-white text-xs sm:text-sm font-semibold hover:bg-blue-700"
                >
                  {step === 4 ? 'Preview' : 'Next'} <FiArrowRight size={14} />
                </button>
              ) : (
                <button
                  key="submit-form-btn"
                  type="button"
                  disabled={busy}
                  onClick={handleSubmit}
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 text-white text-xs sm:text-sm font-semibold hover:bg-blue-700 disabled:opacity-50"
                >
                  {busy ? (
                    <>
                      <FiLoader className="animate-spin" size={15} /> Submitting...
                    </>
                  ) : (
                    'Submit to HR'
                  )}
                </button>
              )}
            </div>
          </form>
        ) : null}
      </div>

      {/* Responsive Validation Pop-up Modal (Web & Mobile) */}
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

      {/* Passport-Size Photo Crop / Fit Modal */}
      {cropSrc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70">
          <div className="w-full max-w-sm bg-white rounded-2xl shadow-xl border border-slate-200 p-5 space-y-4">
            <h3 className="text-base font-bold text-slate-900">Fit Passport-Size Photo</h3>
            <div className="mx-auto w-36 h-48 rounded-xl overflow-hidden border-2 border-blue-500 bg-slate-100 relative flex items-center justify-center">
              <img
                src={cropSrc}
                alt="Crop preview"
                style={{
                  transform: `translate(${cropX}px, ${cropY}px) scale(${cropZoom})`,
                  transformOrigin: 'center center',
                }}
                className="max-w-none w-full h-full object-cover select-none"
              />
            </div>
            <div className="space-y-2 text-xs text-slate-600">
              <label className="block">
                Zoom ({cropZoom.toFixed(1)}x)
                <input type="range" min="1" max="2.5" step="0.1" value={cropZoom} onChange={(e) => setCropZoom(Number(e.target.value))} className="w-full" />
              </label>
              <label className="block">
                Horizontal
                <input type="range" min="-60" max="60" step="2" value={cropX} onChange={(e) => setCropX(Number(e.target.value))} className="w-full" />
              </label>
              <label className="block">
                Vertical
                <input type="range" min="-60" max="60" step="2" value={cropY} onChange={(e) => setCropY(Number(e.target.value))} className="w-full" />
              </label>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setCropSrc(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={applyCroppedPhoto}
                className="px-5 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700"
              >
                Apply Photo
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
