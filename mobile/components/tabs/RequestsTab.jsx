import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  RefreshControl,
  TouchableOpacity,
  AppState,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import {
  getMyRequests,
  submitRequest,
  cancelRequest,
  requestCancelApproved,
  getSettings,
  getAllHolidays,
  getPermissionQuota,
} from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { useDialog } from '../../context/DialogContext';
import { SpotlightTarget } from '../../context/TutorialContext';
import useResponsive from '../../utils/responsive';
import { getCachedData, setCachedData } from '../../utils/cache';
import { computeUnseenRequestCount, markRequestsSeen } from '../../utils/requestSeen';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import StatusBadge from '../../components/ui/StatusBadge';
import Skeleton from '../../components/ui/Skeleton';
import DatePickerField from '../../components/ui/DatePickerField';
import TimePickerField from '../../components/ui/TimePickerField';
import KeyboardAwareModal from '../../components/common/KeyboardAwareModal';
import { formatDate, toYMD } from '../../utils/dateUtils';
import { format24To12Hour } from '../../utils/formatTime';

const REQUEST_TYPES = [
  { id: 'leave', label: 'Absent', icon: 'calendar' },
  { id: 'half_day', label: 'Half-Day', icon: 'sun' },
  { id: 'permission', label: 'Permission', icon: 'clock' },
];

const LEAVE_PURPOSES = [
  'Medical / Health Issue',
  'Exam Purpose Leave',
  'Personal / Family Event',
  'Emergency Leave',
  'Other',
];

function countWords(str) {
  if (!str) return 0;
  return str.trim().split(/\s+/).filter(Boolean).length;
}

function formatPermissionDuration(mins) {
  const safeMins = Math.max(0, Math.round(Number(mins) || 0));
  const h = Math.floor(safeMins / 60);
  const m = safeMins % 60;
  return `${h > 0 ? `${h} hr${h > 1 ? 's' : ''} ` : ''}${m > 0 ? `${m} min${m > 1 ? 's' : ''}` : ''}`.trim() || '0 mins';
}

function formatMinsToHHMM(mins) {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function calculateWorkingDays(sDate, eDate, holidaysList = []) {
  if (!sDate) return null;
  const e = eDate || sDate;
  const start = new Date(`${sDate}T00:00:00`);
  const end = new Date(`${e}T00:00:00`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || start > end) return null;

  const holMap = {};
  (holidaysList || []).forEach((h) => {
    if (h.is_enabled === false) return;
    const d = String(h.holiday_date || h.date || '').split('T')[0];
    if (d) holMap[d] = h;
  });

  let workingDays = 0;
  let sundays = 0;
  let hols = 0;
  const iter = new Date(start);
  while (iter <= end) {
    const ymd = toYMD(iter);
    if (iter.getDay() === 0) sundays++;
    else if (holMap[ymd]) hols++;
    else workingDays++;
    iter.setDate(iter.getDate() + 1);
  }
  return { workingDays, sundays, hols, totalDays: workingDays + sundays + hols };
}

function getNonWorkingDayReason(ymd, holidaysList = []) {
  if (!ymd) return null;
  const d = new Date(`${ymd}T00:00:00`);
  if (Number.isNaN(d.getTime())) return null;
  if (d.getDay() === 0) {
    return `${formatDate(ymd)} is a Sunday. Requests cannot be applied on Sundays.`;
  }
  const hol = (holidaysList || []).find((h) => {
    if (h.is_enabled === false) return false;
    const hDate = String(h.holiday_date || h.date || '').split('T')[0];
    return hDate === ymd;
  });
  if (hol) {
    const hType = hol.holiday_type || 'Holiday';
    const hTitle = hol.holiday_title ? ` (${String(hol.holiday_title).trim()})` : '';
    return `${formatDate(ymd)} is an ${hType}${hTitle}. Requests cannot be applied on holidays.`;
  }
  return null;
}

function formatStepDateTime(ts) {
  if (!ts) return 'Pending';
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return String(ts);
  return d.toLocaleString('en-US', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
}

function getTypeLabel(type) {
  if (type === 'leave') return 'Absent';
  if (type === 'half_day') return 'Half-Day';
  if (type === 'permission') return 'Permission';
  if (type === 'cancel_request') return 'Cancel Request';
  return String(type || 'Request').replace(/_/g, ' ');
}

function getTypeBadgeStyle(type) {
  if (type === 'leave') return { bg: '#FFF1F2', text: '#BE123C', border: '#FECDD3' };
  if (type === 'half_day') return { bg: '#FEF3C7', text: '#B45309', border: '#FDE68A' };
  if (type === 'permission') return { bg: '#E0F2FE', text: '#0369A1', border: '#BAE6FD' };
  if (type === 'cancel_request') return { bg: '#F3E8FF', text: '#7E22CE', border: '#E9D5FF' };
  return { bg: '#F1F5F9', text: '#334155', border: '#CBD5E1' };
}

function formatActorRoleLabel(role) {
  const r = String(role || '').toLowerCase().trim();
  if (r === 'hr') return 'HR';
  if (r === 'admin' || r === 'super_admin') return 'Admin';
  if (r === 'employee') return 'Employee';
  return r ? r.toUpperCase() : 'Reviewer';
}

function WorkflowStepper({ request, linkedCancel, colors }) {
  const rawStatus = String(request?.status || 'pending').toLowerCase();
  const isRejected = rawStatus === 'rejected';
  const isCancelled = rawStatus === 'cancelled';
  const isApproved = rawStatus === 'approved';
  const logs = Array.isArray(request?.audit_logs) ? request.audit_logs : [];

  const submitLog = logs.find((l) => l.action === 'submitted' || l.action === 'cancel_requested');
  const reviewLog = logs
    .slice()
    .reverse()
    .find((l) => !['submitted', 'cancel_requested', 'cancelled_by_admin'].includes(l.action));

  const steps = [
    {
      id: 'submitted',
      label: request?.request_type === 'cancel_request' ? 'Cancel Requested' : 'Submitted',
      state: 'completed',
      actorName: submitLog?.actor_name || request?.employee_name || 'Employee',
      actorRole: 'Employee',
      timestamp: submitLog?.timestamp || request?.created_at,
      comments: submitLog?.comments || '',
    },
  ];

  if (isApproved || (isCancelled && reviewLog)) {
    steps.push({
      id: 'review',
      label: 'Admin / HR Approved',
      state: 'completed',
      actorName: reviewLog?.actor_name || request?.reviewed_by_name || 'Admin / HR',
      actorRole: formatActorRoleLabel(reviewLog?.actor_role || request?.reviewed_by_role),
      timestamp: reviewLog?.timestamp || request?.reviewed_at,
      comments: reviewLog?.comments || request?.review_comments || '',
    });
  } else if (isRejected) {
    steps.push({
      id: 'review',
      label: 'Admin / HR Rejected',
      state: 'rejected',
      actorName: reviewLog?.actor_name || request?.reviewed_by_name || 'Admin / HR',
      actorRole: formatActorRoleLabel(reviewLog?.actor_role || request?.reviewed_by_role),
      timestamp: reviewLog?.timestamp || request?.reviewed_at,
      comments: reviewLog?.comments || request?.review_comments || '',
    });
  } else if (isCancelled && !linkedCancel) {
    const cancelLog = logs.slice().reverse().find((l) => l.action === 'withdrawn_by_employee' || l.action === 'cancelled_by_admin');
    steps.push({
      id: 'cancelled',
      label: cancelLog?.action === 'cancelled_by_admin' ? 'Cancelled (Approved)' : 'Withdrawn',
      state: 'cancelled',
      actorName: cancelLog?.actor_name || request?.employee_name || 'Employee',
      actorRole: formatActorRoleLabel(cancelLog?.actor_role || 'employee'),
      timestamp: cancelLog?.timestamp || request?.updated_at,
      comments: cancelLog?.comments || '',
    });
  } else if (!isCancelled) {
    steps.push({
      id: 'review',
      label: 'Admin / HR Verification',
      state: 'current',
      actorName: 'Awaiting Admin or HR review',
      actorRole: 'Pending',
      timestamp: null,
      comments: '',
    });
  }

  // Join linked Cancel Request (pending / approved / rejected) directly to the last dot and line
  if (linkedCancel) {
    const cStatus = String(linkedCancel.status || 'pending').toLowerCase();
    if (cStatus === 'pending') {
      steps.push({
        id: 'cancel_pending',
        label: `Cancel Request Pending (${linkedCancel.request_number})`,
        state: 'current',
        actorName: 'Waiting for Admin / HR verification',
        actorRole: 'Pending',
        timestamp: linkedCancel.created_at,
        comments: linkedCancel.description || '',
      });
    } else if (cStatus === 'approved') {
      steps.push({
        id: 'cancel_approved',
        label: `Cancelled (${linkedCancel.request_number})`,
        state: 'cancelled',
        actorName: linkedCancel.reviewed_by_name || 'Admin / HR',
        actorRole: formatActorRoleLabel(linkedCancel.reviewed_by_role || 'admin'),
        timestamp: linkedCancel.reviewed_at || linkedCancel.updated_at,
        comments: linkedCancel.review_comments || linkedCancel.description || '',
      });
    } else if (cStatus === 'rejected') {
      steps.push({
        id: 'cancel_rejected',
        label: `Cancel Rejected (${linkedCancel.request_number})`,
        state: 'rejected',
        actorName: linkedCancel.reviewed_by_name || 'Admin / HR',
        actorRole: formatActorRoleLabel(linkedCancel.reviewed_by_role || 'admin'),
        timestamp: linkedCancel.reviewed_at || linkedCancel.updated_at,
        comments: linkedCancel.review_comments || '',
      });
    }
  }

  return (
    <View style={{ marginTop: 8 }}>
      {steps.map((step, idx) => {
        const isLast = idx === steps.length - 1;
        const dotColor =
          step.state === 'completed'
            ? '#10B981'
            : step.state === 'rejected'
              ? '#EF4444'
              : step.state === 'cancelled'
                ? '#64748B'
                : colors.primaryBlue;

        return (
          <View key={step.id} style={styles.stepRow}>
            <View style={styles.stepTrackCol}>
              <View
                style={[
                  styles.stepDot,
                  {
                    backgroundColor: step.state === 'current' ? colors.surface : dotColor,
                    borderColor: dotColor,
                    borderWidth: step.state === 'current' ? 2.5 : 0,
                  },
                ]}
              >
                {step.state === 'completed' && <Feather name="check" size={11} color="#FFF" />}
                {step.state === 'rejected' && <Feather name="x" size={11} color="#FFF" />}
                {step.state === 'cancelled' && <Feather name="slash" size={10} color="#FFF" />}
                {step.state === 'current' && (
                  <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: dotColor }} />
                )}
              </View>
              {!isLast && (
                <View
                  style={[
                    styles.stepLine,
                    { backgroundColor: step.state === 'completed' ? '#10B981' : colors.border },
                  ]}
                />
              )}
            </View>
            <View style={[styles.stepBody, !isLast && { paddingBottom: 16 }]}>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 4 }}>
                <Text style={{ fontSize: 13, fontWeight: '700', color: colors.text, flexShrink: 1, paddingRight: 6 }}>
                  {step.label}
                </Text>
                <Text style={{ fontSize: 11, color: colors.textMuted, flexShrink: 0 }}>
                  {step.timestamp ? formatStepDateTime(step.timestamp) : 'In Progress'}
                </Text>
              </View>
              <Text style={{ fontSize: 12, color: colors.textSecondary, marginTop: 2 }}>
                {step.actorName} • {step.actorRole}
              </Text>
              {step.comments ? (
                <Text style={{ fontSize: 12, color: colors.textMuted, marginTop: 3, fontStyle: 'italic' }}>
                  "{step.comments}"
                </Text>
              ) : null}
            </View>
          </View>
        );
      })}
    </View>
  );
}

export default function RequestsTab({ isActive = false }) {
  const { user, setPendingCount } = useAuth();
  const { colors } = useTheme();
  const { showAlert, showConfirm } = useDialog();
  const { isSmallPhone, horizontalPadding, containerStyle } = useResponsive();

  const todayStr = useMemo(() => toYMD(new Date()), []);

  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [companySettings, setCompanySettings] = useState(null);
  const [holidays, setHolidays] = useState([]);

  // Apply modal state
  const [showApplyModal, setShowApplyModal] = useState(false);
  const [requestType, setRequestType] = useState('leave');
  const [durationMode, setDurationMode] = useState('single');
  const [startDate, setStartDate] = useState(todayStr);
  const [endDate, setEndDate] = useState(todayStr);
  const [permDate, setPermDate] = useState(todayStr);
  const [permQuota, setPermQuota] = useState(null);
  const [loadingPermQuota, setLoadingPermQuota] = useState(false);
  const [unavailableFromTime, setUnavailableFromTime] = useState('09:00');
  const [unavailableToTime, setUnavailableToTime] = useState('13:30');
  const [fromTime, setFromTime] = useState('09:00');
  const [toTime, setToTime] = useState('11:00');
  const [purpose, setPurpose] = useState('');
  const [customPurpose, setCustomPurpose] = useState('');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [applyErrors, setApplyErrors] = useState({});

  // Detail, Withdraw & Cancel modal state
  const [detailRequest, setDetailRequest] = useState(null);
  const [withdrawTarget, setWithdrawTarget] = useState(null);
  const [withdrawReason, setWithdrawReason] = useState('');
  const [submittingWithdraw, setSubmittingWithdraw] = useState(false);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelReason, setCancelReason] = useState('');
  const [submittingCancel, setSubmittingCancel] = useState(false);

  // Filter state
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  const applyScrollRef = useRef(null);
  const applyFieldYRef = useRef({});
  const isActiveRef = useRef(isActive);
  useEffect(() => {
    isActiveRef.current = isActive;
  }, [isActive]);

  const registerFieldY = (key) => (e) => {
    applyFieldYRef.current[key] = e?.nativeEvent?.layout?.y || 0;
  };

  const scrollToApplyField = (key) => {
    const y = applyFieldYRef.current[key];
    if (y !== undefined && applyScrollRef.current?.scrollTo) {
      applyScrollRef.current.scrollTo({ y: Math.max(0, y - 16), animated: true });
    }
  };

  const fetchAllData = useCallback(async ({ silent = false } = {}) => {
    try {
      if (!silent) setLoading(true);
      const [reqRes, setRes, holRes] = await Promise.all([
        getMyRequests().catch(() => ({ data: { requests: [] } })),
        getSettings().catch(() => ({ data: { settings: null } })),
        getAllHolidays().catch(() => ({ data: { holidays: [] } })),
      ]);

      const list = reqRes.data?.requests || [];
      setRequests(list);
      if (setRes.data?.settings) {
        const s = setRes.data.settings;
        setCompanySettings(s);
        const oStart = s?.workingHours?.officeStartTime || '09:00';
        const oEnd = s?.workingHours?.officeEndTime || '18:00';
        const [sH, sM] = oStart.split(':').map(Number);
        const [eH, eM] = oEnd.split(':').map(Number);
        const startMins = sH * 60 + (sM || 0);
        const endMins = eH * 60 + (eM || 0);
        const halfMins = Math.round(Math.max(0, endMins - startMins) / 2);
        setUnavailableFromTime(oStart);
        setUnavailableToTime(formatMinsToHHMM(startMins + halfMins));
      }
      if (holRes.data?.holidays) {
        setHolidays(holRes.data.holidays);
      }

      if (user) {
        await setCachedData(user, 'my_requests_v1', list);
        if (isActiveRef.current) {
          await markRequestsSeen(user, list);
          setPendingCount(0);
        } else {
          const unseen = await computeUnseenRequestCount(user, list);
          setPendingCount(unseen);
        }
      }
    } catch {
      // handled gracefully
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [user, setPendingCount]);

  useEffect(() => {
    (async () => {
      if (user) {
        const cached = await getCachedData(user, 'my_requests_v1', 0);
        if (Array.isArray(cached) && cached.length > 0) {
          setRequests(cached);
          setLoading(false);
        }
      }
      fetchAllData({ silent: false });
    })();
  }, [user, fetchAllData]);

  useEffect(() => {
    if (isActive) {
      fetchAllData({ silent: true });
    }
  }, [isActive, fetchAllData]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active' && isActiveRef.current) {
        fetchAllData({ silent: true });
      }
    });
    return () => sub.remove();
  }, [fetchAllData]);

  useEffect(() => {
    if (!showApplyModal || requestType !== 'permission') return;
    const dStr = permDate || todayStr;
    const [yStr, mStr] = dStr.split('-');
    let active = true;
    setLoadingPermQuota(true);
    getPermissionQuota(Number(mStr), Number(yStr))
      .then((res) => {
        if (active && res.data?.success) setPermQuota(res.data);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingPermQuota(false);
      });
    return () => {
      active = false;
    };
  }, [showApplyModal, requestType, permDate, todayStr]);

  const officeStart = companySettings?.workingHours?.officeStartTime || '09:00';
  const officeEnd = companySettings?.workingHours?.officeEndTime || '18:00';
  const [oSh, oSm] = officeStart.split(':').map(Number);
  const [oEh, oEm] = officeEnd.split(':').map(Number);
  const officeStartMins = oSh * 60 + (oSm || 0);
  const officeEndMins = oEh * 60 + (oEm || 0);
  const totalShiftMins = Math.max(0, officeEndMins - officeStartMins);
  const halfDayMins = Math.round(totalShiftMins / 2);
  const halfDayHours = (halfDayMins / 60).toFixed(1).replace('.0', '');

  const morningHalfStart = officeStart;
  const morningHalfEnd = formatMinsToHHMM(officeStartMins + halfDayMins);
  const eveningHalfStart = formatMinsToHHMM(officeEndMins - halfDayMins);
  const eveningHalfEnd = officeEnd;

  const wordCount = countWords(description);
  const isWordLimitExceeded = wordCount > 30;

  const effectiveEndDateForStats = durationMode === 'single' ? startDate : endDate || startDate;
  const workingStats = calculateWorkingDays(startDate, effectiveEndDateForStats, holidays);

  const getHalfDayValidation = () => {
    if (!unavailableFromTime || !unavailableToTime || !/^\d{2}:\d{2}$/.test(unavailableFromTime) || !/^\d{2}:\d{2}$/.test(unavailableToTime)) {
      return { valid: false, message: 'Select valid 12-hour From and To times.' };
    }
    const [fh, fm] = unavailableFromTime.split(':').map(Number);
    const [th, tm] = unavailableToTime.split(':').map(Number);
    const startM = fh * 60 + (fm || 0);
    const endM = th * 60 + (tm || 0);
    const dur = endM - startM;
    if (dur <= 0) {
      return { valid: false, message: 'Unavailable To Time must be later than From Time.' };
    }
    if (startM < officeStartMins || endM > officeEndMins) {
      return {
        valid: false,
        message: `Unavailable window falls outside office hours (${format24To12Hour(officeStart)} – ${format24To12Hour(officeEnd)}).`,
      };
    }
    const isMorning = startM === officeStartMins && endM === officeStartMins + halfDayMins;
    const isEvening = endM === officeEndMins && startM === officeEndMins - halfDayMins;
    if (dur !== halfDayMins || (!isMorning && !isEvening)) {
      return {
        valid: false,
        message: `Half-day must match Morning (${format24To12Hour(morningHalfStart)}–${format24To12Hour(morningHalfEnd)}) or Evening (${format24To12Hour(eveningHalfStart)}–${format24To12Hour(eveningHalfEnd)}) (${halfDayHours} hrs).`,
      };
    }
    return { valid: true, message: `Valid half-day schedule: ${halfDayHours} hours.` };
  };

  const getPermissionValidation = () => {
    if (!fromTime || !toTime || !/^\d{2}:\d{2}$/.test(fromTime) || !/^\d{2}:\d{2}$/.test(toTime)) {
      return { valid: false, message: 'Select valid 12-hour From and To times.' };
    }
    const [fh, fm] = fromTime.split(':').map(Number);
    const [th, tm] = toTime.split(':').map(Number);
    const startM = fh * 60 + (fm || 0);
    const endM = th * 60 + (tm || 0);
    const dur = endM - startM;
    if (dur <= 0) {
      return { valid: false, message: 'To Time must be later than From Time.' };
    }
    if (startM < officeStartMins || endM > officeEndMins) {
      return {
        valid: false,
        message: `Permission falls outside office hours (${format24To12Hour(officeStart)} – ${format24To12Hour(officeEnd)}).`,
      };
    }
    const monthlyLimitMins =
      permQuota?.limitMinutes ??
      companySettings?.permissions?.monthlyPermissionLimitMinutes ??
      companySettings?.workingHours?.monthlyPermissionLimitMinutes ??
      240;
    const remainingMins = permQuota?.remainingMinutes ?? monthlyLimitMins;
    if (dur > remainingMins) {
      return {
        valid: false,
        message: `Requested ${formatPermissionDuration(dur)} exceeds your remaining time (${formatPermissionDuration(remainingMins)} left).`,
      };
    }
    return { valid: true, message: '' };
  };

  const resetForm = () => {
    setDurationMode('single');
    setStartDate(todayStr);
    setEndDate(todayStr);
    setPermDate(todayStr);
    setPurpose('');
    setCustomPurpose('');
    setDescription('');
    setApplyErrors({});
  };

  const handleSubmit = async () => {
    const nextErrors = {};
    let firstScrollKey = null;

    const effectivePurpose =
      purpose === 'Other' && customPurpose.trim() ? customPurpose.trim() : purpose.trim();

    let payloadDetails = {};
    let requestTitle = '';

    if (requestType === 'leave') {
      const sDate = startDate.trim();
      const eDate = durationMode === 'single' ? sDate : (endDate || startDate).trim();
      if (!sDate || !eDate) {
        nextErrors.dates = durationMode === 'single' ? 'Date is required.' : 'From Date and To Date are required.';
        firstScrollKey = firstScrollKey || 'dates';
      } else if (sDate < todayStr || eDate < todayStr) {
        nextErrors.dates = 'Past dates cannot be selected. Please select today or a future date.';
        firstScrollKey = firstScrollKey || 'dates';
      } else if (durationMode === 'multiple' && eDate <= sDate) {
        nextErrors.dates = 'To Date must be after From Date. Use 1 Day for a single day.';
        firstScrollKey = firstScrollKey || 'dates';
      } else if (eDate < sDate) {
        nextErrors.dates = 'To Date cannot be earlier than From Date.';
        firstScrollKey = firstScrollKey || 'dates';
      } else {
        const stats = calculateWorkingDays(sDate, eDate, holidays);
        if (stats && stats.workingDays === 0) {
          nextErrors.dates =
            durationMode === 'single'
              ? getNonWorkingDayReason(sDate, holidays) || `${formatDate(sDate)} is a Sunday or holiday. Request cannot be applied.`
              : `Selected range contains only Sundays, office holidays, or government holidays.`;
          firstScrollKey = firstScrollKey || 'dates';
        }
      }

      if (!effectivePurpose) {
        nextErrors.purpose = 'Please select or enter the purpose.';
        firstScrollKey = firstScrollKey || 'purpose';
      }

      if (!nextErrors.dates && !nextErrors.purpose) {
        const stats = calculateWorkingDays(sDate, eDate, holidays);
        payloadDetails = {
          days_count: stats ? stats.workingDays : 1,
          date: sDate,
          start_date: sDate,
          end_date: eDate,
          purpose: effectivePurpose,
        };
        requestTitle = `Absent Request: ${effectivePurpose}`;
      }
    } else if (requestType === 'half_day') {
      const sDate = startDate.trim();
      const eDate = durationMode === 'single' ? sDate : (endDate || startDate).trim();
      if (!sDate || !eDate || sDate < todayStr || eDate < todayStr || eDate < sDate || (durationMode === 'multiple' && eDate <= sDate)) {
        nextErrors.dates =
          durationMode === 'single'
            ? 'Please select today or a future date.'
            : 'Please select a To Date strictly after From Date.';
        firstScrollKey = firstScrollKey || 'dates';
      } else {
        const stats = calculateWorkingDays(sDate, eDate, holidays);
        if (stats && stats.workingDays === 0) {
          nextErrors.dates =
            durationMode === 'single'
              ? getNonWorkingDayReason(sDate, holidays) || `${formatDate(sDate)} is a Sunday or holiday.`
              : 'Selected date(s) contain only Sundays, office holidays, or government holidays.';
          firstScrollKey = firstScrollKey || 'dates';
        }
      }

      const hdCheck = getHalfDayValidation();
      if (!hdCheck.valid) {
        nextErrors.halfDay = hdCheck.message;
        firstScrollKey = firstScrollKey || 'halfDaySection';
      }
      if (!purpose.trim()) {
        nextErrors.halfDayPurpose = 'Please specify the purpose of your half-day request.';
        firstScrollKey = firstScrollKey || 'halfDayPurpose';
      }

      if (!nextErrors.dates && !nextErrors.halfDay && !nextErrors.halfDayPurpose) {
        const stats = calculateWorkingDays(sDate, eDate, holidays);
        payloadDetails = {
          days_count: stats ? stats.workingDays : 1,
          date: sDate,
          start_date: sDate,
          end_date: eDate,
          unavailable_from_time: unavailableFromTime,
          unavailable_to_time: unavailableToTime,
          purpose: purpose.trim(),
        };
        requestTitle = `Half-Day Request: ${purpose.trim()}`;
      }
    } else if (requestType === 'permission') {
      const pDate = permDate.trim();
      if (!pDate || pDate < todayStr) {
        nextErrors.permDate = 'Please select today or a future permission date.';
        firstScrollKey = firstScrollKey || 'permDate';
      } else {
        const stats = calculateWorkingDays(pDate, pDate, holidays);
        if (stats && stats.workingDays === 0) {
          nextErrors.permDate = getNonWorkingDayReason(pDate, holidays) || `${formatDate(pDate)} is a Sunday or holiday. Permission cannot be applied.`;
          firstScrollKey = firstScrollKey || 'permDate';
        }
      }

      const pCheck = getPermissionValidation();
      if (!pCheck.valid) {
        nextErrors.permission = pCheck.message;
        firstScrollKey = firstScrollKey || 'permWindow';
      }
      if (!purpose.trim()) {
        nextErrors.permPurpose = 'Please enter the purpose for permission.';
        firstScrollKey = firstScrollKey || 'permPurpose';
      }

      if (!nextErrors.permDate && !nextErrors.permission && !nextErrors.permPurpose) {
        const [fh, fm] = fromTime.split(':').map(Number);
        const [th, tm] = toTime.split(':').map(Number);
        const hrsNeeded = (((th * 60 + tm) - (fh * 60 + fm)) / 60).toFixed(2);
        payloadDetails = {
          date: pDate,
          start_date: pDate,
          end_date: pDate,
          from_time: fromTime,
          to_time: toTime,
          hours_needed: hrsNeeded,
          purpose: purpose.trim(),
        };
        requestTitle = `Permission Request: ${purpose.trim()}`;
      }
    }

    if (!description.trim()) {
      nextErrors.description = 'Please provide a brief body explanation.';
      firstScrollKey = firstScrollKey || 'description';
    } else if (isWordLimitExceeded) {
      nextErrors.description = `Body content must not exceed 30 words (currently ${wordCount} words).`;
      firstScrollKey = firstScrollKey || 'description';
    }

    if (Object.keys(nextErrors).length > 0) {
      setApplyErrors(nextErrors);
      if (firstScrollKey) scrollToApplyField(firstScrollKey);
      return;
    }
    setApplyErrors({});

    try {
      setSubmitting(true);
      const res = await submitRequest({
        request_type: requestType,
        title: requestTitle,
        description: description.trim(),
        request_details: payloadDetails,
      });

      if (res.data?.success) {
        setShowApplyModal(false);
        resetForm();
        fetchAllData({ silent: true });
        showAlert({
          type: 'success',
          title: 'Request Submitted',
          message: `Request ${res.data?.request?.request_number || ''} submitted to Admin & HR for verification!`,
        });
      } else {
        showAlert({
          type: 'error',
          title: 'Submission Failed',
          message: res.data?.message || 'Could not submit request.',
        });
      }
    } catch (e) {
      showAlert({
        type: 'error',
        title: 'Submission Error',
        message: e.response?.data?.message || e.message || 'Server error submitting request.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitWithdraw = async () => {
    if (!withdrawTarget) return;
    if (!withdrawReason.trim()) {
      showAlert({ type: 'error', title: 'Reason Required', message: 'Please enter a reason for withdrawing this request.' });
      return;
    }
    try {
      setSubmittingWithdraw(true);
      const res = await cancelRequest(withdrawTarget.id, withdrawReason.trim());
      if (res.data?.success) {
        const num = withdrawTarget.request_number;
        setWithdrawTarget(null);
        setWithdrawReason('');
        setDetailRequest(null);
        fetchAllData({ silent: true });
        showAlert({ type: 'success', title: 'Withdrawn', message: `${num} has been withdrawn.` });
      } else {
        showAlert({ type: 'error', title: 'Failed', message: res.data?.message || 'Could not withdraw request.' });
      }
    } catch (err) {
      showAlert({ type: 'error', title: 'Error', message: err.response?.data?.message || 'Could not withdraw request.' });
    } finally {
      setSubmittingWithdraw(false);
    }
  };

  const handleSubmitCancelApproved = async () => {
    if (!cancelTarget) return;
    if (!cancelReason.trim()) {
      showAlert({ type: 'error', title: 'Reason Required', message: 'Please enter a reason for cancellation.' });
      return;
    }
    try {
      setSubmittingCancel(true);
      const res = await requestCancelApproved(cancelTarget.id, cancelReason.trim());
      if (res.data?.success) {
        setCancelTarget(null);
        setCancelReason('');
        setDetailRequest(null);
        fetchAllData({ silent: true });
        showAlert({
          type: 'success',
          title: 'Cancel Request Submitted',
          message: res.data.message || 'Submitted to Admin & HR for verification.',
        });
      } else {
        showAlert({ type: 'error', title: 'Failed', message: res.data?.message || 'Could not submit cancel request.' });
      }
    } catch (err) {
      showAlert({
        type: 'error',
        title: 'Cancellation Not Allowed',
        message: err.response?.data?.message || 'Unable to submit cancel request.',
      });
    } finally {
      setSubmittingCancel(false);
    }
  };

  const canCancelApprovedRequest = (reqItem) => {
    if (!reqItem || reqItem.status !== 'approved' || reqItem.request_type === 'cancel_request') {
      return { allowed: false, reason: '' };
    }
    const hasPendingCancel = (requests || []).some(
      (r) =>
        r.request_type === 'cancel_request' &&
        r.status === 'pending' &&
        Number(r.request_details?.parent_request_id) === Number(reqItem.id)
    );
    if (hasPendingCancel) {
      return { allowed: false, reason: 'A cancellation request is already pending Admin/HR verification.' };
    }

    const det = reqItem.request_details || {};
    const endD = String(det.end_date || det.start_date || det.date || '').slice(0, 10);
    if (!endD) return { allowed: false, reason: '' };

    const now = new Date();
    const nowYmd = toYMD(now);
    const nowMins = now.getHours() * 60 + now.getMinutes();
    const cutoffMins = Math.max(0, officeStartMins - 60);
    const cutoffStr = format24To12Hour(formatMinsToHHMM(cutoffMins));

    if (endD < nowYmd || (endD === nowYmd && nowMins >= cutoffMins)) {
      return {
        allowed: false,
        reason: `Cancellation closed (must be submitted at least 1 hour before office start time: ${cutoffStr}).`,
      };
    }
    return { allowed: true, reason: '' };
  };

  const filteredRequests = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return (requests || []).filter((r) => {
      const st = String(r.status || 'pending').toLowerCase();
      if (statusFilter !== 'all' && st !== statusFilter) return false;
      if (q) {
        const hay = `${r.request_number || ''} ${r.title || ''} ${r.request_type || ''} ${r.description || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [requests, statusFilter, searchQuery]);

  const counts = useMemo(() => {
    const all = requests || [];
    return {
      all: all.length,
      pending: all.filter((r) => r.status === 'pending').length,
      approved: all.filter((r) => r.status === 'approved').length,
      rejected: all.filter((r) => r.status === 'rejected').length,
    };
  }, [requests]);

  const hdVal = requestType === 'half_day' ? getHalfDayValidation() : null;
  const pVal = requestType === 'permission' ? getPermissionValidation() : null;
  const detailCancelInfo = detailRequest ? canCancelApprovedRequest(detailRequest) : { allowed: false, reason: '' };
  const detailLinkedCancel = detailRequest
    ? (requests || []).find(
        (r) =>
          r.request_type === 'cancel_request' &&
          Number(r.request_details?.parent_request_id) === Number(detailRequest.id)
      ) || null
    : null;

  const monthlyLimitMins =
    permQuota?.limitMinutes ??
    companySettings?.permissions?.monthlyPermissionLimitMinutes ??
    companySettings?.workingHours?.monthlyPermissionLimitMinutes ??
    240;
  const remainingMins = permQuota?.remainingMinutes ?? monthlyLimitMins;
  const lateUsedMins = permQuota?.countedLateMinutes ?? 0;
  const permUsedMins = (permQuota?.permissionMinutes ?? 0) + (permQuota?.pendingMinutes ?? 0);

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <ScrollView
        contentContainerStyle={[styles.scrollContent, { paddingHorizontal: horizontalPadding }, containerStyle]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              fetchAllData({ silent: true });
            }}
            colors={[colors.primaryBlue]}
          />
        }
        showsVerticalScrollIndicator={false}
      >
        {/* Top Action Banner */}
        <Card style={{ marginBottom: 14 }}>
          <View style={styles.headerRow}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.headerTitle, { color: colors.text }]}>Requests Hub</Text>
              <Text style={[styles.headerSub, { color: colors.textSecondary }]}>
                Apply for Absent, Half-Day, or Permission
              </Text>
            </View>
            <SpotlightTarget id="requests_apply">
              <TouchableOpacity
                onPress={() => {
                  resetForm();
                  setShowApplyModal(true);
                }}
                style={[styles.applyBtn, { backgroundColor: '#F1F5F9', borderWidth: 1, borderColor: '#CBD5E1' }]}
                activeOpacity={0.85}
              >
                <Feather name="plus" size={16} color="#0F172A" />
                <Text style={[styles.applyBtnText, { color: '#0F172A' }]}>Apply</Text>
              </TouchableOpacity>
            </SpotlightTarget>
          </View>
        </Card>

        {/* Search */}
        <Input
          placeholder="Search by request #, title, or reason..."
          value={searchQuery}
          onChangeText={setSearchQuery}
          leftIcon="search"
          containerStyle={{ marginBottom: 10 }}
        />

        {/* Status Filters (wrapped cleanly so nothing clips on screen edge) */}
        <View style={styles.filterWrap}>
          {[
            { id: 'all', label: `All (${counts.all})` },
            { id: 'pending', label: `Pending (${counts.pending})` },
            { id: 'approved', label: `Approved (${counts.approved})` },
            { id: 'rejected', label: `Rejected (${counts.rejected})` },
          ].map((f) => {
            const active = statusFilter === f.id;
            return (
              <TouchableOpacity
                key={f.id}
                onPress={() => setStatusFilter(f.id)}
                style={[
                  styles.filterChip,
                  {
                    backgroundColor: active ? '#E2E8F0' : colors.surface,
                    borderColor: active ? '#94A3B8' : colors.border,
                  },
                ]}
              >
                <Text style={{ fontSize: 11.5, fontWeight: '700', color: active ? '#0F172A' : colors.textSecondary }}>
                  {f.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Request List */}
        {loading ? (
          <View style={{ gap: 10 }}>
            <Skeleton height={96} borderRadius={14} />
            <Skeleton height={96} borderRadius={14} />
            <Skeleton height={96} borderRadius={14} />
          </View>
        ) : filteredRequests.length === 0 ? (
          <Card style={{ alignItems: 'center', paddingVertical: 36 }}>
            <Feather name="inbox" size={34} color={colors.textMuted} />
            <Text style={[styles.emptyTitle, { color: colors.text }]}>No Requests Found</Text>
            <Text style={[styles.emptySub, { color: colors.textSecondary }]}>
              Tap "+ Apply" above to submit an Absent, Half-Day, or Permission request.
            </Text>
          </Card>
        ) : (
          filteredRequests.map((item) => {
            const det = item.request_details || {};
            const dateLabel =
              det.start_date && det.end_date && det.start_date !== det.end_date
                ? `${formatDate(det.start_date)} – ${formatDate(det.end_date)}`
                : formatDate(det.start_date || det.date || item.created_at);
            const timeLabel =
              item.request_type === 'half_day' && det.unavailable_from_time
                ? `${format24To12Hour(det.unavailable_from_time)} – ${format24To12Hour(det.unavailable_to_time)}`
                : item.request_type === 'permission' && det.from_time
                  ? `${format24To12Hour(det.from_time)} – ${format24To12Hour(det.to_time)}`
                  : null;

            return (
              <TouchableOpacity
                key={item.id}
                onPress={() => setDetailRequest(item)}
                activeOpacity={0.85}
                style={{ marginBottom: 10 }}
              >
                <Card>
                  <View style={styles.cardTopRow}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                      {(() => {
                        const badge = getTypeBadgeStyle(item.request_type);
                        return (
                          <View style={[styles.typePill, { backgroundColor: badge.bg, borderWidth: 1, borderColor: badge.border }]}>
                            <Text style={[styles.typePillText, { color: badge.text }]}>
                              {getTypeLabel(item.request_type)}
                            </Text>
                          </View>
                        );
                      })()}
                      <Text style={[styles.reqNum, { color: colors.textMuted }]}>{item.request_number}</Text>
                    </View>
                    <StatusBadge status={item.status} />
                  </View>

                  <Text style={[styles.cardTitle, { color: colors.text }]} numberOfLines={1}>
                    {item.title}
                  </Text>
                  <Text style={[styles.cardDesc, { color: colors.textSecondary }]} numberOfLines={2}>
                    {item.description}
                  </Text>

                  <View style={[styles.cardMetaRow, { borderTopColor: colors.border }]}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                      <Feather name="calendar" size={13} color={colors.textMuted} />
                      <Text style={[styles.metaText, { color: colors.textSecondary }]}>{dateLabel}</Text>
                    </View>
                    {timeLabel ? (
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                        <Feather name="clock" size={13} color={colors.textMuted} />
                        <Text style={[styles.metaText, { color: colors.textSecondary }]}>{timeLabel}</Text>
                      </View>
                    ) : null}
                  </View>
                </Card>
              </TouchableOpacity>
            );
          })
        )}
      </ScrollView>

      {/* APPLY REQUEST MODAL (Uses KeyboardAwareModal's built-in header, scroll, and pinned footer) */}
      <KeyboardAwareModal
        visible={showApplyModal}
        onClose={() => !submitting && setShowApplyModal(false)}
        title="New Request"
        scrollRef={applyScrollRef}
        maxHeight="88%"
        footer={
          <Button
            title={submitting ? 'Submitting...' : 'Submit Request'}
            onPress={handleSubmit}
            loading={submitting}
            disabled={submitting}
            style={{ backgroundColor: '#16A34A' }}
          />
        }
      >
        <View style={{ paddingBottom: 12 }}>
          {/* Request Type Selector */}
          <Text style={[styles.fieldLabel, { color: colors.text, marginTop: 2 }]}>Request Type</Text>
          <View style={styles.typeGrid}>
            {REQUEST_TYPES.map((t) => {
              const selected = requestType === t.id;
              return (
                <TouchableOpacity
                  key={t.id}
                  onPress={() => {
                    setRequestType(t.id);
                    setApplyErrors({});
                  }}
                  style={[
                    styles.typeBtn,
                    {
                      backgroundColor: selected ? '#E2E8F0' : colors.background,
                      borderColor: selected ? '#94A3B8' : colors.border,
                    },
                  ]}
                >
                  <Feather
                    name={t.icon}
                    size={16}
                    color={selected ? '#0F172A' : colors.textSecondary}
                  />
                  <Text
                    style={{
                      fontSize: isSmallPhone ? 12 : 13,
                      fontWeight: '700',
                      color: selected ? '#0F172A' : colors.text,
                    }}
                  >
                    {t.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {/* ABSENT (LEAVE) & HALF-DAY DATES */}
          {(requestType === 'leave' || requestType === 'half_day') && (
            <View onLayout={registerFieldY('dates')}>
              <Text style={[styles.fieldLabel, { color: colors.text }]}>Duration</Text>
              <View style={styles.segmentRow}>
                {[
                  { id: 'single', label: '1 Day' },
                  { id: 'multiple', label: 'Multiple Days' },
                ].map((m) => {
                  const active = durationMode === m.id;
                  return (
                    <TouchableOpacity
                      key={m.id}
                      onPress={() => {
                        setDurationMode(m.id);
                        if (m.id === 'single') setEndDate(startDate);
                        setApplyErrors((p) => ({ ...p, dates: undefined }));
                      }}
                      style={[
                        styles.segmentBtn,
                        {
                          backgroundColor: active ? '#E2E8F0' : colors.background,
                          borderColor: active ? '#94A3B8' : colors.border,
                        },
                      ]}
                    >
                      <Text style={{ fontSize: 13, fontWeight: '700', color: active ? '#0F172A' : colors.textSecondary }}>
                        {m.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <DatePickerField
                label={durationMode === 'single' ? 'Date' : 'From Date'}
                value={startDate}
                minDate={todayStr}
                onChange={(val) => {
                  setStartDate(val);
                  if (durationMode === 'single' || val > endDate) setEndDate(val);
                  setApplyErrors((p) => ({ ...p, dates: undefined }));
                }}
              />

              {durationMode === 'multiple' && (
                <DatePickerField
                  label="To Date"
                  value={endDate}
                  minDate={startDate || todayStr}
                  onChange={(val) => {
                    setEndDate(val);
                    setApplyErrors((p) => ({ ...p, dates: undefined }));
                  }}
                />
              )}

              {workingStats ? (
                workingStats.workingDays === 0 ? (
                  <View style={[styles.infoBanner, { backgroundColor: '#FEF2F2' }]}>
                    <Text style={{ fontSize: 12, fontWeight: '600', color: '#DC2626' }}>
                      {durationMode === 'single'
                        ? getNonWorkingDayReason(startDate, holidays) || 'Selected date is a Sunday or holiday.'
                        : 'Selected range contains only Sundays, office holidays, or government holidays.'}
                    </Text>
                  </View>
                ) : (
                  <View style={[styles.infoBanner, { backgroundColor: '#F1F5F9' }]}>
                    <Text style={{ fontSize: 12, fontWeight: '600', color: '#334155' }}>
                      Working Days: {workingStats.workingDays}
                      {workingStats.sundays > 0 ? ` • Sundays skipped: ${workingStats.sundays}` : ''}
                      {workingStats.hols > 0 ? ` • Holidays skipped: ${workingStats.hols}` : ''}
                    </Text>
                  </View>
                )
              ) : null}

              {applyErrors.dates ? <Text style={styles.errorText}>{applyErrors.dates}</Text> : null}
            </View>
          )}

          {/* ABSENT PURPOSE */}
          {requestType === 'leave' && (
            <View onLayout={registerFieldY('purpose')}>
              <Text style={[styles.fieldLabel, { color: colors.text }]}>Purpose</Text>
              <View style={styles.purposeWrap}>
                {LEAVE_PURPOSES.map((p) => {
                  const active = purpose === p;
                  return (
                    <TouchableOpacity
                      key={p}
                      onPress={() => {
                        setPurpose(p);
                        setApplyErrors((prev) => ({ ...prev, purpose: undefined }));
                      }}
                      style={[
                        styles.purposeChip,
                        {
                          backgroundColor: active ? '#E2E8F0' : colors.background,
                          borderColor: active ? '#94A3B8' : colors.border,
                        },
                      ]}
                    >
                      <Text style={{ fontSize: 12, fontWeight: '600', color: active ? '#0F172A' : colors.text }}>
                        {p}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {purpose === 'Other' && (
                <Input
                  label="Specify Purpose"
                  placeholder="Enter reason..."
                  value={customPurpose}
                  onChangeText={(v) => {
                    setCustomPurpose(v);
                    setApplyErrors((prev) => ({ ...prev, purpose: undefined }));
                  }}
                />
              )}
              {applyErrors.purpose ? <Text style={styles.errorText}>{applyErrors.purpose}</Text> : null}
            </View>
          )}

          {/* HALF-DAY TIME WINDOW & PURPOSE */}
          {requestType === 'half_day' && (
            <View onLayout={registerFieldY('halfDaySection')}>
              <Text style={[styles.fieldLabel, { color: colors.text }]}>Quick Half-Day Preset</Text>
              <View style={styles.segmentRow}>
                <TouchableOpacity
                  onPress={() => {
                    setUnavailableFromTime(morningHalfStart);
                    setUnavailableToTime(morningHalfEnd);
                    setApplyErrors((p) => ({ ...p, halfDay: undefined }));
                  }}
                  style={[
                    styles.segmentBtn,
                    {
                      backgroundColor: unavailableFromTime === morningHalfStart && unavailableToTime === morningHalfEnd ? '#E2E8F0' : colors.background,
                      borderColor: unavailableFromTime === morningHalfStart && unavailableToTime === morningHalfEnd ? '#94A3B8' : colors.border,
                    },
                  ]}
                >
                  <Text style={{ fontSize: 12, fontWeight: '700', color: colors.text }}>
                    Morning ({format24To12Hour(morningHalfStart)}–{format24To12Hour(morningHalfEnd)})
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => {
                    setUnavailableFromTime(eveningHalfStart);
                    setUnavailableToTime(eveningHalfEnd);
                    setApplyErrors((p) => ({ ...p, halfDay: undefined }));
                  }}
                  style={[
                    styles.segmentBtn,
                    {
                      backgroundColor: unavailableFromTime === eveningHalfStart && unavailableToTime === eveningHalfEnd ? '#E2E8F0' : colors.background,
                      borderColor: unavailableFromTime === eveningHalfStart && unavailableToTime === eveningHalfEnd ? '#94A3B8' : colors.border,
                    },
                  ]}
                >
                  <Text style={{ fontSize: 12, fontWeight: '700', color: colors.text }}>
                    Evening ({format24To12Hour(eveningHalfStart)}–{format24To12Hour(eveningHalfEnd)})
                  </Text>
                </TouchableOpacity>
              </View>

              <View style={{ flexDirection: 'row', gap: 10 }}>
                <View style={{ flex: 1 }}>
                  <TimePickerField
                    label="Unavailable From"
                    value={unavailableFromTime}
                    onChange={(v) => {
                      setUnavailableFromTime(v);
                      setApplyErrors((p) => ({ ...p, halfDay: undefined }));
                    }}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <TimePickerField
                    label="Unavailable To"
                    value={unavailableToTime}
                    onChange={(v) => {
                      setUnavailableToTime(v);
                      setApplyErrors((p) => ({ ...p, halfDay: undefined }));
                    }}
                  />
                </View>
              </View>

              {hdVal && !hdVal.valid ? (
                <View style={[styles.infoBanner, { backgroundColor: '#FEF2F2' }]}>
                  <Text style={{ fontSize: 12, fontWeight: '600', color: '#DC2626' }}>
                    {hdVal.message}
                  </Text>
                </View>
              ) : null}
              {applyErrors.halfDay ? <Text style={styles.errorText}>{applyErrors.halfDay}</Text> : null}

              <View onLayout={registerFieldY('halfDayPurpose')}>
                <Input
                  label="Purpose"
                  placeholder="e.g., Doctor appointment, Personal work"
                  value={purpose}
                  onChangeText={(v) => {
                    setPurpose(v);
                    setApplyErrors((p) => ({ ...p, halfDayPurpose: undefined }));
                  }}
                />
                {applyErrors.halfDayPurpose ? <Text style={styles.errorText}>{applyErrors.halfDayPurpose}</Text> : null}
              </View>
            </View>
          )}

          {/* PERMISSION DATE, REMAINING TIME (LATE + PERMISSION COMPENSATED), WINDOW & PURPOSE */}
          {requestType === 'permission' && (
            <View onLayout={registerFieldY('permDate')}>
              <DatePickerField
                label="Permission Date"
                value={permDate}
                minDate={todayStr}
                onChange={(v) => {
                  setPermDate(v);
                  setApplyErrors((p) => ({ ...p, permDate: undefined }));
                }}
              />
              {getNonWorkingDayReason(permDate, holidays) ? (
                <View style={[styles.infoBanner, { backgroundColor: '#FEF2F2' }]}>
                  <Text style={{ fontSize: 12, fontWeight: '600', color: '#DC2626' }}>
                    {getNonWorkingDayReason(permDate, holidays)}
                  </Text>
                </View>
              ) : null}
              {applyErrors.permDate ? <Text style={styles.errorText}>{applyErrors.permDate}</Text> : null}

              <View style={[styles.infoBanner, { backgroundColor: '#F1F5F9' }]}>
                <Text style={{ fontSize: 12, fontWeight: '700', color: '#334155' }}>
                  {loadingPermQuota
                    ? 'Checking remaining permission time...'
                    : `Remaining Time: ${formatPermissionDuration(remainingMins)} (of ${formatPermissionDuration(monthlyLimitMins)})`}
                </Text>
                {!loadingPermQuota && (lateUsedMins > 0 || permUsedMins > 0) ? (
                  <Text style={{ fontSize: 11, color: colors.textSecondary, marginTop: 2 }}>
                    Used this month: {formatPermissionDuration(lateUsedMins)} late + {formatPermissionDuration(permUsedMins)} permission
                  </Text>
                ) : null}
              </View>

              <View onLayout={registerFieldY('permWindow')} style={{ flexDirection: 'row', gap: 10 }}>
                <View style={{ flex: 1 }}>
                  <TimePickerField
                    label="From Time"
                    value={fromTime}
                    onChange={(v) => {
                      setFromTime(v);
                      setApplyErrors((p) => ({ ...p, permission: undefined }));
                    }}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <TimePickerField
                    label="To Time"
                    value={toTime}
                    onChange={(v) => {
                      setToTime(v);
                      setApplyErrors((p) => ({ ...p, permission: undefined }));
                    }}
                  />
                </View>
              </View>

              {pVal && !pVal.valid ? (
                <View style={[styles.infoBanner, { backgroundColor: '#FEF2F2' }]}>
                  <Text style={{ fontSize: 12, fontWeight: '600', color: '#DC2626' }}>
                    {pVal.message}
                  </Text>
                </View>
              ) : null}
              {applyErrors.permission ? <Text style={styles.errorText}>{applyErrors.permission}</Text> : null}

              <View onLayout={registerFieldY('permPurpose')}>
                <Input
                  label="Purpose"
                  placeholder="e.g., Bank work, Family urgency"
                  value={purpose}
                  onChangeText={(v) => {
                    setPurpose(v);
                    setApplyErrors((p) => ({ ...p, permPurpose: undefined }));
                  }}
                />
                {applyErrors.permPurpose ? <Text style={styles.errorText}>{applyErrors.permPurpose}</Text> : null}
              </View>
            </View>
          )}

          {/* DESCRIPTION (30 WORDS MAX) */}
          <View onLayout={registerFieldY('description')}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 6 }}>
              <Text style={[styles.fieldLabel, { color: colors.text, marginTop: 0 }]}>Description</Text>
              <Text style={{ fontSize: 11, fontWeight: '600', color: isWordLimitExceeded ? '#EF4444' : colors.textMuted }}>
                {wordCount}/30 words
              </Text>
            </View>
            <Input
              placeholder="Briefly explain your request (max 30 words)..."
              value={description}
              onChangeText={(v) => {
                setDescription(v);
                setApplyErrors((p) => ({ ...p, description: undefined }));
              }}
              multiline
              numberOfLines={3}
              style={{ minHeight: 78, textAlignVertical: 'top' }}
            />
            {applyErrors.description ? <Text style={styles.errorText}>{applyErrors.description}</Text> : null}
          </View>
        </View>
      </KeyboardAwareModal>

      {/* REQUEST DETAIL MODAL WITH TRACKING DOT LINES + WITHDRAW / CANCEL */}
      <KeyboardAwareModal
        visible={!!detailRequest}
        onClose={() => setDetailRequest(null)}
        title={detailRequest?.request_number || 'Request Details'}
        maxHeight="84%"
      >
        {detailRequest ? (
          <View style={{ paddingBottom: 16 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              {(() => {
                const badge = getTypeBadgeStyle(detailRequest.request_type);
                return (
                  <View style={[styles.typePill, { backgroundColor: badge.bg, borderWidth: 1, borderColor: badge.border }]}>
                    <Text style={[styles.typePillText, { color: badge.text }]}>
                      {getTypeLabel(detailRequest.request_type)}
                    </Text>
                  </View>
                );
              })()}
              <StatusBadge status={detailRequest.status} />
            </View>

            <Text style={[styles.detailTitle, { color: colors.text }]}>{detailRequest.title}</Text>
            <Text style={[styles.detailDesc, { color: colors.textSecondary }]}>{detailRequest.description}</Text>

            {detailRequest.review_comments ? (
              <View
                style={[
                  styles.infoBanner,
                  {
                    backgroundColor: detailRequest.status === 'rejected' ? '#FEF2F2' : '#ECFDF5',
                    marginTop: 12,
                  },
                ]}
              >
                <Text
                  style={{
                    fontSize: 12,
                    fontWeight: '700',
                    color: detailRequest.status === 'rejected' ? '#DC2626' : '#059669',
                  }}
                >
                  {detailRequest.reviewed_by_name || 'Reviewer'} ({String(detailRequest.reviewed_by_role || 'admin').toUpperCase()}): {detailRequest.review_comments}
                </Text>
              </View>
            ) : null}

            {/* Tracking Dot Lines */}
            <Text style={[styles.fieldLabel, { color: colors.text, marginTop: 16 }]}>Tracking Status</Text>
            <WorkflowStepper request={detailRequest} linkedCancel={detailLinkedCancel} colors={colors} />

            {/* Pending -> Withdraw Request */}
            {detailRequest.status === 'pending' && (
              <Button
                title="Withdraw Request"
                variant="outline"
                onPress={() => {
                  setWithdrawReason('');
                  setWithdrawTarget(detailRequest);
                }}
                style={{ marginTop: 18, borderColor: '#EF4444' }}
              />
            )}

            {/* Approved -> Cancel Request (only before 1 hr of office start time) */}
            {detailRequest.status === 'approved' && detailRequest.request_type !== 'cancel_request' && (
              detailCancelInfo.allowed ? (
                <Button
                  title="Cancel Request"
                  variant="outline"
                  onPress={() => {
                    setCancelReason('');
                    setCancelTarget(detailRequest);
                  }}
                  style={{ marginTop: 18, borderColor: '#EF4444' }}
                />
              ) : detailCancelInfo.reason ? (
                <View style={[styles.infoBanner, { backgroundColor: colors.background, marginTop: 16 }]}>
                  <Text style={{ fontSize: 12, color: colors.textSecondary }}>{detailCancelInfo.reason}</Text>
                </View>
              ) : null
            )}
          </View>
        ) : null}
      </KeyboardAwareModal>

      {/* WITHDRAW PENDING REQUEST MODAL */}
      <KeyboardAwareModal
        visible={!!withdrawTarget}
        onClose={() => !submittingWithdraw && setWithdrawTarget(null)}
        title={`Withdraw ${withdrawTarget?.request_number || ''}`}
        footer={
          <Button
            title={submittingWithdraw ? 'Withdrawing...' : 'Submit Withdraw'}
            onPress={handleSubmitWithdraw}
            loading={submittingWithdraw}
            disabled={submittingWithdraw}
            style={{ backgroundColor: '#16A34A' }}
          />
        }
      >
        <Text style={{ fontSize: 13, color: colors.textSecondary, marginBottom: 10 }}>
          Withdrawing this pending request will immediately unlock your attendance for the applied date/time.
        </Text>
        <Input
          label="Withdrawal Reason"
          placeholder="Explain why you want to withdraw..."
          value={withdrawReason}
          onChangeText={setWithdrawReason}
          multiline
          numberOfLines={3}
          style={{ minHeight: 80, textAlignVertical: 'top' }}
        />
      </KeyboardAwareModal>

      {/* CANCEL APPROVED REQUEST MODAL */}
      <KeyboardAwareModal
        visible={!!cancelTarget}
        onClose={() => !submittingCancel && setCancelTarget(null)}
        title={`Cancel ${cancelTarget?.request_number || ''}`}
        footer={
          <Button
            title={submittingCancel ? 'Submitting...' : 'Submit Cancel Request'}
            onPress={handleSubmitCancelApproved}
            loading={submittingCancel}
            disabled={submittingCancel}
            style={{ backgroundColor: '#16A34A' }}
          />
        }
      >
        <Text style={{ fontSize: 13, color: colors.textSecondary, marginBottom: 10 }}>
          Your cancellation request will be sent to Admin &amp; HR for verification. Once approved, your attendance will be unlocked for that day.
        </Text>
        <Input
          label="Cancellation Reason"
          placeholder="Explain why you want to cancel..."
          value={cancelReason}
          onChangeText={setCancelReason}
          multiline
          numberOfLines={3}
          style={{ minHeight: 80, textAlignVertical: 'top' }}
        />
      </KeyboardAwareModal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scrollContent: { paddingTop: 12, paddingBottom: 100 },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  headerTitle: { fontSize: 18, fontWeight: '800' },
  headerSub: { fontSize: 12, marginTop: 2 },
  applyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
  },
  applyBtnText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  filterWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 14,
  },
  filterChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 18,
    borderWidth: 1,
  },
  emptyTitle: { fontSize: 16, fontWeight: '700', marginTop: 10 },
  emptySub: { fontSize: 13, textAlign: 'center', marginTop: 4, paddingHorizontal: 16 },
  cardTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  typePill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8 },
  typePillText: { fontSize: 11, fontWeight: '800' },
  reqNum: { fontSize: 12, fontWeight: '600' },
  cardTitle: { fontSize: 15, fontWeight: '700', marginBottom: 4 },
  cardDesc: { fontSize: 13, lineHeight: 18, marginBottom: 10 },
  cardMetaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 14,
    paddingTop: 8,
    borderTopWidth: 1,
  },
  metaText: { fontSize: 12, fontWeight: '600' },
  fieldLabel: { fontSize: 13, fontWeight: '700', marginTop: 12, marginBottom: 6 },
  typeGrid: { flexDirection: 'row', gap: 8 },
  typeBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11,
    borderRadius: 12,
    borderWidth: 1.5,
  },
  segmentRow: { flexDirection: 'row', gap: 8, marginBottom: 10 },
  segmentBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 9,
    paddingHorizontal: 8,
    borderRadius: 10,
    borderWidth: 1,
  },
  purposeWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 6 },
  purposeChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
  },
  infoBanner: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    marginTop: 6,
    marginBottom: 6,
  },
  errorText: { color: '#EF4444', fontSize: 12, fontWeight: '600', marginTop: 4, marginBottom: 4 },
  detailTitle: { fontSize: 16, fontWeight: '800', marginBottom: 6 },
  detailDesc: { fontSize: 13, lineHeight: 20 },
  stepRow: { flexDirection: 'row', alignItems: 'stretch' },
  stepTrackCol: { width: 28, alignItems: 'center' },
  stepDot: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepLine: {
    width: 2,
    flex: 1,
    minHeight: 18,
    marginVertical: 2,
  },
  stepBody: { flex: 1, paddingLeft: 10, paddingTop: 1 },
});
