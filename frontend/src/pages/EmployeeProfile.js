import React, { useState, useEffect, useCallback } from 'react';
import Sidebar from '../components/Sidebar';
import { useAuth } from '../context/AuthContext';
import api from '../services/api';
import {
  FiUser, FiMail, FiPhone, FiBriefcase, FiHash, FiLayers, FiShield,
  FiCheckCircle, FiEdit3, FiX, FiUpload, FiClock, FiAlertCircle
} from 'react-icons/fi';
import { formatDate } from '../utils/dateUtils';

const CARD_OPTIONS = [
  { id: 'card_1', label: '1. Personal Info', category: 'Personal Information' },
  { id: 'card_2', label: '2. Contact Info', category: 'Contact Information' },
  { id: 'card_3', label: '3. Emergency Contact', category: 'Emergency Contact' },
  { id: 'card_4', label: '4. Address', category: 'Residential & Permanent Address' },
  { id: 'card_6', label: '5. Experience', category: 'Professional Background' },
  { id: 'card_7', label: '6. Govt Identity', category: 'Government Identity' },
  { id: 'card_8', label: '7. Bank Details', category: 'Bank Account Details' },
  { id: 'card_9', label: '8. Profile Photo', category: 'Profile Photo Update' },
];

const REASON_OPTIONS = [
  'Spelling Mistake',
  'Data / Number Correction',
  'Recently Changed',
  'Missing Details',
  'Document Re-issued',
  'Other',
];

const CATEGORY_FIELDS = {
  card_1: [
    { key: 'name', label: 'Full Legal Name', type: 'text', placeholder: 'e.g., Mohamed Mushraf' },
    { key: 'date_of_birth', label: 'Date of Birth', type: 'date' },
    { key: 'gender', label: 'Gender', type: 'select', options: ['Male', 'Female', 'Other'] },
    { key: 'marital_status', label: 'Marital Status', type: 'select', options: ['Single', 'Married', 'Divorced', 'Widowed'] },
    { key: 'blood_group', label: 'Blood Group', type: 'select', options: ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'] },
  ],
  card_2: [
    { key: 'personal_email', label: 'Personal Email', type: 'email', placeholder: 'e.g., personal@gmail.com' },
    { key: 'mobile', label: 'Primary Mobile Number', type: 'phone', placeholder: '10-digit mobile number' },
    { key: 'alternate_phone_number', label: 'Alternate Phone Number', type: 'phone', placeholder: '10-digit phone number' },
  ],
  card_3: [
    { key: 'emergency_contact_name', label: 'Emergency Contact Name', type: 'text', placeholder: 'Full name' },
    { key: 'emergency_contact_relation', label: 'Relationship', type: 'text', placeholder: 'e.g., Father, Spouse, Sibling' },
    { key: 'emergency_contact_phone', label: 'Emergency Contact Phone', type: 'phone', placeholder: '10-digit phone number' },
  ],
  card_4: [
    { key: 'current_address', label: 'Current Residential Address', type: 'address' },
    { key: 'permanent_address', label: 'Permanent Address', type: 'address' },
  ],
  card_6: [
    { key: 'qualification', label: 'Highest Qualification', type: 'text', placeholder: 'e.g., B.Sc Computer Science, MCA' },
    { key: 'experience_years', label: 'Years of Experience', type: 'decimal', placeholder: 'e.g., 0 or 2.5' },
    { key: 'previous_company', label: 'Previous Company', type: 'text', placeholder: 'e.g., Infosys (or NULL if Fresher)' },
  ],
  card_7: [
    { key: 'pan_card_number', label: 'PAN Card Number', type: 'pan', requiresDoc: 'pan', placeholder: '10-character PAN (e.g., ABCDE1234F)' },
    { key: 'aadhar_card_number', label: 'Aadhaar Card Number', type: 'aadhaar', requiresDoc: 'aadhaar', placeholder: '12-digit Aadhaar number' },
    { key: 'pan_card_url', label: 'PAN Card Document', type: 'doc', requiresDoc: 'pan' },
    { key: 'aadhar_card_url', label: 'Aadhaar Card Document', type: 'doc', requiresDoc: 'aadhaar' },
  ],
  card_8: [
    { key: 'bank_full_details', label: 'Full Bank Account Details', type: 'bank_full', requiresDoc: 'bank' },
    { key: 'account_number', label: 'Bank Account Number', type: 'bank_acct', requiresDoc: 'bank', placeholder: '6-20 digit account number' },
    { key: 'bank_name', label: 'Bank Name', type: 'text', placeholder: 'e.g., HDFC Bank' },
    { key: 'account_holder_name', label: 'Account Holder Name', type: 'text', placeholder: 'Name as per bank passbook' },
    { key: 'ifsc_code', label: 'IFSC Code', type: 'ifsc', placeholder: '11-character IFSC (e.g., SBIN0001234)' },
    { key: 'upi_id', label: 'UPI ID', type: 'text', placeholder: 'e.g., name@okaxis' },
    { key: 'bank_address', label: 'Bank Branch Address', type: 'bank_address' },
    { key: 'bank_passbook_url', label: 'Bank Passbook / Cancelled Cheque', type: 'doc', requiresDoc: 'bank' },
  ],
  card_9: [
    { key: 'photo_url', label: 'Profile Photo', type: 'photo', requiresDoc: 'photo' },
  ],
};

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

const formatBankBranchString = (fields) => {
  const parts = [];
  if (fields.building_number) parts.push(fields.building_number.trim());
  if (fields.street_name) parts.push(fields.street_name.trim());
  if (fields.landmark) parts.push(`Near ${fields.landmark.trim()}`);
  if (fields.place_name) parts.push(fields.place_name.trim());
  if (fields.district_name) parts.push(`${fields.district_name.trim()} District`);
  if (fields.state_name) parts.push(fields.state_name.trim());
  if (fields.pin_code) parts.push(`PIN: ${fields.pin_code.trim()}`);
  return parts.filter(Boolean).join(', ');
};

const fileToBase64 = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });

const EmployeeProfile = () => {
  const { user } = useAuth();
  const [profile, setProfile] = useState(user || {});
  const [myRequests, setMyRequests] = useState([]);
  const [showModal, setShowModal] = useState(false);

  const [selectedCard, setSelectedCard] = useState('card_1');
  const [selectedFieldKey, setSelectedFieldKey] = useState('');
  const [reasonOption, setReasonOption] = useState('');
  const [customReason, setCustomReason] = useState('');
  const [newValue, setNewValue] = useState('');
  const [confirmValue, setConfirmValue] = useState('');
  const [addrForm, setAddrForm] = useState({ ...EMPTY_ADDR });
  const [bankForm, setBankForm] = useState({
    bank_name: '',
    account_holder_name: '',
    account_number: '',
    confirm_account_number: '',
    ifsc_code: '',
    upi_id: '',
    bankBranch: { ...EMPTY_ADDR },
  });

  const [aadharMode, setAadharMode] = useState('pdf');
  const [proofFile, setProofFile] = useState(null);
  const [panFile, setPanFile] = useState(null);
  const [aadharPdfFile, setAadharPdfFile] = useState(null);
  const [aadharFrontFile, setAadharFrontFile] = useState(null);
  const [aadharBackFile, setAadharBackFile] = useState(null);

  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [toastMsg, setToastMsg] = useState('');

  const loadData = useCallback(async () => {
    try {
      const [profRes, reqRes] = await Promise.all([
        api.get('/employees/my-profile').catch(() => ({ data: {} })),
        api.get('/profile-update-requests/my-requests').catch(() => ({ data: {} })),
      ]);
      if (profRes.data?.success && profRes.data?.employee) {
        setProfile(profRes.data.employee);
      }
      if (reqRes.data?.success && Array.isArray(reqRes.data.requests)) {
        setMyRequests(reqRes.data.requests);
      }
    } catch {
      // keep fallback user context
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const nameStr = profile?.name || user?.name || 'U';
  const initials = nameStr.split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase();

  const getCurrentDisplay = (key) => {
    if (!key) return '—';
    if (key === 'bank_full_details') {
      const parts = [
        profile?.bank_name,
        profile?.account_number ? `A/C ****${String(profile.account_number).slice(-4)}` : null,
        profile?.ifsc_code,
      ].filter(Boolean);
      return parts.length > 0 ? parts.join(' • ') : 'Not set';
    }
    if (['photo_url', 'pan_card_url', 'aadhar_card_url', 'bank_passbook_url'].includes(key)) {
      if (key === 'aadhar_card_url') {
        return profile?.aadhar_card_url || profile?.aadhar_front_url ? 'Uploaded' : 'Not uploaded';
      }
      return profile?.[key] ? 'Uploaded' : 'Not uploaded';
    }
    if (key === 'date_of_birth') {
      return profile?.date_of_birth ? String(profile.date_of_birth).split('T')[0] : 'Not set';
    }
    const v = profile?.[key];
    return v !== undefined && v !== null && String(v).trim() !== '' ? String(v) : 'Not set';
  };

  const resetFieldInputs = () => {
    setSelectedFieldKey('');
    setReasonOption('');
    setCustomReason('');
    setNewValue('');
    setConfirmValue('');
    setAddrForm({ ...EMPTY_ADDR });
    setBankForm({
      bank_name: profile?.bank_name || '',
      account_holder_name: profile?.account_holder_name || '',
      account_number: '',
      confirm_account_number: '',
      ifsc_code: profile?.ifsc_code || '',
      upi_id: profile?.upi_id || '',
      bankBranch: { ...EMPTY_ADDR },
    });
    setProofFile(null);
    setPanFile(null);
    setAadharPdfFile(null);
    setAadharFrontFile(null);
    setAadharBackFile(null);
    setFormError('');
  };

  const handleFilePick = (setter, allowPdf = true) => (e) => {
    const f = e.target.files?.[0] || null;
    if (!f) return;
    if (f.size > 5 * 1024 * 1024) {
      setFormError(`File "${f.name}" exceeds the 5 MB limit.`);
      e.target.value = '';
      return;
    }
    const isPdf = f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf');
    if (!allowPdf && isPdf) {
      setFormError('Please select an image file (JPG, PNG, WEBP).');
      e.target.value = '';
      return;
    }
    setFormError('');
    setter(f);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFormError('');

    const categoryFields = CATEGORY_FIELDS[selectedCard] || [];
    const fieldDef = categoryFields.find((f) => f.key === selectedFieldKey);
    if (!fieldDef) {
      setFormError('Please select which data field you want to update.');
      return;
    }
    if (!reasonOption) {
      setFormError('Please select a reason for this update.');
      return;
    }
    const finalReason = reasonOption === 'Other' ? customReason.trim() : reasonOption;
    if (reasonOption === 'Other' && !finalReason) {
      setFormError('Please enter your custom reason.');
      return;
    }

    const requestedChanges = {};
    if (fieldDef.type === 'address' || fieldDef.type === 'bank_address') {
      const isBankBr = fieldDef.type === 'bank_address';
      if (!addrForm.building_number.trim() && !addrForm.street_name.trim()) {
        setFormError('Please enter Building / Flat No. or Street Name.');
        return;
      }
      if (!addrForm.place_name.trim() || !addrForm.state_name.trim() || !/^\d{6}$/.test(addrForm.pin_code.trim())) {
        setFormError('Please enter City / Place, State, and a 6-digit PIN Code.');
        return;
      }
      requestedChanges[fieldDef.key] = isBankBr ? formatBankBranchString(addrForm) : formatAddressString(addrForm);
    } else if (fieldDef.type === 'bank_full') {
      const bn = bankForm.bank_name.trim();
      const ah = bankForm.account_holder_name.trim();
      const ac = bankForm.account_number.trim();
      const cac = bankForm.confirm_account_number.trim();
      const ifsc = bankForm.ifsc_code.trim().toUpperCase();
      const upi = bankForm.upi_id.trim();
      const br = bankForm.bankBranch;
      if (!bn || !ah) {
        setFormError('Bank Name and Account Holder Name are required.');
        return;
      }
      if (!/^\d{6,20}$/.test(ac) || ac !== cac) {
        setFormError('Account Number must be 6-20 digits and match Confirm Account Number.');
        return;
      }
      if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc)) {
        setFormError('IFSC Code must be 11 characters (e.g., SBIN0001234).');
        return;
      }
      if (upi && !/^[^\s@]+@[^\s@]+$/.test(upi)) {
        setFormError('Please enter a valid UPI ID (e.g., name@okaxis).');
        return;
      }
      if ((!br.building_number.trim() && !br.street_name.trim()) || !br.place_name.trim() || !br.state_name.trim() || !/^\d{6}$/.test(br.pin_code.trim())) {
        setFormError('Valid Bank Branch Address (Building/Street, City/Place, State & 6-digit PIN) is required.');
        return;
      }
      requestedChanges.bank_name = bn;
      requestedChanges.account_holder_name = ah;
      requestedChanges.account_number = ac;
      requestedChanges.ifsc_code = ifsc;
      if (upi) requestedChanges.upi_id = upi;
      requestedChanges.bank_address = formatBankBranchString(br);
    } else if (fieldDef.type === 'bank_acct') {
      if (!/^\d{6,20}$/.test(newValue.trim()) || newValue.trim() !== confirmValue.trim()) {
        setFormError('Account Number must be 6-20 digits and match Confirm Account Number.');
        return;
      }
      requestedChanges.account_number = newValue.trim();
    } else if (fieldDef.type === 'pan') {
      const pan = newValue.trim().toUpperCase();
      if (!/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/.test(pan)) {
        setFormError('PAN must be 10 characters (e.g., ABCDE1234F).');
        return;
      }
      requestedChanges.pan_card_number = pan;
    } else if (fieldDef.type === 'aadhaar') {
      const aadh = newValue.replace(/\s/g, '');
      if (!/^\d{12}$/.test(aadh)) {
        setFormError('Aadhaar number must be exactly 12 digits.');
        return;
      }
      requestedChanges.aadhar_card_number = aadh;
    } else if (fieldDef.type === 'email') {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newValue.trim())) {
        setFormError('Please enter a valid email address.');
        return;
      }
      requestedChanges[fieldDef.key] = newValue.trim();
    } else if (fieldDef.type === 'phone') {
      const dig = newValue.replace(/\D/g, '');
      if (!/^\d{10}$/.test(dig)) {
        setFormError('Phone number must be 10 digits.');
        return;
      }
      requestedChanges[fieldDef.key] = dig;
    } else if (fieldDef.type === 'date') {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(newValue.trim())) {
        setFormError('Please select a valid date.');
        return;
      }
      requestedChanges[fieldDef.key] = newValue.trim();
    } else if (fieldDef.type === 'decimal') {
      if (!newValue.trim() || Number.isNaN(Number(newValue)) || Number(newValue) < 0) {
        setFormError('Please enter valid numeric years (e.g., 0 or 2.5).');
        return;
      }
      requestedChanges[fieldDef.key] = newValue.trim();
    } else if (fieldDef.type !== 'doc' && fieldDef.type !== 'photo') {
      if (!newValue.trim()) {
        setFormError(`Please enter the new ${fieldDef.label}.`);
        return;
      }
      requestedChanges[fieldDef.key] = fieldDef.type === 'ifsc' ? newValue.trim().toUpperCase() : newValue.trim();
    }

    if (fieldDef.requiresDoc === 'pan' && !panFile) {
      setFormError('Please attach your new PAN Card proof (PDF or Image).');
      return;
    }
    if (fieldDef.requiresDoc === 'aadhaar') {
      if (aadharMode === 'pdf' && !aadharPdfFile) {
        setFormError('Please attach your new Aadhaar Card PDF.');
        return;
      }
      if (aadharMode === 'image' && (!aadharFrontFile || !aadharBackFile)) {
        setFormError('Please attach BOTH Front and Back images of your Aadhaar Card.');
        return;
      }
    }
    if (fieldDef.key === 'bank_passbook_url' && !proofFile) {
      setFormError('Please attach your Bank Passbook / Cancelled Cheque (PDF or Image).');
      return;
    }
    if (fieldDef.requiresDoc === 'photo' && !proofFile) {
      setFormError('Please select your new Profile Photo.');
      return;
    }

    const changedKeys = Object.keys(requestedChanges);
    const hasDocAttach = Boolean(panFile || aadharPdfFile || aadharFrontFile || aadharBackFile || proofFile);
    if (changedKeys.length > 0 && !hasDocAttach && fieldDef.type !== 'doc' && fieldDef.type !== 'photo') {
      const isUnchanged = changedKeys.every((k) => {
        const curRaw = profile?.[k] === null || profile?.[k] === undefined ? '' : String(profile[k]).trim();
        const newRaw = requestedChanges[k] === null || requestedChanges[k] === undefined ? '' : String(requestedChanges[k]).trim();
        if (k === 'date_of_birth') return curRaw.slice(0, 10) === newRaw.slice(0, 10);
        return curRaw.toLowerCase() === newRaw.toLowerCase();
      });
      if (isUnchanged) {
        setFormError('This value is already saved in your profile. Please enter a different value.');
        return;
      }
    }

    try {
      setSubmitting(true);
      const catObj = CARD_OPTIONS.find((c) => c.id === selectedCard);
      const catLabel = catObj ? catObj.category : 'Profile Update';
      const payload = {
        card_type: selectedCard,
        card_label: `${catLabel} — ${fieldDef.label}`,
        category: catLabel,
        reason: finalReason,
        requested_changes: fieldDef.key === 'photo_url' ? { photo_update: true } : requestedChanges,
      };

      if (fieldDef.requiresDoc === 'pan' && panFile) {
        payload.pan_proof_base64 = await fileToBase64(panFile);
        payload.pan_proof_name = panFile.name;
        payload.pan_proof_mime = panFile.type || 'image/jpeg';
      } else if (fieldDef.requiresDoc === 'aadhaar') {
        if (aadharMode === 'pdf' && aadharPdfFile) {
          payload.aadhar_proof_base64 = await fileToBase64(aadharPdfFile);
          payload.aadhar_proof_name = aadharPdfFile.name;
          payload.aadhar_proof_mime = aadharPdfFile.type || 'application/pdf';
        } else if (aadharMode === 'image') {
          payload.aadhar_front_base64 = await fileToBase64(aadharFrontFile);
          payload.aadhar_front_name = aadharFrontFile.name;
          payload.aadhar_front_mime = aadharFrontFile.type || 'image/jpeg';
          payload.aadhar_back_base64 = await fileToBase64(aadharBackFile);
          payload.aadhar_back_name = aadharBackFile.name;
          payload.aadhar_back_mime = aadharBackFile.type || 'image/jpeg';
        }
      } else if (fieldDef.requiresDoc === 'bank' && proofFile) {
        payload.bank_proof_base64 = await fileToBase64(proofFile);
        payload.bank_proof_name = proofFile.name;
        payload.bank_proof_mime = proofFile.type || 'application/pdf';
      } else if (proofFile) {
        payload.document_proof_base64 = await fileToBase64(proofFile);
        payload.document_proof_name = proofFile.name;
        payload.document_proof_mime = proofFile.type || 'image/jpeg';
      }

      const res = await api.post('/profile-update-requests', payload);
      if (res.data?.success) {
        setShowModal(false);
        resetFieldInputs();
        setToastMsg('Profile update request submitted to HR for verification.');
        setTimeout(() => setToastMsg(''), 4500);
        loadData();
      } else {
        setFormError(res.data?.message || 'Failed to submit request.');
      }
    } catch (err) {
      setFormError(err.response?.data?.message || 'Failed to submit request.');
    } finally {
      setSubmitting(false);
    }
  };

  const categoryFields = CATEGORY_FIELDS[selectedCard] || [];
  const selectedFieldDef = categoryFields.find((f) => f.key === selectedFieldKey) || null;

  return (
    <div className="flex h-screen" style={{ background: '#F5F7FB' }}>
      <Sidebar />
      <div className="flex-1 overflow-y-auto min-w-0">
        <div className="px-4 py-5 lg:px-8 lg:py-7 max-w-[900px] mx-auto pt-16 lg:pt-7">

          {/* ═══ HEADER ═══ */}
          <div className="mb-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 animate-fadeInUp stagger-1">
            <div>
              <h1 className="text-2xl font-bold text-[#1E293B]">My Profile</h1>
              <p className="text-sm text-[#64748B] mt-1">View your account information and request official updates</p>
            </div>
            <button
              onClick={() => {
                resetFieldInputs();
                setShowModal(true);
              }}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#4F6CE1] hover:bg-[#3F5BD1] text-white text-sm font-semibold shadow-sm transition-colors"
            >
              <FiEdit3 size={15} />
              Request Profile Update
            </button>
          </div>

          {toastMsg && (
            <div className="mb-5 p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-sm font-semibold flex items-center gap-2">
              <FiCheckCircle size={16} />
              {toastMsg}
            </div>
          )}

          {/* ═══ PROFILE HEADER CARD ═══ */}
          <div className="clay-card-soft overflow-hidden mb-6 animate-fadeInUp stagger-2">
            <div className="relative bg-gradient-to-br from-[#4F6CE1] via-[#6366f1] to-[#7B93F5] px-6 py-10 lg:px-8 lg:py-12 overflow-hidden">
              <div className="absolute top-0 right-0 w-48 h-48 bg-white/[0.06] rounded-full -translate-y-16 translate-x-16" />
              <div className="absolute bottom-0 left-0 w-32 h-32 bg-white/[0.06] rounded-full translate-y-10 -translate-x-10" />
              <div className="flex flex-col sm:flex-row items-center sm:items-end gap-5 relative z-10">
                <div className="w-24 h-24 rounded-3xl bg-white/20 backdrop-blur-sm flex items-center justify-center border-2 border-white/30 flex-shrink-0 shadow-[0_8px_32px_rgba(0,0,0,0.15)]">
                  <span className="text-4xl font-extrabold text-white">{initials}</span>
                </div>
                <div className="text-center sm:text-left flex-1">
                  <h2 className="text-2xl lg:text-3xl font-extrabold text-white leading-tight">{nameStr}</h2>
                  <p className="text-blue-200 text-sm mt-1 font-medium">{profile?.job_role || user?.job_role || 'Employee'}</p>
                  <div className="flex flex-wrap items-center gap-2 mt-3 justify-center sm:justify-start">
                    <span className="text-xs font-mono text-blue-100 bg-white/10 px-3 py-1 rounded-xl border border-[#CBD5E1] backdrop-blur-sm">
                      {profile?.employee_id || user?.employee_id}
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-100 bg-emerald-500/20 px-3 py-1 rounded-xl border border-emerald-400/30 backdrop-blur-sm">
                      <FiCheckCircle size={12} />
                      Active
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* ═══ INFORMATION SECTION — Two Cards ═══ */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-6">
            <div className="clay-card-soft p-6 animate-fadeInUp stagger-3">
              <div className="flex items-center gap-2 mb-5">
                <div className="w-8 h-8 rounded-xl bg-blue-50 flex items-center justify-center">
                  <FiUser size={16} className="text-[#4F6CE1]" />
                </div>
                <h3 className="text-sm font-bold text-[#1E293B]">Personal Information</h3>
              </div>
              <div className="space-y-4">
                {[
                  { icon: FiUser, label: 'Full Name', value: profile?.name },
                  { icon: FiMail, label: 'Personal Email', value: profile?.personal_email || profile?.email },
                  { icon: FiPhone, label: 'Mobile Number', value: profile?.mobile },
                  { icon: FiUser, label: 'Birthday', value: formatDate(profile?.date_of_birth, { day: 'numeric', month: 'long', year: 'numeric' }) },
                ].map((field) => (
                  <div key={field.label} className="flex items-start gap-3.5 p-3.5 rounded-2xl bg-[#F8FAFC] border border-[#E7EBF2]/80">
                    <div className="w-9 h-9 rounded-xl bg-white flex items-center justify-center flex-shrink-0 border border-[#E7EBF2]/60">
                      <field.icon size={15} className="text-[#64748B]" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-[10px] font-bold text-[#64748B] uppercase tracking-wider">{field.label}</p>
                      <p className="text-sm font-semibold text-[#1E293B] mt-0.5 break-all">{field.value || '—'}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="clay-card-soft p-6 animate-fadeInUp stagger-4">
              <div className="flex items-center gap-2 mb-5">
                <div className="w-8 h-8 rounded-xl bg-purple-50 flex items-center justify-center">
                  <FiBriefcase size={16} className="text-purple-500" />
                </div>
                <h3 className="text-sm font-bold text-[#1E293B]">Work Information</h3>
              </div>
              <div className="space-y-4">
                {[
                  { icon: FiLayers, label: 'Department', value: profile?.department },
                  { icon: FiBriefcase, label: 'Job Role', value: profile?.job_role },
                  { icon: FiShield, label: 'Employee Status', value: 'Active', isStatus: true },
                ].map((field) => (
                  <div key={field.label} className="flex items-start gap-3.5 p-3.5 rounded-2xl bg-[#F8FAFC] border border-[#E7EBF2]/80">
                    <div className="w-9 h-9 rounded-xl bg-white flex items-center justify-center flex-shrink-0 border border-[#E7EBF2]/60">
                      <field.icon size={15} className="text-[#64748B]" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-[10px] font-bold text-[#64748B] uppercase tracking-wider">{field.label}</p>
                      {field.isStatus ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200/80 px-2.5 py-1 rounded-full mt-1">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                          Active
                        </span>
                      ) : (
                        <p className="text-sm font-semibold text-[#1E293B] mt-0.5 break-all">{field.value || '—'}</p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* ═══ ACCOUNT INFORMATION ═══ */}
          <div className="clay-card-soft p-6 mb-6 animate-fadeInUp stagger-5">
            <div className="flex items-center gap-2 mb-5">
              <div className="w-8 h-8 rounded-xl bg-amber-50 flex items-center justify-center">
                <FiHash size={16} className="text-amber-500" />
              </div>
              <h3 className="text-sm font-bold text-[#1E293B]">Account Information</h3>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {[
                { label: 'Employee ID', value: profile?.employee_id || user?.employee_id },
                { label: 'Username', value: profile?.username || user?.username },
                { label: 'Account Role', value: 'Employee' },
              ].map((field) => (
                <div key={field.label} className="p-4 rounded-2xl bg-[#F8FAFC] border border-[#E7EBF2]/80">
                  <p className="text-[10px] font-bold text-[#64748B] uppercase tracking-wider">{field.label}</p>
                  <p className="text-sm font-semibold text-[#1E293B] mt-1">{field.value || '—'}</p>
                </div>
              ))}
            </div>
          </div>

          {/* ═══ MY PROFILE UPDATE REQUESTS ═══ */}
          {myRequests.length > 0 && (
            <div className="clay-card-soft p-6 animate-fadeInUp">
              <div className="flex items-center gap-2 mb-4">
                <div className="w-8 h-8 rounded-xl bg-indigo-50 flex items-center justify-center">
                  <FiClock size={16} className="text-indigo-500" />
                </div>
                <h3 className="text-sm font-bold text-[#1E293B]">My Profile Update Requests</h3>
              </div>
              <div className="space-y-2.5">
                {myRequests.slice(0, 8).map((r) => (
                  <div key={r.id} className="p-3.5 rounded-2xl bg-[#F8FAFC] border border-[#E7EBF2] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#1E293B]">{r.card_label || r.category}</p>
                      <p className="text-[11px] text-[#64748B] mt-0.5">Reason: {r.reason || '—'}</p>
                      {r.review_notes && (
                        <p className="text-[11px] text-indigo-600 mt-0.5">HR Note: {r.review_notes}</p>
                      )}
                    </div>
                    <span className={`self-start sm:self-center text-[11px] font-bold px-2.5 py-1 rounded-full border ${
                      r.status === 'Approved'
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : r.status === 'Rejected'
                        ? 'bg-rose-50 text-rose-700 border-rose-200'
                        : 'bg-amber-50 text-amber-700 border-amber-200'
                    }`}>
                      {r.status}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

        </div>
      </div>

      {/* ═══ REQUEST PROFILE UPDATE MODAL ═══ */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-xl w-full max-h-[90vh] overflow-y-auto p-6 shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 mb-4">
              <div>
                <h3 className="text-lg font-bold text-slate-900">Request Profile Update</h3>
                <p className="text-xs text-slate-500">Select category, data field, reason, and enter the correct value for HR verification.</p>
              </div>
              <button onClick={() => setShowModal(false)} className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700">
                <FiX size={18} />
              </button>
            </div>

            {formError && (
              <div className="mb-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center gap-2">
                <FiAlertCircle size={15} className="flex-shrink-0" />
                {formError}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {/* 1. Category */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">1. Select Category *</label>
                <div className="flex flex-wrap gap-1.5">
                  {CARD_OPTIONS.map((c) => (
                    <button
                      type="button"
                      key={c.id}
                      onClick={() => {
                        setSelectedCard(c.id);
                        resetFieldInputs();
                      }}
                      className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
                        selectedCard === c.id
                          ? 'bg-sky-50 text-sky-700 border-sky-300'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {c.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* 2. Field Dropdown */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">2. Select Data Field to Update *</label>
                <select
                  value={selectedFieldKey}
                  onChange={(e) => {
                    setSelectedFieldKey(e.target.value);
                    setNewValue('');
                    setConfirmValue('');
                    setProofFile(null);
                    setPanFile(null);
                    setAadharPdfFile(null);
                    setAadharFrontFile(null);
                    setAadharBackFile(null);
                    setFormError('');
                  }}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-800 bg-white focus:outline-none focus:border-indigo-500"
                >
                  <option value="">-- Choose field from this category --</option>
                  {categoryFields.map((f) => (
                    <option key={f.key} value={f.key}>
                      {f.label} (Current: {getCurrentDisplay(f.key)})
                    </option>
                  ))}
                </select>
              </div>

              {/* 3. Reason Dropdown */}
              {selectedFieldDef && (
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">3. Reason for Update *</label>
                  <select
                    value={reasonOption}
                    onChange={(e) => {
                      setReasonOption(e.target.value);
                      setFormError('');
                    }}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-800 bg-white focus:outline-none focus:border-indigo-500"
                  >
                    <option value="">-- Select reason --</option>
                    {REASON_OPTIONS.map((r) => (
                      <option key={r} value={r}>{r}</option>
                    ))}
                  </select>
                  {reasonOption === 'Other' && (
                    <textarea
                      rows={2}
                      value={customReason}
                      onChange={(e) => setCustomReason(e.target.value)}
                      placeholder="Specify your reason..."
                      className="mt-2 w-full px-3 py-2 rounded-xl border border-slate-200 text-sm text-slate-800 focus:outline-none focus:border-indigo-500"
                    />
                  )}
                </div>
              )}

              {/* 4. New Data Input */}
              {selectedFieldDef && (
                <div className="space-y-3">
                  <label className="block text-xs font-bold text-slate-700">
                    4. Enter Correct {selectedFieldDef.label} *
                  </label>

                  {selectedFieldDef.type === 'date' ? (
                    <input
                      type="date"
                      value={newValue}
                      onChange={(e) => setNewValue(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-800"
                    />
                  ) : selectedFieldDef.type === 'select' ? (
                    <select
                      value={newValue}
                      onChange={(e) => setNewValue(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-800 bg-white"
                    >
                      <option value="">-- Select {selectedFieldDef.label} --</option>
                      {(selectedFieldDef.options || []).map((o) => (
                        <option key={o} value={o}>{o}</option>
                      ))}
                    </select>
                  ) : selectedFieldDef.type === 'address' || selectedFieldDef.type === 'bank_address' ? (
                    <div className="grid grid-cols-2 gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200">
                      {[
                        ['building_number', 'Building / Flat No.'],
                        ['street_name', 'Street Name'],
                        ['landmark', 'Landmark'],
                        ['place_name', 'City / Place *'],
                        ['district_name', 'District'],
                        ['pin_code', 'PIN Code (6 digits) *'],
                        ['state_name', 'State *'],
                        ...(selectedFieldDef.type === 'address' ? [['country_name', 'Country']] : []),
                      ].map(([k, lbl]) => (
                        <div key={k}>
                          <label className="block text-[11px] font-semibold text-slate-500 mb-0.5">{lbl}</label>
                          <input
                            type="text"
                            value={addrForm[k] || ''}
                            onChange={(e) => setAddrForm((p) => ({ ...p, [k]: e.target.value }))}
                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs text-slate-800 bg-white"
                          />
                        </div>
                      ))}
                    </div>
                  ) : selectedFieldDef.type === 'bank_full' ? (
                    <div className="space-y-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200">
                      <input type="text" placeholder="Bank Name *" value={bankForm.bank_name} onChange={(e) => setBankForm((p) => ({ ...p, bank_name: e.target.value }))} className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs bg-white" />
                      <input type="text" placeholder="Account Holder Name *" value={bankForm.account_holder_name} onChange={(e) => setBankForm((p) => ({ ...p, account_holder_name: e.target.value }))} className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs bg-white" />
                      <input type="text" placeholder="Account Number *" value={bankForm.account_number} onChange={(e) => setBankForm((p) => ({ ...p, account_number: e.target.value.replace(/\D/g, '') }))} className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs bg-white" />
                      <input type="text" placeholder="Confirm Account Number *" value={bankForm.confirm_account_number} onChange={(e) => setBankForm((p) => ({ ...p, confirm_account_number: e.target.value.replace(/\D/g, '') }))} className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs bg-white" />
                      <input type="text" placeholder="IFSC Code * (e.g., SBIN0001234)" value={bankForm.ifsc_code} onChange={(e) => setBankForm((p) => ({ ...p, ifsc_code: e.target.value.toUpperCase() }))} maxLength={11} className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs bg-white" />
                      <input type="text" placeholder="UPI ID (Optional)" value={bankForm.upi_id} onChange={(e) => setBankForm((p) => ({ ...p, upi_id: e.target.value }))} className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs bg-white" />
                      <p className="text-[11px] font-bold text-slate-600 pt-1">Bank Branch Address *</p>
                      <div className="grid grid-cols-2 gap-2">
                        {[
                          ['building_number', 'Building / Flat No.'],
                          ['street_name', 'Street Name'],
                          ['place_name', 'City / Place *'],
                          ['pin_code', 'PIN Code *'],
                          ['state_name', 'State *'],
                        ].map(([k, lbl]) => (
                          <input
                            key={k}
                            type="text"
                            placeholder={lbl}
                            value={bankForm.bankBranch[k] || ''}
                            onChange={(e) => setBankForm((p) => ({ ...p, bankBranch: { ...p.bankBranch, [k]: e.target.value } }))}
                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs bg-white"
                          />
                        ))}
                      </div>
                    </div>
                  ) : selectedFieldDef.type === 'bank_acct' ? (
                    <div className="space-y-2">
                      <input type="text" placeholder="New Account Number *" value={newValue} onChange={(e) => setNewValue(e.target.value.replace(/\D/g, ''))} className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
                      <input type="text" placeholder="Confirm Account Number *" value={confirmValue} onChange={(e) => setConfirmValue(e.target.value.replace(/\D/g, ''))} className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
                    </div>
                  ) : selectedFieldDef.type !== 'doc' && selectedFieldDef.type !== 'photo' ? (
                    <input
                      type="text"
                      placeholder={selectedFieldDef.placeholder || `Enter new ${selectedFieldDef.label}`}
                      value={newValue}
                      onChange={(e) => {
                        let v = e.target.value;
                        if (selectedFieldDef.type === 'pan' || selectedFieldDef.type === 'ifsc') v = v.toUpperCase();
                        if (selectedFieldDef.type === 'phone' || selectedFieldDef.type === 'aadhaar') v = v.replace(/\D/g, '');
                        setNewValue(v);
                      }}
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-800"
                    />
                  ) : null}

                  {/* Document / Photo Upload */}
                  {selectedFieldDef.requiresDoc === 'pan' && (
                    <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                      <p className="text-xs font-bold text-slate-700 mb-1.5"><FiUpload className="inline mr-1" /> Upload New PAN Card Proof (Required, max 5 MB) *</p>
                      <input type="file" accept="image/jpeg,image/png,image/webp,.pdf" onChange={handleFilePick(setPanFile, true)} className="text-xs" />
                    </div>
                  )}
                  {selectedFieldDef.requiresDoc === 'aadhaar' && (
                    <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                      <p className="text-xs font-bold text-slate-700"><FiUpload className="inline mr-1" /> Upload New Aadhaar Card Proof (Required, max 5 MB) *</p>
                      <div className="flex gap-2">
                        <button type="button" onClick={() => setAadharMode('pdf')} className={`px-3 py-1 rounded-lg text-xs font-semibold border ${aadharMode === 'pdf' ? 'bg-sky-50 text-sky-700 border-sky-300' : 'bg-white border-slate-200'}`}>Single PDF</button>
                        <button type="button" onClick={() => setAadharMode('image')} className={`px-3 py-1 rounded-lg text-xs font-semibold border ${aadharMode === 'image' ? 'bg-sky-50 text-sky-700 border-sky-300' : 'bg-white border-slate-200'}`}>Front & Back Images</button>
                      </div>
                      {aadharMode === 'pdf' ? (
                        <input type="file" accept=".pdf" onChange={handleFilePick(setAadharPdfFile, true)} className="text-xs" />
                      ) : (
                        <div className="space-y-1.5">
                          <div><span className="text-[11px] font-semibold text-slate-500 block">Front Image:</span><input type="file" accept="image/jpeg,image/png,image/webp" onChange={handleFilePick(setAadharFrontFile, false)} className="text-xs" /></div>
                          <div><span className="text-[11px] font-semibold text-slate-500 block">Back Image:</span><input type="file" accept="image/jpeg,image/png,image/webp" onChange={handleFilePick(setAadharBackFile, false)} className="text-xs" /></div>
                        </div>
                      )}
                    </div>
                  )}
                  {selectedFieldDef.requiresDoc === 'bank' && (
                    <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                      <p className="text-xs font-bold text-slate-700 mb-1.5">
                        <FiUpload className="inline mr-1" />{' '}
                        {selectedFieldDef.key === 'bank_passbook_url'
                          ? 'Upload Bank Passbook / Cancelled Cheque (Required, max 5 MB) *'
                          : 'Upload Bank Passbook / Cancelled Cheque (Optional, max 5 MB)'}
                      </p>
                      <input type="file" accept="image/jpeg,image/png,image/webp,.pdf" onChange={handleFilePick(setProofFile, true)} className="text-xs" />
                    </div>
                  )}
                  {selectedFieldDef.requiresDoc === 'photo' && (
                    <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                      <p className="text-xs font-bold text-slate-700 mb-1.5"><FiUpload className="inline mr-1" /> Select New Profile Photo (Required, max 5 MB) *</p>
                      <input type="file" accept="image/jpeg,image/png,image/webp" onChange={handleFilePick(setProofFile, false)} className="text-xs" />
                    </div>
                  )}
                  {!selectedFieldDef.requiresDoc && (
                    <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                      <p className="text-xs font-bold text-slate-700 mb-1.5"><FiUpload className="inline mr-1" /> Supporting Document (Optional, max 5 MB)</p>
                      <input type="file" accept="image/jpeg,image/png,image/webp,.pdf" onChange={handleFilePick(setProofFile, true)} className="text-xs" />
                    </div>
                  )}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button type="button" onClick={() => setShowModal(false)} className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50">
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-60"
                >
                  {submitting ? 'Submitting...' : 'Submit Request'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default EmployeeProfile;
