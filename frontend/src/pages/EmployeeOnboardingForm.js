import React, { useState, useEffect, useRef } from 'react';
import { useParams } from 'react-router-dom';
import api from '../services/api';
import {
  FiUserPlus, FiLock, FiCheckCircle, FiAlertCircle, FiUpload, FiLoader,
  FiEdit2, FiRotateCw, FiZoomIn, FiArrowRight, FiArrowLeft, FiExternalLink, FiXCircle
} from 'react-icons/fi';

const STEPS = [
  { id: 1, label: 'Personal & Photo' },
  { id: 2, label: 'Contact & Address' },
  { id: 3, label: 'Emergency Contact' },
  { id: 4, label: 'Bank, IDs & Docs' },
  { id: 5, label: 'Preview & Submit' },
];

const resolveFileUrl = (raw) => {
  if (!raw || typeof raw !== 'string') return '';
  if (raw.startsWith('http') || raw.startsWith('data:') || raw.startsWith('blob:')) return raw;
  const base = (process.env.REACT_APP_API_URL || '').replace(/\/api\/?$/, '');
  return `${base}${raw.startsWith('/') ? '' : '/'}${raw}`;
};

export default function EmployeeOnboardingForm() {
  const { token } = useParams();
  const [loading, setLoading] = useState(true);
  const [appInfo, setAppInfo] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [isRevoked, setIsRevoked] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [step, setStep] = useState(1);
  const [savingStep, setSavingStep] = useState(false);
  const [busy, setBusy] = useState(false);

  const [photoFile, setPhotoFile] = useState(null);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState('');
  const [docFiles, setDocFiles] = useState([]);
  const [savedDocs, setSavedDocs] = useState([]);
  const [sameAsCurrent, setSameAsCurrent] = useState(false);

  const [fieldErrors, setFieldErrors] = useState({});
  const [globalError, setGlobalError] = useState('');
  const fieldRefs = useRef({});

  // Photo editor modal state
  const [cropSrc, setCropSrc] = useState('');
  const [cropZoom, setCropZoom] = useState(1);
  const [cropRot, setCropRot] = useState(0);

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
        if (res.data?.success && res.data.application) {
          const app = res.data.application;
          setAppInfo(app);
          if (app.status !== 'Invited') {
            setSubmitted(true);
          } else {
            setForm((prev) => ({
              ...prev,
              name: app.name || '',
              mobile: app.mobile || '',
              alternate_phone_number: app.alternate_phone_number || '',
              date_of_birth: app.date_of_birth ? String(app.date_of_birth).slice(0, 10) : '',
              gender: app.gender || '',
              blood_group: app.blood_group || '',
              marital_status: app.marital_status || '',
              current_address: app.current_address || '',
              permanent_address: app.permanent_address || '',
              emergency_contact_name: app.emergency_contact_name || '',
              emergency_contact_phone: app.emergency_contact_phone || '',
              emergency_contact_relation: app.emergency_contact_relation || '',
              bank_name: app.bank_name || '',
              bank_address: app.bank_address || '',
              account_holder_name: app.account_holder_name || '',
              account_number: app.account_number || '',
              ifsc_code: app.ifsc_code || '',
              pan_card_number: app.pan_card_number || '',
              aadhar_card_number: app.aadhar_card_number || '',
              uan_number: app.uan_number || '',
              esic_number: app.esic_number || '',
            }));
            if (app.photo_temp_path) setPhotoPreviewUrl(resolveFileUrl(app.photo_temp_path));
            if (Array.isArray(app.documents_temp_json)) setSavedDocs(app.documents_temp_json);
          }
        }
      } catch (err) {
        if (err.response?.data?.revoked) {
          setIsRevoked(true);
        }
        setLoadError(err.response?.data?.message || 'Invalid or expired onboarding link.');
      } finally {
        setLoading(false);
      }
    })();
  }, [token]);

  const scrollToField = (key) => {
    const el = fieldRefs.current[key];
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  const applyErrorsAndScroll = (errs) => {
    setFieldErrors(errs);
    const firstKey = Object.keys(errs)[0];
    if (firstKey) {
      // Jump to step containing that field if needed
      if (['name', 'date_of_birth', 'gender', 'blood_group', 'marital_status', 'photo'].includes(firstKey)) setStep(1);
      else if (['mobile', 'alternate_phone_number', 'current_address', 'permanent_address'].includes(firstKey)) setStep(2);
      else if (['emergency_contact_name', 'emergency_contact_phone', 'emergency_contact_relation'].includes(firstKey)) setStep(3);
      else setStep(4);
      setTimeout(() => scrollToField(firstKey), 120);
    }
  };

  const handleFieldChange = (key, value) => {
    setForm((p) => {
      const next = { ...p, [key]: value };
      if (key === 'current_address' && sameAsCurrent) {
        next.permanent_address = value;
      }
      return next;
    });
    if (fieldErrors[key]) {
      setFieldErrors((p) => ({ ...p, [key]: '' }));
    }
  };

  const validateStepClient = (targetStep) => {
    const errs = {};
    if (targetStep === 1) {
      if (!form.name.trim()) errs.name = 'Full Name is required.';
      if (!form.date_of_birth) errs.date_of_birth = 'Date of Birth is required.';
      else if (new Date(form.date_of_birth) > new Date()) errs.date_of_birth = 'Date of Birth cannot be in the future.';
      if (!form.blood_group) errs.blood_group = 'Blood Group is required.';
      if (!photoFile && !photoPreviewUrl) errs.photo = 'Passport Photo is required.';
    } else if (targetStep === 2) {
      const mob = form.mobile.replace(/\D/g, '');
      if (!mob) errs.mobile = 'Mobile Number is required.';
      else if (!/^\d{10}$/.test(mob)) errs.mobile = 'Mobile Number must be 10 digits.';
      if (form.alternate_phone_number.trim() && !/^\d{10}$/.test(form.alternate_phone_number.replace(/\D/g, ''))) {
        errs.alternate_phone_number = 'Alternate Phone must be 10 digits.';
      }
      if (!form.current_address.trim()) errs.current_address = 'Current Address is required.';
      if (!form.permanent_address.trim()) errs.permanent_address = 'Permanent Address is required.';
    } else if (targetStep === 3) {
      if (form.emergency_contact_phone.trim() && !/^\d{10}$/.test(form.emergency_contact_phone.replace(/\D/g, ''))) {
        errs.emergency_contact_phone = 'Emergency Phone must be 10 digits.';
      }
    } else if (targetStep === 4) {
      if (form.account_number.trim() && !/^\d{6,20}$/.test(form.account_number.trim())) {
        errs.account_number = 'Account Number must be 6 to 20 digits.';
      }
      if (form.ifsc_code.trim() && !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(form.ifsc_code.trim().toUpperCase())) {
        errs.ifsc_code = 'IFSC must be 11 characters (e.g., SBIN0001234).';
      }
      if (form.pan_card_number.trim() && !/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/.test(form.pan_card_number.trim().toUpperCase())) {
        errs.pan_card_number = 'PAN must be 10 characters (e.g., ABCDE1234F).';
      }
      if (form.aadhar_card_number.trim() && !/^\d{12}$/.test(form.aadhar_card_number.replace(/\s/g, ''))) {
        errs.aadhar_card_number = 'Aadhaar must be exactly 12 digits.';
      }
    }
    return errs;
  };

  const buildFormData = () => {
    const fd = new FormData();
    Object.entries(form).forEach(([k, v]) => {
      if (v !== undefined && v !== null) {
        fd.append(k, String(v).trim());
      }
    });
    if (photoFile) fd.append('photo', photoFile);
    for (const f of Array.from(docFiles || [])) {
      fd.append('documents', f);
    }
    return fd;
  };

  const handleNextStep = async () => {
    setGlobalError('');
    const errs = validateStepClient(step);
    if (Object.keys(errs).length > 0) {
      applyErrorsAndScroll(errs);
      return;
    }
    setFieldErrors({});
    try {
      setSavingStep(true);
      const fd = buildFormData();
      const res = await api.post(`/employee-onboarding/public/${token}/save-draft`, fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
        skipServerDown: true,
      });
      if (res.data?.success) {
        if (res.data.photo_temp_path) {
          setPhotoPreviewUrl(resolveFileUrl(res.data.photo_temp_path));
          setPhotoFile(null);
        }
        if (Array.isArray(res.data.documents_temp_json)) {
          setSavedDocs(res.data.documents_temp_json);
          setDocFiles([]);
        }
        setStep((s) => Math.min(5, s + 1));
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    } catch (err) {
      const apiErrs = err.response?.data?.errors;
      if (apiErrs && typeof apiErrs === 'object' && Object.keys(apiErrs).length > 0) {
        applyErrorsAndScroll(apiErrs);
      } else {
        setGlobalError(err.response?.data?.message || 'Failed to auto-save step.');
      }
    } finally {
      setSavingStep(false);
    }
  };

  const handleSubmit = async () => {
    setGlobalError('');
    const allErrs = {
      ...validateStepClient(1),
      ...validateStepClient(2),
      ...validateStepClient(3),
      ...validateStepClient(4),
    };
    if (Object.keys(allErrs).length > 0) {
      applyErrorsAndScroll(allErrs);
      return;
    }
    try {
      setBusy(true);
      const fd = buildFormData();
      const res = await api.post(`/employee-onboarding/public/${token}/submit`, fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
        skipServerDown: true,
      });
      if (res.data?.success) {
        setSubmitted(true);
      }
    } catch (err) {
      const apiErrs = err.response?.data?.errors;
      if (apiErrs && typeof apiErrs === 'object' && Object.keys(apiErrs).length > 0) {
        applyErrorsAndScroll(apiErrs);
      } else {
        setGlobalError(err.response?.data?.message || 'Failed to submit onboarding form.');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSaveCroppedPhoto = () => {
    if (!cropSrc) return;
    const img = new Image();
    img.onload = () => {
      const size = 480;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, size, size);
      ctx.translate(size / 2, size / 2);
      ctx.rotate((cropRot * Math.PI) / 180);
      const scale = Math.max(size / img.width, size / img.height) * cropZoom;
      const w = img.width * scale;
      const h = img.height * scale;
      ctx.drawImage(img, -w / 2, -h / 2, w, h);
      canvas.toBlob((blob) => {
        if (!blob) return;
        const editedFile = new File([blob], 'passport_photo.jpg', { type: 'image/jpeg' });
        setPhotoFile(editedFile);
        setPhotoPreviewUrl(URL.createObjectURL(blob));
        setFieldErrors((p) => ({ ...p, photo: '' }));
        setCropSrc('');
      }, 'image/jpeg', 0.9);
    };
    img.src = cropSrc;
  };

  const renderInput = (key, label, { type = 'text', placeholder = '', upper = false, maxLength } = {}) => (
    <div ref={(el) => { fieldRefs.current[key] = el; }}>
      <label className="block text-xs font-semibold text-slate-600 mb-1">{label}</label>
      <input
        type={type}
        value={form[key] || ''}
        placeholder={placeholder}
        maxLength={maxLength}
        onChange={(e) => {
          let v = e.target.value;
          if (upper) v = v.toUpperCase();
          handleFieldChange(key, v);
        }}
        className={`w-full px-3 py-2 rounded-xl border text-sm ${
          fieldErrors[key] ? 'border-rose-500 bg-rose-50/40' : 'border-slate-200 bg-white'
        }`}
      />
      {fieldErrors[key] && (
        <p className="text-xs font-semibold text-rose-600 mt-1">{fieldErrors[key]}</p>
      )}
    </div>
  );

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <FiLoader className="animate-spin text-indigo-600" size={28} />
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="bg-white border border-slate-200 rounded-2xl p-8 max-w-md w-full text-center space-y-3 shadow-sm">
          {isRevoked ? (
            <FiXCircle className="mx-auto text-rose-500" size={44} />
          ) : (
            <FiAlertCircle className="mx-auto text-rose-500" size={40} />
          )}
          <h2 className="text-lg font-bold text-slate-900">
            {isRevoked ? 'Link is Revoked' : 'Onboarding Link Unavailable'}
          </h2>
          <p className="text-sm text-slate-600">{loadError}</p>
        </div>
      </div>
    );
  }

  if (submitted) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="bg-white border border-slate-200 rounded-2xl p-8 max-w-md w-full text-center space-y-3 shadow-sm">
          <FiCheckCircle className="mx-auto text-emerald-600" size={44} />
          <h2 className="text-xl font-bold text-slate-900">Onboarding Form Submitted!</h2>
          <p className="text-sm text-slate-600">
            Thank you. Your onboarding details ({appInfo?.onboarding_number || ''}) have been sent to HR/Admin for review. Once approved, your Employee ID &amp; login credentials will be sent to your email.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 py-8 px-4">
      <div className="max-w-3xl mx-auto bg-white border border-slate-200 rounded-2xl shadow-sm p-6 sm:p-8 space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <FiUserPlus size={22} />
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-900">Employee Onboarding Form</h1>
              <p className="text-xs text-slate-500">
                {appInfo?.onboarding_number ? `${appInfo.onboarding_number} • ` : ''}
                {appInfo?.personal_email}
              </p>
            </div>
          </div>
          <span className="text-xs font-bold px-3 py-1 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
            Step {step} of {STEPS.length}
          </span>
        </div>

        {/* Locked Assignment Summary */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 rounded-xl bg-indigo-50/70 border border-indigo-100 text-xs">
          <div className="flex items-center gap-2 text-indigo-900">
            <FiLock className="text-indigo-500" />
            <span>Department: <strong>{appInfo?.department_name}</strong></span>
          </div>
          <div className="flex items-center gap-2 text-indigo-900">
            <FiLock className="text-indigo-500" />
            <span>Job Role: <strong>{appInfo?.job_role}</strong></span>
          </div>
        </div>

        {/* Stepper Pills */}
        <div className="flex flex-wrap gap-2">
          {STEPS.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => {
                if (s.id <= step) setStep(s.id);
              }}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition ${
                step === s.id
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : s.id < step
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-slate-50 text-slate-400 border-slate-200 cursor-default'
              }`}
            >
              {s.id}. {s.label}
            </button>
          ))}
        </div>

        {globalError && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 font-semibold flex items-center gap-2">
            <FiAlertCircle size={15} />
            {globalError}
          </div>
        )}

        {/* STEP 1: Personal & Photo */}
        {step === 1 && (
          <div className="space-y-4">
            <h2 className="text-sm font-bold text-slate-800">1. Personal Information &amp; Profile Photo</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {renderInput('name', 'Full Name *', { placeholder: 'e.g., Mohamed Mushraf' })}
              {renderInput('date_of_birth', 'Date of Birth *', { type: 'date' })}
              <div ref={(el) => { fieldRefs.current.gender = el; }}>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Gender</label>
                <select
                  value={form.gender}
                  onChange={(e) => handleFieldChange('gender', e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white"
                >
                  <option value="">Select</option>
                  <option value="Male">Male</option>
                  <option value="Female">Female</option>
                  <option value="Other">Other</option>
                </select>
              </div>
              <div ref={(el) => { fieldRefs.current.blood_group = el; }}>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Blood Group *</label>
                <select
                  value={form.blood_group}
                  onChange={(e) => handleFieldChange('blood_group', e.target.value)}
                  className={`w-full px-3 py-2 rounded-xl border text-sm bg-white ${
                    fieldErrors.blood_group ? 'border-rose-500 bg-rose-50/40' : 'border-slate-200'
                  }`}
                >
                  <option value="">Select Blood Group</option>
                  {['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map((bg) => (
                    <option key={bg} value={bg}>{bg}</option>
                  ))}
                </select>
                {fieldErrors.blood_group && (
                  <p className="text-xs font-semibold text-rose-600 mt-1">{fieldErrors.blood_group}</p>
                )}
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Marital Status</label>
                <select
                  value={form.marital_status}
                  onChange={(e) => handleFieldChange('marital_status', e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white"
                >
                  <option value="">Select</option>
                  <option value="Single">Single</option>
                  <option value="Married">Married</option>
                </select>
              </div>
            </div>

            {/* Passport Photo with Edit/Crop */}
            <div ref={(el) => { fieldRefs.current.photo = el; }} className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
              <label className="block text-xs font-bold text-slate-700">
                <FiUpload className="inline mr-1" /> Passport Photo (Max 5 MB) *
              </label>
              <div className="flex items-center gap-4 flex-wrap">
                {photoPreviewUrl && (
                  <img src={photoPreviewUrl} alt="Preview" className="w-20 h-20 rounded-2xl object-cover border border-slate-300" />
                )}
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(e) => {
                      const f = e.target.files?.[0] || null;
                      if (!f) return;
                      if (f.size > 5 * 1024 * 1024) {
                        setFieldErrors((p) => ({ ...p, photo: 'Passport Photo must be 5 MB or less.' }));
                        e.target.value = '';
                        return;
                      }
                      const url = URL.createObjectURL(f);
                      setCropZoom(1);
                      setCropRot(0);
                      setCropSrc(url);
                      e.target.value = '';
                    }}
                    className="text-xs"
                  />
                  {photoPreviewUrl && (
                    <button
                      type="button"
                      onClick={() => {
                        setCropZoom(1);
                        setCropRot(0);
                        setCropSrc(photoPreviewUrl);
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-200 text-xs font-semibold hover:bg-indigo-100"
                    >
                      <FiEdit2 size={12} /> Edit Photo
                    </button>
                  )}
                </div>
              </div>
              {fieldErrors.photo && (
                <p className="text-xs font-semibold text-rose-600">{fieldErrors.photo}</p>
              )}
            </div>
          </div>
        )}

        {/* STEP 2: Contact & Address */}
        {step === 2 && (
          <div className="space-y-4">
            <h2 className="text-sm font-bold text-slate-800">2. Contact &amp; Address Details</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {renderInput('mobile', 'Mobile Number *', { placeholder: '10-digit mobile number', maxLength: 10 })}
              {renderInput('alternate_phone_number', 'Alternate Phone', { placeholder: '10-digit phone number', maxLength: 10 })}
              <div className="sm:col-span-2" ref={(el) => { fieldRefs.current.current_address = el; }}>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Current Address *</label>
                <textarea
                  rows={2}
                  value={form.current_address}
                  onChange={(e) => handleFieldChange('current_address', e.target.value)}
                  className={`w-full px-3 py-2 rounded-xl border text-sm ${
                    fieldErrors.current_address ? 'border-rose-500 bg-rose-50/40' : 'border-slate-200'
                  }`}
                />
                {fieldErrors.current_address && (
                  <p className="text-xs font-semibold text-rose-600 mt-1">{fieldErrors.current_address}</p>
                )}
              </div>
              <div className="sm:col-span-2" ref={(el) => { fieldRefs.current.permanent_address = el; }}>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-semibold text-slate-600">Permanent Address *</label>
                  <label className="inline-flex items-center gap-1.5 text-xs text-indigo-600 font-semibold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={sameAsCurrent}
                      onChange={(e) => {
                        setSameAsCurrent(e.target.checked);
                        if (e.target.checked) handleFieldChange('permanent_address', form.current_address);
                      }}
                    />
                    Same as Current Address
                  </label>
                </div>
                <textarea
                  rows={2}
                  value={form.permanent_address}
                  onChange={(e) => {
                    setSameAsCurrent(false);
                    handleFieldChange('permanent_address', e.target.value);
                  }}
                  className={`w-full px-3 py-2 rounded-xl border text-sm ${
                    fieldErrors.permanent_address ? 'border-rose-500 bg-rose-50/40' : 'border-slate-200'
                  }`}
                />
                {fieldErrors.permanent_address && (
                  <p className="text-xs font-semibold text-rose-600 mt-1">{fieldErrors.permanent_address}</p>
                )}
              </div>
            </div>
          </div>
        )}

        {/* STEP 3: Emergency Contact */}
        {step === 3 && (
          <div className="space-y-4">
            <h2 className="text-sm font-bold text-slate-800">3. Emergency Contact</h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {renderInput('emergency_contact_name', 'Contact Name', { placeholder: 'Full name' })}
              {renderInput('emergency_contact_phone', 'Contact Phone', { placeholder: '10-digit phone', maxLength: 10 })}
              {renderInput('emergency_contact_relation', 'Relationship', { placeholder: 'e.g., Father, Spouse' })}
            </div>
          </div>
        )}

        {/* STEP 4: Bank, Govt IDs & Documents */}
        {step === 4 && (
          <div className="space-y-4">
            <h2 className="text-sm font-bold text-slate-800">4. Bank Details, Government IDs &amp; Documents</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {renderInput('bank_name', 'Bank Name', { placeholder: 'e.g., HDFC Bank' })}
              {renderInput('account_holder_name', 'Account Holder Name', { placeholder: 'Name as per passbook' })}
              {renderInput('account_number', 'Account Number', { placeholder: '6-20 digit number' })}
              {renderInput('ifsc_code', 'IFSC Code', { placeholder: 'e.g., SBIN0001234', upper: true, maxLength: 11 })}
              <div className="sm:col-span-2">
                {renderInput('bank_address', 'Bank Branch Address', { placeholder: 'Branch city / street' })}
              </div>
              {renderInput('pan_card_number', 'PAN Number', { placeholder: 'e.g., ABCDE1234F', upper: true, maxLength: 10 })}
              {renderInput('aadhar_card_number', 'Aadhaar Number', { placeholder: '12-digit Aadhaar', maxLength: 12 })}
              {renderInput('uan_number', 'UAN Number')}
              {renderInput('esic_number', 'ESIC Number')}
            </div>

            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
              <label className="block text-xs font-bold text-slate-700">
                <FiUpload className="inline mr-1" /> Supporting Documents (Images ≤ 5 MB, PDF ≤ 5 MB)
              </label>
              <input
                type="file"
                multiple
                accept="image/jpeg,image/png,image/webp,.pdf"
                onChange={(e) => {
                  const files = Array.from(e.target.files || []);
                  for (const f of files) {
                    if (f.size > 5 * 1024 * 1024) {
                      setGlobalError(`File "${f.name}" exceeds the 5 MB limit.`);
                      e.target.value = '';
                      return;
                    }
                  }
                  setGlobalError('');
                  setDocFiles(files);
                }}
                className="text-xs"
              />
              {savedDocs.length > 0 && (
                <div className="pt-2 space-y-1">
                  <p className="text-[11px] font-semibold text-slate-500">Already uploaded:</p>
                  <div className="flex flex-wrap gap-2">
                    {savedDocs.map((d, i) => (
                      <a key={i} href={resolveFileUrl(d.tempUrl)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-indigo-600">
                        <FiExternalLink size={12} /> {d.name || `Document ${i + 1}`}
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* STEP 5: Preview & Submit */}
        {step === 5 && (
          <div className="space-y-4">
            <h2 className="text-sm font-bold text-slate-800">5. Preview All Details Before Submitting</h2>
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-4 text-xs">
              {photoPreviewUrl && (
                <div className="flex items-center gap-3 pb-3 border-b border-slate-200">
                  <img src={photoPreviewUrl} alt="Applicant" className="w-16 h-16 rounded-xl object-cover border border-slate-300" />
                  <div>
                    <p className="font-bold text-slate-800">Passport Photo</p>
                    <button type="button" onClick={() => setStep(1)} className="text-indigo-600 font-semibold hover:underline">
                      Edit Photo / Personal Info
                    </button>
                  </div>
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {[
                  ['Full Name', form.name],
                  ['Date of Birth', form.date_of_birth],
                  ['Gender', form.gender],
                  ['Blood Group', form.blood_group],
                  ['Marital Status', form.marital_status],
                  ['Mobile', form.mobile],
                  ['Alternate Phone', form.alternate_phone_number],
                  ['Emergency Contact', `${form.emergency_contact_name || '—'} (${form.emergency_contact_phone || '—'})`],
                  ['Relationship', form.emergency_contact_relation],
                  ['Current Address', form.current_address],
                  ['Permanent Address', form.permanent_address],
                  ['Bank Name', form.bank_name],
                  ['Account Holder', form.account_holder_name],
                  ['Account Number', form.account_number],
                  ['IFSC Code', form.ifsc_code],
                  ['Bank Branch Address', form.bank_address],
                  ['PAN Number', form.pan_card_number],
                  ['Aadhaar Number', form.aadhar_card_number],
                  ['UAN Number', form.uan_number],
                  ['ESIC Number', form.esic_number],
                ].map(([lbl, val]) => (
                  <div key={lbl}>
                    <span className="text-slate-400 uppercase font-semibold block">{lbl}</span>
                    <span className="font-semibold text-slate-800 break-words">{val || '—'}</span>
                  </div>
                ))}
              </div>
              {savedDocs.length > 0 && (
                <div className="pt-3 border-t border-slate-200 space-y-1.5">
                  <span className="text-slate-500 uppercase font-bold block">Attached Documents ({savedDocs.length})</span>
                  <div className="flex flex-wrap gap-2">
                    {savedDocs.map((d, i) => (
                      <a key={i} href={resolveFileUrl(d.tempUrl)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-indigo-600">
                        <FiExternalLink size={12} /> {d.name || `Document ${i + 1}`}
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Navigation Footer */}
        <div className="flex items-center justify-between pt-4 border-t border-slate-100">
          {step > 1 ? (
            <button
              type="button"
              onClick={() => setStep((s) => Math.max(1, s - 1))}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <FiArrowLeft size={14} /> Back
            </button>
          ) : (
            <div />
          )}

          {step < 5 ? (
            <button
              type="button"
              disabled={savingStep}
              onClick={handleNextStep}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold disabled:opacity-60"
            >
              {savingStep ? 'Saving...' : 'Save & Next'} <FiArrowRight size={14} />
            </button>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={handleSubmit}
              className="px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-60"
            >
              {busy ? 'Submitting...' : 'Submit Onboarding Form'}
            </button>
          )}
        </div>
      </div>

      {/* Photo Edit / Crop Modal */}
      {cropSrc && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 space-y-4">
            <h3 className="text-base font-bold text-slate-900">Edit Passport Photo</h3>
            <div className="w-60 h-60 mx-auto rounded-2xl overflow-hidden bg-slate-100 border border-slate-200 flex items-center justify-center">
              <img
                src={cropSrc}
                alt="Crop"
                style={{ transform: `scale(${cropZoom}) rotate(${cropRot}deg)` }}
                className="max-w-full max-h-full object-contain transition-transform"
              />
            </div>
            <div className="flex items-center gap-3 text-xs">
              <FiZoomIn className="text-slate-500" />
              <input
                type="range"
                min="1"
                max="2.5"
                step="0.1"
                value={cropZoom}
                onChange={(e) => setCropZoom(Number(e.target.value))}
                className="flex-1"
              />
              <button
                type="button"
                onClick={() => setCropRot((r) => (r + 90) % 360)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 font-semibold text-slate-700"
              >
                <FiRotateCw size={13} /> Rotate
              </button>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button type="button" onClick={() => setCropSrc('')} className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold">
                Cancel
              </button>
              <button type="button" onClick={handleSaveCroppedPhoto} className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold">
                Save Photo
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
