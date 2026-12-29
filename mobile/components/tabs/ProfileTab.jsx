import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  RefreshControl,
  TouchableOpacity,
  Switch,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { useDialog } from '../../context/DialogContext';
import { SpotlightTarget } from '../../context/TutorialContext';
import useResponsive from '../../utils/responsive';
import {
  getMyProfile,
  createProfileUpdateRequest,
  getMyProfileUpdateRequests,
  getPublicStorageLimits,
  getMyProfileDraft,
  saveMyProfileDraft,
} from '../../services/api';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import StatusBadge from '../../components/ui/StatusBadge';
import Skeleton, { SkeletonCard } from '../../components/ui/Skeleton';
import DatePickerField from '../../components/ui/DatePickerField';
import EmployeeAvatar from '../../components/common/EmployeeAvatar';
import KeyboardAwareModal from '../../components/common/KeyboardAwareModal';
import { formatDate, calculateTenureBreakdown, toYMD } from '../../utils/dateUtils';
import { format24To12Hour } from '../../utils/formatTime';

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

const UPDATE_REASON_OPTIONS = [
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
    { key: 'personal_email', label: 'Personal Email', type: 'email', placeholder: 'e.g., personal@gmail.com', keyboardType: 'email-address' },
    { key: 'mobile', label: 'Primary Mobile Number', type: 'phone', placeholder: '10-digit mobile number', keyboardType: 'number-pad', maxLength: 10 },
    { key: 'alternate_phone_number', label: 'Alternate Phone Number', type: 'phone', placeholder: '10-digit phone number', keyboardType: 'number-pad', maxLength: 10 },
  ],
  card_3: [
    { key: 'emergency_contact_name', label: 'Emergency Contact Name', type: 'text', placeholder: 'Full name' },
    { key: 'emergency_contact_relation', label: 'Relationship', type: 'text', placeholder: 'e.g., Father, Spouse, Sibling' },
    { key: 'emergency_contact_phone', label: 'Emergency Contact Phone', type: 'phone', placeholder: '10-digit mobile number', keyboardType: 'number-pad', maxLength: 10 },
  ],
  card_4: [
    { key: 'current_address', label: 'Current Residential Address', type: 'address' },
    { key: 'permanent_address', label: 'Permanent Address', type: 'address' },
  ],
  card_6: [
    { key: 'qualification', label: 'Highest Qualification', type: 'text', placeholder: 'e.g., B.Sc Computer Science, MCA' },
    { key: 'experience_years', label: 'Years of Experience', type: 'decimal', placeholder: 'e.g., 0 or 2.5', keyboardType: 'decimal-pad' },
    { key: 'previous_company', label: 'Previous Company', type: 'text', placeholder: 'e.g., Infosys (or NULL if Fresher)' },
  ],
  card_7: [
    { key: 'pan_card_number', label: 'PAN Card Number', type: 'pan', requiresDoc: 'pan', placeholder: '10-character PAN (e.g., ABCDE1234F)', maxLength: 10 },
    { key: 'aadhar_card_number', label: 'Aadhaar Card Number', type: 'aadhaar', requiresDoc: 'aadhaar', placeholder: '12-digit Aadhaar number', keyboardType: 'number-pad', maxLength: 12 },
    { key: 'pan_card_url', label: 'PAN Card Document', type: 'doc', requiresDoc: 'pan' },
    { key: 'aadhar_card_url', label: 'Aadhaar Card Document', type: 'doc', requiresDoc: 'aadhaar' },
  ],
  card_8: [
    { key: 'bank_full_details', label: 'Full Bank Account Details', type: 'bank_full', requiresDoc: 'bank' },
    { key: 'account_number', label: 'Bank Account Number', type: 'bank_acct', requiresDoc: 'bank', placeholder: '6-20 digit account number', keyboardType: 'number-pad', maxLength: 20 },
    { key: 'bank_name', label: 'Bank Name', type: 'text', placeholder: 'e.g., HDFC Bank' },
    { key: 'account_holder_name', label: 'Account Holder Name', type: 'text', placeholder: 'Name as per bank passbook' },
    { key: 'ifsc_code', label: 'IFSC Code', type: 'ifsc', placeholder: '11-character IFSC (e.g., SBIN0001234)', maxLength: 11 },
    { key: 'upi_id', label: 'UPI ID', type: 'text', placeholder: 'e.g., name@okaxis', keyboardType: 'email-address' },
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

const EMPTY_BANK_BRANCH = {
  building_number: '',
  street_name: '',
  landmark: '',
  place_name: '',
  district_name: '',
  pin_code: '',
  state_name: '',
};

function formatAddressString(fields) {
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
}

function parseAddressString(raw, isBankBranch = false) {
  const base = isBankBranch ? { ...EMPTY_BANK_BRANCH } : { ...EMPTY_ADDR };
  if (!raw || typeof raw !== 'string') return base;
  const parts = raw.split(',').map((s) => s.trim()).filter(Boolean);
  for (const p of parts) {
    if (/^No:/i.test(p)) base.building_number = p.replace(/^No:\s*/i, '');
    else if (/^Near\s+/i.test(p)) base.landmark = p.replace(/^Near\s+/i, '');
    else if (/^PIN:\s*/i.test(p)) base.pin_code = p.replace(/^PIN:\s*/i, '');
    else if (/^\d{6}$/.test(p)) base.pin_code = p;
    else if (/District$/i.test(p)) base.district_name = p.replace(/\s*District$/i, '');
    else if (!base.building_number && !isBankBranch) base.building_number = p;
    else if (!base.street_name) base.street_name = p;
    else if (!base.place_name) base.place_name = p;
    else if (!base.state_name) base.state_name = p;
    else if (!isBankBranch && !base.country_name) base.country_name = p;
  }
  return base;
}

function formatBankBranchString(fields) {
  const parts = [];
  if (fields.building_number) parts.push(fields.building_number.trim());
  if (fields.street_name) parts.push(fields.street_name.trim());
  if (fields.landmark) parts.push(`Near ${fields.landmark.trim()}`);
  if (fields.place_name) parts.push(fields.place_name.trim());
  if (fields.district_name) parts.push(`${fields.district_name.trim()} District`);
  if (fields.state_name) parts.push(fields.state_name.trim());
  if (fields.pin_code) parts.push(`PIN: ${fields.pin_code.trim()}`);
  return parts.filter(Boolean).join(', ');
}

export default function ProfileScreen({ isActive = false, openFormTrigger = 0 }) {
  const { user, setUser, suppressNextBackgroundLock } = useAuth();
  const { colors } = useTheme();
  const { showAlert, showConfirm } = useDialog();
  const router = useRouter();
  const { horizontalPadding, containerStyle } = useResponsive();
  const fetchInFlightRef = useRef(false);
  const lastFetchedAtRef = useRef(0);
  const lastHandledFormTriggerRef = useRef(0);

  useEffect(() => {
    if (openFormTrigger > 0 && openFormTrigger !== lastHandledFormTriggerRef.current) {
      lastHandledFormTriggerRef.current = openFormTrigger;
      openUpdateModal();
    }
  }, [openFormTrigger]);

  const [profile, setProfile] = useState(user || {});
  const [loading, setLoading] = useState(!user?.name);
  const [refreshing, setRefreshing] = useState(false);
  const [pendingRequests, setPendingRequests] = useState([]);
  const [storageLimits, setStorageLimits] = useState({
    max_employee_image_kb: 5120,
    max_pdf_document_mb: 5,
  });

  // Web-parity Profile Update Request Modal State
  const [showUpdateModal, setShowUpdateModal] = useState(false);
  const [selectedCard, setSelectedCard] = useState('');
  const [submittingUpdate, setSubmittingUpdate] = useState(false);
  const [hasUsedManualEdit, setHasUsedManualEdit] = useState(false);
  const [requestReason, setRequestReason] = useState('');
  const [selectedFieldKey, setSelectedFieldKey] = useState('');
  const [showFieldDropdown, setShowFieldDropdown] = useState(false);
  const [reasonOption, setReasonOption] = useState('');
  const [showReasonDropdown, setShowReasonDropdown] = useState(false);
  const [customReason, setCustomReason] = useState('');
  const [fieldNewValue, setFieldNewValue] = useState('');
  const [fieldConfirmValue, setFieldConfirmValue] = useState('');
  const [fieldAddr, setFieldAddr] = useState({ ...EMPTY_ADDR });
  const [fieldBank, setFieldBank] = useState({
    bank_name: '',
    account_holder_name: '',
    account_number: '',
    confirm_account_number: '',
    ifsc_code: '',
    upi_id: '',
    bankBranch: { ...EMPTY_BANK_BRANCH },
  });
  const [proofFile, setProofFile] = useState(null); // { uri, name, mimeType, size }
  const [panFile, setPanFile] = useState(null);
  const [aadharMode, setAadharMode] = useState('pdf'); // 'pdf' | 'image'
  const [aadharPdfFile, setAadharPdfFile] = useState(null);
  const [aadharFrontFile, setAadharFrontFile] = useState(null);
  const [aadharBackFile, setAadharBackFile] = useState(null);
  const [updateErrors, setUpdateErrors] = useState({});
  const updateScrollRef = useRef(null);
  const updateFieldYRef = useRef({});

  const scrollToUpdateField = (key, parentKey = null) => {
    const base = parentKey ? Number(updateFieldYRef.current[parentKey] || 0) : 0;
    const raw = updateFieldYRef.current[key];
    const y = typeof raw === 'number' ? base + raw : (parentKey ? base : undefined);
    setTimeout(() => {
      updateScrollRef.current?.scrollTo({
        y: typeof y === 'number' ? Math.max(0, y - 16) : 0,
        animated: true,
      });
    }, 60);
  };

  const [sameAsCurrentAddress, setSameAsCurrentAddress] = useState(true);
  const [currentAddr, setCurrentAddr] = useState({ ...EMPTY_ADDR });
  const [permAddr, setPermAddr] = useState({ ...EMPTY_ADDR });
  const [bankBranch, setBankBranch] = useState({ ...EMPTY_BANK_BRANCH });
  const [draftAppNumber, setDraftAppNumber] = useState(null);
  const [completedDraftCards, setCompletedDraftCards] = useState([]);
  const [draftData, setDraftData] = useState({});

  const getDraftStorageKey = () => {
    const empId = profile?.employee_id || user?.employee_id || 'emp';
    return `profile_draft_${empId}`;
  };

  const [formData, setFormData] = useState({
    name: '',
    date_of_birth: '',
    gender: 'Male',
    marital_status: 'Single',
    blood_group: 'O+',
    mobile: '',
    alternate_phone_number: '',
    personal_email: '',
    emergency_contact_name: '',
    emergency_contact_relation: '',
    emergency_contact_phone: '',
    job_role: '',
    qualification: '',
    experience_years: '',
    previous_company: '',
    pan_card_number: '',
    aadhar_card_number: '',
    bank_name: '',
    account_holder_name: '',
    account_number: '',
    confirm_account_number: '',
    ifsc_code: '',
    upi_id: '',
  });

  useEffect(() => {
    if (user?.name) {
      setProfile((prev) => ({ ...prev, ...user }));
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (!isActive) return;
    if (Date.now() - lastFetchedAtRef.current < 20000) return;
    fetchProfileData({ silent: Boolean(profile?.name || user?.name) });
  }, [isActive]);

  const fetchProfileData = async ({ silent = false, force = false } = {}) => {
    if (fetchInFlightRef.current) return;
    if (!force && lastFetchedAtRef.current > 0 && Date.now() - lastFetchedAtRef.current < 20000) {
      setLoading(false);
      setRefreshing(false);
      return;
    }
    fetchInFlightRef.current = true;
    try {
      if (!silent && !profile?.name) setLoading(true);
      const [profileRes, reqRes, limitRes] = await Promise.all([
        getMyProfile(),
        getMyProfileUpdateRequests().catch(() => ({ data: { requests: [] } })),
        getPublicStorageLimits().catch(() => ({ data: {} })),
      ]);

      if (profileRes.data?.success && profileRes.data?.employee) {
        const emp = profileRes.data.employee;
        setProfile(emp);
        setUser(emp);
        if (typeof emp.is_profile_incomplete === 'boolean') {
          setHasUsedManualEdit(!emp.is_profile_incomplete);
        }
      }
      if (reqRes.data?.success && reqRes.data?.requests) {
        setPendingRequests(reqRes.data.requests);
        if (typeof reqRes.data.isProfileIncomplete === 'boolean') {
          setHasUsedManualEdit(!reqRes.data.isProfileIncomplete);
        }
      }
      if (limitRes.data?.success && limitRes.data?.limits) {
        const rawLimits = limitRes.data.limits;
        setStorageLimits({
          ...rawLimits,
          max_employee_image_kb:
            rawLimits.max_employee_image_kb ||
            (rawLimits.photoMaxMb ? rawLimits.photoMaxMb * 1024 : 5120),
          max_pdf_document_mb:
            rawLimits.max_pdf_document_mb || rawLimits.documentMaxMb || 5,
        });
      }
      lastFetchedAtRef.current = Date.now();
    } catch (e) {
      // handled gracefully
    } finally {
      fetchInFlightRef.current = false;
      setLoading(false);
      setRefreshing(false);
    }
  };

  const applyDraftToForm = (mergedSource, completedList = []) => {
    let firstPendingCard = 'card_1';
    if (!hasUsedManualEdit) {
      const done = new Set(completedList);
      if (!done.has('card_1') && !(mergedSource.name && mergedSource.date_of_birth && mergedSource.gender && mergedSource.marital_status && mergedSource.blood_group)) {
        firstPendingCard = 'card_1';
      } else if (!done.has('card_2') && !(mergedSource.personal_email && mergedSource.mobile)) {
        firstPendingCard = 'card_2';
      } else if (!done.has('card_3') && !(mergedSource.emergency_contact_name && mergedSource.emergency_contact_relation && mergedSource.emergency_contact_phone)) {
        firstPendingCard = 'card_3';
      } else if (!done.has('card_4') && !mergedSource.current_address) {
        firstPendingCard = 'card_4';
      } else if (!done.has('card_6') && !mergedSource.qualification) {
        firstPendingCard = 'card_6';
      } else if (!done.has('card_7') && !(mergedSource.pan_card_number && mergedSource.aadhar_card_number)) {
        firstPendingCard = 'card_7';
      } else if (!done.has('card_8') && !(mergedSource.bank_name && mergedSource.account_number && mergedSource.ifsc_code)) {
        firstPendingCard = 'card_8';
      } else if (!done.has('card_9')) {
        firstPendingCard = 'card_9';
      } else {
        firstPendingCard = 'card_9';
      }
    }
    setSelectedCard(!hasUsedManualEdit ? firstPendingCard : '');
    setSameAsCurrentAddress(
      !mergedSource.permanent_address || mergedSource.permanent_address === mergedSource.current_address
    );
    setCurrentAddr(parseAddressString(mergedSource.current_address, false));
    setPermAddr(parseAddressString(mergedSource.permanent_address || mergedSource.current_address, false));
    setBankBranch(parseAddressString(mergedSource.bank_address, true));
    setFormData({
      name: mergedSource.name || '',
      date_of_birth: mergedSource.date_of_birth ? String(mergedSource.date_of_birth).split('T')[0] : '',
      gender: mergedSource.gender || 'Male',
      marital_status: mergedSource.marital_status || 'Single',
      blood_group: mergedSource.blood_group || 'O+',
      mobile: mergedSource.mobile || mergedSource.phone || '',
      alternate_phone_number: mergedSource.alternate_phone_number || '',
      personal_email: mergedSource.personal_email || mergedSource.email || '',
      emergency_contact_name: mergedSource.emergency_contact_name || '',
      emergency_contact_relation: mergedSource.emergency_contact_relation || '',
      emergency_contact_phone: mergedSource.emergency_contact_phone || '',
      job_role: mergedSource.job_role || mergedSource.designation || '',
      qualification: mergedSource.qualification || '',
      experience_years:
        mergedSource.experience_years !== undefined && mergedSource.experience_years !== null
          ? String(mergedSource.experience_years)
          : '',
      previous_company: mergedSource.previous_company || '',
      pan_card_number: mergedSource.pan_card_number || '',
      aadhar_card_number: mergedSource.aadhar_card_number || '',
      bank_name: mergedSource.bank_name || '',
      account_holder_name: mergedSource.account_holder_name || mergedSource.name || '',
      account_number: mergedSource.account_number || '',
      confirm_account_number: mergedSource.account_number || '',
      ifsc_code: mergedSource.ifsc_code || '',
      upi_id: mergedSource.upi_id || '',
    });
  };

  const openUpdateModal = async () => {
    setRequestReason('');
    setProofFile(null);
    setPanFile(null);
    setAadharMode('pdf');
    setAadharPdfFile(null);
    setAadharFrontFile(null);
    setAadharBackFile(null);
    setUpdateErrors({});
    if (hasUsedManualEdit) {
      resetSingleFieldRequestState();
    }

    let localDraft = {};
    let localCompleted = [];
    let appNo = draftAppNumber;
    if (!hasUsedManualEdit) {
      try {
        const raw = await AsyncStorage.getItem(getDraftStorageKey());
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed?.draftData && typeof parsed.draftData === 'object') localDraft = parsed.draftData;
          if (Array.isArray(parsed?.completedCategories)) localCompleted = parsed.completedCategories;
          if (parsed?.applicationNumber) appNo = parsed.applicationNumber;
        }
      } catch (_e) {}
    }

    setDraftData(localDraft);
    setCompletedDraftCards(localCompleted);
    setDraftAppNumber(appNo);
    applyDraftToForm({ ...profile, ...localDraft }, localCompleted);
    setShowUpdateModal(true);

    // Sync with server draft in background so opening is instant and any cross-device draft is restored
    if (!hasUsedManualEdit) {
      getMyProfileDraft()
        .then((res) => {
          const srv = res.data?.draft;
          if (!srv) return;
          const mergedDraft = { ...(srv.draft_data || {}), ...localDraft };
          const mergedCompleted = Array.from(
            new Set([...(Array.isArray(srv.completed_categories) ? srv.completed_categories : []), ...localCompleted])
          );
          const resolvedAppNo = srv.application_number || appNo || null;
          setDraftAppNumber(resolvedAppNo);
          setDraftData(mergedDraft);
          setCompletedDraftCards(mergedCompleted);
          applyDraftToForm({ ...profile, ...mergedDraft }, mergedCompleted);
          AsyncStorage.setItem(
            getDraftStorageKey(),
            JSON.stringify({
              applicationNumber: resolvedAppNo,
              draftData: mergedDraft,
              completedCategories: mergedCompleted,
            })
          ).catch(() => {});
        })
        .catch(() => {});
    }
  };

  const validateFileForTarget = (file, targetSetter, errorKey = 'proof') => {
    const allowed = ['application/pdf', 'image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
    const mime = String(file.mimeType || '').toLowerCase();
    if (!allowed.includes(mime)) {
      setUpdateErrors((p) => ({
        ...p,
        [errorKey]: 'Only PDF documents or image files (JPG, PNG, WEBP) are accepted as proof.',
      }));
      return;
    }

    const isPdf = mime === 'application/pdf';
    const sizeBytes = file.size || 0;
    if (sizeBytes > 0) {
      const fileKb = Math.ceil(sizeBytes / 1024);
      const maxAllowedKb = isPdf
        ? (storageLimits?.max_pdf_document_mb || 5) * 1024
        : storageLimits?.max_employee_image_kb || 5120;

      if (fileKb > maxAllowedKb) {
        const sizeDisplay = fileKb >= 1024 ? `${(fileKb / 1024).toFixed(1)} MB` : `${fileKb} KB`;
        const maxDisplay = isPdf
          ? `${storageLimits?.max_pdf_document_mb || 5} MB`
          : maxAllowedKb >= 1024
          ? `${(maxAllowedKb / 1024).toFixed(0)} MB`
          : `${maxAllowedKb} KB`;
        setUpdateErrors((p) => ({
          ...p,
          [errorKey]: `File "${file.name}" (${sizeDisplay}) exceeds the allowed limit of ${maxDisplay}.`,
        }));
        return;
      }
    }

    setUpdateErrors((p) => ({ ...p, [errorKey]: '' }));
    targetSetter(file);
  };

  const validateAndAttachFile = (file) => validateFileForTarget(file, setProofFile, 'proof');

  const pickPdfForTarget = async (targetSetter, errorKey = 'proof') => {
    try {
      suppressNextBackgroundLock();
      const res = await DocumentPicker.getDocumentAsync({
        type: ['application/pdf'],
        copyToCacheDirectory: true,
      });
      if (!res.canceled && res.assets && res.assets.length > 0) {
        const a = res.assets[0];
        const mime = a.mimeType || 'application/pdf';
        let base64DataUrl = null;
        try {
          const resp = await fetch(a.uri);
          const blob = await resp.blob();
          base64DataUrl = await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onloadend = () => resolve(reader.result);
            reader.onerror = reject;
            reader.readAsDataURL(blob);
          });
        } catch {
          base64DataUrl = null;
        }
        validateFileForTarget(
          { uri: a.uri, name: a.name || 'document.pdf', mimeType: mime, size: a.size || 0, base64DataUrl },
          targetSetter,
          errorKey
        );
      }
    } catch (e) {
      showAlert({ type: 'error', title: 'Document Picker Error', message: e.message });
    }
  };

  const pickImageForTarget = async (targetSetter, errorKey = 'proof') => {
    try {
      suppressNextBackgroundLock();
      const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (status !== 'granted') {
        showAlert({
          type: 'warning',
          title: 'Permission Needed',
          message: 'Please allow media library access to attach an image.',
        });
        return;
      }
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.9,
        base64: true,
      });
      if (!res.canceled && res.assets && res.assets.length > 0) {
        const a = res.assets[0];
        const filename = a.fileName || a.uri.split('/').pop() || 'proof.jpg';
        const ext = filename.split('.').pop()?.toLowerCase();
        const mime = a.mimeType || (ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg');
        const base64DataUrl = a.base64 ? `data:${mime};base64,${a.base64}` : null;
        validateFileForTarget(
          {
            uri: a.uri,
            name: filename,
            mimeType: mime,
            size: a.fileSize || (a.base64 ? Math.ceil((a.base64.length * 3) / 4) : 0),
            base64DataUrl,
          },
          targetSetter,
          errorKey
        );
      }
    } catch (e) {
      showAlert({ type: 'error', title: 'Image Picker Error', message: e.message });
    }
  };

  const handlePickDocument = async () => {
    try {
      suppressNextBackgroundLock();
      const res = await DocumentPicker.getDocumentAsync({
        type: ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'],
        copyToCacheDirectory: true,
      });
      if (!res.canceled && res.assets && res.assets.length > 0) {
        const a = res.assets[0];
        const mime = a.mimeType || 'application/pdf';
        let base64DataUrl = null;
        try {
          const resp = await fetch(a.uri);
          const blob = await resp.blob();
          base64DataUrl = await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onloadend = () => resolve(reader.result);
            reader.onerror = reject;
            reader.readAsDataURL(blob);
          });
        } catch {
          base64DataUrl = null;
        }
        validateAndAttachFile({
          uri: a.uri,
          name: a.name || 'document_proof.pdf',
          mimeType: mime,
          size: a.size || 0,
          base64DataUrl,
        });
      }
    } catch (e) {
      showAlert({ type: 'error', title: 'Document Picker Error', message: e.message });
    }
  };

  const handlePickProofImage = async () => {
    try {
      suppressNextBackgroundLock();
      const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (status !== 'granted') {
        showAlert({
          type: 'warning',
          title: 'Permission Needed',
          message: 'Please allow media library access to attach an image proof.',
        });
        return;
      }
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.9,
        base64: true,
      });
      if (!res.canceled && res.assets && res.assets.length > 0) {
        const a = res.assets[0];
        const filename = a.fileName || a.uri.split('/').pop() || 'proof.jpg';
        const ext = filename.split('.').pop()?.toLowerCase();
        const mime = a.mimeType || (ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg');
        const base64DataUrl = a.base64 ? `data:${mime};base64,${a.base64}` : null;
        validateAndAttachFile({
          uri: a.uri,
          name: filename,
          mimeType: mime,
          size: a.fileSize || (a.base64 ? Math.ceil((a.base64.length * 3) / 4) : 0),
          base64DataUrl,
        });
      }
    } catch (e) {
      showAlert({ type: 'error', title: 'Image Picker Error', message: e.message });
    }
  };

  // Only Bank Details (card_8), Govt Identity PAN/Aadhaar (card_7), and Profile Photo (card_9) require documents
  const requiresDocument = selectedCard === 'card_7' || selectedCard === 'card_8' || selectedCard === 'card_9';

  const fileToBase64DataUrl = async (f) => {
    if (!f) return null;
    if (f.base64DataUrl) return f.base64DataUrl;
    const resp = await fetch(f.uri);
    const blob = await resp.blob();
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  };

  const validateCardFields = (cardId) => {
    const nextErrors = {};
    const requestedChanges = {};
    let firstScrollKey = null;

    if (cardId === 'card_1') {
      if (!String(formData.name || '').trim()) {
        nextErrors.name = 'Full legal name is required.';
        firstScrollKey = firstScrollKey || 'cardSection';
      } else if (formData.name.trim() !== (profile?.name || '')) {
        requestedChanges.name = formData.name.trim();
      }
      if (!String(formData.date_of_birth || '').trim()) {
        nextErrors.dob = 'Date of Birth is required.';
        firstScrollKey = firstScrollKey || 'cardSection';
      } else if (!/^\d{4}-\d{2}-\d{2}$/.test(formData.date_of_birth.trim())) {
        nextErrors.dob = 'Date of Birth must be in YYYY-MM-DD format.';
        firstScrollKey = firstScrollKey || 'cardSection';
      } else if (formData.date_of_birth !== (profile?.date_of_birth?.split('T')[0] || '')) {
        requestedChanges.date_of_birth = formData.date_of_birth;
      }
      if (formData.gender !== (profile?.gender || '')) requestedChanges.gender = formData.gender;
      if (formData.marital_status !== (profile?.marital_status || ''))
        requestedChanges.marital_status = formData.marital_status;
      if (formData.blood_group !== (profile?.blood_group || ''))
        requestedChanges.blood_group = formData.blood_group;
    } else if (cardId === 'card_2') {
      const emailVal = String(formData.personal_email || '').trim();
      if (!emailVal) {
        nextErrors.personalEmail = 'Personal email is required.';
        firstScrollKey = firstScrollKey || 'cardSection';
      } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailVal)) {
        nextErrors.personalEmail = 'Please enter a valid personal email address.';
        firstScrollKey = firstScrollKey || 'cardSection';
      } else if (emailVal !== (profile?.personal_email || profile?.email || '')) {
        requestedChanges.personal_email = emailVal;
      }
      const mobDigits = String(formData.mobile || '').replace(/\D/g, '');
      if (!mobDigits) {
        nextErrors.mobile = 'Primary mobile number is required.';
        firstScrollKey = firstScrollKey || 'cardSection';
      } else if (!/^\d{10}$/.test(mobDigits)) {
        nextErrors.mobile = 'Mobile number must be 10 digits.';
        firstScrollKey = firstScrollKey || 'cardSection';
      } else if (mobDigits !== String(profile?.mobile || profile?.phone || '').replace(/\D/g, '')) {
        requestedChanges.mobile = mobDigits;
      }
      const altRaw = String(formData.alternate_phone_number || '').trim();
      const altDigits = altRaw.replace(/\D/g, '');
      if (altRaw && altRaw.toUpperCase() !== 'NULL' && !/^\d{10}$/.test(altDigits)) {
        nextErrors.altPhone = 'Alternate phone number must be 10 digits.';
        firstScrollKey = firstScrollKey || 'cardSection';
      } else if (altDigits !== String(profile?.alternate_phone_number || '').replace(/\D/g, '')) {
        requestedChanges.alternate_phone_number = altDigits;
      }
    } else if (cardId === 'card_3') {
      const emName = String(formData.emergency_contact_name || '').trim();
      const emRel = String(formData.emergency_contact_relation || '').trim();
      const emPhone = String(formData.emergency_contact_phone || '').replace(/\D/g, '');
      if (!emName) {
        nextErrors.emName = 'Emergency contact name is required.';
        firstScrollKey = firstScrollKey || 'cardSection';
      }
      if (!emRel) {
        nextErrors.emRelation = 'Relationship is required.';
        firstScrollKey = firstScrollKey || 'cardSection';
      }
      if (!emPhone) {
        nextErrors.emPhone = 'Emergency contact phone is required.';
        firstScrollKey = firstScrollKey || 'cardSection';
      } else if (!/^\d{10}$/.test(emPhone)) {
        nextErrors.emPhone = 'Emergency contact phone must be 10 digits.';
        firstScrollKey = firstScrollKey || 'cardSection';
      }
      if (emName && emName !== (profile?.emergency_contact_name || ''))
        requestedChanges.emergency_contact_name = emName;
      if (emRel && emRel !== (profile?.emergency_contact_relation || ''))
        requestedChanges.emergency_contact_relation = emRel;
      if (!nextErrors.emPhone && emPhone !== String(profile?.emergency_contact_phone || '').replace(/\D/g, ''))
        requestedChanges.emergency_contact_phone = emPhone;
    } else if (cardId === 'card_4') {
      const currentFormatted = formatAddressString(currentAddr);
      const permFormatted = sameAsCurrentAddress ? currentFormatted : formatAddressString(permAddr);
      if (!String(currentAddr.building_number || currentAddr.street_name || '').trim() || !String(currentAddr.place_name || '').trim() || !String(currentAddr.state_name || '').trim()) {
        nextErrors.address = 'Please enter Building/Street, City / Place, and State for your current address.';
        firstScrollKey = firstScrollKey || 'cardSection';
      } else if (!/^\d{6}$/.test(String(currentAddr.pin_code || '').trim())) {
        nextErrors.address = 'Current PIN code must be 6 digits.';
        firstScrollKey = firstScrollKey || 'cardSection';
      } else if (!sameAsCurrentAddress && (!String(permAddr.building_number || permAddr.street_name || '').trim() || !String(permAddr.place_name || '').trim() || !String(permAddr.state_name || '').trim())) {
        nextErrors.address = 'Please enter Building/Street, City / Place, and State for your permanent address.';
        firstScrollKey = firstScrollKey || 'cardSection';
      } else if (!sameAsCurrentAddress && !/^\d{6}$/.test(String(permAddr.pin_code || '').trim())) {
        nextErrors.address = 'Permanent PIN code must be 6 digits.';
        firstScrollKey = firstScrollKey || 'cardSection';
      } else if (!currentFormatted) {
        nextErrors.address = 'Please enter the current residential address details.';
        firstScrollKey = firstScrollKey || 'cardSection';
      } else {
        requestedChanges.current_address = currentFormatted;
        requestedChanges.permanent_address = permFormatted;
      }
    } else if (cardId === 'card_5') {
      if (formData.job_role !== (profile?.job_role || profile?.designation || ''))
        requestedChanges.job_role = formData.job_role;
    } else if (cardId === 'card_6') {
      const qualVal = String(formData.qualification || '').trim();
      const expVal = String(formData.experience_years ?? '').trim();
      if (!qualVal) {
        nextErrors.qualification = 'Highest qualification is required (e.g., B.Sc Computer Science, MCA).';
        firstScrollKey = firstScrollKey || 'cardSection';
      } else if (qualVal !== (profile?.qualification || '')) {
        requestedChanges.qualification = qualVal;
      }
      if (!expVal) {
        nextErrors.experienceYears = 'Years of experience is required (enter 0 if fresher).';
        firstScrollKey = firstScrollKey || 'cardSection';
      } else if (Number.isNaN(Number(expVal)) || Number(expVal) < 0) {
        nextErrors.experienceYears = 'Please enter valid numeric years of experience (e.g., 0 or 2.5).';
        firstScrollKey = firstScrollKey || 'cardSection';
      } else if (expVal !== String(profile?.experience_years ?? '')) {
        requestedChanges.experience_years = expVal;
      }
      const prevCompVal = String(formData.previous_company || '').trim() || 'NULL';
      if (prevCompVal !== (profile?.previous_company || ''))
        requestedChanges.previous_company = prevCompVal;
    } else if (cardId === 'card_7') {
      const panVal = String(formData.pan_card_number || '').trim().toUpperCase();
      if (!panVal) {
        nextErrors.pan = 'PAN Card number is required.';
        firstScrollKey = firstScrollKey || ['pan', 'cardSection'];
      } else if (panVal.length !== 10 || !/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/.test(panVal)) {
        nextErrors.pan = 'PAN must be 10 characters (e.g. ABCDE1234F).';
        firstScrollKey = firstScrollKey || ['pan', 'cardSection'];
      } else if (panVal !== String(profile?.pan_card_number || '').toUpperCase()) {
        requestedChanges.pan_card_number = panVal;
      }
      const aadharVal = String(formData.aadhar_card_number || '').replace(/\s/g, '');
      if (!aadharVal) {
        nextErrors.aadhaar = 'Aadhaar Card number is required.';
        firstScrollKey = firstScrollKey || ['aadhaar', 'cardSection'];
      } else if (!/^\d{12}$/.test(aadharVal)) {
        nextErrors.aadhaar = 'Aadhaar number must be exactly 12 digits.';
        firstScrollKey = firstScrollKey || ['aadhaar', 'cardSection'];
      } else if (aadharVal !== String(profile?.aadhar_card_number || '').replace(/\s/g, '')) {
        requestedChanges.aadhar_card_number = aadharVal;
      }
      if (!panFile && !draftData.pan_proof_base64 && !profile?.pan_card_url) {
        nextErrors.panDoc = 'Please attach PAN Card proof (PDF or Image).';
        firstScrollKey = firstScrollKey || 'proof';
      }
      if (aadharMode === 'pdf' && !aadharPdfFile && !draftData.aadhar_proof_base64 && !profile?.aadhar_card_url) {
        nextErrors.aadharDoc = 'Please attach Aadhaar Card PDF.';
        firstScrollKey = firstScrollKey || 'proof';
      }
      if (
        aadharMode === 'image' &&
        (!aadharFrontFile && !draftData.aadhar_front_base64 && !profile?.aadhar_front_url ||
         !aadharBackFile && !draftData.aadhar_back_base64 && !profile?.aadhar_back_url)
      ) {
        nextErrors.aadharDoc = 'Please attach BOTH Front and Back images of your Aadhaar Card.';
        firstScrollKey = firstScrollKey || 'proof';
      }
    } else if (cardId === 'card_8') {
      const bankNameVal = String(formData.bank_name || '').trim();
      const holderVal = String(formData.account_holder_name || '').trim();
      const acctVal = String(formData.account_number || '').trim();
      const confirmAcctVal = String(formData.confirm_account_number || '').trim();
      const ifscVal = String(formData.ifsc_code || '').trim().toUpperCase();
      const upiVal = String(formData.upi_id || '').trim();
      const formattedBranch = formatBankBranchString(bankBranch);

      if (!bankNameVal) {
        nextErrors.bankName = 'Bank name is required.';
        firstScrollKey = firstScrollKey || 'cardSection';
      }
      if (!holderVal) {
        nextErrors.accountHolder = 'Account holder name is required.';
        firstScrollKey = firstScrollKey || 'cardSection';
      }
      if (!acctVal) {
        nextErrors.accountNumber = 'Account number is required.';
        firstScrollKey = firstScrollKey || 'cardSection';
      } else if (!/^\d{6,20}$/.test(acctVal)) {
        nextErrors.accountNumber = 'Account number must be 6 to 20 digits.';
        firstScrollKey = firstScrollKey || 'cardSection';
      }
      if (!confirmAcctVal) {
        nextErrors.confirmAccount = 'Please re-enter account number to confirm.';
        firstScrollKey = firstScrollKey || ['confirmAccount', 'cardSection'];
      } else if (acctVal !== confirmAcctVal) {
        nextErrors.confirmAccount = 'Bank account numbers do not match.';
        firstScrollKey = firstScrollKey || ['confirmAccount', 'cardSection'];
      }
      if (!ifscVal) {
        nextErrors.ifsc = 'IFSC Code is required.';
        firstScrollKey = firstScrollKey || 'cardSection';
      } else if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifscVal)) {
        nextErrors.ifsc = 'IFSC Code must be 11 characters (e.g., SBIN0001234).';
        firstScrollKey = firstScrollKey || 'cardSection';
      }
      if (!upiVal) {
        nextErrors.upi = 'UPI ID is required (e.g., name@okaxis).';
        firstScrollKey = firstScrollKey || 'cardSection';
      } else if (!/^[^\s@]+@[^\s@]+$/.test(upiVal)) {
        nextErrors.upi = 'Please enter a valid UPI ID (e.g., name@okaxis).';
        firstScrollKey = firstScrollKey || 'cardSection';
      }
      if (!String(bankBranch.building_number || bankBranch.street_name || '').trim() || !String(bankBranch.place_name || '').trim() || !String(bankBranch.state_name || '').trim() || !formattedBranch) {
        nextErrors.bankAddress = 'Bank branch address (Building/Street, City / Place, State & PIN) is required.';
        firstScrollKey = firstScrollKey || 'cardSection';
      } else if (!/^\d{6}$/.test(String(bankBranch.pin_code || '').trim())) {
        nextErrors.bankAddress = 'Bank branch PIN code must be 6 digits.';
        firstScrollKey = firstScrollKey || 'cardSection';
      }
      if (!proofFile && !draftData.bank_proof_base64 && !profile?.bank_passbook_url) {
        nextErrors.proof = 'Please attach a Bank Passbook or Cancelled Cheque (PDF or Image).';
        firstScrollKey = firstScrollKey || 'proof';
      }

      if (
        !nextErrors.bankName && !nextErrors.accountHolder && !nextErrors.accountNumber &&
        !nextErrors.confirmAccount && !nextErrors.ifsc && !nextErrors.upi && !nextErrors.bankAddress
      ) {
        if (bankNameVal !== (profile?.bank_name || '')) requestedChanges.bank_name = bankNameVal;
        if (holderVal !== (profile?.account_holder_name || '')) requestedChanges.account_holder_name = holderVal;
        if (acctVal !== (profile?.account_number || '')) requestedChanges.account_number = acctVal;
        if (ifscVal !== String(profile?.ifsc_code || '').toUpperCase()) requestedChanges.ifsc_code = ifscVal;
        if (upiVal !== (profile?.upi_id || '')) requestedChanges.upi_id = upiVal;
        if (formattedBranch) requestedChanges.bank_address = formattedBranch;
      }
    } else if (cardId === 'card_9') {
      const hasExistingPhoto = Boolean(profile?.photo_url || profile?.profile_photo);
      if (!proofFile && (hasUsedManualEdit || !hasExistingPhoto)) {
        nextErrors.general = 'Please select a new profile photo before submitting.';
        firstScrollKey = firstScrollKey || 'cardSection';
      } else if (proofFile) {
        requestedChanges.photo_update = true;
      }
    }

    return { nextErrors, requestedChanges, firstScrollKey };
  };

  const resetSingleFieldRequestState = () => {
    setSelectedFieldKey('');
    setShowFieldDropdown(false);
    setReasonOption('');
    setShowReasonDropdown(false);
    setCustomReason('');
    setFieldNewValue('');
    setFieldConfirmValue('');
    setFieldAddr({ ...EMPTY_ADDR });
    setFieldBank({
      bank_name: profile?.bank_name || '',
      account_holder_name: profile?.account_holder_name || '',
      account_number: '',
      confirm_account_number: '',
      ifsc_code: profile?.ifsc_code || '',
      upi_id: profile?.upi_id || '',
      bankBranch: parseAddressString(profile?.bank_address, true),
    });
    setProofFile(null);
    setPanFile(null);
    setAadharPdfFile(null);
    setAadharFrontFile(null);
    setAadharBackFile(null);
    setUpdateErrors({});
  };

  const getFieldCurrentDisplay = (fieldKey) => {
    if (!fieldKey) return '—';
    if (fieldKey === 'bank_full_details') {
      const parts = [profile?.bank_name, profile?.account_number ? `A/C ****${String(profile.account_number).slice(-4)}` : null, profile?.ifsc_code].filter(Boolean);
      return parts.length > 0 ? parts.join(' • ') : 'Not set';
    }
    if (['photo_url', 'pan_card_url', 'aadhar_card_url', 'bank_passbook_url'].includes(fieldKey)) {
      if (fieldKey === 'aadhar_card_url') {
        return profile?.aadhar_card_url || (profile?.aadhar_front_url ? 'Uploaded (Front/Back)' : 'Not uploaded');
      }
      return profile?.[fieldKey] ? 'Uploaded' : 'Not uploaded';
    }
    if (fieldKey === 'date_of_birth') {
      return profile?.date_of_birth ? String(profile.date_of_birth).split('T')[0] : 'Not set';
    }
    const val = profile?.[fieldKey];
    return val !== undefined && val !== null && String(val).trim() !== '' ? String(val) : 'Not set';
  };

  const handleSelectFieldFromDropdown = (fieldDef) => {
    setSelectedFieldKey(fieldDef.key);
    setShowFieldDropdown(false);
    setFieldNewValue('');
    setFieldConfirmValue('');
    setProofFile(null);
    setPanFile(null);
    setAadharPdfFile(null);
    setAadharFrontFile(null);
    setAadharBackFile(null);
    if (fieldDef.type === 'address') {
      setFieldAddr({ ...EMPTY_ADDR });
    } else if (fieldDef.type === 'bank_address') {
      setFieldAddr({ ...EMPTY_BANK_BRANCH });
    } else if (fieldDef.type === 'bank_full') {
      setFieldBank({
        bank_name: profile?.bank_name || '',
        account_holder_name: profile?.account_holder_name || '',
        account_number: '',
        confirm_account_number: '',
        ifsc_code: profile?.ifsc_code || '',
        upi_id: profile?.upi_id || '',
        bankBranch: parseAddressString(profile?.bank_address, true),
      });
    }
    setUpdateErrors((e) => ({ ...e, field: '', newValue: '', proof: '', panDoc: '', aadharDoc: '', general: '' }));
  };

  const handleSelectCategoryPill = (targetCardId) => {
    if (hasUsedManualEdit) {
      setSelectedCard(targetCardId);
      resetSingleFieldRequestState();
      return;
    }
    const curIdx = CARD_OPTIONS.findIndex((c) => c.id === selectedCard);
    const targetIdx = CARD_OPTIONS.findIndex((c) => c.id === targetCardId);
    if (targetIdx === curIdx || targetIdx < 0) return;

    // Always allow going back to any previous category
    if (targetIdx < curIdx) {
      setSelectedCard(targetCardId);
      setUpdateErrors({});
      scrollToUpdateField('category');
      return;
    }

    // Block moving forward unless current category is completely filled & valid
    const { nextErrors, firstScrollKey } = validateCardFields(selectedCard);
    const curLabel = CARD_OPTIONS[curIdx]?.category || 'the current category';
    if (Object.keys(nextErrors).length > 0) {
      setUpdateErrors({
        ...nextErrors,
        category: `Please complete all required details in ${curLabel} before moving to the next category.`,
      });
      showAlert({
        type: 'warning',
        title: 'Complete Current Category',
        message: `Please complete all required details in ${curLabel} before moving to the next category.`,
      });
      if (Array.isArray(firstScrollKey)) {
        scrollToUpdateField(firstScrollKey[0], firstScrollKey[1]);
      } else {
        scrollToUpdateField(firstScrollKey || 'cardSection');
      }
      return;
    }

    if (targetIdx > curIdx + 1) {
      const uncompletedAhead = CARD_OPTIONS.slice(curIdx + 1, targetIdx).find(
        (c) => !completedDraftCards.includes(c.id)
      );
      if (uncompletedAhead) {
        setUpdateErrors({
          category: `Please complete ${uncompletedAhead.label} first before jumping ahead.`,
        });
        showAlert({
          type: 'warning',
          title: 'Complete Steps in Order',
          message: `Please complete ${uncompletedAhead.label} before moving to ${CARD_OPTIONS[targetIdx].label}.`,
        });
        return;
      }
    }

    // Moving to the immediate next category (targetIdx === curIdx + 1) -> save draft & advance
    handleSubmitUpdateRequest();
  };

  const handleSubmitUpdateRequest = async () => {
    if (!selectedCard) {
      setUpdateErrors({ category: 'Please choose a detail category first.' });
      scrollToUpdateField('category');
      return;
    }

    // 2nd+ time: Guided Category -> Field Dropdown -> Reason Dropdown -> Correct Data + Required Proof
    if (hasUsedManualEdit) {
      const categoryFields = CATEGORY_FIELDS[selectedCard] || [];
      const fieldDef = categoryFields.find((f) => f.key === selectedFieldKey);
      if (!fieldDef) {
        setUpdateErrors({ field: 'Please select which data field you want to update.' });
        scrollToUpdateField('cardSection');
        return;
      }

      if (!reasonOption) {
        setUpdateErrors({ reason: 'Please select a reason for this update.' });
        scrollToUpdateField('reason');
        return;
      }
      const finalReason = reasonOption === 'Other' ? customReason.trim() : reasonOption;
      if (reasonOption === 'Other' && !finalReason) {
        setUpdateErrors({ customReason: 'Please specify your reason.' });
        scrollToUpdateField('reason');
        return;
      }

      const nextErrs = {};
      const singleChanges = {};

      if (fieldDef.type === 'address' || fieldDef.type === 'bank_address') {
        const isBankBr = fieldDef.type === 'bank_address';
        if (!String(fieldAddr.building_number || fieldAddr.street_name || '').trim() || !String(fieldAddr.place_name || '').trim() || !String(fieldAddr.state_name || '').trim()) {
          nextErrs.newValue = 'Please enter Building/Street, City / Place, and State.';
        } else if (!/^\d{6}$/.test(String(fieldAddr.pin_code || '').trim())) {
          nextErrs.newValue = 'PIN code must be 6 digits.';
        } else {
          singleChanges[fieldDef.key] = isBankBr ? formatBankBranchString(fieldAddr) : formatAddressString(fieldAddr);
        }
      } else if (fieldDef.type === 'bank_full') {
        const bn = String(fieldBank.bank_name || '').trim();
        const ah = String(fieldBank.account_holder_name || '').trim();
        const ac = String(fieldBank.account_number || '').trim();
        const cac = String(fieldBank.confirm_account_number || '').trim();
        const ifsc = String(fieldBank.ifsc_code || '').trim().toUpperCase();
        const upi = String(fieldBank.upi_id || '').trim();
        const br = fieldBank.bankBranch || {};
        if (!bn || !ah) {
          nextErrs.newValue = 'Bank name and account holder name are required.';
        } else if (!/^\d{6,20}$/.test(ac)) {
          nextErrs.newValue = 'Account number must be 6 to 20 digits.';
        } else if (ac !== cac) {
          nextErrs.newValue = 'Account numbers do not match.';
        } else if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc)) {
          nextErrs.newValue = 'IFSC Code must be 11 characters (e.g., SBIN0001234).';
        } else if (upi && !/^[^\s@]+@[^\s@]+$/.test(upi)) {
          nextErrs.newValue = 'Please enter a valid UPI ID (e.g., name@okaxis).';
        } else if (!String(br.building_number || br.street_name || '').trim() || !String(br.place_name || '').trim() || !String(br.state_name || '').trim() || !/^\d{6}$/.test(String(br.pin_code || '').trim())) {
          nextErrs.newValue = 'Valid bank branch address (Building/Street, City/Place, State & 6-digit PIN) is required.';
        } else {
          singleChanges.bank_name = bn;
          singleChanges.account_holder_name = ah;
          singleChanges.account_number = ac;
          singleChanges.ifsc_code = ifsc;
          if (upi) singleChanges.upi_id = upi;
          singleChanges.bank_address = formatBankBranchString(br);
        }
      } else if (fieldDef.type === 'bank_acct') {
        const ac = String(fieldNewValue || '').trim();
        const cac = String(fieldConfirmValue || '').trim();
        if (!/^\d{6,20}$/.test(ac)) {
          nextErrs.newValue = 'Account number must be 6 to 20 digits.';
        } else if (ac !== cac) {
          nextErrs.newValue = 'Account numbers do not match.';
        } else {
          singleChanges.account_number = ac;
        }
      } else if (fieldDef.type === 'pan') {
        const pan = String(fieldNewValue || '').trim().toUpperCase();
        if (!/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/.test(pan)) {
          nextErrs.newValue = 'PAN must be 10 characters (e.g., ABCDE1234F).';
        } else {
          singleChanges.pan_card_number = pan;
        }
      } else if (fieldDef.type === 'aadhaar') {
        const aadh = String(fieldNewValue || '').replace(/\s/g, '');
        if (!/^\d{12}$/.test(aadh)) {
          nextErrs.newValue = 'Aadhaar number must be exactly 12 digits.';
        } else {
          singleChanges.aadhar_card_number = aadh;
        }
      } else if (fieldDef.type === 'email') {
        const em = String(fieldNewValue || '').trim();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) {
          nextErrs.newValue = 'Please enter a valid email address.';
        } else {
          singleChanges[fieldDef.key] = em;
        }
      } else if (fieldDef.type === 'phone') {
        const dig = String(fieldNewValue || '').replace(/\D/g, '');
        if (!/^\d{10}$/.test(dig)) {
          nextErrs.newValue = 'Phone number must be 10 digits.';
        } else {
          singleChanges[fieldDef.key] = dig;
        }
      } else if (fieldDef.type === 'date') {
        const dt = String(fieldNewValue || '').trim();
        if (!/^\d{4}-\d{2}-\d{2}$/.test(dt)) {
          nextErrs.newValue = 'Please select a valid date (YYYY-MM-DD).';
        } else {
          singleChanges[fieldDef.key] = dt;
        }
      } else if (fieldDef.type === 'decimal') {
        const numStr = String(fieldNewValue || '').trim();
        if (!numStr || Number.isNaN(Number(numStr)) || Number(numStr) < 0) {
          nextErrs.newValue = 'Please enter valid numeric years (e.g., 0 or 2.5).';
        } else {
          singleChanges[fieldDef.key] = numStr;
        }
      } else if (fieldDef.type !== 'doc' && fieldDef.type !== 'photo') {
        const txt = String(fieldNewValue || '').trim();
        if (!txt) {
          nextErrs.newValue = `Please enter the new ${fieldDef.label}.`;
        } else {
          singleChanges[fieldDef.key] = fieldDef.type === 'ifsc' ? txt.toUpperCase() : txt;
        }
      }

      // Required document / photo checks
      if (fieldDef.requiresDoc === 'pan' && !panFile) {
        nextErrs.panDoc = 'Please attach your PAN Card proof (PDF or Image).';
      }
      if (fieldDef.requiresDoc === 'aadhaar') {
        if (aadharMode === 'pdf' && !aadharPdfFile) {
          nextErrs.aadharDoc = 'Please attach your Aadhaar Card PDF.';
        } else if (aadharMode === 'image' && (!aadharFrontFile || !aadharBackFile)) {
          nextErrs.aadharDoc = 'Please attach BOTH Front and Back images of your Aadhaar Card.';
        }
      }
      if (fieldDef.requiresDoc === 'bank' && !proofFile) {
        nextErrs.proof = 'Please attach your Bank Passbook or Cancelled Cheque (PDF or Image).';
      }
      if (fieldDef.requiresDoc === 'photo' && !proofFile) {
        nextErrs.proof = 'Please attach your new Profile Photo.';
      }

      // Prevent submitting the exact same value already saved in the employee table
      if (Object.keys(nextErrs).length === 0 && fieldDef.type !== 'doc' && fieldDef.type !== 'photo') {
        const changedKeys = Object.keys(singleChanges);
        const hasDocAttach = Boolean(panFile || aadharPdfFile || aadharFrontFile || aadharBackFile || proofFile);
        if (changedKeys.length > 0 && !hasDocAttach) {
          const isUnchanged = changedKeys.every((k) => {
            const curRaw = profile?.[k] === null || profile?.[k] === undefined ? '' : String(profile[k]).trim();
            const newRaw = singleChanges[k] === null || singleChanges[k] === undefined ? '' : String(singleChanges[k]).trim();
            if (k === 'date_of_birth') return curRaw.slice(0, 10) === newRaw.slice(0, 10);
            return curRaw.toLowerCase() === newRaw.toLowerCase();
          });
          if (isUnchanged) {
            nextErrs.newValue = 'This value is already saved in your profile. Please enter a different value.';
          }
        }
      }

      if (Object.keys(nextErrs).length > 0) {
        setUpdateErrors(nextErrs);
        scrollToUpdateField(nextErrs.newValue ? 'cardSection' : 'proof');
        return;
      }

      setUpdateErrors({});
      try {
        setSubmittingUpdate(true);
        const categoryObj = CARD_OPTIONS.find((c) => c.id === selectedCard);
        const categoryLabel = categoryObj ? categoryObj.category : 'Profile Information Update';
        const payload = {
          card_type: selectedCard,
          card_label: `${categoryLabel} — ${fieldDef.label}`,
          category: categoryLabel,
          changeCategory: categoryLabel,
          reason: finalReason,
          requested_changes: singleChanges,
        };

        if (fieldDef.requiresDoc === 'pan' && panFile) {
          payload.pan_proof_base64 = await fileToBase64DataUrl(panFile);
          payload.pan_proof_name = panFile.name;
          payload.pan_proof_mime = panFile.mimeType || 'image/jpeg';
        } else if (fieldDef.requiresDoc === 'aadhaar') {
          if (aadharMode === 'pdf' && aadharPdfFile) {
            payload.aadhar_proof_base64 = await fileToBase64DataUrl(aadharPdfFile);
            payload.aadhar_proof_name = aadharPdfFile.name;
            payload.aadhar_proof_mime = aadharPdfFile.mimeType || 'application/pdf';
          } else if (aadharMode === 'image') {
            if (aadharFrontFile) {
              payload.aadhar_front_base64 = await fileToBase64DataUrl(aadharFrontFile);
              payload.aadhar_front_name = aadharFrontFile.name;
              payload.aadhar_front_mime = aadharFrontFile.mimeType || 'image/jpeg';
            }
            if (aadharBackFile) {
              payload.aadhar_back_base64 = await fileToBase64DataUrl(aadharBackFile);
              payload.aadhar_back_name = aadharBackFile.name;
              payload.aadhar_back_mime = aadharBackFile.mimeType || 'image/jpeg';
            }
          }
        } else if (fieldDef.requiresDoc === 'bank' && proofFile) {
          payload.bank_proof_base64 = await fileToBase64DataUrl(proofFile);
          payload.bank_proof_name = proofFile.name;
          payload.bank_proof_mime = proofFile.mimeType || 'application/pdf';
        } else if (proofFile) {
          payload.document_proof_base64 = await fileToBase64DataUrl(proofFile);
          payload.document_proof_name = proofFile.name;
          payload.document_proof_mime = proofFile.mimeType || 'image/jpeg';
        }

        if (fieldDef.key === 'photo_url') {
          payload.requested_changes = { photo_update: true };
        }

        const res = await createProfileUpdateRequest(payload);
        if (res.data?.success) {
          setShowUpdateModal(false);
          resetSingleFieldRequestState();
          fetchProfileData({ silent: true, force: true });
          showAlert({
            type: 'success',
            title: 'Request Sent to HR',
            message: 'Your profile update request has been submitted to HR for verification.',
          });
        } else {
          showAlert({ type: 'error', title: 'Submission Failed', message: res.data?.message || 'Could not submit request.' });
        }
      } catch (err) {
        showAlert({ type: 'error', title: 'Request Error', message: err.response?.data?.message || err.message || 'Server error.' });
      } finally {
        setSubmittingUpdate(false);
      }
      return;
    }

    const { nextErrors, requestedChanges, firstScrollKey: validatedScrollKey } = validateCardFields(selectedCard);
    let firstScrollKey = validatedScrollKey;

    const curIdxCheck = CARD_OPTIONS.findIndex((c) => c.id === selectedCard);
    const hasNoPendingPayload =
      Object.keys(requestedChanges).length === 0 &&
      !proofFile &&
      !panFile &&
      !aadharPdfFile &&
      !aadharFrontFile &&
      !aadharBackFile;

    // In first-time pending profile wizard, if this category already has saved values and user didn't modify it, allow Next ->
    if (
      !hasUsedManualEdit &&
      hasNoPendingPayload &&
      Object.keys(nextErrors).length === 0 &&
      curIdxCheck >= 0 &&
      curIdxCheck < CARD_OPTIONS.length - 1
    ) {
      setSelectedCard(CARD_OPTIONS[curIdxCheck + 1].id);
      setUpdateErrors({});
      scrollToUpdateField('category');
      return;
    }

    if (
      selectedCard !== 'card_7' &&
      selectedCard !== 'card_9' &&
      !nextErrors.address &&
      !nextErrors.pan &&
      !nextErrors.aadhaar &&
      !nextErrors.confirmAccount &&
      !nextErrors.general &&
      Object.keys(requestedChanges).length === 0
    ) {
      nextErrors.general = 'Please modify at least one field in the selected detail category before submitting.';
      firstScrollKey = firstScrollKey || 'cardSection';
    }

    if (selectedCard === 'card_8' && !proofFile && !draftData.bank_proof_base64 && !profile?.bank_passbook_url) {
      nextErrors.proof = 'Please attach a Bank Passbook or Cancelled Cheque (PDF or Image).';
      firstScrollKey = firstScrollKey || 'proof';
    }

    if (Object.keys(nextErrors).length > 0) {
      setUpdateErrors(nextErrors);
      if (Array.isArray(firstScrollKey)) {
        scrollToUpdateField(firstScrollKey[0], firstScrollKey[1]);
      } else {
        scrollToUpdateField(firstScrollKey || 'category');
      }
      return;
    }
    setUpdateErrors({});

    // In first-time pending profile wizard, Next button (categories 1..7) saves to draft non-blocking and advances immediately
    const curIdxWizard = CARD_OPTIONS.findIndex((c) => c.id === selectedCard);
    const isWizardNext = !hasUsedManualEdit && curIdxWizard >= 0 && curIdxWizard < CARD_OPTIONS.length - 1;
    if (isWizardNext) {
      const nextCard = CARD_OPTIONS[curIdxWizard + 1].id;
      const nextCompleted = Array.from(new Set([...completedDraftCards, selectedCard]));
      const stepData = { ...draftData, ...requestedChanges };

      // Capture file selections before resetting state for the next category
      const curProof = proofFile;
      const curPan = panFile;
      const curAadharPdf = aadharPdfFile;
      const curAadharFront = aadharFrontFile;
      const curAadharBack = aadharBackFile;
      const curCard = selectedCard;
      const curAadharMode = aadharMode;

      // Advance UI immediately (0ms wait)
      setCompletedDraftCards(nextCompleted);
      setDraftData(stepData);
      setProofFile(null);
      setPanFile(null);
      setAadharPdfFile(null);
      setAadharFrontFile(null);
      setAadharBackFile(null);
      setSelectedCard(nextCard);
      scrollToUpdateField('category');

      // Persist to AsyncStorage + server draft table asynchronously
      (async () => {
        try {
          if (curCard === 'card_8' && curProof) {
            stepData.bank_proof_base64 = await fileToBase64DataUrl(curProof);
            stepData.bank_proof_name = curProof.name;
            stepData.bank_proof_mime = curProof.mimeType || 'application/pdf';
          }
          if (curCard === 'card_7') {
            if (curPan) {
              stepData.pan_proof_base64 = await fileToBase64DataUrl(curPan);
              stepData.pan_proof_name = curPan.name;
              stepData.pan_proof_mime = curPan.mimeType || 'image/jpeg';
            }
            if (curAadharMode === 'pdf' && curAadharPdf) {
              stepData.aadhar_proof_base64 = await fileToBase64DataUrl(curAadharPdf);
              stepData.aadhar_proof_name = curAadharPdf.name;
              stepData.aadhar_proof_mime = curAadharPdf.mimeType || 'application/pdf';
            } else if (curAadharMode === 'image') {
              if (curAadharFront) {
                stepData.aadhar_front_base64 = await fileToBase64DataUrl(curAadharFront);
                stepData.aadhar_front_name = curAadharFront.name;
                stepData.aadhar_front_mime = curAadharFront.mimeType || 'image/jpeg';
              }
              if (curAadharBack) {
                stepData.aadhar_back_base64 = await fileToBase64DataUrl(curAadharBack);
                stepData.aadhar_back_name = curAadharBack.name;
                stepData.aadhar_back_mime = curAadharBack.mimeType || 'image/jpeg';
              }
            }
          }
          setDraftData({ ...stepData });
          await AsyncStorage.setItem(
            getDraftStorageKey(),
            JSON.stringify({
              applicationNumber: draftAppNumber,
              draftData: stepData,
              completedCategories: nextCompleted,
            })
          );
          const draftRes = await saveMyProfileDraft({
            application_number: draftAppNumber,
            draft_data: stepData,
            completed_categories: nextCompleted,
          });
          if (draftRes.data?.draft?.application_number) {
            const appNo = draftRes.data.draft.application_number;
            setDraftAppNumber(appNo);
            await AsyncStorage.setItem(
              getDraftStorageKey(),
              JSON.stringify({
                applicationNumber: appNo,
                draftData: stepData,
                completedCategories: nextCompleted,
              })
            );
          }
        } catch (_err) {
          // Local AsyncStorage already holds draft fallback
        }
      })();
      return;
    }

    try {
      setSubmittingUpdate(true);
      const categoryObj = CARD_OPTIONS.find((c) => c.id === selectedCard);
      const categoryLabel = categoryObj ? categoryObj.category : 'Profile Information Update';
      const mergedChanges = !hasUsedManualEdit ? { ...draftData, ...requestedChanges } : requestedChanges;
      const cleanRequestedChanges = { ...mergedChanges };
      [
        'pan_proof_base64', 'pan_proof_name', 'pan_proof_mime',
        'aadhar_proof_base64', 'aadhar_proof_name', 'aadhar_proof_mime',
        'aadhar_front_base64', 'aadhar_front_name', 'aadhar_front_mime',
        'aadhar_back_base64', 'aadhar_back_name', 'aadhar_back_mime',
        'bank_proof_base64', 'bank_proof_name', 'bank_proof_mime',
      ].forEach((k) => delete cleanRequestedChanges[k]);

      const payload = {
        card_type: selectedCard,
        card_label: categoryLabel,
        category: categoryLabel,
        changeCategory: categoryLabel,
        requested_changes: cleanRequestedChanges,
      };
      if (!hasUsedManualEdit) {
        if (mergedChanges.pan_proof_base64) {
          payload.pan_proof_base64 = mergedChanges.pan_proof_base64;
          payload.pan_proof_name = mergedChanges.pan_proof_name;
          payload.pan_proof_mime = mergedChanges.pan_proof_mime;
        }
        if (mergedChanges.aadhar_proof_base64) {
          payload.aadhar_proof_base64 = mergedChanges.aadhar_proof_base64;
          payload.aadhar_proof_name = mergedChanges.aadhar_proof_name;
          payload.aadhar_proof_mime = mergedChanges.aadhar_proof_mime;
        }
        if (mergedChanges.aadhar_front_base64) {
          payload.aadhar_front_base64 = mergedChanges.aadhar_front_base64;
          payload.aadhar_front_name = mergedChanges.aadhar_front_name;
          payload.aadhar_front_mime = mergedChanges.aadhar_front_mime;
        }
        if (mergedChanges.aadhar_back_base64) {
          payload.aadhar_back_base64 = mergedChanges.aadhar_back_base64;
          payload.aadhar_back_name = mergedChanges.aadhar_back_name;
          payload.aadhar_back_mime = mergedChanges.aadhar_back_mime;
        }
        if (mergedChanges.bank_proof_base64) {
          payload.bank_proof_base64 = mergedChanges.bank_proof_base64;
          payload.bank_proof_name = mergedChanges.bank_proof_name;
          payload.bank_proof_mime = mergedChanges.bank_proof_mime;
        }
      }
      if (proofFile) {
        payload.document_proof_base64 = await fileToBase64DataUrl(proofFile);
        payload.document_proof_name = proofFile.name;
        payload.document_proof_mime = proofFile.mimeType || 'application/pdf';
      }
      if (selectedCard === 'card_7') {
        if (panFile) {
          payload.pan_proof_base64 = await fileToBase64DataUrl(panFile);
          payload.pan_proof_name = panFile.name;
          payload.pan_proof_mime = panFile.mimeType || 'image/jpeg';
        }
        if (aadharMode === 'pdf' && aadharPdfFile) {
          payload.aadhar_proof_base64 = await fileToBase64DataUrl(aadharPdfFile);
          payload.aadhar_proof_name = aadharPdfFile.name;
          payload.aadhar_proof_mime = aadharPdfFile.mimeType || 'application/pdf';
        } else if (aadharMode === 'image') {
          if (aadharFrontFile) {
            payload.aadhar_front_base64 = await fileToBase64DataUrl(aadharFrontFile);
            payload.aadhar_front_name = aadharFrontFile.name;
            payload.aadhar_front_mime = aadharFrontFile.mimeType || 'image/jpeg';
          }
          if (aadharBackFile) {
            payload.aadhar_back_base64 = await fileToBase64DataUrl(aadharBackFile);
            payload.aadhar_back_name = aadharBackFile.name;
            payload.aadhar_back_mime = aadharBackFile.mimeType || 'image/jpeg';
          }
        }
      }

      const res = await createProfileUpdateRequest(payload);
      if (res.data?.success) {
        if (res.data?.directApplied || !hasUsedManualEdit) {
          setProfile((prev) => ({ ...prev, ...cleanRequestedChanges }));
          setDraftAppNumber(null);
          setCompletedDraftCards([]);
          setDraftData({});
          AsyncStorage.removeItem(getDraftStorageKey()).catch(() => {});
        }
        fetchProfileData({ silent: true, force: true });
        if (res.data?.directApplied || !hasUsedManualEdit) {
          setShowUpdateModal(false);
          showConfirm({
            type: 'success',
            title: 'Profile Submitted',
            message: 'Your employee profile has been submitted and ID card has been Generated',
            cancelText: 'Cancel',
            confirmText: 'Open ID',
            onConfirm: () => router.push('/id-card?side=front'),
          });
        } else {
          setShowUpdateModal(false);
          showAlert({
            type: 'success',
            title: 'Request Submitted',
            message: 'Profile update request submitted successfully for administrative review!',
          });
        }
      } else {
        showAlert({
          type: 'error',
          title: 'Submission Failed',
          message: res.data?.message || 'Could not submit update request.',
        });
      }
    } catch (err) {
      showAlert({
        type: 'error',
        title: 'Request Error',
        message: err.response?.data?.message || err.message || 'Server error submitting profile update.',
      });
    } finally {
      setSubmittingUpdate(false);
    }
  };

  if ((loading && !profile.name) || refreshing) {
    return (
      <ScrollView
        style={[styles.container, { backgroundColor: colors.background }]}
        contentContainerStyle={[
          styles.content,
          containerStyle,
          { paddingHorizontal: horizontalPadding },
        ]}
      >
        <SkeletonCard style={{ alignItems: 'center', paddingVertical: 24 }}>
          <Skeleton width={82} height={82} borderRadius={41} />
          <Skeleton width={180} height={18} borderRadius={6} style={{ marginTop: 14 }} />
          <Skeleton width={120} height={13} borderRadius={6} style={{ marginTop: 8 }} />
        </SkeletonCard>
        {[0, 1, 2].map((k) => (
          <SkeletonCard key={k}>
            <Skeleton width="45%" height={15} borderRadius={6} style={{ marginBottom: 14 }} />
            <Skeleton width="100%" height={13} borderRadius={6} style={{ marginBottom: 10 }} />
            <Skeleton width="82%" height={13} borderRadius={6} style={{ marginBottom: 10 }} />
            <Skeleton width="65%" height={13} borderRadius={6} />
          </SkeletonCard>
        ))}
      </ScrollView>
    );
  }

  const tenureStr = calculateTenureBreakdown(profile.joining_date);
  const hasPendingReq = pendingRequests.some((r) => r.status === 'pending');

  return (
        <ScrollView
      style={[styles.container, { backgroundColor: colors.background }]}
      contentContainerStyle={[
        styles.content,
        containerStyle,
        { paddingHorizontal: horizontalPadding },
      ]}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => {
            setRefreshing(true);
            fetchProfileData({ silent: true, force: true });
          }}
          tintColor={colors.primaryBlue}
        />
      }
      showsVerticalScrollIndicator={false}
    >
      {/* Profile Identity Header (Read-only photo managed by HR/Admin) */}
      <Card style={styles.headerCard}>
        <View style={styles.avatarRow}>
          <EmployeeAvatar user={profile} size={66} style={{ marginRight: 14 }} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.empName, { color: colors.textPrimary }]}>
              {profile.name || 'Employee'}
            </Text>
            <Text style={[styles.empRole, { color: colors.textSecondary }]}>
              {profile.job_role || profile.designation || 'Staff Member'}
            </Text>
            <View style={styles.codeRow}>
              <Text style={[styles.empCode, { color: colors.primaryBlue }]}>
                {profile.employee_id || 'EMP-000'}
              </Text>
              <Text style={[styles.dotSeparator, { color: colors.textMuted }]}>•</Text>
              <Text style={[styles.empDept, { color: colors.textSecondary }]}>
                {profile.department_name || 'General'}
              </Text>
            </View>
            <View style={{ marginTop: 8, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
              <StatusBadge status={profile.status || 'Active'} size="sm" />
              {profile.management_role === 'department_manager' && (
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    paddingHorizontal: 8,
                    paddingVertical: 3,
                    borderRadius: 999,
                    borderWidth: 1,
                    backgroundColor: colors.purpleBg,
                    borderColor: colors.purpleBorder,
                  }}
                >
                  <Text style={{ fontSize: 10.5, fontWeight: '700', color: colors.purple }}>
                    Department Manager
                    {profile.management_dept_name ? ` • ${profile.management_dept_name}` : ''}
                  </Text>
                </View>
              )}
              {profile.management_role === 'team_leader' && (
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    paddingHorizontal: 8,
                    paddingVertical: 3,
                    borderRadius: 999,
                    borderWidth: 1,
                    backgroundColor: colors.warningBg,
                    borderColor: colors.warningBorder,
                  }}
                >
                  <Text style={{ fontSize: 10.5, fontWeight: '700', color: colors.warning }}>
                    Team Leader
                    {profile.management_dept_name ? ` • ${profile.management_dept_name}` : ''}
                  </Text>
                </View>
              )}
            </View>
          </View>
        </View>

        <View style={[styles.kpiRow, { borderTopColor: colors.borderSubtle }]}>
          <View style={[styles.kpiBox, { backgroundColor: colors.cardElevated, borderColor: colors.border }]}>
            <Text style={[styles.kpiLabel, { color: colors.textSecondary }]}>Joining Date</Text>
            <Text style={[styles.kpiValue, { color: colors.textPrimary }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
              {formatDate(profile.joining_date)}
            </Text>
          </View>
          <View style={[styles.kpiBox, { backgroundColor: colors.cardElevated, borderColor: colors.border }]}>
            <Text style={[styles.kpiLabel, { color: colors.textSecondary }]}>Tenure</Text>
            <Text style={[styles.kpiValue, { color: colors.textPrimary }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
              {tenureStr}
            </Text>
          </View>
        </View>
      </Card>

      {hasPendingReq && (
        <View
          style={[
            styles.pendingBanner,
            { backgroundColor: colors.warningBg, borderColor: colors.warningBorder },
          ]}
        >
          <Feather name="clock" size={16} color={colors.warning} style={{ marginRight: 8 }} />
          <Text style={[styles.pendingBannerText, { color: colors.warning }]}>
            Profile update request pending HR review.
          </Text>
        </View>
      )}

      {/* Personal Information */}
      <Card>
        <View style={styles.sectionHeader}>
          <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>Personal Information</Text>
          <SpotlightTarget id="profile_request_edit">
            <TouchableOpacity
              onPress={openUpdateModal}
              style={[styles.editBtn, { backgroundColor: colors.cardElevated, borderWidth: 1, borderColor: colors.border }]}
            >
              <Feather name="edit-2" size={12} color={colors.textPrimary} style={{ marginRight: 4 }} />
              <Text style={[styles.editBtnText, { color: colors.textPrimary }]}>Request Edit</Text>
            </TouchableOpacity>
          </SpotlightTarget>
        </View>

        <InfoRow icon="mail" label="Work Email" value={profile.email} colors={colors} />
        <InfoRow icon="mail" label="Personal Email" value={profile.personal_email || '—'} colors={colors} />
        <InfoRow icon="phone" label="Mobile" value={profile.mobile || profile.phone || '—'} colors={colors} />
        <InfoRow icon="calendar" label="Date of Birth" value={formatDate(profile.date_of_birth)} colors={colors} />
        <InfoRow icon="user" label="Gender" value={profile.gender || '—'} colors={colors} />
        <InfoRow icon="activity" label="Blood Group" value={profile.blood_group || '—'} colors={colors} />
        <InfoRow
          icon="map-pin"
          label="Address"
          value={profile.current_address || profile.address || '—'}
          colors={colors}
        />
      </Card>

      {/* Employment Details */}
      <Card>
        <Text style={[styles.sectionTitle, { color: colors.textPrimary, marginBottom: 10 }]}>
          Employment Details
        </Text>
        <InfoRow icon="briefcase" label="Department" value={profile.department_name || '—'} colors={colors} />
        <InfoRow icon="tag" label="Job Role" value={profile.job_role || profile.designation || '—'} colors={colors} />
        <InfoRow icon="calendar" label="Joining Date" value={formatDate(profile.joining_date)} colors={colors} />
        <InfoRow icon="clock" label="Employment Type" value={profile.employment_type || 'Full Time'} colors={colors} />
        <InfoRow
          icon="sun"
          label="Working Hours"
          value={
            profile.working_hours ||
            (profile.shift_timing ? format24To12Hour(profile.shift_timing) : '9:00 AM – 6:00 PM')
          }
          colors={colors}
        />
        {profile.emergency_contact_phone ? (
          <InfoRow
            icon="alert-circle"
            label="Emergency Contact"
            value={`${profile.emergency_contact_name || 'Contact'} (${profile.emergency_contact_phone})`}
            colors={colors}
          />
        ) : null}
      </Card>

      {/* KYC & Identity Documents (Passport removed; Verified shows green badge!) */}
      <Card>
        <Text style={[styles.sectionTitle, { color: colors.textPrimary, marginBottom: 10 }]}>
          Identity & Documents
        </Text>
        <DocRow
          name="ID Proof (Aadhaar)"
          status={profile.aadhar_card_number ? 'Verified' : 'Not Uploaded'}
          maskedValue={
            profile.aadhar_card_number
              ? `•••• •••• ${String(profile.aadhar_card_number).slice(-4)}`
              : null
          }
          colors={colors}
        />
        <DocRow
          name="PAN Card"
          status={profile.pan_card_number ? 'Verified' : 'Pending'}
          maskedValue={
            profile.pan_card_number
              ? `•••• ${String(profile.pan_card_number).slice(-4)}`
              : null
          }
          colors={colors}
        />
      </Card>

      {/* Web-Parity Profile Update Request Modal */}
      <KeyboardAwareModal
        visible={showUpdateModal}
        onClose={() => {
          setUpdateErrors({});
          setShowUpdateModal(false);
        }}
        title="Request Profile Update"
        subtitle="Select detail category to submit official changes to HR"
        maxHeight="88%"
        scrollRef={updateScrollRef}
      >
        {/* One-Time Manual Edit Notice */}
        <View
          style={[
            styles.exemptBanner,
            {
              backgroundColor: '#F1F5F9',
              borderColor: '#CBD5E1',
              marginBottom: 12,
            },
          ]}
        >
          <Feather name="info" size={14} color="#334155" style={{ marginRight: 6 }} />
          <Text style={{ flex: 1, fontSize: 11.5, fontWeight: '600', color: '#334155', lineHeight: 16 }}>
            {hasUsedManualEdit
              ? 'Your profile is complete and locked. Select a category and enter a reason so HR/Admin can share a secure form link with you.'
              : 'Your profile has pending details. You can directly update and complete your details here. Once completed, your profile will lock and future changes must be requested via HR.'}
          </Text>
        </View>

        <View
          onLayout={(e) => {
            updateFieldYRef.current.category = e.nativeEvent.layout.y;
          }}
        >
          <Text style={[styles.selectLabel, { color: colors.textSecondary }]}>
            1. Detail Category *
          </Text>
          <View style={styles.fieldSelector}>
            {CARD_OPTIONS.map((c) => {
              const active = selectedCard === c.id;
              return (
                <TouchableOpacity
                  key={c.id}
                  onPress={() => handleSelectCategoryPill(c.id)}
                  style={[
                    styles.fieldPill,
                    {
                      backgroundColor: active ? '#E0F2FE' : colors.cardElevated,
                      borderColor: active ? '#7DD3FC' : colors.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.fieldPillText,
                      { color: active ? '#0369A1' : colors.textPrimary },
                    ]}
                  >
                    {c.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
          {updateErrors.category ? (
            <Text style={{ fontSize: 11.5, fontWeight: '600', color: colors.danger, marginBottom: 10 }}>
              {updateErrors.category}
            </Text>
          ) : null}
        </View>

        <View
          onLayout={(e) => {
            updateFieldYRef.current.cardSection = e.nativeEvent.layout.y;
          }}
        >
        {updateErrors.general ? (
          <View
            style={[
              styles.exemptBanner,
              { backgroundColor: colors.dangerBg, borderColor: colors.dangerBorder, marginBottom: 10 },
            ]}
          >
            <Feather name="alert-circle" size={14} color={colors.danger} style={{ marginRight: 6 }} />
            <Text style={{ flex: 1, fontSize: 11.5, fontWeight: '600', color: colors.danger }}>
              {updateErrors.general}
            </Text>
          </View>
        ) : null}

        {/* 2nd+ Time: Category -> Field Dropdown -> Reason Dropdown (+ Other) -> Correct Data + Proof */}
        {hasUsedManualEdit && selectedCard ? (() => {
          const categoryFields = CATEGORY_FIELDS[selectedCard] || [];
          const selectedFieldDef = categoryFields.find((f) => f.key === selectedFieldKey) || null;
          return (
            <View style={{ marginBottom: 12 }}>
              {/* 2. Data Field Dropdown */}
              <Text style={[styles.selectLabel, { color: colors.textSecondary }]}>
                2. Select Data Field to Update *
              </Text>
              <TouchableOpacity
                onPress={() => {
                  setShowFieldDropdown((v) => !v);
                  setShowReasonDropdown(false);
                }}
                style={[
                  styles.proofBox,
                  {
                    backgroundColor: colors.cardElevated,
                    borderColor: updateErrors.field ? colors.danger : colors.border,
                    paddingVertical: 11,
                    paddingHorizontal: 12,
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    marginBottom: 6,
                  },
                ]}
              >
                <View style={{ flex: 1, marginRight: 8 }}>
                  <Text style={{ fontSize: 13.5, fontWeight: '600', color: selectedFieldDef ? colors.textPrimary : colors.textMuted }}>
                    {selectedFieldDef ? selectedFieldDef.label : 'Choose a field from this category...'}
                  </Text>
                  {selectedFieldDef ? (
                    <Text style={{ fontSize: 11, color: colors.textMuted, marginTop: 2 }} numberOfLines={1}>
                      Current: {getFieldCurrentDisplay(selectedFieldDef.key)}
                    </Text>
                  ) : null}
                </View>
                <Feather name={showFieldDropdown ? 'chevron-up' : 'chevron-down'} size={16} color={colors.textMuted} />
              </TouchableOpacity>
              {updateErrors.field ? (
                <Text style={{ fontSize: 11.5, fontWeight: '600', color: colors.danger, marginBottom: 8 }}>
                  {updateErrors.field}
                </Text>
              ) : null}

              {showFieldDropdown && (
                <View
                  style={{
                    borderWidth: 1,
                    borderColor: colors.border,
                    borderRadius: 12,
                    backgroundColor: colors.card,
                    marginBottom: 12,
                    overflow: 'hidden',
                  }}
                >
                  {categoryFields.map((f, idx) => {
                    const isSel = f.key === selectedFieldKey;
                    return (
                      <TouchableOpacity
                        key={f.key}
                        onPress={() => handleSelectFieldFromDropdown(f)}
                        style={{
                          paddingVertical: 10,
                          paddingHorizontal: 12,
                          borderTopWidth: idx === 0 ? 0 : 1,
                          borderTopColor: colors.borderSubtle,
                          backgroundColor: isSel ? '#E0F2FE' : 'transparent',
                        }}
                      >
                        <Text style={{ fontSize: 13, fontWeight: '700', color: isSel ? '#0369A1' : colors.textPrimary }}>
                          {f.label}
                        </Text>
                        <Text style={{ fontSize: 11, color: isSel ? '#0284C7' : colors.textMuted, marginTop: 2 }} numberOfLines={1}>
                          Current: {getFieldCurrentDisplay(f.key)}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              )}

              {/* 3. Reason Dropdown */}
              {selectedFieldDef && (
                <View
                  onLayout={(e) => {
                    updateFieldYRef.current.reason = e.nativeEvent.layout.y;
                  }}
                  style={{ marginTop: 6 }}
                >
                  <Text style={[styles.selectLabel, { color: colors.textSecondary }]}>
                    3. Reason for Update *
                  </Text>
                  <TouchableOpacity
                    onPress={() => {
                      setShowReasonDropdown((v) => !v);
                      setShowFieldDropdown(false);
                    }}
                    style={[
                      styles.proofBox,
                      {
                        backgroundColor: colors.cardElevated,
                        borderColor: updateErrors.reason ? colors.danger : colors.border,
                        paddingVertical: 11,
                        paddingHorizontal: 12,
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        marginBottom: 6,
                      },
                    ]}
                  >
                    <Text style={{ fontSize: 13.5, fontWeight: '600', color: reasonOption ? colors.textPrimary : colors.textMuted }}>
                      {reasonOption || 'Select reason...'}
                    </Text>
                    <Feather name={showReasonDropdown ? 'chevron-up' : 'chevron-down'} size={16} color={colors.textMuted} />
                  </TouchableOpacity>
                  {updateErrors.reason ? (
                    <Text style={{ fontSize: 11.5, fontWeight: '600', color: colors.danger, marginBottom: 8 }}>
                      {updateErrors.reason}
                    </Text>
                  ) : null}

                  {showReasonDropdown && (
                    <View
                      style={{
                        borderWidth: 1,
                        borderColor: colors.border,
                        borderRadius: 12,
                        backgroundColor: colors.card,
                        marginBottom: 10,
                        overflow: 'hidden',
                      }}
                    >
                      {UPDATE_REASON_OPTIONS.map((opt, idx) => {
                        const isSel = opt === reasonOption;
                        return (
                          <TouchableOpacity
                            key={opt}
                            onPress={() => {
                              setReasonOption(opt);
                              setShowReasonDropdown(false);
                              setUpdateErrors((e) => ({ ...e, reason: '', customReason: '' }));
                            }}
                            style={{
                              paddingVertical: 10,
                              paddingHorizontal: 12,
                              borderTopWidth: idx === 0 ? 0 : 1,
                              borderTopColor: colors.borderSubtle,
                              backgroundColor: isSel ? '#E0F2FE' : 'transparent',
                            }}
                          >
                            <Text style={{ fontSize: 13, fontWeight: isSel ? '700' : '500', color: isSel ? '#0369A1' : colors.textPrimary }}>
                              {opt}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  )}

                  {reasonOption === 'Other' && (
                    <Input
                      compact
                      label="Specify Reason *"
                      placeholder="Enter your reason for this update..."
                      value={customReason}
                      onChangeText={(v) => {
                        setCustomReason(v);
                        if (updateErrors.customReason) setUpdateErrors((e) => ({ ...e, customReason: '' }));
                      }}
                      error={updateErrors.customReason || undefined}
                      multiline
                      numberOfLines={2}
                      style={{ minHeight: 60, textAlignVertical: 'top' }}
                    />
                  )}
                </View>
              )}

              {/* 4. Enter Correct New Data */}
              {selectedFieldDef && (
                <View style={{ marginTop: 8 }}>
                  <Text style={[styles.selectLabel, { color: colors.textSecondary }]}>
                    4. Enter Correct {selectedFieldDef.label} *
                  </Text>

                  {selectedFieldDef.type === 'date' ? (
                    <DatePickerField
                      label={selectedFieldDef.label}
                      value={fieldNewValue}
                      onChange={(v) => {
                        setFieldNewValue(v);
                        if (updateErrors.newValue) setUpdateErrors((e) => ({ ...e, newValue: '' }));
                      }}
                      error={updateErrors.newValue || undefined}
                    />
                  ) : selectedFieldDef.type === 'select' ? (
                    <View style={{ marginBottom: 8 }}>
                      <View style={styles.fieldSelector}>
                        {(selectedFieldDef.options || []).map((opt) => {
                          const active = fieldNewValue === opt;
                          return (
                            <TouchableOpacity
                              key={opt}
                              onPress={() => {
                                setFieldNewValue(opt);
                                if (updateErrors.newValue) setUpdateErrors((e) => ({ ...e, newValue: '' }));
                              }}
                              style={[
                                styles.fieldPill,
                                {
                                  backgroundColor: active ? '#E0F2FE' : colors.cardElevated,
                                  borderColor: active ? '#7DD3FC' : colors.border,
                                },
                              ]}
                            >
                              <Text style={[styles.fieldPillText, { color: active ? '#0369A1' : colors.textPrimary }]}>
                                {opt}
                              </Text>
                            </TouchableOpacity>
                          );
                        })}
                      </View>
                      {updateErrors.newValue ? (
                        <Text style={{ fontSize: 11.5, fontWeight: '600', color: colors.danger, marginTop: 4 }}>
                          {updateErrors.newValue}
                        </Text>
                      ) : null}
                    </View>
                  ) : selectedFieldDef.type === 'address' || selectedFieldDef.type === 'bank_address' ? (
                    <View style={{ marginBottom: 6 }}>
                      <AddressFieldsForm
                        addr={fieldAddr}
                        setAddr={setFieldAddr}
                        hideCountry={selectedFieldDef.type === 'bank_address'}
                      />
                      {updateErrors.newValue ? (
                        <Text style={{ fontSize: 11.5, fontWeight: '600', color: colors.danger, marginTop: 4 }}>
                          {updateErrors.newValue}
                        </Text>
                      ) : null}
                    </View>
                  ) : selectedFieldDef.type === 'bank_full' ? (
                    <View style={{ marginBottom: 6 }}>
                      <Input
                        compact
                        label="Bank Name *"
                        placeholder="e.g., HDFC Bank"
                        value={fieldBank.bank_name}
                        onChangeText={(v) => setFieldBank((p) => ({ ...p, bank_name: v }))}
                      />
                      <Input
                        compact
                        label="Account Holder Name *"
                        placeholder="Name as per bank passbook"
                        value={fieldBank.account_holder_name}
                        onChangeText={(v) => setFieldBank((p) => ({ ...p, account_holder_name: v }))}
                      />
                      <Input
                        compact
                        label="Account Number *"
                        placeholder="6-20 digit account number"
                        value={fieldBank.account_number}
                        onChangeText={(v) => setFieldBank((p) => ({ ...p, account_number: v.replace(/\D/g, '') }))}
                        keyboardType="number-pad"
                        maxLength={20}
                      />
                      <Input
                        compact
                        label="Confirm Account Number *"
                        placeholder="Re-enter account number"
                        value={fieldBank.confirm_account_number}
                        onChangeText={(v) => setFieldBank((p) => ({ ...p, confirm_account_number: v.replace(/\D/g, '') }))}
                        keyboardType="number-pad"
                        maxLength={20}
                      />
                      <Input
                        compact
                        label="IFSC Code *"
                        placeholder="e.g., SBIN0001234"
                        value={fieldBank.ifsc_code}
                        onChangeText={(v) => setFieldBank((p) => ({ ...p, ifsc_code: v.toUpperCase() }))}
                        autoCapitalize="characters"
                        maxLength={11}
                      />
                      <Input
                        compact
                        label="UPI ID (Optional)"
                        placeholder="e.g., name@okaxis"
                        value={fieldBank.upi_id}
                        onChangeText={(v) => setFieldBank((p) => ({ ...p, upi_id: v }))}
                        autoCapitalize="none"
                      />
                      <Text style={[styles.selectLabel, { color: colors.textSecondary, marginTop: 4 }]}>
                        Bank Branch Address *
                      </Text>
                      <AddressFieldsForm
                        addr={fieldBank.bankBranch}
                        setAddr={(updater) =>
                          setFieldBank((p) => ({
                            ...p,
                            bankBranch: typeof updater === 'function' ? updater(p.bankBranch) : updater,
                          }))
                        }
                        hideCountry
                      />
                      {updateErrors.newValue ? (
                        <Text style={{ fontSize: 11.5, fontWeight: '600', color: colors.danger, marginTop: 4 }}>
                          {updateErrors.newValue}
                        </Text>
                      ) : null}
                    </View>
                  ) : selectedFieldDef.type === 'bank_acct' ? (
                    <View>
                      <Input
                        compact
                        label="New Account Number *"
                        placeholder="6-20 digit account number"
                        value={fieldNewValue}
                        onChangeText={(v) => {
                          setFieldNewValue(v.replace(/\D/g, ''));
                          if (updateErrors.newValue) setUpdateErrors((e) => ({ ...e, newValue: '' }));
                        }}
                        keyboardType="number-pad"
                        maxLength={20}
                      />
                      <Input
                        compact
                        label="Confirm Account Number *"
                        placeholder="Re-enter account number"
                        value={fieldConfirmValue}
                        onChangeText={(v) => {
                          setFieldConfirmValue(v.replace(/\D/g, ''));
                          if (updateErrors.newValue) setUpdateErrors((e) => ({ ...e, newValue: '' }));
                        }}
                        keyboardType="number-pad"
                        maxLength={20}
                        error={updateErrors.newValue || undefined}
                      />
                    </View>
                  ) : selectedFieldDef.type !== 'doc' && selectedFieldDef.type !== 'photo' ? (
                    <Input
                      compact
                      label={`New ${selectedFieldDef.label} *`}
                      placeholder={selectedFieldDef.placeholder || `Enter new ${selectedFieldDef.label}`}
                      value={fieldNewValue}
                      onChangeText={(v) => {
                        let nextV = v;
                        if (selectedFieldDef.type === 'pan' || selectedFieldDef.type === 'ifsc') nextV = v.toUpperCase();
                        else if (selectedFieldDef.type === 'phone' || selectedFieldDef.type === 'aadhaar') nextV = v.replace(/\D/g, '');
                        setFieldNewValue(nextV);
                        if (updateErrors.newValue) setUpdateErrors((e) => ({ ...e, newValue: '' }));
                      }}
                      keyboardType={selectedFieldDef.keyboardType || 'default'}
                      autoCapitalize={selectedFieldDef.type === 'pan' || selectedFieldDef.type === 'ifsc' ? 'characters' : selectedFieldDef.type === 'email' ? 'none' : 'sentences'}
                      maxLength={selectedFieldDef.maxLength}
                      error={updateErrors.newValue || undefined}
                    />
                  ) : null}

                  {/* Document / Photo Upload Section */}
                  {selectedFieldDef.requiresDoc === 'pan' && (
                    <View style={[styles.proofBox, { backgroundColor: colors.cardElevated, borderColor: updateErrors.panDoc ? colors.danger : colors.border, marginTop: 6 }]}>
                      <Text style={[styles.selectLabel, { color: colors.textSecondary }]}>
                        Upload New PAN Card Proof (Required) *
                      </Text>
                      <View style={styles.proofBtnsRow}>
                        <Button title="Attach PDF" variant="outline" size="sm" onPress={() => pickPdfForTarget(setPanFile, 'panDoc')} icon={<Feather name="file-text" size={14} color={colors.textPrimary} />} style={{ flex: 1, marginRight: 6 }} />
                        <Button title="Pick Image" variant="outline" size="sm" onPress={() => pickImageForTarget(setPanFile, 'panDoc')} icon={<Feather name="image" size={14} color={colors.textPrimary} />} style={{ flex: 1, marginLeft: 6 }} />
                      </View>
                      {panFile && (
                        <View style={[styles.attachedFileRow, { backgroundColor: '#F1F5F9', borderColor: '#CBD5E1' }]}>
                          <Feather name="paperclip" size={14} color="#334155" />
                          <Text style={[styles.attachedFileName, { color: '#0F172A' }]} numberOfLines={1}>{panFile.name}</Text>
                          <TouchableOpacity onPress={() => setPanFile(null)}><Feather name="x" size={15} color={colors.danger} /></TouchableOpacity>
                        </View>
                      )}
                      {updateErrors.panDoc ? <Text style={{ fontSize: 11.5, fontWeight: '600', color: colors.danger, marginTop: 6 }}>{updateErrors.panDoc}</Text> : null}
                    </View>
                  )}

                  {selectedFieldDef.requiresDoc === 'aadhaar' && (
                    <View style={[styles.proofBox, { backgroundColor: colors.cardElevated, borderColor: updateErrors.aadharDoc ? colors.danger : colors.border, marginTop: 6 }]}>
                      <Text style={[styles.selectLabel, { color: colors.textSecondary }]}>
                        Upload New Aadhaar Card Proof (Required) *
                      </Text>
                      <View style={{ flexDirection: 'row', gap: 8, marginBottom: 10 }}>
                        {[{ id: 'pdf', label: 'Single PDF' }, { id: 'image', label: 'Front & Back Images' }].map((m) => (
                          <TouchableOpacity
                            key={m.id}
                            onPress={() => setAadharMode(m.id)}
                            style={[styles.fieldPill, { flex: 1, alignItems: 'center', backgroundColor: aadharMode === m.id ? '#E0F2FE' : colors.card, borderColor: aadharMode === m.id ? '#7DD3FC' : colors.border }]}
                          >
                            <Text style={[styles.fieldPillText, { color: aadharMode === m.id ? '#0369A1' : colors.textPrimary }]}>{m.label}</Text>
                          </TouchableOpacity>
                        ))}
                      </View>
                      {aadharMode === 'pdf' ? (
                        <View>
                          <Button title="Attach Aadhaar PDF" variant="outline" size="sm" onPress={() => pickPdfForTarget(setAadharPdfFile, 'aadharDoc')} icon={<Feather name="file-text" size={14} color={colors.textPrimary} />} />
                          {aadharPdfFile && (
                            <View style={[styles.attachedFileRow, { backgroundColor: '#F1F5F9', borderColor: '#CBD5E1' }]}>
                              <Feather name="paperclip" size={14} color="#334155" />
                              <Text style={[styles.attachedFileName, { color: '#0F172A' }]} numberOfLines={1}>{aadharPdfFile.name}</Text>
                              <TouchableOpacity onPress={() => setAadharPdfFile(null)}><Feather name="x" size={15} color={colors.danger} /></TouchableOpacity>
                            </View>
                          )}
                        </View>
                      ) : (
                        <View style={{ gap: 8 }}>
                          <Button title={aadharFrontFile ? `Front: ${aadharFrontFile.name}` : 'Pick Front Image'} variant="outline" size="sm" onPress={() => pickImageForTarget(setAadharFrontFile, 'aadharDoc')} icon={<Feather name="image" size={14} color={colors.textPrimary} />} />
                          <Button title={aadharBackFile ? `Back: ${aadharBackFile.name}` : 'Pick Back Image'} variant="outline" size="sm" onPress={() => pickImageForTarget(setAadharBackFile, 'aadharDoc')} icon={<Feather name="image" size={14} color={colors.textPrimary} />} />
                        </View>
                      )}
                      {updateErrors.aadharDoc ? <Text style={{ fontSize: 11.5, fontWeight: '600', color: colors.danger, marginTop: 6 }}>{updateErrors.aadharDoc}</Text> : null}
                    </View>
                  )}

                  {selectedFieldDef.requiresDoc === 'bank' && (
                    <View style={[styles.proofBox, { backgroundColor: colors.cardElevated, borderColor: updateErrors.proof ? colors.danger : colors.border, marginTop: 6 }]}>
                      <Text style={[styles.selectLabel, { color: colors.textSecondary }]}>
                        Bank Passbook / Cancelled Cheque (Required) *
                      </Text>
                      <View style={styles.proofBtnsRow}>
                        <Button title="Attach PDF" variant="outline" size="sm" onPress={handlePickDocument} icon={<Feather name="file-text" size={14} color={colors.textPrimary} />} style={{ flex: 1, marginRight: 6 }} />
                        <Button title="Pick Image" variant="outline" size="sm" onPress={handlePickProofImage} icon={<Feather name="image" size={14} color={colors.textPrimary} />} style={{ flex: 1, marginLeft: 6 }} />
                      </View>
                      {proofFile && (
                        <View style={[styles.attachedFileRow, { backgroundColor: '#F1F5F9', borderColor: '#CBD5E1' }]}>
                          <Feather name="paperclip" size={14} color="#334155" />
                          <Text style={[styles.attachedFileName, { color: '#0F172A' }]} numberOfLines={1}>{proofFile.name}</Text>
                          <TouchableOpacity onPress={() => setProofFile(null)}><Feather name="x" size={15} color={colors.danger} /></TouchableOpacity>
                        </View>
                      )}
                      {updateErrors.proof ? <Text style={{ fontSize: 11.5, fontWeight: '600', color: colors.danger, marginTop: 6 }}>{updateErrors.proof}</Text> : null}
                    </View>
                  )}

                  {selectedFieldDef.requiresDoc === 'photo' && (
                    <View style={[styles.proofBox, { backgroundColor: colors.cardElevated, borderColor: updateErrors.proof ? colors.danger : colors.border, marginTop: 6 }]}>
                      <Text style={[styles.selectLabel, { color: colors.textSecondary }]}>
                        Select New Profile Photo (Required) *
                      </Text>
                      <Button title={proofFile ? `Selected: ${proofFile.name}` : 'Choose Profile Photo'} variant="outline" size="sm" onPress={handlePickProofImage} icon={<Feather name="camera" size={14} color={colors.textPrimary} />} />
                      {updateErrors.proof ? <Text style={{ fontSize: 11.5, fontWeight: '600', color: colors.danger, marginTop: 6 }}>{updateErrors.proof}</Text> : null}
                    </View>
                  )}

                  {!selectedFieldDef.requiresDoc && (
                    <View style={[styles.proofBox, { backgroundColor: colors.cardElevated, borderColor: colors.border, marginTop: 6 }]}>
                      <Text style={[styles.selectLabel, { color: colors.textSecondary }]}>
                        Supporting Document (Optional)
                      </Text>
                      <View style={styles.proofBtnsRow}>
                        <Button title="Attach PDF" variant="outline" size="sm" onPress={handlePickDocument} icon={<Feather name="file-text" size={14} color={colors.textPrimary} />} style={{ flex: 1, marginRight: 6 }} />
                        <Button title="Pick Image" variant="outline" size="sm" onPress={handlePickProofImage} icon={<Feather name="image" size={14} color={colors.textPrimary} />} style={{ flex: 1, marginLeft: 6 }} />
                      </View>
                      {proofFile && (
                        <View style={[styles.attachedFileRow, { backgroundColor: '#F1F5F9', borderColor: '#CBD5E1' }]}>
                          <Feather name="paperclip" size={14} color="#334155" />
                          <Text style={[styles.attachedFileName, { color: '#0F172A' }]} numberOfLines={1}>{proofFile.name}</Text>
                          <TouchableOpacity onPress={() => setProofFile(null)}><Feather name="x" size={15} color={colors.danger} /></TouchableOpacity>
                        </View>
                      )}
                    </View>
                  )}
                </View>
              )}
            </View>
          );
        })() : null}

        {/* Category 1: Personal Information */}
        {!hasUsedManualEdit && selectedCard === 'card_1' && (
          <View>
            <Input
              compact
              label="Full Legal Name *"
              placeholder="e.g., Mohamed Mushraf"
              value={formData.name}
              onChangeText={(v) => {
                setFormData((p) => ({ ...p, name: v }));
                if (updateErrors.name) setUpdateErrors((e) => ({ ...e, name: '' }));
              }}
              error={updateErrors.name || undefined}
            />
            <DatePickerField
              label="Date of Birth (DD-MM-YYYY) *"
              value={formData.date_of_birth}
              onChange={(v) => {
                setFormData((p) => ({ ...p, date_of_birth: v }));
                if (updateErrors.dob) setUpdateErrors((e) => ({ ...e, dob: '' }));
              }}
              maxDate={toYMD(new Date())}
              placeholder="DD-MM-YYYY"
              stepByStep
            />
            {updateErrors.dob ? (
              <Text style={{ fontSize: 11.5, fontWeight: '600', color: colors.danger, marginBottom: 8 }}>
                {updateErrors.dob}
              </Text>
            ) : null}
            <Text style={[styles.selectLabel, { color: colors.textSecondary }]}>Gender</Text>
            <View style={styles.fieldSelector}>
              {['Male', 'Female', 'Other'].map((g) => (
                <TouchableOpacity
                  key={g}
                  onPress={() => setFormData((p) => ({ ...p, gender: g }))}
                  style={[
                    styles.fieldPill,
                    {
                      backgroundColor: formData.gender === g ? '#E0F2FE' : colors.cardElevated,
                      borderColor: formData.gender === g ? '#7DD3FC' : colors.border,
                    },
                  ]}
                >
                  <Text style={{ fontSize: 12, fontWeight: '600', color: formData.gender === g ? '#0369A1' : colors.textPrimary }}>
                    {g}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            <Text style={[styles.selectLabel, { color: colors.textSecondary }]}>Marital Status</Text>
            <View style={styles.fieldSelector}>
              {['Single', 'Married', 'Other'].map((m) => (
                <TouchableOpacity
                  key={m}
                  onPress={() => setFormData((p) => ({ ...p, marital_status: m }))}
                  style={[
                    styles.fieldPill,
                    {
                      backgroundColor: formData.marital_status === m ? '#E0F2FE' : colors.cardElevated,
                      borderColor: formData.marital_status === m ? '#7DD3FC' : colors.border,
                    },
                  ]}
                >
                  <Text style={{ fontSize: 12, fontWeight: '600', color: formData.marital_status === m ? '#0369A1' : colors.textPrimary }}>
                    {m}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            <Text style={[styles.selectLabel, { color: colors.textSecondary }]}>Blood Group</Text>
            <View style={styles.fieldSelector}>
              {['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map((bg) => (
                <TouchableOpacity
                  key={bg}
                  onPress={() => setFormData((p) => ({ ...p, blood_group: bg }))}
                  style={[
                    styles.fieldPill,
                    {
                      backgroundColor: formData.blood_group === bg ? '#E0F2FE' : colors.cardElevated,
                      borderColor: formData.blood_group === bg ? '#7DD3FC' : colors.border,
                    },
                  ]}
                >
                  <Text style={{ fontSize: 12, fontWeight: '600', color: formData.blood_group === bg ? '#0369A1' : colors.textPrimary }}>
                    {bg}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        )}

        {/* Category 2: Contact Information */}
        {!hasUsedManualEdit && selectedCard === 'card_2' && (
          <View>
            <Input
              compact
              label="Personal Email *"
              placeholder="e.g., john.doe@gmail.com"
              value={formData.personal_email}
              onChangeText={(v) => {
                setFormData((p) => ({ ...p, personal_email: v }));
                if (updateErrors.personalEmail) setUpdateErrors((e) => ({ ...e, personalEmail: '' }));
              }}
              error={updateErrors.personalEmail || undefined}
              keyboardType="email-address"
            />
            <Input
              compact
              label="Primary Mobile Number *"
              placeholder="e.g., 9876543210"
              value={formData.mobile}
              onChangeText={(v) => {
                setFormData((p) => ({ ...p, mobile: v }));
                if (updateErrors.mobile) setUpdateErrors((e) => ({ ...e, mobile: '' }));
              }}
              error={updateErrors.mobile || undefined}
              keyboardType="phone-pad"
            />
            <Input
              compact
              label="Alternate Phone Number"
              placeholder="e.g., 9123456780 (or NULL)"
              value={formData.alternate_phone_number}
              onChangeText={(v) => {
                setFormData((p) => ({ ...p, alternate_phone_number: v }));
                if (updateErrors.altPhone) setUpdateErrors((e) => ({ ...e, altPhone: '' }));
              }}
              error={updateErrors.altPhone || undefined}
              keyboardType="phone-pad"
            />
          </View>
        )}

        {/* Category 3: Emergency Contact */}
        {!hasUsedManualEdit && selectedCard === 'card_3' && (
          <View>
            <Input
              compact
              label="Emergency Contact Name *"
              placeholder="e.g., Abdul Rahman"
              value={formData.emergency_contact_name}
              onChangeText={(v) => {
                setFormData((p) => ({ ...p, emergency_contact_name: v }));
                if (updateErrors.emName) setUpdateErrors((e) => ({ ...e, emName: '' }));
              }}
              error={updateErrors.emName || undefined}
            />
            <Input
              compact
              label="Relationship *"
              value={formData.emergency_contact_relation}
              onChangeText={(v) => {
                setFormData((p) => ({ ...p, emergency_contact_relation: v }));
                if (updateErrors.emRelation) setUpdateErrors((e) => ({ ...e, emRelation: '' }));
              }}
              error={updateErrors.emRelation || undefined}
              placeholder="e.g., Father, Mother, Spouse"
            />
            <Input
              compact
              label="Emergency Contact Phone *"
              placeholder="e.g., 9876501234"
              value={formData.emergency_contact_phone}
              onChangeText={(v) => {
                setFormData((p) => ({ ...p, emergency_contact_phone: v }));
                if (updateErrors.emPhone) setUpdateErrors((e) => ({ ...e, emPhone: '' }));
              }}
              error={updateErrors.emPhone || undefined}
              keyboardType="phone-pad"
            />
          </View>
        )}

        {/* Category 4: Residential & Permanent Address */}
        {!hasUsedManualEdit && selectedCard === 'card_4' && (
          <View>
            <Text style={[styles.subGroupTitle, { color: colors.textPrimary }]}>Current Address</Text>
            <AddressFieldsForm addr={currentAddr} setAddr={setCurrentAddr} />
            {updateErrors.address ? (
              <Text style={{ fontSize: 11.5, fontWeight: '600', color: colors.danger, marginBottom: 8 }}>
                {updateErrors.address}
              </Text>
            ) : null}
            <View style={styles.switchLine}>
              <Text style={[styles.switchLabelText, { color: colors.textPrimary }]}>
                Permanent address same as current
              </Text>
              <Switch
                value={sameAsCurrentAddress}
                onValueChange={setSameAsCurrentAddress}
                trackColor={{ false: colors.border, true: colors.primary }}
                thumbColor="#FFFFFF"
              />
            </View>
            {!sameAsCurrentAddress && (
              <>
                <Text style={[styles.subGroupTitle, { color: colors.textPrimary }]}>Permanent Address</Text>
                <AddressFieldsForm addr={permAddr} setAddr={setPermAddr} />
              </>
            )}
          </View>
        )}

        {/* Category 5: Employment Information */}
        {!hasUsedManualEdit && selectedCard === 'card_5' && (
          <Input
            compact
            label="Job Role / Designation"
            placeholder="e.g., Software Developer, Editorial Assistant"
            value={formData.job_role}
            onChangeText={(v) => setFormData((p) => ({ ...p, job_role: v }))}
          />
        )}

        {/* Category 6: Professional Background */}
        {!hasUsedManualEdit && selectedCard === 'card_6' && (
          <View>
            <Input
              compact
              label="Highest Qualification *"
              placeholder="e.g., B.Sc Computer Science, MCA"
              value={formData.qualification}
              onChangeText={(v) => {
                setFormData((p) => ({ ...p, qualification: v }));
                if (updateErrors.qualification) setUpdateErrors((e) => ({ ...e, qualification: '' }));
              }}
              error={updateErrors.qualification || undefined}
            />
            <Input
              compact
              label="Years of Experience *"
              placeholder="e.g., 2.5 (or 0 if fresher)"
              value={formData.experience_years}
              onChangeText={(v) => {
                setFormData((p) => ({ ...p, experience_years: v }));
                if (updateErrors.experienceYears) setUpdateErrors((e) => ({ ...e, experienceYears: '' }));
              }}
              error={updateErrors.experienceYears || undefined}
              keyboardType="numeric"
            />
            <Input
              compact
              label="Previous Company / Organisation"
              placeholder="e.g., ABC Tech Pvt Ltd (or NULL if none)"
              value={formData.previous_company}
              onChangeText={(v) => setFormData((p) => ({ ...p, previous_company: v }))}
            />
          </View>
        )}

        {/* Category 7: Government Identity */}
        {!hasUsedManualEdit && selectedCard === 'card_7' && (
          <View>
            <View
              onLayout={(e) => {
                updateFieldYRef.current.pan = e.nativeEvent.layout.y;
              }}
            >
              <Input
                compact
                label="PAN Card Number"
                placeholder="e.g., ABCDE1234F"
                value={formData.pan_card_number}
                onChangeText={(v) => {
                  setFormData((p) => ({ ...p, pan_card_number: v.toUpperCase() }));
                  if (updateErrors.pan) setUpdateErrors((e) => ({ ...e, pan: '' }));
                }}
                error={updateErrors.pan || undefined}
                maxLength={10}
                autoCapitalize="characters"
              />
            </View>
            <View
              onLayout={(e) => {
                updateFieldYRef.current.aadhaar = e.nativeEvent.layout.y;
              }}
            >
              <Input
                compact
                label="Aadhaar Card Number"
                placeholder="e.g., 123456789012"
                value={formData.aadhar_card_number}
                onChangeText={(v) => {
                  setFormData((p) => ({ ...p, aadhar_card_number: v }));
                  if (updateErrors.aadhaar) setUpdateErrors((e) => ({ ...e, aadhaar: '' }));
                }}
                error={updateErrors.aadhaar || undefined}
                maxLength={12}
                keyboardType="number-pad"
              />
            </View>
          </View>
        )}

        {/* Category 8: Bank Account Details */}
        {!hasUsedManualEdit && selectedCard === 'card_8' && (
          <View>
            <Input
              compact
              label="Bank Name *"
              placeholder="e.g., State Bank of India, HDFC Bank"
              value={formData.bank_name}
              onChangeText={(v) => {
                setFormData((p) => ({ ...p, bank_name: v }));
                if (updateErrors.bankName) setUpdateErrors((e) => ({ ...e, bankName: '' }));
              }}
              error={updateErrors.bankName || undefined}
            />
            <Input
              compact
              label="Account Holder Name *"
              placeholder="e.g., Mohamed Mushraf"
              value={formData.account_holder_name}
              onChangeText={(v) => {
                setFormData((p) => ({ ...p, account_holder_name: v }));
                if (updateErrors.accountHolder) setUpdateErrors((e) => ({ ...e, accountHolder: '' }));
              }}
              error={updateErrors.accountHolder || undefined}
            />
            <Input
              compact
              label="Account Number *"
              placeholder="e.g., 123456789012"
              value={formData.account_number}
              onChangeText={(v) => {
                setFormData((p) => ({ ...p, account_number: v }));
                if (updateErrors.accountNumber) setUpdateErrors((e) => ({ ...e, accountNumber: '' }));
                if (updateErrors.confirmAccount) setUpdateErrors((e) => ({ ...e, confirmAccount: '' }));
              }}
              error={updateErrors.accountNumber || undefined}
              keyboardType="number-pad"
            />
            <View
              onLayout={(e) => {
                updateFieldYRef.current.confirmAccount = e.nativeEvent.layout.y;
              }}
            >
              <Input
                compact
                label="Confirm Account Number *"
                placeholder="Re-enter account number"
                value={formData.confirm_account_number}
                onChangeText={(v) => {
                  setFormData((p) => ({ ...p, confirm_account_number: v }));
                  if (updateErrors.confirmAccount) setUpdateErrors((e) => ({ ...e, confirmAccount: '' }));
                }}
                error={updateErrors.confirmAccount || undefined}
                keyboardType="number-pad"
              />
            </View>
            <Input
              compact
              label="IFSC Code *"
              placeholder="e.g., SBIN0001234"
              value={formData.ifsc_code}
              onChangeText={(v) => {
                setFormData((p) => ({ ...p, ifsc_code: v.toUpperCase() }));
                if (updateErrors.ifsc) setUpdateErrors((e) => ({ ...e, ifsc: '' }));
              }}
              error={updateErrors.ifsc || undefined}
              maxLength={11}
              autoCapitalize="characters"
            />
            <Input
              compact
              label="UPI ID *"
              placeholder="e.g., name@okaxis"
              value={formData.upi_id}
              onChangeText={(v) => {
                setFormData((p) => ({ ...p, upi_id: v }));
                if (updateErrors.upi) setUpdateErrors((e) => ({ ...e, upi: '' }));
              }}
              error={updateErrors.upi || undefined}
              autoCapitalize="none"
            />
            <Text style={[styles.subGroupTitle, { color: colors.textPrimary }]}>
              Bank Branch Address *
            </Text>
            <AddressFieldsForm addr={bankBranch} setAddr={setBankBranch} hideCountry />
            {updateErrors.bankAddress ? (
              <Text style={{ fontSize: 11.5, fontWeight: '600', color: colors.danger, marginBottom: 8 }}>
                {updateErrors.bankAddress}
              </Text>
            ) : null}
          </View>
        )}

        {!hasUsedManualEdit && selectedCard === 'card_9' && (
          <View style={styles.cardForm}>
            <Text style={[styles.sectionTitle, { color: colors.textPrimary, marginBottom: 4 }]}>
              Request Profile Picture Change
            </Text>
            <Text style={{ fontSize: 12, color: colors.textSecondary, marginBottom: 12 }}>
              Choose a clear passport-style photo. HR will review and update your profile picture.
            </Text>
            <TouchableOpacity
              onPress={handlePickProofImage}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                paddingVertical: 14,
                paddingHorizontal: 14,
                borderRadius: 12,
                borderWidth: 1,
                borderColor: colors.borderDark || colors.border,
                backgroundColor: colors.cardElevated,
              }}
            >
              <Feather name="image" size={16} color={colors.textPrimary} />
              <Text style={{ fontSize: 13, fontWeight: '700', color: colors.textPrimary, marginLeft: 8 }}>
                {proofFile ? 'Change Selected Photo' : 'Select Profile Photo from Gallery'}
              </Text>
            </TouchableOpacity>
            {updateErrors.proof ? (
              <Text style={{ fontSize: 12, color: colors.danger, marginTop: 8 }}>
                {updateErrors.proof}
              </Text>
            ) : null}
            {proofFile ? (
              <View style={{ marginTop: 10, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Feather name="check-circle" size={14} color={colors.success} />
                <Text style={{ fontSize: 12, color: colors.textPrimary, flex: 1 }} numberOfLines={1}>
                  {proofFile.name}
                </Text>
              </View>
            ) : null}
          </View>
        )}
        </View>

        {/* Document Proof Attachment Section — ONLY for Govt Identity (card_7) & Bank Details (card_8) on 1st edit */}
        {!hasUsedManualEdit && selectedCard === 'card_7' ? (
          <View
            style={{ marginTop: 6, marginBottom: 14, gap: 12 }}
            onLayout={(e) => {
              updateFieldYRef.current.proof = e.nativeEvent.layout.y;
            }}
          >
            {/* Individual PAN Card Document (PDF or Image) */}
            <View
              style={[
                styles.proofCard,
                { backgroundColor: colors.cardElevated, borderColor: updateErrors.panDoc ? colors.danger : colors.border },
              ]}
            >
              <Text style={[styles.selectLabel, { color: colors.textSecondary }]}>
                PAN Card Document (Required) *
              </Text>
              <Text style={[styles.proofHint, { color: colors.textMuted }]}>
                Upload PAN Card as PDF or Image
              </Text>
              <View style={styles.proofBtnsRow}>
                <Button
                  title="PAN PDF"
                  variant="outline"
                  size="sm"
                  onPress={() => pickPdfForTarget(setPanFile, 'panDoc')}
                  icon={<Feather name="file-text" size={14} color={colors.textPrimary} />}
                  style={{ flex: 1, marginRight: 6 }}
                />
                <Button
                  title="PAN Image"
                  variant="outline"
                  size="sm"
                  onPress={() => pickImageForTarget(setPanFile, 'panDoc')}
                  icon={<Feather name="image" size={14} color={colors.textPrimary} />}
                  style={{ flex: 1, marginLeft: 6 }}
                />
              </View>
              {panFile && (
                <View style={[styles.attachedFileRow, { backgroundColor: '#F1F5F9', borderColor: '#CBD5E1' }]}>
                  <Feather name="paperclip" size={14} color="#334155" />
                  <Text style={[styles.attachedFileName, { color: '#0F172A' }]} numberOfLines={1}>
                    {panFile.name}
                  </Text>
                  <TouchableOpacity onPress={() => setPanFile(null)}>
                    <Feather name="x" size={15} color={colors.danger} />
                  </TouchableOpacity>
                </View>
              )}
              {updateErrors.panDoc ? (
                <Text style={{ fontSize: 11.5, fontWeight: '600', color: colors.danger, marginTop: 8 }}>
                  {updateErrors.panDoc}
                </Text>
              ) : null}
            </View>

            {/* Individual Aadhaar Card Document (PDF OR Front + Back Images) */}
            <View
              style={[
                styles.proofCard,
                { backgroundColor: colors.cardElevated, borderColor: updateErrors.aadharDoc ? colors.danger : colors.border },
              ]}
            >
              <Text style={[styles.selectLabel, { color: colors.textSecondary }]}>
                Aadhaar Card Document (Required) *
              </Text>
              <View style={{ flexDirection: 'row', gap: 8, marginBottom: 10, marginTop: 4 }}>
                {[
                  { id: 'pdf', label: 'Aadhaar PDF' },
                  { id: 'image', label: 'Front & Back Images' },
                ].map((m) => {
                  const active = aadharMode === m.id;
                  return (
                    <TouchableOpacity
                      key={m.id}
                      onPress={() => {
                        setAadharMode(m.id);
                        setUpdateErrors((e) => ({ ...e, aadharDoc: '' }));
                      }}
                      style={{
                        flex: 1,
                        paddingVertical: 8,
                        borderRadius: 10,
                        borderWidth: 1,
                        alignItems: 'center',
                        backgroundColor: active ? '#E2E8F0' : colors.background,
                        borderColor: active ? '#94A3B8' : colors.border,
                      }}
                    >
                      <Text style={{ fontSize: 12, fontWeight: '700', color: active ? '#0F172A' : colors.textSecondary }}>
                        {m.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {aadharMode === 'pdf' ? (
                <>
                  <Button
                    title={aadharPdfFile ? 'Change Aadhaar PDF' : 'Attach Aadhaar PDF'}
                    variant="outline"
                    size="sm"
                    onPress={() => pickPdfForTarget(setAadharPdfFile, 'aadharDoc')}
                    icon={<Feather name="file-text" size={14} color={colors.textPrimary} />}
                  />
                  {aadharPdfFile && (
                    <View style={[styles.attachedFileRow, { backgroundColor: '#F1F5F9', borderColor: '#CBD5E1' }]}>
                      <Feather name="paperclip" size={14} color="#334155" />
                      <Text style={[styles.attachedFileName, { color: '#0F172A' }]} numberOfLines={1}>
                        {aadharPdfFile.name}
                      </Text>
                      <TouchableOpacity onPress={() => setAadharPdfFile(null)}>
                        <Feather name="x" size={15} color={colors.danger} />
                      </TouchableOpacity>
                    </View>
                  )}
                </>
              ) : (
                <View style={{ gap: 8 }}>
                  <View style={styles.proofBtnsRow}>
                    <Button
                      title={aadharFrontFile ? 'Front Selected' : 'Aadhaar Front'}
                      variant="outline"
                      size="sm"
                      onPress={() => pickImageForTarget(setAadharFrontFile, 'aadharDoc')}
                      icon={<Feather name="image" size={14} color={colors.textPrimary} />}
                      style={{ flex: 1, marginRight: 6 }}
                    />
                    <Button
                      title={aadharBackFile ? 'Back Selected' : 'Aadhaar Back'}
                      variant="outline"
                      size="sm"
                      onPress={() => pickImageForTarget(setAadharBackFile, 'aadharDoc')}
                      icon={<Feather name="image" size={14} color={colors.textPrimary} />}
                      style={{ flex: 1, marginLeft: 6 }}
                    />
                  </View>
                  {aadharFrontFile && (
                    <View style={[styles.attachedFileRow, { backgroundColor: '#F1F5F9', borderColor: '#CBD5E1' }]}>
                      <Feather name="check-circle" size={14} color="#16A34A" />
                      <Text style={[styles.attachedFileName, { color: '#0F172A' }]} numberOfLines={1}>
                        Front: {aadharFrontFile.name}
                      </Text>
                      <TouchableOpacity onPress={() => setAadharFrontFile(null)}>
                        <Feather name="x" size={15} color={colors.danger} />
                      </TouchableOpacity>
                    </View>
                  )}
                  {aadharBackFile && (
                    <View style={[styles.attachedFileRow, { backgroundColor: '#F1F5F9', borderColor: '#CBD5E1' }]}>
                      <Feather name="check-circle" size={14} color="#16A34A" />
                      <Text style={[styles.attachedFileName, { color: '#0F172A' }]} numberOfLines={1}>
                        Back: {aadharBackFile.name}
                      </Text>
                      <TouchableOpacity onPress={() => setAadharBackFile(null)}>
                        <Feather name="x" size={15} color={colors.danger} />
                      </TouchableOpacity>
                    </View>
                  )}
                </View>
              )}

              {updateErrors.aadharDoc ? (
                <Text style={{ fontSize: 11.5, fontWeight: '600', color: colors.danger, marginTop: 8 }}>
                  {updateErrors.aadharDoc}
                </Text>
              ) : null}
            </View>
          </View>
        ) : null}

        {!hasUsedManualEdit && selectedCard === 'card_8' ? (
          <View
            style={{ marginTop: 6, marginBottom: 14 }}
            onLayout={(e) => {
              updateFieldYRef.current.proof = e.nativeEvent.layout.y;
            }}
          >
            <View
              style={[
                styles.proofCard,
                {
                  backgroundColor: colors.cardElevated,
                  borderColor: updateErrors.proof ? colors.danger : colors.border,
                },
              ]}
            >
              <Text style={[styles.selectLabel, { color: colors.textSecondary }]}>
                Bank Passbook / Cancelled Cheque (Required) *
              </Text>
              <Text style={[styles.proofHint, { color: colors.textMuted }]}>
                PDF (max {storageLimits.max_pdf_document_mb || 5} MB) or Image JPG/PNG (max{' '}
                {(storageLimits.max_employee_image_kb || 5120) >= 1024
                  ? `${Math.round((storageLimits.max_employee_image_kb || 5120) / 1024)} MB`
                  : `${storageLimits.max_employee_image_kb} KB`}
                )
              </Text>

              <View style={styles.proofBtnsRow}>
                <Button
                  title="Attach PDF"
                  variant="outline"
                  size="sm"
                  onPress={handlePickDocument}
                  icon={<Feather name="file-text" size={14} color={colors.textPrimary} />}
                  style={{ flex: 1, marginRight: 6 }}
                />
                <Button
                  title="Attach Image"
                  variant="outline"
                  size="sm"
                  onPress={handlePickProofImage}
                  icon={<Feather name="image" size={14} color={colors.textPrimary} />}
                  style={{ flex: 1, marginLeft: 6 }}
                />
              </View>

              {proofFile && (
                <View
                  style={[
                    styles.attachedFileRow,
                    { backgroundColor: '#F1F5F9', borderColor: '#CBD5E1' },
                  ]}
                >
                  <Feather name="paperclip" size={14} color="#334155" />
                  <Text
                    style={[styles.attachedFileName, { color: '#0F172A' }]}
                    numberOfLines={1}
                  >
                    {proofFile.name}
                  </Text>
                  <TouchableOpacity onPress={() => setProofFile(null)}>
                    <Feather name="x" size={15} color={colors.danger} />
                  </TouchableOpacity>
                </View>
              )}

              {updateErrors.proof ? (
                <Text style={{ fontSize: 11.5, fontWeight: '600', color: colors.danger, marginTop: 8 }}>
                  {updateErrors.proof}
                </Text>
              ) : null}
            </View>
          </View>
        ) : null}

        <View style={styles.modalActions}>
          {!hasUsedManualEdit && CARD_OPTIONS.findIndex((c) => c.id === selectedCard) > 0 ? (
            <Button
              title="Back"
              variant="outline"
              onPress={() => {
                const curIdx = CARD_OPTIONS.findIndex((c) => c.id === selectedCard);
                if (curIdx > 0) {
                  setSelectedCard(CARD_OPTIONS[curIdx - 1].id);
                  setUpdateErrors({});
                  scrollToUpdateField('category');
                }
              }}
              style={{ flex: 1, marginRight: 8 }}
            />
          ) : (
            <Button
              title="Cancel"
              variant="outline"
              onPress={() => setShowUpdateModal(false)}
              style={{ flex: 1, marginRight: 8 }}
            />
          )}
          <Button
            title={
              !hasUsedManualEdit && selectedCard && selectedCard !== 'card_9'
                ? 'Next'
                : 'Submit to HR'
            }
            loadingText={
              !hasUsedManualEdit && selectedCard && selectedCard !== 'card_9'
                ? 'Saving...'
                : 'Submitting...'
            }
            onPress={handleSubmitUpdateRequest}
            loading={submittingUpdate}
            style={{ flex: 1.3, marginLeft: 8, backgroundColor: '#16A34A', borderColor: '#16A34A' }}
          />
        </View>
      </KeyboardAwareModal>
    </ScrollView>
  );
}

function AddressFieldsForm({ addr, setAddr, hideCountry = false }) {
  return (
    <View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Input
            compact
            label="Building / Flat No."
            placeholder="e.g., 12/B, Sunrise Apt"
            value={addr.building_number}
            onChangeText={(v) => setAddr((p) => ({ ...p, building_number: v }))}
          />
        </View>
        <View style={{ flex: 1 }}>
          <Input
            compact
            label="Street Name"
            placeholder="e.g., MG Road"
            value={addr.street_name}
            onChangeText={(v) => setAddr((p) => ({ ...p, street_name: v }))}
          />
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Input
            compact
            label="Landmark"
            placeholder="e.g., Near City Bus Stand"
            value={addr.landmark}
            onChangeText={(v) => setAddr((p) => ({ ...p, landmark: v }))}
          />
        </View>
        <View style={{ flex: 1 }}>
          <Input
            compact
            label="City / Place"
            placeholder="e.g., Chennai"
            value={addr.place_name}
            onChangeText={(v) => setAddr((p) => ({ ...p, place_name: v }))}
          />
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Input
            compact
            label="District"
            placeholder="e.g., Chennai"
            value={addr.district_name}
            onChangeText={(v) => setAddr((p) => ({ ...p, district_name: v }))}
          />
        </View>
        <View style={{ flex: 1 }}>
          <Input
            compact
            label="PIN Code"
            placeholder="e.g., 600001"
            value={addr.pin_code}
            onChangeText={(v) => setAddr((p) => ({ ...p, pin_code: v }))}
            keyboardType="number-pad"
          />
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Input
            compact
            label="State"
            placeholder="e.g., Tamil Nadu"
            value={addr.state_name}
            onChangeText={(v) => setAddr((p) => ({ ...p, state_name: v }))}
          />
        </View>
        {!hideCountry && (
          <View style={{ flex: 1 }}>
            <Input
              compact
              label="Country"
              placeholder="e.g., India"
              value={addr.country_name}
              onChangeText={(v) => setAddr((p) => ({ ...p, country_name: v }))}
            />
          </View>
        )}
      </View>
    </View>
  );
}

function InfoRow({ icon, label, value, colors }) {
  return (
    <View style={[styles.infoRow, { borderBottomColor: colors.borderSubtle }]}>
      <View style={styles.iconBox}>
        <Feather name={icon} size={15} color={colors.textPrimary} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[styles.infoLabel, { color: colors.textSecondary }]}>{label}</Text>
        <Text style={[styles.infoValue, { color: colors.textPrimary }]}>{value || '—'}</Text>
      </View>
    </View>
  );
}

function DocRow({ name, status, maskedValue, colors }) {
  return (
    <View style={[styles.docRow, { borderBottomColor: colors.borderSubtle }]}>
      <View style={{ flex: 1 }}>
        <Text style={[styles.docName, { color: colors.textPrimary }]}>{name}</Text>
        {maskedValue ? (
          <Text style={[styles.docMasked, { color: colors.textMuted }]}>{maskedValue}</Text>
        ) : null}
      </View>
      <StatusBadge status={status} size="sm" />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: {
    padding: 14,
    paddingBottom: 30,
  },
  centerContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingText: {
    fontSize: 12,
    marginTop: 10,
  },
  headerCard: {
    padding: 16,
  },
  avatarRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  empName: {
    fontSize: 17,
    fontWeight: '800',
  },
  empRole: {
    fontSize: 12.5,
    fontWeight: '500',
    marginTop: 2,
  },
  codeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
  },
  empCode: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  dotSeparator: {
    marginHorizontal: 6,
  },
  empDept: {
    fontSize: 11.5,
  },
  kpiRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 14,
    paddingTop: 14,
    borderTopWidth: 1,
  },
  kpiBox: {
    flex: 1,
    borderRadius: 10,
    borderWidth: 1,
    padding: 10,
  },
  kpiLabel: {
    fontSize: 10.5,
    fontWeight: '600',
  },
  kpiValue: {
    fontSize: 12.5,
    fontWeight: '700',
    marginTop: 2,
  },
  pendingBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
    marginBottom: 12,
  },
  pendingBannerText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  editBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  editBtnText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingVertical: 8,
    borderBottomWidth: 1,
  },
  iconBox: {
    width: 24,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
    marginTop: 2,
  },
  infoLabel: {
    fontSize: 10,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  infoValue: {
    fontSize: 13,
    fontWeight: '500',
    marginTop: 2,
  },
  paidLeaveSummaryWrap: {
    marginTop: 8,
    paddingTop: 10,
    borderTopWidth: 1,
  },
  paidLeaveHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  paidLeaveSourceTag: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  paidLeaveStatsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  paidLeaveStatBox: {
    flex: 1,
    borderRadius: 8,
    borderWidth: 1,
    paddingVertical: 8,
    paddingHorizontal: 8,
    alignItems: 'center',
  },
  docRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  docName: {
    fontSize: 13,
    fontWeight: '600',
  },
  docMasked: {
    fontSize: 11,
    marginTop: 2,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  modalSubtitle: {
    fontSize: 11.5,
    marginTop: 2,
  },
  selectLabel: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    marginBottom: 6,
  },
  fieldSelector: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 14,
  },
  fieldPill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
  },
  fieldPillText: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  subGroupTitle: {
    fontSize: 12.5,
    fontWeight: '700',
    marginBottom: 8,
    marginTop: 4,
  },
  switchLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  switchLabelText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  exemptBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 8,
    padding: 10,
  },
  proofCard: {
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
  },
  proofHint: {
    fontSize: 11,
    marginBottom: 10,
  },
  proofBtnsRow: {
    flexDirection: 'row',
  },
  attachedFileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginTop: 10,
    gap: 8,
  },
  attachedFileName: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
  },
  modalActions: {
    flexDirection: 'row',
    marginTop: 6,
  },
});
