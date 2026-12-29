import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useParams } from 'react-router-dom';
import api from '../services/api';
import {
  FiUserPlus, FiLock, FiCheckCircle, FiAlertCircle, FiUpload, FiLoader,
  FiEdit2, FiRotateCw, FiZoomIn, FiArrowRight, FiArrowLeft, FiExternalLink, FiXCircle, FiX
} from 'react-icons/fi';

const STEPS = [
  { id: 1, label: '1. Personal Info' },
  { id: 2, label: '2. Contact Info' },
  { id: 3, label: '3. Emergency Contact' },
  { id: 4, label: '4. Address' },
  { id: 5, label: '5. Experience' },
  { id: 6, label: '6. Govt Identity' },
  { id: 7, label: '7. Bank Details' },
  { id: 8, label: '8. Profile Photo' },
  { id: 9, label: '9. Preview & Submit' },
];

const EMPTY_ADDR = {
  building_number: '',
  street_name: '',
  landmark: '',
  place_name: '',
  district_name: '',
  pin_code: '',
  state_name: '',
  country_name: 'India',
};

const formatAddressString = (fields) => {
  const parts = [];
  if (fields.building_number) parts.push(`No: ${fields.building_number.trim()}`);
  if (fields.street_name) parts.push(fields.street_name.trim());
  if (fields.landmark) parts.push(`Near ${fields.landmark.trim()}`);
  if (fields.place_name) parts.push(fields.place_name.trim());
  if (fields.district_name) parts.push(`${fields.district_name.trim()} District`);
  if (fields.state_name) parts.push(fields.state_name.trim());
  if (fields.pin_code) parts.push(fields.pin_code.trim());
  if (fields.country_name) parts.push(fields.country_name.trim());
  return parts.filter(Boolean).join(', ');
};

const parseAddressString = (raw, isBank = false) => {
  const base = { ...EMPTY_ADDR, ...(isBank ? { country_name: '' } : {}) };
  if (!raw || typeof raw !== 'string') return base;
  const parts = raw.split(',').map((s) => s.trim()).filter(Boolean);
  for (const p of parts) {
    if (/^No:/i.test(p)) base.building_number = p.replace(/^No:\s*/i, '');
    else if (/^Near\s+/i.test(p)) base.landmark = p.replace(/^Near\s+/i, '');
    else if (/^PIN:\s*/i.test(p)) base.pin_code = p.replace(/^PIN:\s*/i, '');
    else if (/^\d{6}$/.test(p)) base.pin_code = p;
    else if (/District$/i.test(p)) base.district_name = p.replace(/\s*District$/i, '');
    else if (!base.building_number && !isBank) base.building_number = p;
    else if (!base.street_name) base.street_name = p;
    else if (!base.place_name) base.place_name = p;
    else if (!base.state_name) base.state_name = p;
    else if (!isBank && !base.country_name) base.country_name = p;
  }
  return base;
};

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
  const [autoSaveStatus, setAutoSaveStatus] = useState('');
  const [busy, setBusy] = useState(false);

  const [photoFile, setPhotoFile] = useState(null);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState('');
  const [panDocFile, setPanDocFile] = useState(null);
  const [aadhaarDocFile, setAadhaarDocFile] = useState(null);
  const [bankDocFile, setBankDocFile] = useState(null);
  const [savedDocs, setSavedDocs] = useState([]);
  const [sameAsCurrent, setSameAsCurrent] = useState(false);

  const [currentAddr, setCurrentAddr] = useState({ ...EMPTY_ADDR });
  const [permAddr, setPermAddr] = useState({ ...EMPTY_ADDR });
  const [bankBranch, setBankBranch] = useState({ ...EMPTY_ADDR, country_name: '' });

  const [fieldErrors, setFieldErrors] = useState({});
  const [globalError, setGlobalError] = useState('');
  const fieldRefs = useRef({});
  const isDirtyRef = useRef(false);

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
    emergency_contact_name: '',
    emergency_contact_phone: '',
    emergency_contact_relation: '',
    qualification: '',
    experience_years: '',
    previous_company: '',
    bank_name: '',
    account_holder_name: '',
    account_number: '',
    confirm_account_number: '',
    ifsc_code: '',
    upi_id: '',
    pan_card_number: '',
    confirm_pan_card_number: '',
    aadhar_card_number: '',
    confirm_aadhar_card_number: '',
  });

  useEffect(() => {
    (async () => {
      try {
        setLoading(true);
        const res = await api.get(`/employee-onboarding/public/${token}`, { skipServerDown: true });
        if (res.data?.success && res.data.application) {
          const app = res.data.application;
          setAppInfo(app);
          if (!['Invited', 'Send Correction'].includes(app.status)) {
            setSubmitted(true);
          } else {
            let local = {};
            try {
              const raw = localStorage.getItem(`onboarding_draft_${token}`);
              if (raw) local = JSON.parse(raw) || {};
            } catch {}

            setForm((prev) => ({
              ...prev,
              name: app.name || local.name || '',
              mobile: app.mobile || local.mobile || '',
              alternate_phone_number: app.alternate_phone_number || local.alternate_phone_number || '',
              date_of_birth: app.date_of_birth ? String(app.date_of_birth).slice(0, 10) : (local.date_of_birth || ''),
              gender: app.gender || local.gender || '',
              blood_group: app.blood_group || local.blood_group || '',
              marital_status: app.marital_status || local.marital_status || '',
              emergency_contact_name: app.emergency_contact_name || local.emergency_contact_name || '',
              emergency_contact_phone: app.emergency_contact_phone || local.emergency_contact_phone || '',
              emergency_contact_relation: app.emergency_contact_relation || local.emergency_contact_relation || '',
              qualification: app.qualification || local.qualification || '',
              experience_years: app.experience_years || local.experience_years || '',
              previous_company: app.previous_company || local.previous_company || '',
              bank_name: app.bank_name || local.bank_name || '',
              account_holder_name: app.account_holder_name || local.account_holder_name || '',
              account_number: app.account_number || local.account_number || '',
              confirm_account_number: app.account_number || local.confirm_account_number || '',
              ifsc_code: app.ifsc_code || local.ifsc_code || '',
              upi_id: app.upi_id || local.upi_id || '',
              pan_card_number: app.pan_card_number || local.pan_card_number || '',
              confirm_pan_card_number: app.pan_card_number || local.confirm_pan_card_number || '',
              aadhar_card_number: app.aadhar_card_number || local.aadhar_card_number || '',
              confirm_aadhar_card_number: app.aadhar_card_number || local.confirm_aadhar_card_number || '',
            }));
            const cAddrStr = app.current_address || local.current_address_str || '';
            const pAddrStr = app.permanent_address || local.permanent_address_str || '';
            const bAddrStr = app.bank_address || local.bank_address_str || '';
            if (cAddrStr) setCurrentAddr(parseAddressString(cAddrStr, false));
            if (pAddrStr) setPermAddr(parseAddressString(pAddrStr, false));
            if (bAddrStr) setBankBranch(parseAddressString(bAddrStr, true));
            if (app.photo_temp_path) setPhotoPreviewUrl(resolveFileUrl(app.photo_temp_path));
            if (Array.isArray(app.documents_temp_json)) setSavedDocs(app.documents_temp_json);
          }
        }
      } catch (err) {
        if (err.response?.data?.revoked) setIsRevoked(true);
        setLoadError(err.response?.data?.message || 'Invalid or expired onboarding link.');
      } finally {
        setLoading(false);
      }
    })();
  }, [token]);

  const buildFormData = useCallback((includeFiles = true) => {
    const fd = new FormData();
    const skipKeys = new Set(['confirm_account_number', 'confirm_pan_card_number', 'confirm_aadhar_card_number']);
    Object.entries(form).forEach(([k, v]) => {
      if (!skipKeys.has(k) && v !== undefined && v !== null) {
        fd.append(k, String(v).trim());
      }
    });
    const curStr = formatAddressString(currentAddr);
    const permStr = sameAsCurrent ? curStr : formatAddressString(permAddr);
    const bankStr = formatAddressString(bankBranch);
    if (curStr) fd.append('current_address', curStr);
    if (permStr) fd.append('permanent_address', permStr);
    if (bankStr) fd.append('bank_address', bankStr);

    if (includeFiles) {
      if (photoFile) fd.append('photo', photoFile);
      if (panDocFile) {
        const renamedPan = new File([panDocFile], `PAN_Card_${panDocFile.name}`, { type: panDocFile.type || 'application/pdf' });
        fd.append('documents', renamedPan);
      }
      if (aadhaarDocFile) {
        const renamedAadhaar = new File([aadhaarDocFile], `Aadhaar_Card_${aadhaarDocFile.name}`, { type: aadhaarDocFile.type || 'application/pdf' });
        fd.append('documents', renamedAadhaar);
      }
      if (bankDocFile) {
        const renamedBank = new File([bankDocFile], `Bank_Passbook_${bankDocFile.name}`, { type: bankDocFile.type || 'application/octet-stream' });
        fd.append('documents', renamedBank);
      }
    }
    return fd;
  }, [form, currentAddr, permAddr, bankBranch, sameAsCurrent, photoFile, panDocFile, aadhaarDocFile, bankDocFile]);

  // Automatic background save (localStorage + debounced server draft)
  useEffect(() => {
    if (loading || submitted || loadError || !appInfo) return;
    try {
      localStorage.setItem(
        `onboarding_draft_${token}`,
        JSON.stringify({
          ...form,
          current_address_str: formatAddressString(currentAddr),
          permanent_address_str: sameAsCurrent ? formatAddressString(currentAddr) : formatAddressString(permAddr),
          bank_address_str: formatAddressString(bankBranch),
        })
      );
    } catch {}

    if (!isDirtyRef.current) return;
    const timer = setTimeout(async () => {
      try {
        setAutoSaveStatus('Saving...');
        const fd = buildFormData(false);
        await api.post(`/employee-onboarding/public/${token}/save-draft`, fd, {
          headers: { 'Content-Type': 'multipart/form-data' },
          skipServerDown: true,
        });
        isDirtyRef.current = false;
        setAutoSaveStatus('Saved automatically');
      } catch {
        setAutoSaveStatus('');
      }
    }, 1500);
    return () => clearTimeout(timer);
  }, [form, currentAddr, permAddr, bankBranch, sameAsCurrent, loading, submitted, loadError, appInfo, token, buildFormData]);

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
      if (['name', 'date_of_birth', 'gender', 'blood_group', 'marital_status'].includes(firstKey)) setStep(1);
      else if (['mobile', 'alternate_phone_number'].includes(firstKey)) setStep(2);
      else if (['emergency_contact_name', 'emergency_contact_phone', 'emergency_contact_relation'].includes(firstKey)) setStep(3);
      else if (['current_address', 'permanent_address'].includes(firstKey)) setStep(4);
      else if (['qualification', 'experience_years', 'previous_company'].includes(firstKey)) setStep(5);
      else if (['pan_card_number', 'confirm_pan_card_number', 'aadhar_card_number', 'confirm_aadhar_card_number', 'pan_doc', 'aadhaar_doc'].includes(firstKey)) setStep(6);
      else if (['bank_name', 'account_holder_name', 'account_number', 'confirm_account_number', 'ifsc_code', 'upi_id', 'bank_address', 'bank_doc'].includes(firstKey)) setStep(7);
      else if (firstKey === 'photo') setStep(8);
      setTimeout(() => scrollToField(firstKey), 140);
    }
  };

  const handleFieldChange = (key, value) => {
    isDirtyRef.current = true;
    setForm((p) => ({ ...p, [key]: value }));
    if (fieldErrors[key]) setFieldErrors((p) => ({ ...p, [key]: '' }));
  };

  const handleRemoveSavedDoc = async (doc) => {
    try {
      const res = await api.post(
        `/employee-onboarding/public/${token}/remove-document`,
        { name: doc.name, tempUrl: doc.tempUrl },
        { skipServerDown: true }
      );
      if (res.data?.success && Array.isArray(res.data.documents_temp_json)) {
        setSavedDocs(res.data.documents_temp_json);
      } else {
        setSavedDocs((prev) => prev.filter((d) => d.tempUrl !== doc.tempUrl));
      }
    } catch {
      setGlobalError('Failed to remove document. Please try again.');
    }
  };

  const validateStepClient = (targetStep) => {
    const errs = {};
    if (targetStep === 1) {
      if (!form.name.trim()) errs.name = 'Full Legal Name is required.';
      if (!form.date_of_birth) errs.date_of_birth = 'Date of Birth is required.';
      else if (new Date(form.date_of_birth) > new Date()) errs.date_of_birth = 'Date of Birth cannot be in the future.';
      if (!form.gender) errs.gender = 'Gender is required.';
      if (!form.marital_status) errs.marital_status = 'Marital Status is required.';
      if (!form.blood_group) errs.blood_group = 'Blood Group is required.';
    } else if (targetStep === 2) {
      const mob = form.mobile.replace(/\D/g, '');
      if (!mob) errs.mobile = 'Primary Mobile Number is required.';
      else if (!/^\d{10}$/.test(mob)) errs.mobile = 'Mobile Number must be 10 digits.';
      if (form.alternate_phone_number.trim() && !/^\d{10}$/.test(form.alternate_phone_number.replace(/\D/g, ''))) {
        errs.alternate_phone_number = 'Alternate Phone must be 10 digits.';
      }
    } else if (targetStep === 3) {
      if (!form.emergency_contact_name.trim()) errs.emergency_contact_name = 'Emergency Contact Name is required.';
      if (!form.emergency_contact_relation.trim()) errs.emergency_contact_relation = 'Relationship is required.';
      const em = form.emergency_contact_phone.replace(/\D/g, '');
      if (!em) errs.emergency_contact_phone = 'Emergency Contact Phone is required.';
      else if (!/^\d{10}$/.test(em)) errs.emergency_contact_phone = 'Emergency Phone must be 10 digits.';
    } else if (targetStep === 4) {
      if ((!currentAddr.building_number.trim() && !currentAddr.street_name.trim()) || !currentAddr.place_name.trim() || !currentAddr.state_name.trim() || !/^\d{6}$/.test(currentAddr.pin_code.trim())) {
        errs.current_address = 'Current Address requires Building/Street, City/Place, State & 6-digit PIN.';
      }
      if (!sameAsCurrent && ((!permAddr.building_number.trim() && !permAddr.street_name.trim()) || !permAddr.place_name.trim() || !permAddr.state_name.trim() || !/^\d{6}$/.test(permAddr.pin_code.trim()))) {
        errs.permanent_address = 'Permanent Address requires Building/Street, City/Place, State & 6-digit PIN.';
      }
    } else if (targetStep === 5) {
      if (!form.qualification.trim()) errs.qualification = 'Highest Qualification is required.';
      if (form.experience_years === '' || Number.isNaN(Number(form.experience_years)) || Number(form.experience_years) < 0) {
        errs.experience_years = 'Years of Experience is required (enter 0 if fresher).';
      }
    } else if (targetStep === 6) {
      const hasSavedPan = savedDocs.some((d) => /^PAN_Card_/i.test(d.name || ''));
      const hasSavedAadhaar = savedDocs.some((d) => /^Aadhaar_Card_/i.test(d.name || ''));
      if (!form.pan_card_number.trim()) {
        errs.pan_card_number = 'PAN Number is required.';
      } else if (!/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/.test(form.pan_card_number.trim().toUpperCase())) {
        errs.pan_card_number = 'PAN must be 10 characters (e.g., ABCDE1234F).';
      }
      if (!form.confirm_pan_card_number.trim()) {
        errs.confirm_pan_card_number = 'Please confirm your PAN Number.';
      } else if (form.pan_card_number.trim().toUpperCase() !== form.confirm_pan_card_number.trim().toUpperCase()) {
        errs.confirm_pan_card_number = 'PAN Numbers do not match.';
      }
      if (!form.aadhar_card_number.trim()) {
        errs.aadhar_card_number = 'Aadhaar Number is required.';
      } else if (!/^\d{12}$/.test(form.aadhar_card_number.replace(/\s/g, ''))) {
        errs.aadhar_card_number = 'Aadhaar must be exactly 12 digits.';
      }
      if (!form.confirm_aadhar_card_number.trim()) {
        errs.confirm_aadhar_card_number = 'Please confirm your Aadhaar Number.';
      } else if (form.aadhar_card_number.replace(/\s/g, '') !== form.confirm_aadhar_card_number.replace(/\s/g, '')) {
        errs.confirm_aadhar_card_number = 'Aadhaar Numbers do not match.';
      }
      if (!panDocFile && !hasSavedPan) {
        errs.pan_doc = 'PAN Card PDF is required.';
      }
      if (!aadhaarDocFile && !hasSavedAadhaar) {
        errs.aadhaar_doc = 'Aadhaar Card PDF is required.';
      }
    } else if (targetStep === 7) {
      const hasSavedBank = savedDocs.some((d) => /^Bank_Passbook_/i.test(d.name || ''));
      if (!form.bank_name.trim()) errs.bank_name = 'Bank Name is required.';
      if (!form.account_holder_name.trim()) errs.account_holder_name = 'Account Holder Name is required.';
      if (!form.account_number.trim()) {
        errs.account_number = 'Account Number is required.';
      } else if (!/^\d{6,20}$/.test(form.account_number.trim())) {
        errs.account_number = 'Account Number must be 6 to 20 digits.';
      }
      if (!form.confirm_account_number.trim()) {
        errs.confirm_account_number = 'Please confirm your Account Number.';
      } else if (form.account_number.trim() !== form.confirm_account_number.trim()) {
        errs.confirm_account_number = 'Account Numbers do not match.';
      }
      if (!form.ifsc_code.trim()) {
        errs.ifsc_code = 'IFSC Code is required.';
      } else if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(form.ifsc_code.trim().toUpperCase())) {
        errs.ifsc_code = 'IFSC must be 11 characters (e.g., SBIN0001234).';
      }
      if (form.upi_id.trim() && !/^[\w.-]{2,}@[a-zA-Z]{2,}$/.test(form.upi_id.trim())) {
        errs.upi_id = 'UPI ID must be in format name@bank.';
      }
      if ((!bankBranch.building_number.trim() && !bankBranch.street_name.trim()) || !bankBranch.place_name.trim() || !bankBranch.state_name.trim() || !/^\d{6}$/.test(bankBranch.pin_code.trim())) {
        errs.bank_address = 'Bank Branch Address requires Building/Street, City/Place, State & 6-digit PIN.';
      }
      if (!bankDocFile && !hasSavedBank) {
        errs.bank_doc = 'Bank Passbook / Cancelled Cheque is required.';
      }
    } else if (targetStep === 8) {
      if (!photoFile && !photoPreviewUrl) errs.photo = 'Passport Photo is required.';
    }
    return errs;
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
      const fd = buildFormData(true);
      const res = await api.post(`/employee-onboarding/public/${token}/save-draft`, fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
        skipServerDown: true,
      });
      if (res.data?.success) {
        isDirtyRef.current = false;
        setAutoSaveStatus('Saved automatically');
        if (res.data.photo_temp_path) {
          setPhotoPreviewUrl(resolveFileUrl(res.data.photo_temp_path));
          setPhotoFile(null);
        }
        if (Array.isArray(res.data.documents_temp_json)) {
          setSavedDocs(res.data.documents_temp_json);
          setPanDocFile(null);
          setAadhaarDocFile(null);
          setBankDocFile(null);
        }
        setStep((s) => Math.min(9, s + 1));
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    } catch (err) {
      const apiErrs = err.response?.data?.errors;
      if (apiErrs && typeof apiErrs === 'object' && Object.keys(apiErrs).length > 0) {
        applyErrorsAndScroll(apiErrs);
      } else {
        setGlobalError(err.response?.data?.message || 'Failed to save step.');
      }
    } finally {
      setSavingStep(false);
    }
  };

  const handleSubmit = async () => {
    setGlobalError('');
    let allErrs = {};
    for (let s = 1; s <= 8; s += 1) {
      allErrs = { ...allErrs, ...validateStepClient(s) };
    }
    if (Object.keys(allErrs).length > 0) {
      applyErrorsAndScroll(allErrs);
      return;
    }
    try {
      setBusy(true);
      const fd = buildFormData(true);
      const res = await api.post(`/employee-onboarding/public/${token}/submit`, fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
        skipServerDown: true,
      });
      if (res.data?.success) {
        try { localStorage.removeItem(`onboarding_draft_${token}`); } catch {}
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

  const renderInput = (key, label, { type = 'text', placeholder = '', upper = false, digits = false, maxLength } = {}) => (
    <div ref={(el) => { fieldRefs.current[key] = el; }}>
      <label className="block text-xs font-semibold text-slate-600 mb-1">{label}</label>
      <input
        type={type}
        autoComplete={type === 'password' ? 'new-password' : undefined}
        value={form[key] || ''}
        placeholder={placeholder}
        maxLength={maxLength}
        onChange={(e) => {
          let v = e.target.value;
          if (upper) v = v.toUpperCase();
          if (digits) v = v.replace(/\D/g, '');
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

  const renderAddrGrid = (addrState, setAddrState, errKey, hideCountry = false) => (
    <div ref={(el) => { fieldRefs.current[errKey] = el; }} className="space-y-2">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
        {[
          ['building_number', 'Building / Flat No.'],
          ['street_name', 'Street Name'],
          ['landmark', 'Landmark'],
          ['place_name', 'City / Place *'],
          ['district_name', 'District'],
          ['pin_code', 'PIN Code (6 digits) *'],
          ['state_name', 'State *'],
          ...(hideCountry ? [] : [['country_name', 'Country']]),
        ].map(([k, lbl]) => (
          <div key={k}>
            <label className="block text-[11px] font-semibold text-slate-500 mb-0.5">{lbl}</label>
            <input
              type="text"
              value={addrState[k] || ''}
              maxLength={k === 'pin_code' ? 6 : undefined}
              onChange={(e) => {
                isDirtyRef.current = true;
                const val = k === 'pin_code' ? e.target.value.replace(/\D/g, '') : e.target.value;
                setAddrState((p) => ({ ...p, [k]: val }));
                if (fieldErrors[errKey]) setFieldErrors((p) => ({ ...p, [errKey]: '' }));
              }}
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs bg-white"
            />
          </div>
        ))}
      </div>
      {fieldErrors[errKey] && (
        <p className="text-xs font-semibold text-rose-600">{fieldErrors[errKey]}</p>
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
          {isRevoked ? <FiXCircle className="mx-auto text-rose-500" size={44} /> : <FiAlertCircle className="mx-auto text-rose-500" size={40} />}
          <h2 className="text-lg font-bold text-slate-900">{isRevoked ? 'Link is Revoked' : 'Onboarding Link Unavailable'}</h2>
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
            Thank you. Your onboarding details ({appInfo?.onboarding_number || ''}) have been sent to HR/Admin at Manuscript Technomedia LLP for review.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 py-8 px-4">
      <div className="max-w-3xl mx-auto bg-white border border-slate-200 rounded-2xl shadow-sm p-6 sm:p-8 space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <FiUserPlus size={22} />
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-900">Employee Onboarding Form</h1>
              <p className="text-xs text-slate-500">
                Manuscript Technomedia LLP • {appInfo?.onboarding_number ? `${appInfo.onboarding_number} • ` : ''}{appInfo?.personal_email}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {autoSaveStatus && <span className="text-[11px] font-semibold text-emerald-600">{autoSaveStatus}</span>}
            <span className="text-xs font-bold px-3 py-1 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
              Step {step} of {STEPS.length}
            </span>
          </div>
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

        {/* Correction Requested Banner */}
        {appInfo?.status === 'Send Correction' && (
          <div className="p-4 rounded-xl bg-amber-50 border border-amber-300 text-xs space-y-1">
            <div className="font-bold text-amber-800 uppercase tracking-wider flex items-center gap-1.5">
              <FiAlertCircle size={14} /> Correction Requested by HR
            </div>
            <p className="text-amber-900 font-medium">
              {appInfo.review_notes || 'Please review your details, make the necessary corrections, and resubmit the form.'}
            </p>
          </div>
        )}

        {/* Stepper Pills */}
        <div className="flex flex-wrap gap-1.5">
          {STEPS.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => { if (s.id <= step) setStep(s.id); }}
              className={`px-2.5 py-1.5 rounded-xl text-[11px] font-semibold border transition ${
                step === s.id
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : s.id < step
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-slate-50 text-slate-400 border-slate-200 cursor-default'
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>

        {globalError && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 font-semibold flex items-center gap-2">
            <FiAlertCircle size={15} />
            {globalError}
          </div>
        )}

        {/* STEP 1: Personal Info */}
        {step === 1 && (
          <div className="space-y-4">
            <h2 className="text-sm font-bold text-slate-800">1. Personal Information</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {renderInput('name', 'Full Legal Name *', { placeholder: 'e.g., Mohamed Mushraf' })}
              {renderInput('date_of_birth', 'Date of Birth *', { type: 'date' })}
              <div ref={(el) => { fieldRefs.current.gender = el; }}>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Gender *</label>
                <select value={form.gender} onChange={(e) => handleFieldChange('gender', e.target.value)}
                  className={`w-full px-3 py-2 rounded-xl border text-sm bg-white ${fieldErrors.gender ? 'border-rose-500 bg-rose-50/40' : 'border-slate-200'}`}>
                  <option value="">Select</option>
                  <option value="Male">Male</option>
                  <option value="Female">Female</option>
                  <option value="Other">Other</option>
                </select>
                {fieldErrors.gender && <p className="text-xs font-semibold text-rose-600 mt-1">{fieldErrors.gender}</p>}
              </div>
              <div ref={(el) => { fieldRefs.current.marital_status = el; }}>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Marital Status *</label>
                <select value={form.marital_status} onChange={(e) => handleFieldChange('marital_status', e.target.value)}
                  className={`w-full px-3 py-2 rounded-xl border text-sm bg-white ${fieldErrors.marital_status ? 'border-rose-500 bg-rose-50/40' : 'border-slate-200'}`}>
                  <option value="">Select</option>
                  <option value="Single">Single</option>
                  <option value="Married">Married</option>
                  <option value="Divorced">Divorced</option>
                  <option value="Widowed">Widowed</option>
                </select>
                {fieldErrors.marital_status && <p className="text-xs font-semibold text-rose-600 mt-1">{fieldErrors.marital_status}</p>}
              </div>
              <div ref={(el) => { fieldRefs.current.blood_group = el; }}>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Blood Group *</label>
                <select
                  value={form.blood_group}
                  onChange={(e) => handleFieldChange('blood_group', e.target.value)}
                  className={`w-full px-3 py-2 rounded-xl border text-sm bg-white ${fieldErrors.blood_group ? 'border-rose-500 bg-rose-50/40' : 'border-slate-200'}`}
                >
                  <option value="">Select Blood Group</option>
                  {['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map((bg) => (
                    <option key={bg} value={bg}>{bg}</option>
                  ))}
                </select>
                {fieldErrors.blood_group && <p className="text-xs font-semibold text-rose-600 mt-1">{fieldErrors.blood_group}</p>}
              </div>
            </div>
          </div>
        )}

        {/* STEP 2: Contact Info */}
        {step === 2 && (
          <div className="space-y-4">
            <h2 className="text-sm font-bold text-slate-800">2. Contact Information</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {renderInput('mobile', 'Primary Mobile Number *', { placeholder: '10-digit mobile number', digits: true, maxLength: 10 })}
              {renderInput('alternate_phone_number', 'Alternate Phone Number', { placeholder: '10-digit phone number', digits: true, maxLength: 10 })}
            </div>
          </div>
        )}

        {/* STEP 3: Emergency Contact */}
        {step === 3 && (
          <div className="space-y-4">
            <h2 className="text-sm font-bold text-slate-800">3. Emergency Contact</h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {renderInput('emergency_contact_name', 'Emergency Contact Name *', { placeholder: 'Full name' })}
              {renderInput('emergency_contact_relation', 'Relationship *', { placeholder: 'e.g., Father, Spouse' })}
              {renderInput('emergency_contact_phone', 'Emergency Contact Phone *', { placeholder: '10-digit phone', digits: true, maxLength: 10 })}
            </div>
          </div>
        )}

        {/* STEP 4: Address */}
        {step === 4 && (
          <div className="space-y-5">
            <div>
              <h2 className="text-sm font-bold text-slate-800 mb-2">4. Current Residential Address *</h2>
              {renderAddrGrid(currentAddr, setCurrentAddr, 'current_address', false)}
            </div>
            <div>
              <div className="flex items-center justify-between mb-2">
                <h2 className="text-sm font-bold text-slate-800">Permanent Address *</h2>
                <label className="inline-flex items-center gap-1.5 text-xs text-indigo-600 font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={sameAsCurrent}
                    onChange={(e) => {
                      isDirtyRef.current = true;
                      setSameAsCurrent(e.target.checked);
                      if (fieldErrors.permanent_address) setFieldErrors((p) => ({ ...p, permanent_address: '' }));
                    }}
                  />
                  Permanent address same as current
                </label>
              </div>
              {!sameAsCurrent && renderAddrGrid(permAddr, setPermAddr, 'permanent_address', false)}
            </div>
          </div>
        )}

        {/* STEP 5: Experience */}
        {step === 5 && (
          <div className="space-y-4">
            <h2 className="text-sm font-bold text-slate-800">5. Professional Background</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {renderInput('qualification', 'Highest Qualification *', { placeholder: 'e.g., B.Sc Computer Science, MCA' })}
              {renderInput('experience_years', 'Years of Experience *', { placeholder: 'e.g., 0 or 2.5' })}
              <div className="sm:col-span-2">
                {renderInput('previous_company', 'Previous Company (Optional)', { placeholder: 'e.g., Infosys (or Fresher)' })}
              </div>
            </div>
          </div>
        )}

        {/* STEP 6: Govt Identity */}
        {step === 6 && (() => {
          const govtDocs = savedDocs.filter((d) => !/^Bank_Passbook_/i.test(d.name || ''));
          return (
            <div className="space-y-4">
              <h2 className="text-sm font-bold text-slate-800">6. Government Identity &amp; Documents</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {renderInput('pan_card_number', <span>PAN Number <span className="text-rose-500">*</span></span>, { placeholder: 'e.g., ABCDE1234F', upper: true, maxLength: 10 })}
                {renderInput('confirm_pan_card_number', <span>Confirm PAN Number <span className="text-rose-500">*</span></span>, { type: 'password', placeholder: 'Re-enter PAN number', upper: true, maxLength: 10 })}
                {renderInput('aadhar_card_number', <span>Aadhaar Number <span className="text-rose-500">*</span></span>, { placeholder: '12-digit Aadhaar', digits: true, maxLength: 12 })}
                {renderInput('confirm_aadhar_card_number', <span>Confirm Aadhaar Number <span className="text-rose-500">*</span></span>, { type: 'password', placeholder: 'Re-enter 12-digit Aadhaar', digits: true, maxLength: 12 })}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* PAN Card PDF Upload */}
                <div ref={(el) => { fieldRefs.current.pan_doc = el; }} className={`p-4 rounded-xl bg-slate-50 border border-dashed space-y-2.5 ${fieldErrors.pan_doc ? 'border-rose-500 bg-rose-50/30' : 'border-slate-300'}`}>
                  <label className="block text-xs font-bold text-slate-700">
                    PAN Card (PDF — Max 5 MB) <span className="text-rose-500">*</span>
                  </label>
                  <div className="flex items-center gap-3 flex-wrap">
                    <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer shadow-sm transition">
                      <FiUpload size={14} />
                      <span>{panDocFile ? 'Change PDF' : 'Choose PDF'}</span>
                      <input
                        type="file"
                        accept="application/pdf,.pdf"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0] || null;
                          if (!f) return;
                          if (f.type !== 'application/pdf' && !f.name.toLowerCase().endsWith('.pdf')) {
                            setFieldErrors((p) => ({ ...p, pan_doc: 'PAN Card document must be a PDF file.' }));
                            e.target.value = '';
                            return;
                          }
                          if (f.size > 5 * 1024 * 1024) {
                            setFieldErrors((p) => ({ ...p, pan_doc: `File "${f.name}" exceeds the 5 MB limit.` }));
                            e.target.value = '';
                            return;
                          }
                          setFieldErrors((p) => ({ ...p, pan_doc: '' }));
                          setPanDocFile(f);
                        }}
                      />
                    </label>
                    <span className="text-xs text-slate-600 font-medium truncate max-w-[180px]">
                      {panDocFile ? panDocFile.name : 'No PDF chosen'}
                    </span>
                    {panDocFile && (
                      <button
                        type="button"
                        onClick={() => setPanDocFile(null)}
                        title="Remove selected file"
                        className="p-1 rounded-full bg-rose-100 text-rose-600 hover:bg-rose-200 transition"
                      >
                        <FiX size={12} />
                      </button>
                    )}
                  </div>
                  {fieldErrors.pan_doc && <p className="text-xs font-semibold text-rose-600">{fieldErrors.pan_doc}</p>}
                </div>

                {/* Aadhaar Card PDF Upload */}
                <div ref={(el) => { fieldRefs.current.aadhaar_doc = el; }} className={`p-4 rounded-xl bg-slate-50 border border-dashed space-y-2.5 ${fieldErrors.aadhaar_doc ? 'border-rose-500 bg-rose-50/30' : 'border-slate-300'}`}>
                  <label className="block text-xs font-bold text-slate-700">
                    Aadhaar Card (PDF — Max 5 MB) <span className="text-rose-500">*</span>
                  </label>
                  <div className="flex items-center gap-3 flex-wrap">
                    <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer shadow-sm transition">
                      <FiUpload size={14} />
                      <span>{aadhaarDocFile ? 'Change PDF' : 'Choose PDF'}</span>
                      <input
                        type="file"
                        accept="application/pdf,.pdf"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0] || null;
                          if (!f) return;
                          if (f.type !== 'application/pdf' && !f.name.toLowerCase().endsWith('.pdf')) {
                            setFieldErrors((p) => ({ ...p, aadhaar_doc: 'Aadhaar Card document must be a PDF file.' }));
                            e.target.value = '';
                            return;
                          }
                          if (f.size > 5 * 1024 * 1024) {
                            setFieldErrors((p) => ({ ...p, aadhaar_doc: `File "${f.name}" exceeds the 5 MB limit.` }));
                            e.target.value = '';
                            return;
                          }
                          setFieldErrors((p) => ({ ...p, aadhaar_doc: '' }));
                          setAadhaarDocFile(f);
                        }}
                      />
                    </label>
                    <span className="text-xs text-slate-600 font-medium truncate max-w-[180px]">
                      {aadhaarDocFile ? aadhaarDocFile.name : 'No PDF chosen'}
                    </span>
                    {aadhaarDocFile && (
                      <button
                        type="button"
                        onClick={() => setAadhaarDocFile(null)}
                        title="Remove selected file"
                        className="p-1 rounded-full bg-rose-100 text-rose-600 hover:bg-rose-200 transition"
                      >
                        <FiX size={12} />
                      </button>
                    )}
                  </div>
                  {fieldErrors.aadhaar_doc && <p className="text-xs font-semibold text-rose-600">{fieldErrors.aadhaar_doc}</p>}
                </div>
              </div>

              {govtDocs.length > 0 && (
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                  <p className="text-xs font-bold text-slate-600">Previously Uploaded Identity Documents ({govtDocs.length})</p>
                  <div className="flex flex-wrap gap-2">
                    {govtDocs.map((d, i) => (
                      <div key={i} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-indigo-600">
                        <a href={resolveFileUrl(d.tempUrl)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:underline">
                          <FiExternalLink size={12} /> {d.name || `Document ${i + 1}`}
                        </a>
                        <button
                          type="button"
                          onClick={() => handleRemoveSavedDoc(d)}
                          title="Remove document"
                          className="ml-1 p-0.5 rounded-full text-rose-500 hover:bg-rose-100 transition"
                        >
                          <FiX size={13} />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          );
        })()}

        {/* STEP 7: Bank Details */}
        {step === 7 && (() => {
          const bankDocs = savedDocs.filter((d) => /^Bank_Passbook_/i.test(d.name || ''));
          return (
            <div className="space-y-4">
              <h2 className="text-sm font-bold text-slate-800">7. Bank Account Details</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {renderInput('bank_name', <span>Bank Name <span className="text-rose-500">*</span></span>, { placeholder: 'e.g., HDFC Bank' })}
                {renderInput('account_holder_name', <span>Account Holder Name <span className="text-rose-500">*</span></span>, { placeholder: 'Name as per passbook' })}
                {renderInput('account_number', <span>Account Number <span className="text-rose-500">*</span></span>, { placeholder: '6-20 digit number', digits: true, maxLength: 20 })}
                {renderInput('confirm_account_number', <span>Confirm Account Number <span className="text-rose-500">*</span></span>, { type: 'password', placeholder: 'Re-enter account number', digits: true, maxLength: 20 })}
                {renderInput('ifsc_code', <span>IFSC Code <span className="text-rose-500">*</span></span>, { placeholder: 'e.g., SBIN0001234', upper: true, maxLength: 11 })}
                {renderInput('upi_id', 'UPI ID (Optional)', { placeholder: 'e.g., name@okaxis' })}
              </div>
              <div>
                <h3 className="text-xs font-bold text-slate-700 mb-1.5">Bank Branch Address <span className="text-rose-500">*</span></h3>
                {renderAddrGrid(bankBranch, setBankBranch, 'bank_address', true)}
              </div>
              <div ref={(el) => { fieldRefs.current.bank_doc = el; }} className={`p-4 rounded-xl bg-slate-50 border border-dashed space-y-2.5 ${fieldErrors.bank_doc ? 'border-rose-500 bg-rose-50/30' : 'border-slate-300'}`}>
                <label className="block text-xs font-bold text-slate-700">
                  Bank Passbook / Cancelled Cheque (JPG, PNG, PDF — Max 5 MB) <span className="text-rose-500">*</span>
                </label>
                <div className="flex items-center gap-3 flex-wrap">
                  <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer shadow-sm transition">
                    <FiUpload size={14} />
                    <span>{bankDocFile ? 'Change File' : 'Choose File'}</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/jpg,.pdf"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0] || null;
                        if (!f) return;
                        if (f.size > 5 * 1024 * 1024) {
                          setFieldErrors((p) => ({ ...p, bank_doc: `File "${f.name}" exceeds the 5 MB limit.` }));
                          e.target.value = '';
                          return;
                        }
                        setFieldErrors((p) => ({ ...p, bank_doc: '' }));
                        setBankDocFile(f);
                      }}
                    />
                  </label>
                  <span className="text-xs text-slate-600 font-medium truncate max-w-[220px]">
                    {bankDocFile ? bankDocFile.name : 'No file chosen'}
                  </span>
                  {bankDocFile && (
                    <button
                      type="button"
                      onClick={() => setBankDocFile(null)}
                      title="Remove selected file"
                      className="p-1 rounded-full bg-rose-100 text-rose-600 hover:bg-rose-200 transition"
                    >
                      <FiX size={12} />
                    </button>
                  )}
                </div>
                {fieldErrors.bank_doc && <p className="text-xs font-semibold text-rose-600">{fieldErrors.bank_doc}</p>}
                {bankDocs.length > 0 && (
                  <div className="pt-2 border-t border-slate-200 flex flex-wrap gap-2">
                    {bankDocs.map((d, i) => (
                      <div key={i} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-indigo-600">
                        <a href={resolveFileUrl(d.tempUrl)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:underline">
                          <FiExternalLink size={12} /> {d.name || `Bank Document ${i + 1}`}
                        </a>
                        <button
                          type="button"
                          onClick={() => handleRemoveSavedDoc(d)}
                          title="Remove document"
                          className="ml-1 p-0.5 rounded-full text-rose-500 hover:bg-rose-100 transition"
                        >
                          <FiX size={13} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          );
        })()}

        {/* STEP 8: Profile Photo */}
        {step === 8 && (
          <div className="space-y-4">
            <h2 className="text-sm font-bold text-slate-800">8. Profile Photo <span className="text-rose-500">*</span></h2>
            <div ref={(el) => { fieldRefs.current.photo = el; }} className="p-5 rounded-xl bg-slate-50 border border-dashed border-slate-300 space-y-3">
              <div className="flex items-center gap-4 flex-wrap">
                {photoPreviewUrl && (
                  <img src={photoPreviewUrl} alt="Preview" className="w-24 h-24 rounded-2xl object-cover border border-slate-300" />
                )}
                <div className="space-y-2.5">
                  <div className="flex items-center gap-3 flex-wrap">
                    <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer shadow-sm transition">
                      <FiUpload size={14} />
                      <span>{photoPreviewUrl ? 'Change Photo' : 'Choose Photo'}</span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0] || null;
                          if (!f) return;
                          if (f.size > 5 * 1024 * 1024) {
                            setFieldErrors((p) => ({ ...p, photo: 'Passport Photo must be 5 MB or less.' }));
                            e.target.value = '';
                            return;
                          }
                          setCropZoom(1);
                          setCropRot(0);
                          setCropSrc(URL.createObjectURL(f));
                          e.target.value = '';
                        }}
                      />
                    </label>
                    {!photoPreviewUrl && (
                      <span className="text-xs text-slate-500 font-medium">JPEG, PNG or WebP (Max 5 MB)</span>
                    )}
                  </div>
                  {photoPreviewUrl && (
                    <button
                      type="button"
                      onClick={() => {
                        setCropZoom(1);
                        setCropRot(0);
                        setCropSrc(photoPreviewUrl);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-200 text-xs font-semibold hover:bg-indigo-100"
                    >
                      <FiEdit2 size={12} /> Edit / Crop Photo
                    </button>
                  )}
                </div>
              </div>
              {fieldErrors.photo && <p className="text-xs font-semibold text-rose-600">{fieldErrors.photo}</p>}
            </div>
          </div>
        )}

        {/* STEP 9: Preview & Submit */}
        {step === 9 && (
          <div className="space-y-4">
            <h2 className="text-sm font-bold text-slate-800">9. Preview All Filled Details &amp; Documents</h2>
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-4 text-xs">
              {photoPreviewUrl && (
                <div className="flex items-center justify-between pb-3 border-b border-slate-200">
                  <div className="flex items-center gap-3">
                    <img src={photoPreviewUrl} alt="Applicant" className="w-16 h-16 rounded-xl object-cover border border-slate-300" />
                    <div>
                      <p className="font-bold text-slate-800">Profile Photo</p>
                      <p className="text-slate-500">Ready for ID Card</p>
                    </div>
                  </div>
                  <button type="button" onClick={() => setStep(8)} className="text-indigo-600 font-semibold hover:underline">Edit Photo</button>
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {[
                  ['Full Legal Name', form.name],
                  ['Date of Birth', form.date_of_birth],
                  ['Gender', form.gender],
                  ['Marital Status', form.marital_status],
                  ['Blood Group', form.blood_group],
                  ['Primary Mobile', form.mobile],
                  ['Alternate Phone', form.alternate_phone_number],
                  ['Emergency Contact', `${form.emergency_contact_name || '—'} (${form.emergency_contact_relation || '—'})`],
                  ['Emergency Phone', form.emergency_contact_phone],
                  ['Current Address', formatAddressString(currentAddr)],
                  ['Permanent Address', sameAsCurrent ? formatAddressString(currentAddr) : formatAddressString(permAddr)],
                  ['Qualification', form.qualification],
                  ['Experience (Years)', form.experience_years],
                  ['Previous Company', form.previous_company],
                  ['PAN Number', form.pan_card_number],
                  ['Aadhaar Number', form.aadhar_card_number],
                  ['Bank Name', form.bank_name],
                  ['Account Holder', form.account_holder_name],
                  ['Account Number', form.account_number],
                  ['IFSC Code', form.ifsc_code],
                  ['UPI ID', form.upi_id],
                  ['Bank Branch', formatAddressString(bankBranch)],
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
            <button type="button" onClick={() => setStep((s) => Math.max(1, s - 1))} className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50">
              <FiArrowLeft size={14} /> Back
            </button>
          ) : <div />}

          {step < 9 ? (
            <button type="button" disabled={savingStep} onClick={handleNextStep} className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold disabled:opacity-60">
              {savingStep ? 'Saving...' : 'Save & Next'} <FiArrowRight size={14} />
            </button>
          ) : (
            <button type="button" disabled={busy} onClick={handleSubmit} className="px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-60">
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
              <img src={cropSrc} alt="Crop" style={{ transform: `scale(${cropZoom}) rotate(${cropRot}deg)` }} className="max-w-full max-h-full object-contain transition-transform" />
            </div>
            <div className="flex items-center gap-3 text-xs">
              <FiZoomIn className="text-slate-500" />
              <input type="range" min="1" max="2.5" step="0.1" value={cropZoom} onChange={(e) => setCropZoom(Number(e.target.value))} className="flex-1" />
              <button type="button" onClick={() => setCropRot((r) => (r + 90) % 360)} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 font-semibold text-slate-700">
                <FiRotateCw size={13} /> Rotate
              </button>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button type="button" onClick={() => setCropSrc('')} className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold">Cancel</button>
              <button type="button" onClick={handleSaveCroppedPhoto} className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold">Save Photo</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
