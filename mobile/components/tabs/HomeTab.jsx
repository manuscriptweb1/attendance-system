import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  RefreshControl,
  TouchableOpacity,
  Animated,
  Easing,
  Modal,
  ActivityIndicator,
} from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import * as Location from 'expo-location';
import { Feather } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { useDialog } from '../../context/DialogContext';
import { useTutorial, SpotlightTarget } from '../../context/TutorialContext';
import useResponsive from '../../utils/responsive';
import SelfieCameraModal from '../common/SelfieCameraModal';
import {
  getMobileDashboardData,
  getTodayAttendance,
  validateAttendanceLocation,
  checkIn,
  checkOut,
  getAllHolidays,
  getActiveAnnouncements,
  getSettings,
  getMonthlyAttendance,
  isOfflineNetworkError,
  OFFLINE_ERROR_MESSAGE,
} from '../../services/api';
import { getCachedData, setCachedData } from '../../utils/cache';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import StatusBadge from '../../components/ui/StatusBadge';
import Skeleton, { SkeletonCard } from '../../components/ui/Skeleton';
import { formatDate, toYMD } from '../../utils/dateUtils';
import { format24To12Hour, formatDecimalHoursToHrMin } from '../../utils/formatTime';

export default function HomeScreen({ onNavigateTab, onDashboardRefresh, onAttendanceMarked, onProfileStatus }) {
  const { user, isAppUnlocked, suppressNextBackgroundLock, syncCompanyTimezone, syncFromDashboard } = useAuth();
  const { colors } = useTheme();
  const { showAlert, showConfirm } = useDialog();
  const { trackScrollOffset } = useTutorial();
  const scrollViewRef = useRef(null);
  const router = useRouter();
  const { horizontalPadding, containerStyle, isSmallPhone } = useResponsive();

  const [todayRecord, setTodayRecord] = useState(null);
  const [monthStats, setMonthStats] = useState(null);
  const [announcements, setAnnouncements] = useState([]);
  const [announcementOffset, setAnnouncementOffset] = useState(0);
  const [holidays, setHolidays] = useState([]);
  const [checkinCheckoutAllowed, setCheckinCheckoutAllowed] = useState(true);
  const [checkInEnabled, setCheckInEnabled] = useState(true);
  const [checkOutEnabled, setCheckOutEnabled] = useState(true);
  const [selfieRequired, setSelfieRequired] = useState(true);
  const [wfhEnabled, setWfhEnabled] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [initialLoading, setInitialLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [selfieModal, setSelfieModal] = useState({ visible: false, action: 'checkin', coords: null });
  const [selfieSubmitting, setSelfieSubmitting] = useState(false);
  const [processingAction, setProcessingAction] = useState(null);
  const [animTrigger, setAnimTrigger] = useState(0);
  const ringAnim = useRef(new Animated.Value(0)).current;
  const hasAnimatedInitialRef = useRef(false);
  const animateFromZeroNextRef = useRef(false);
  const isAnimatingRingRef = useRef(false);
  const latestProfileIncompleteRef = useRef(null);
  const [profileIncompleteState, setProfileIncompleteState] = useState(null);
  const AnimatedCircle = useMemo(() => Animated.createAnimatedComponent(Circle), []);

  const applyDashboardPayload = (d, isActiveCheck = () => true) => {
    if (!isActiveCheck() || !d) return;
    if (d.company_timezone && typeof syncCompanyTimezone === 'function') {
      syncCompanyTimezone(d.company_timezone);
    }
    setTodayRecord(d.today_attendance || null);
    setMonthStats(d.this_month || null);
    if (Array.isArray(d.announcements)) {
      setAnnouncements(d.announcements);
    }
    setHolidays(d.upcoming_holidays || []);
    setCheckinCheckoutAllowed(d.checkin_checkout_allowed !== false);
    setCheckInEnabled(d.check_in_enabled !== false);
    setCheckOutEnabled(d.check_out_enabled !== false);
    setSelfieRequired(d.selfie_required !== false);
    setWfhEnabled(d.wfh_enabled === true);
    const isInc = Boolean(d.is_profile_incomplete ?? d.user?.is_profile_incomplete);
    latestProfileIncompleteRef.current = isInc;
    setProfileIncompleteState(isInc);
  };

  useEffect(() => {
    if (!initialLoading && isAppUnlocked && profileIncompleteState !== null && typeof onProfileStatus === 'function') {
      onProfileStatus(profileIncompleteState);
    }
  }, [initialLoading, isAppUnlocked, profileIncompleteState, user?.employee_id]);

  // Auto-scroll announcements when there are more than 2 active announcements
  useEffect(() => {
    setAnnouncementOffset(0);
    if (announcements.length <= 2) return;
    const timer = setInterval(() => {
      setAnnouncementOffset((prev) => (prev + 2 >= announcements.length ? 0 : prev + 2));
    }, 4500);
    return () => clearInterval(timer);
  }, [announcements.length]);

  useEffect(() => {
    if (!isAppUnlocked) return;
    latestProfileIncompleteRef.current = null;
    setProfileIncompleteState(null);
    let active = true;
    (async () => {
      const cached = await getCachedData(user, 'dashboard').catch(() => null);
      if (active && cached) {
        applyDashboardPayload(cached, () => active);
      }
      if (active) {
        loadDashboardData({ allowCacheFallback: !cached, isActiveCheck: () => active });
      }
    })();
    return () => {
      active = false;
    };
  }, [isAppUnlocked, user?.employee_id]);

  const loadDashboardData = async ({
    notifyRequests = false,
    allowCacheFallback = false,
    isActiveCheck = () => true,
  } = {}) => {
    try {
      // 1. Primary unified mobile endpoint (retried once on transient socket drop)
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const dashRes = await getMobileDashboardData();
          if (dashRes.data?.success && dashRes.data?.data) {
            const d = dashRes.data.data;
            applyDashboardPayload(d, isActiveCheck);
            if (typeof syncFromDashboard === 'function') {
              void syncFromDashboard(d).catch(() => {});
            }
            if (notifyRequests && typeof onDashboardRefresh === 'function') {
              onDashboardRefresh(d.today_attendance || null);
            }
            setCachedData(user, 'dashboard', d).catch(() => {});
            return;
          }
          break;
        } catch (dashErr) {
          if (isOfflineNetworkError(dashErr)) {
            if (allowCacheFallback) {
              const cached = await getCachedData(user, 'dashboard');
              if (cached) applyDashboardPayload(cached, isActiveCheck);
            }
            return;
          }
          if (attempt === 0) {
            await new Promise((resolve) => setTimeout(resolve, 250));
            continue;
          }
          // Fall through to multi-endpoint fallback
        }
      }

      // 2. Fallback path
      const now = new Date();
      const [todayRes, holRes, annRes, setRes, monthRes] = await Promise.all([
        getTodayAttendance().catch(() => ({ data: { attendance: null } })),
        getAllHolidays().catch(() => ({ data: { holidays: [] } })),
        getActiveAnnouncements().catch(() => ({ data: { announcements: [] } })),
        getSettings().catch(() => ({ data: {} })),
        getMonthlyAttendance({ month: now.getMonth() + 1, year: now.getFullYear() }).catch(() => ({ data: {} })),
      ]);

      setTodayRecord(todayRes.data?.attendance || null);
      if (todayRes.data?.checkin_checkout_allowed !== undefined) {
        setCheckinCheckoutAllowed(todayRes.data.checkin_checkout_allowed !== false);
      }
      if (todayRes.data?.wfh_enabled !== undefined) {
        setWfhEnabled(todayRes.data.wfh_enabled === true);
      }
      const wh = setRes.data?.settings?.workingHours || {};
      if (setRes.data?.settings?.companyTimezone && typeof syncCompanyTimezone === 'function') {
        syncCompanyTimezone(setRes.data.settings.companyTimezone);
      }
      if (todayRes.data?.check_in_enabled !== undefined) {
        setCheckInEnabled(todayRes.data.check_in_enabled !== false);
      } else if (wh.checkInEnabled !== undefined) {
        setCheckInEnabled(wh.checkInEnabled !== false);
      }
      if (todayRes.data?.check_out_enabled !== undefined) {
        setCheckOutEnabled(todayRes.data.check_out_enabled !== false);
      } else if (wh.checkOutEnabled !== undefined) {
        setCheckOutEnabled(wh.checkOutEnabled !== false);
      }
      if (todayRes.data?.selfie_required !== undefined) {
        setSelfieRequired(todayRes.data.selfie_required !== false);
      } else if (wh.selfieEnabled !== undefined) {
        setSelfieRequired(wh.selfieEnabled !== false);
      }

      const rawHol = holRes.data?.holidays || (Array.isArray(holRes.data) ? holRes.data : []);
      setHolidays(rawHol);
      if (annRes?.data?.success && Array.isArray(annRes.data.announcements)) {
        setAnnouncements(annRes.data.announcements);
      }

      if (monthRes.data?.dashboardStats) {
        const ds = monthRes.data.dashboardStats;
        setMonthStats({
          present: ds.presentDays || 0,
          late: ds.lateDays || 0,
          half_day: ds.halfDays || 0,
          absent:
            ds.absentDays ??
            Math.max(
              0,
              (ds.eligibleDays || 0) - (ds.presentDays || 0) - (ds.lateDays || 0) - (ds.halfDays || 0)
            ),
          attendance_percentage: ds.attendanceRate || 0,
        });
      }
    } finally {
      setInitialLoading(false);
      setRefreshing(false);
      if (animateFromZeroNextRef.current) {
        setAnimTrigger((n) => n + 1);
      }
    }
  };

  const onRefresh = () => {
    setRefreshing(true);
    animateFromZeroNextRef.current = true;
    loadDashboardData({ notifyRequests: true });
  };

  const getGreeting = () => {
    const hours = new Date().getHours();
    if (hours < 12) return 'Good morning';
    if (hours < 17) return 'Good afternoon';
    return 'Good evening';
  };

  const getRequiredCoords = async () => {
    if (wfhEnabled || user?.wfh_enabled) {
      return { latitude: null, longitude: null, accuracy: null };
    }
    suppressNextBackgroundLock();
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== 'granted') {
      throw new Error('Location permission is required to check in or check out.');
    }

    const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const withTimeout = (promise, ms) =>
      Promise.race([
        promise,
        new Promise((_, reject) => setTimeout(() => reject(new Error('GPS_TIMEOUT')), ms)),
      ]);

    // Check if device location services are enabled; if off, prompt & allow brief warm-up
    let servicesEnabled = await Location.hasServicesEnabledAsync().catch(() => false);
    if (!servicesEnabled) {
      if (typeof Location.enableNetworkProviderAsync === 'function') {
        suppressNextBackgroundLock();
        await Location.enableNetworkProviderAsync().catch(() => {});
      }
      for (let i = 0; i < 6; i++) {
        await delay(400);
        servicesEnabled = await Location.hasServicesEnabledAsync().catch(() => false);
        if (servicesEnabled) {
          await delay(400);
          break;
        }
      }
    }

    // Fast path: if device already has a fresh (<45s) accurate (<=100m) fix, use it immediately
    const recentPos = await Location.getLastKnownPositionAsync({
      maxAge: 45000,
      requiredAccuracy: 100,
    }).catch(() => null);
    if (recentPos?.coords?.latitude !== undefined && recentPos?.coords?.longitude !== undefined) {
      return {
        latitude: recentPos.coords.latitude,
        longitude: recentPos.coords.longitude,
        accuracy: recentPos.coords.accuracy,
      };
    }

    // Race watchPositionAsync(High) + getCurrentPositionAsync(High) + getCurrentPositionAsync(Balanced)
    // in parallel with a hard 3.5s cap so Check-In / Check-Out responds in 1-3.5s instead of 20s+.
    let pos = await new Promise((resolve) => {
      let best = null;
      let settled = false;
      let subscription = null;
      const finish = (result) => {
        if (settled) return;
        settled = true;
        if (subscription) {
          try { subscription.remove(); } catch {}
        }
        resolve(result);
      };
      const consider = (update) => {
        if (!update?.coords || update.coords.latitude === undefined || update.coords.longitude === undefined) {
          return;
        }
        const acc = Number(update.coords.accuracy);
        const bestAcc = Number(best?.coords?.accuracy);
        if (!best || (Number.isFinite(acc) && (!Number.isFinite(bestAcc) || acc < bestAcc))) {
          best = update;
        }
        if (Number.isFinite(acc) && acc <= 25) {
          clearTimeout(timer);
          finish(update);
        }
      };

      const timer = setTimeout(() => finish(best), 3500);

      Location.watchPositionAsync(
        {
          accuracy: Location.Accuracy.High,
          timeInterval: 250,
          distanceInterval: 0,
        },
        consider
      )
        .then((sub) => {
          if (settled) {
            try { sub.remove(); } catch {}
          } else {
            subscription = sub;
          }
        })
        .catch(() => {});

      withTimeout(Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }), 3400)
        .then(consider)
        .catch(() => {});

      withTimeout(Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }), 3000)
        .then(consider)
        .catch(() => {});
    });

    if (!pos?.coords || pos.coords.latitude === undefined || pos.coords.longitude === undefined) {
      pos = await Location.getLastKnownPositionAsync({
        maxAge: 60000,
        requiredAccuracy: 100,
      }).catch(() => null);
    }

    if (!pos?.coords || pos.coords.latitude === undefined || pos.coords.longitude === undefined) {
      throw new Error('Unable to capture GPS coordinates. Please enable GPS and try again.');
    }
    return {
      latitude: pos.coords.latitude,
      longitude: pos.coords.longitude,
      accuracy: pos.coords.accuracy,
    };
  };

  const submitAttendanceDirect = async (action, coords = {}, selfieBase64 = null) => {
    try {
      setActionLoading(true);
      setProcessingAction(action);
      const payload = selfieBase64 ? { ...coords, selfie_base64: selfieBase64 } : { ...coords };
      const res = action === 'checkout' ? await checkOut(payload) : await checkIn(payload);
      const markedRecord = res.data?.attendance || null;
      if (markedRecord && typeof onAttendanceMarked === 'function') {
        onAttendanceMarked(markedRecord);
      }
      showAlert({
        type: 'success',
        title: action === 'checkout' ? 'Checked Out' : 'Checked In',
        message:
          res.data?.message ||
          (action === 'checkout'
            ? 'Check-out recorded successfully!'
            : 'Check-in recorded successfully!'),
      });
      animateFromZeroNextRef.current = true;
      loadDashboardData({ notifyRequests: true });
    } catch (err) {
      if (!isOfflineNetworkError(err)) {
        const errCode = err.response?.data?.errorCode;
        const msg =
          err.response?.data?.message ||
          err.userMessage ||
          err.message ||
          (action === 'checkout' ? 'Unable to check out.' : 'Unable to check in.');
        const isOutside = errCode === 'OUTSIDE_OFFICE_AREA' || msg.toLowerCase().includes('outside office');
        showAlert({
          type: 'error',
          title: isOutside
            ? 'Outside Office Area'
            : action === 'checkout'
            ? 'Check-Out Failed'
            : 'Check-In Failed',
          message: msg,
        });
      }
    } finally {
      setProcessingAction(null);
      setActionLoading(false);
    }
  };

  const handleSelfieCaptured = async (selfieBase64) => {
    const action = selfieModal.action;
    const coords = selfieModal.coords || {};
    setSelfieModal({ visible: false, action: 'checkin', coords: null });
    await submitAttendanceDirect(action, coords, selfieBase64);
  };

  const runPreAttendanceChecks = (action) => {
    // 1. Check timings / enablement from settings
    if (action === 'checkin' && !checkInEnabled) {
      return 'Check-In is currently disabled by administrator/settings.';
    }
    if (action === 'checkout' && !checkOutEnabled) {
      return 'Check-Out is currently disabled by administrator/settings.';
    }

    // 2. Check Sunday or Government / Office Holiday
    if (new Date().getDay() === 0) {
      return 'Today is Sunday (Weekly Off). Attendance cannot be marked.';
    }
    const todayHoliday = (holidays || []).find((h) => {
      const raw = String(h.holiday_date || h.date || '').trim();
      return raw.slice(0, 10) === todayYmd;
    });
    if (todayHoliday) {
      const hName = todayHoliday.holiday_title || todayHoliday.name || 'Holiday';
      const hType = todayHoliday.holiday_type || todayHoliday.type || 'Office Holiday';
      return `Today is ${hType} (${hName}). Attendance cannot be marked.`;
    }

    return null;
  };

  const handleCheckIn = async () => {
    const preCheckError = runPreAttendanceChecks('checkin');
    if (preCheckError) {
      showAlert({ type: 'warning', title: 'Check-In Not Allowed', message: preCheckError });
      return;
    }
    try {
      setActionLoading(true);
      const coords = await getRequiredCoords();
      await validateAttendanceLocation({ action: 'checkin', ...coords });
      if (selfieRequired) {
        suppressNextBackgroundLock();
        setSelfieModal({ visible: true, action: 'checkin', coords });
      } else {
        await submitAttendanceDirect('checkin', coords, null);
      }
    } catch (err) {
      if (!isOfflineNetworkError(err)) {
        const msg = err.userMessage || err.response?.data?.message || err.message || 'Unable to check in.';
        showAlert({
          type: 'error',
          title: 'Check-In Failed',
          message: msg,
        });
      }
    } finally {
      setActionLoading(false);
    }
  };

  const handleCheckOut = () => {
    const preCheckError = runPreAttendanceChecks('checkout');
    if (preCheckError) {
      showAlert({ type: 'warning', title: 'Check-Out Not Allowed', message: preCheckError });
      return;
    }
    showConfirm({
      type: 'warning',
      title: 'Confirm Check-Out',
      message: 'Are you sure you want to clock out for today?',
      confirmText: 'Check Out',
      cancelText: 'Cancel',
      onConfirm: async () => {
        try {
          setActionLoading(true);
          const coords = await getRequiredCoords();
          await validateAttendanceLocation({ action: 'checkout', ...coords });
          if (selfieRequired) {
            suppressNextBackgroundLock();
            setSelfieModal({ visible: true, action: 'checkout', coords });
          } else {
            await submitAttendanceDirect('checkout', coords, null);
          }
        } catch (err) {
          if (!isOfflineNetworkError(err)) {
            const msg = err.userMessage || err.response?.data?.message || err.message || 'Unable to check out.';
            showAlert({
              type: 'error',
              title: 'Check-Out Failed',
              message: msg,
            });
          }
        } finally {
          setActionLoading(false);
        }
      },
    });
  };

  const firstName = user?.name ? user.name.split(' ')[0] : 'Employee';
  const hasCheckedIn = !!todayRecord?.login_time;
  const hasCheckedOut = !!todayRecord?.logout_time;
  const statusStr = todayRecord?.attendance_status || (hasCheckedIn ? 'Present' : 'Not Mention');

  // Admin Check-In / Check-Out exclusive & global gate
  const canShowAttendanceControls = checkinCheckoutAllowed && (checkInEnabled || checkOutEnabled);

  // Attendance Progress Ring geometry + smooth 0 -> pct animation
  const pct = Math.min(100, Math.max(0, monthStats?.attendance_percentage ?? 0));
  const ringRadius = 36;
  const ringCircumference = 2 * Math.PI * ringRadius;

  // Auto-scroll announcements when there are more than 2 active announcements
  useEffect(() => {
    setAnnouncementOffset(0);
    if (announcements.length <= 2) return;
    const timer = setInterval(() => {
      setAnnouncementOffset((prev) => (prev + 2 >= announcements.length ? 0 : prev + 2));
    }, 4500);
    return () => clearInterval(timer);
  }, [announcements.length]);

  useEffect(() => {
    if (initialLoading || refreshing || monthStats === null) return;

    const shouldAnimateFromZero =
      !hasAnimatedInitialRef.current || animateFromZeroNextRef.current;

    if (!shouldAnimateFromZero) {
      if (isAnimatingRingRef.current) return undefined;
      // Silently keep value up to date without re-running loader animation during navigation
      ringAnim.setValue(pct);
      return undefined;
    }

    hasAnimatedInitialRef.current = true;
    animateFromZeroNextRef.current = false;
    isAnimatingRingRef.current = true;

    ringAnim.stopAnimation();
    ringAnim.setValue(0);
    const anim = Animated.timing(ringAnim, {
      toValue: pct,
      duration: 1800,
      easing: Easing.inOut(Easing.ease),
      useNativeDriver: false,
    });
    const delayTimer = setTimeout(() => {
      anim.start(() => {
        isAnimatingRingRef.current = false;
      });
    }, 350);

    return () => {
      clearTimeout(delayTimer);
      isAnimatingRingRef.current = false;
      anim.stop();
    };
  }, [pct, monthStats, initialLoading, refreshing, animTrigger, ringAnim]);

  const ringOffset = ringAnim.interpolate({
    inputRange: [0, 100],
    outputRange: [ringCircumference, 0],
    extrapolate: 'clamp',
  });
  const displayPct = Math.round(pct);
  const [animatedPct, setAnimatedPct] = useState(0);

  useEffect(() => {
    const id = ringAnim.addListener(({ value }) => {
      setAnimatedPct(Math.round(value));
    });
    return () => ringAnim.removeListener(id);
  }, [ringAnim]);

  const ringColor =
    animatedPct >= 80 ? colors.success : animatedPct >= 40 ? '#EAB308' : colors.danger;
  const currentMonthShort = new Date().toLocaleDateString('en-US', { month: 'short' });

  const todayYmd = toYMD(new Date());
  const upcomingHolidays = useMemo(() => {
    return (holidays || []).filter((h) => {
      const raw = String(h.holiday_date || h.date || '').trim();
      if (!raw) return false;
      const dateOnly = raw.includes('T') ? raw.split('T')[0] : raw.substring(0, 10);
      if (/^\d{4}-\d{2}-\d{2}$/.test(dateOnly)) {
        return dateOnly >= todayYmd;
      }
      const parsed = new Date(raw);
      if (isNaN(parsed.getTime())) return false;
      return toYMD(parsed) >= todayYmd;
    });
  }, [holidays, todayYmd]);

  if (initialLoading || refreshing) {
    return (
      <ScrollView
        style={[styles.container, { backgroundColor: colors.background }]}
        contentContainerStyle={[
          styles.content,
          containerStyle,
          { paddingHorizontal: horizontalPadding },
        ]}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primaryBlue} />
        }
        showsVerticalScrollIndicator={false}
      >
        <View style={{ marginBottom: 14 }}>
          <Skeleton width={210} height={22} borderRadius={8} />
          <Skeleton width={160} height={13} borderRadius={6} style={{ marginTop: 6 }} />
        </View>

        <SkeletonCard style={styles.compactCard}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Skeleton width={180} height={18} borderRadius={8} />
            <Skeleton width={34} height={34} borderRadius={9} />
          </View>
          <Skeleton width="100%" height={54} borderRadius={12} style={{ marginTop: 14 }} />
          <Skeleton width="100%" height={44} borderRadius={12} style={{ marginTop: 12 }} />
        </SkeletonCard>

        <SkeletonCard style={styles.compactCard}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
            <Skeleton width={90} height={90} borderRadius={45} />
            <View style={{ flex: 1, gap: 10 }}>
              <Skeleton width="75%" height={14} borderRadius={6} />
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Skeleton width="48%" height={30} borderRadius={8} />
                <Skeleton width="48%" height={30} borderRadius={8} />
              </View>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Skeleton width="48%" height={30} borderRadius={8} />
                <Skeleton width="48%" height={30} borderRadius={8} />
              </View>
            </View>
          </View>
        </SkeletonCard>

        <View style={styles.quickGrid}>
          {[0, 1].map((rowIdx) => (
            <View key={rowIdx} style={styles.quickRow}>
              {[0, 1].map((colIdx) => (
                <SkeletonCard key={colIdx} style={{ flex: 1, padding: isSmallPhone ? 10 : 14, marginBottom: 0 }}>
                  <Skeleton width={34} height={34} borderRadius={10} />
                  <Skeleton width="75%" height={14} borderRadius={6} style={{ marginTop: 10 }} />
                  <Skeleton width="55%" height={11} borderRadius={6} style={{ marginTop: 6 }} />
                </SkeletonCard>
              ))}
            </View>
          ))}
        </View>

        <SkeletonCard style={styles.compactCard}>
          <Skeleton width={140} height={16} borderRadius={6} style={{ marginBottom: 12 }} />
          <Skeleton width="100%" height={36} borderRadius={10} />
        </SkeletonCard>
      </ScrollView>
    );
  }

  return (
        <ScrollView
      ref={scrollViewRef}
      scrollEventThrottle={16}
      onScroll={(e) => trackScrollOffset('tab_0', e.nativeEvent?.contentOffset?.y || 0)}
      style={[styles.container, { backgroundColor: colors.background }]}
      contentContainerStyle={[
        styles.content,
        containerStyle,
        { paddingHorizontal: horizontalPadding },
      ]}
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primaryBlue} />
      }
      showsVerticalScrollIndicator={false}
    >
      {/* Greeting Row */}
      <View style={styles.greetingRow}>
        <View>
          <Text style={[styles.greetingTitle, { color: colors.textPrimary }]}>
            {getGreeting()}, {firstName}
          </Text>
          <Text style={[styles.greetingSubtitle, { color: colors.textSecondary }]}>
            {formatDate(new Date(), { weekday: 'long', day: 'numeric', month: 'long' })}
          </Text>
        </View>
      </View>

      {/* Today's Attendance Card (Compact / Medium) */}
      <Card style={styles.compactCard}>
        <View style={styles.todayHeader}>
          <View style={styles.todayStatusInline}>
            <Text style={[styles.cardLabel, { color: colors.textSecondary }]}>TODAY'S STATUS:</Text>
            <StatusBadge status={statusStr} size="md" />
            {wfhEnabled && (
              <View
                style={[
                  styles.wfhBadge,
                  { backgroundColor: colors.primaryBlueLight, borderColor: colors.primaryBlueBorder },
                ]}
              >
                <Feather name="home" size={11} color={colors.primaryBlue} />
                <Text style={[styles.wfhBadgeText, { color: colors.primaryBlue }]}>WFH</Text>
              </View>
            )}
          </View>
          <View style={[styles.iconPill, { backgroundColor: 'rgba(59, 130, 246, 0.12)' }]}>
            <Feather name="clock" size={18} color="#2563EB" />
          </View>
        </View>

        <View
          style={[
            styles.timeGrid,
            { backgroundColor: colors.cardElevated, borderColor: colors.borderSubtle },
          ]}
        >
          <View style={styles.timeItem}>
            <Text style={[styles.timeLabel, { color: colors.textSecondary }]}>Clock In</Text>
            <Text style={[styles.timeVal, { color: colors.textPrimary }]}>
              {hasCheckedIn ? format24To12Hour(todayRecord.login_time) : '—'}
            </Text>
          </View>
          <View style={[styles.timeDivider, { backgroundColor: colors.border }]} />
          <View style={styles.timeItem}>
            <Text style={[styles.timeLabel, { color: colors.textSecondary }]}>Clock Out</Text>
            <Text style={[styles.timeVal, { color: colors.textPrimary }]}>
              {hasCheckedOut ? format24To12Hour(todayRecord.logout_time) : hasCheckedIn ? 'Active' : '—'}
            </Text>
          </View>
          <View style={[styles.timeDivider, { backgroundColor: colors.border }]} />
          <View style={styles.timeItem}>
            <Text style={[styles.timeLabel, { color: colors.textSecondary }]}>Total</Text>
            <Text style={[styles.timeVal, { color: colors.textPrimary }]}>
              {todayRecord?.total_working_hours && Number(todayRecord.total_working_hours) > 0
                ? formatDecimalHoursToHrMin(todayRecord.total_working_hours, { compact: true })
                : '—'}
            </Text>
          </View>
        </View>

        {/* Exclusively show Check-In / Check-Out ONLY if admin enables it */}
        {canShowAttendanceControls && (
          <View style={{ marginTop: 12 }}>
            {!hasCheckedIn ? (
              checkInEnabled ? (
                <Button
                  title="Mark Attendance (Check In)"
                  onPress={handleCheckIn}
                  loading={actionLoading}
                  style={{ backgroundColor: '#059669' }}
                  icon={<Feather name="log-in" size={15} color="#FFFFFF" />}
                />
              ) : null
            ) : !hasCheckedOut ? (
              checkOutEnabled ? (
                <Button
                  title="Check Out for Today"
                  variant="danger"
                  onPress={handleCheckOut}
                  loading={actionLoading}
                  icon={<Feather name="log-out" size={15} color="#FFFFFF" />}
                />
              ) : null
            ) : (
              <View
                style={[
                  styles.completedBanner,
                  { backgroundColor: colors.successBg, borderColor: colors.successBorder },
                ]}
              >
                <Feather name="check-circle" size={15} color={colors.success} style={{ marginRight: 6 }} />
                <Text style={[styles.completedText, { color: colors.success }]}>
                  Attendance completed for today
                </Text>
              </View>
            )}
          </View>
        )}
      </Card>

      {/* Attendance Progress Ring + Monthly Mini Stats (Small/Medium Card) */}
      <SpotlightTarget id="home_attendance_rate" scrollViewRef={scrollViewRef}>
      <Card style={styles.compactCard}>
        <View style={styles.ringCardRow}>
          {/* Circular Percentage Ring */}
          <View style={styles.ringWrap}>
            <Svg width={90} height={90} viewBox="0 0 90 90">
              <Circle
                cx="45"
                cy="45"
                r={ringRadius}
                fill="none"
                stroke={colors.ringTrack}
                strokeWidth="8"
              />
              <AnimatedCircle
                cx="45"
                cy="45"
                r={ringRadius}
                fill="none"
                stroke={ringColor}
                strokeWidth="8"
                strokeLinecap="round"
                strokeDasharray={ringCircumference}
                strokeDashoffset={ringOffset}
                transform="rotate(-90 45 45)"
              />
            </Svg>
            <View style={styles.ringCenterText}>
              <Text style={[styles.ringPercent, { color: colors.textPrimary }]}>{animatedPct}%</Text>
              <Text style={[styles.ringMonth, { color: colors.textMuted }]}>{currentMonthShort}</Text>
            </View>
          </View>

          {/* Right Side Compact Metrics */}
          <View style={styles.ringStatsCol}>
            <View style={styles.ringHeaderRow}>
              <Text style={[styles.cardLabel, { color: colors.textSecondary }]}>ATTENDANCE RATE</Text>
              <TouchableOpacity
                onPress={() =>
                  onNavigateTab ? onNavigateTab(1) : router.push('/(tabs)/attendance')
                }
              >
                <Text style={[styles.linkText, { color: colors.textPrimary }]}>View →</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.miniMetricsGrid}>
              <View style={[styles.miniPill, { backgroundColor: colors.successBg }]}>
                <Text style={[styles.miniPillVal, { color: colors.success }]}>
                  {monthStats?.present ?? 0}
                </Text>
                <Text style={[styles.miniPillLabel, { color: colors.textSecondary }]} numberOfLines={1}>Present</Text>
              </View>
              <View style={[styles.miniPill, { backgroundColor: colors.dangerBg }]}>
                <Text style={[styles.miniPillVal, { color: colors.danger }]}>
                  {monthStats?.absent ?? 0}
                </Text>
                <Text style={[styles.miniPillLabel, { color: colors.textSecondary }]} numberOfLines={1}>Absent</Text>
              </View>
              <View style={[styles.miniPill, { backgroundColor: colors.orangeBg }]}>
                <Text style={[styles.miniPillVal, { color: colors.orange }]}>
                  {monthStats?.late ?? 0}
                </Text>
                <Text style={[styles.miniPillLabel, { color: colors.textSecondary }]} numberOfLines={1}>Late</Text>
              </View>
              <View style={[styles.miniPill, { backgroundColor: colors.goldBg }]}>
                <Text style={[styles.miniPillVal, { color: colors.gold }]}>
                  {monthStats?.half_day ?? 0}
                </Text>
                <Text style={[styles.miniPillLabel, { color: colors.textSecondary }]} numberOfLines={1}>Half Day</Text>
              </View>
            </View>
          </View>
        </View>
      </Card>
      </SpotlightTarget>

      {/* Compact Quick Action 2x2 Grid */}
      <View style={styles.quickGrid}>
        <View style={styles.quickRow}>
          <View style={styles.tileSlot}>
            <TouchableOpacity
              style={[styles.quickTile, { backgroundColor: colors.card, borderColor: colors.border }]}
              onPress={() =>
                onNavigateTab ? onNavigateTab(1) : router.push('/(tabs)/attendance')
              }
              activeOpacity={0.8}
            >
              <View style={[styles.tileIcon, { backgroundColor: 'rgba(59, 130, 246, 0.12)' }]}>
                <Feather name="clock" size={16} color="#2563EB" />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={[styles.tileTitle, { color: colors.textPrimary }]} numberOfLines={1}>Attendance</Text>
                <Text style={[styles.tileDesc, { color: colors.textSecondary }]} numberOfLines={1}>Monthly timeline</Text>
              </View>
            </TouchableOpacity>
          </View>

          <SpotlightTarget id="home_qr_pass" scrollViewRef={scrollViewRef} style={styles.tileSlot}>
          <TouchableOpacity
            style={[styles.quickTile, { backgroundColor: colors.card, borderColor: colors.border }]}
            onPress={() => router.push('/id-card?side=back')}
            activeOpacity={0.8}
          >
            <View style={[styles.tileIcon, { backgroundColor: 'rgba(13, 148, 136, 0.12)' }]}>
              <Feather name="credit-card" size={16} color="#0D9488" />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={[styles.tileTitle, { color: colors.textPrimary }]} numberOfLines={1}>QR Pass</Text>
              <Text style={[styles.tileDesc, { color: colors.textSecondary }]} numberOfLines={1}>Attendance QR &amp; ID</Text>
            </View>
          </TouchableOpacity>
          </SpotlightTarget>
        </View>

        <View style={styles.quickRow}>
          <SpotlightTarget id="home_holidays_tile" scrollViewRef={scrollViewRef} style={styles.tileSlot}>
          <TouchableOpacity
            style={[styles.quickTile, { backgroundColor: colors.card, borderColor: colors.border }]}
            onPress={() => router.push('/holidays')}
            activeOpacity={0.8}
          >
            <View style={[styles.tileIcon, { backgroundColor: 'rgba(124, 58, 237, 0.12)' }]}>
              <Feather name="calendar" size={16} color="#7C3AED" />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={[styles.tileTitle, { color: colors.textPrimary }]} numberOfLines={1}>Holidays</Text>
              <Text style={[styles.tileDesc, { color: colors.textSecondary }]} numberOfLines={1}>Company schedule</Text>
            </View>
          </TouchableOpacity>
          </SpotlightTarget>

          <SpotlightTarget id="home_settings_tile" scrollViewRef={scrollViewRef} style={styles.tileSlot}>
          <TouchableOpacity
            style={[styles.quickTile, { backgroundColor: colors.card, borderColor: colors.border }]}
            onPress={() => router.push('/settings')}
            activeOpacity={0.8}
          >
            <View style={[styles.tileIcon, { backgroundColor: 'rgba(100, 116, 139, 0.12)' }]}>
              <Feather name="settings" size={16} color="#475569" />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={[styles.tileTitle, { color: colors.textPrimary }]} numberOfLines={1}>Settings</Text>
              <Text style={[styles.tileDesc, { color: colors.textSecondary }]} numberOfLines={1}>Theme &amp; security</Text>
            </View>
          </TouchableOpacity>
          </SpotlightTarget>
        </View>

        {/* ID Card & Payslip 2x2 Row */}
        <View style={styles.quickRow}>
          <SpotlightTarget id="home_id_card" scrollViewRef={scrollViewRef} style={styles.tileSlot}>
          <TouchableOpacity
            style={[styles.quickTile, { backgroundColor: colors.card, borderColor: colors.border }]}
            onPress={() => router.push('/id-card?side=front')}
            activeOpacity={0.8}
          >
            <View style={[styles.tileIcon, { backgroundColor: 'rgba(79, 70, 229, 0.12)' }]}>
              <Feather name="credit-card" size={16} color="#4F46E5" />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={[styles.tileTitle, { color: colors.textPrimary }]} numberOfLines={1}>ID Card</Text>
              <Text style={[styles.tileDesc, { color: colors.textSecondary }]} numberOfLines={1}>
                Digital ID card
              </Text>
            </View>
          </TouchableOpacity>
          </SpotlightTarget>

          <SpotlightTarget id="home_payslip" scrollViewRef={scrollViewRef} style={styles.tileSlot}>
          <TouchableOpacity
            style={[styles.quickTile, { backgroundColor: colors.card, borderColor: colors.border }]}
            onPress={() => router.push('/payslip')}
            activeOpacity={0.8}
          >
            <View style={[styles.tileIcon, { backgroundColor: 'rgba(22, 163, 74, 0.12)' }]}>
              <Feather name="file-text" size={16} color="#16A34A" />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={[styles.tileTitle, { color: colors.textPrimary }]} numberOfLines={1}>Payslip</Text>
              <Text style={[styles.tileDesc, { color: colors.textSecondary }]} numberOfLines={1}>
                Monthly payslip
              </Text>
            </View>
          </TouchableOpacity>
          </SpotlightTarget>
        </View>
      </View>

      {/* Announcements Widget (2 visible at once, auto-scrolls if > 2) */}
      <SpotlightTarget id="home_announcements" scrollViewRef={scrollViewRef}>
      <TouchableOpacity activeOpacity={0.85} onPress={() => router.push('/announcements')}>
        <Card style={styles.compactCard}>
          <View style={styles.sectionHeader}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>Announcements</Text>
            </View>
            <TouchableOpacity
              onPress={() => router.push('/announcements')}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Text style={[styles.linkText, { color: colors.textPrimary }]}>View All →</Text>
            </TouchableOpacity>
          </View>

          {announcements.length === 0 ? (
            <Text style={[styles.emptyText, { color: colors.textMuted }]}>
              No announcements right now.
            </Text>
          ) : (
            announcements.slice(announcementOffset, announcementOffset + 2).map((a, idx) => {
              const cat = String(a.category || 'General').toLowerCase();
              const badgeStyle =
                cat === 'urgent'
                  ? { bg: '#FFEDD5', text: '#EA580C' }
                  : cat === 'event'
                  ? { bg: colors.purpleBg, text: colors.purple }
                  : cat === 'policy'
                  ? { bg: colors.goldBg, text: colors.gold }
                  : cat === 'general'
                  ? { bg: colors.borderSubtle || '#E2E8F0', text: colors.textSecondary || '#475569' }
                  : { bg: '#CCFBF1', text: '#0D9488' };
              const aDate = a.announcement_date ? new Date(a.announcement_date) : new Date();
              const dayNum = !isNaN(aDate.getDate()) ? aDate.getDate() : '--';
              const monthStr = !isNaN(aDate.getTime())
                ? aDate.toLocaleDateString('en-US', { month: 'short' })
                : '--';
              return (
                <View
                  key={a.id || idx}
                  style={[styles.holidayRow, { borderBottomColor: colors.borderSubtle }]}
                >
                  <View style={styles.holidayDateBox}>
                    <Text style={[styles.holidayDay, { color: colors.textPrimary }]}>
                      {dayNum}
                    </Text>
                    <Text style={[styles.holidayMonth, { color: colors.textSecondary }]}>{monthStr}</Text>
                  </View>
                  <View style={{ flex: 1, paddingRight: 8 }}>
                    <Text style={[styles.holidayName, { color: colors.textPrimary }]} numberOfLines={1}>
                      {a.title}
                    </Text>
                    <Text style={[styles.holidayType, { color: colors.textSecondary }]} numberOfLines={1}>
                      {a.message}
                    </Text>
                  </View>
                  <View
                    style={{
                      paddingHorizontal: 8,
                      paddingVertical: 3,
                      borderRadius: 999,
                      backgroundColor: badgeStyle.bg,
                      alignSelf: 'center',
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 10.5,
                        fontWeight: '700',
                        color: badgeStyle.text,
                      }}
                    >
                      {a.category || 'General'}
                    </Text>
                  </View>
                </View>
              );
            })
          )}
        </Card>
      </TouchableOpacity>
      </SpotlightTarget>

      {/* Upcoming Holidays Widget */}
      <SpotlightTarget id="home_upcoming_holidays" scrollViewRef={scrollViewRef}>
      <Card style={styles.compactCard}>
        <View style={styles.sectionHeader}>
          <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>Upcoming Holidays</Text>
          <TouchableOpacity
            onPress={() => router.push('/holidays')}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Text style={[styles.linkText, { color: colors.textPrimary }]}>View All →</Text>
          </TouchableOpacity>
        </View>

        {upcomingHolidays.length === 0 ? (
          <Text style={[styles.emptyText, { color: colors.textMuted }]}>
            No upcoming holidays scheduled.
          </Text>
        ) : (
          upcomingHolidays.slice(0, 3).map((h, i) => {
            const hDate = h.holiday_date || h.date;
            const hName = h.holiday_title || h.name || 'Holiday';
            const hType = h.holiday_type || h.type || 'Office Holiday';
            const parsedDate = hDate ? new Date(hDate) : new Date();
            const dayNum = !isNaN(parsedDate.getDate()) ? parsedDate.getDate() : '--';
            const monthStr = !isNaN(parsedDate.getTime())
              ? parsedDate.toLocaleDateString('en-US', { month: 'short' })
              : '--';
            const isGov = String(hType).toLowerCase().includes('government');

            return (
              <View
                key={h.id || i}
                style={[styles.holidayRow, { borderBottomColor: colors.borderSubtle }]}
              >
                <View style={styles.holidayDateBox}>
                  <Text style={[styles.holidayDay, { color: colors.textPrimary }]}>{dayNum}</Text>
                  <Text style={[styles.holidayMonth, { color: colors.textSecondary }]}>{monthStr}</Text>
                </View>
                <View style={{ flex: 1, paddingRight: 8 }}>
                  <Text style={[styles.holidayName, { color: colors.textPrimary }]} numberOfLines={1}>
                    {hName}
                  </Text>
                  <Text style={[styles.holidayType, { color: colors.textSecondary }]}>{hType}</Text>
                </View>
                <StatusBadge
                  status={isGov ? 'Government Holiday' : 'Office Holiday'}
                  size="sm"
                  style={{ alignSelf: 'center' }}
                />
              </View>
            );
          })
        )}
      </Card>
      </SpotlightTarget>

      <SelfieCameraModal
        visible={selfieModal.visible}
        actionLabel={selfieModal.action === 'checkout' ? 'Check Out' : 'Check In'}
        submitting={selfieSubmitting}
        onCapture={handleSelfieCaptured}
        onClose={() => !selfieSubmitting && setSelfieModal({ visible: false, action: 'checkin', coords: null })}
      />

      <Modal visible={Boolean(processingAction)} transparent animationType="fade" statusBarTranslucent>
        <View style={styles.centerLoadingBackdrop}>
          <View style={[styles.centerLoadingCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <ActivityIndicator size="large" color={processingAction === 'checkout' ? '#DC2626' : '#059669'} />
            <Text style={[styles.centerLoadingTitle, { color: colors.textPrimary }]}>
              {processingAction === 'checkout' ? 'Marking Check-Out...' : 'Marking Check-In...'}
            </Text>
            <Text style={[styles.centerLoadingSub, { color: colors.textSecondary }]}>
              Verifying selfie &amp; attendance
            </Text>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: {
    padding: 14,
    paddingBottom: 28,
  },
  greetingRow: {
    marginBottom: 12,
  },
  greetingTitle: {
    fontSize: 19,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  greetingSubtitle: {
    fontSize: 12,
    marginTop: 2,
  },
  compactCard: {
    padding: 14,
    marginBottom: 12,
  },
  todayHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  todayStatusInline: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    flex: 1,
    paddingRight: 8,
  },
  cardLabel: {
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  iconPill: {
    width: 34,
    height: 34,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  timeGrid: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 10,
    borderWidth: 1,
    paddingVertical: 10,
  },
  timeItem: {
    flex: 1,
    alignItems: 'center',
  },
  timeLabel: {
    fontSize: 10.5,
    fontWeight: '500',
  },
  timeVal: {
    fontSize: 13.5,
    fontWeight: '700',
    marginTop: 2,
  },
  timeDivider: {
    width: 1,
    height: 24,
  },
  completedBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 9,
    borderRadius: 8,
    borderWidth: 1,
  },
  completedText: {
    fontSize: 12,
    fontWeight: '600',
  },
  centerLoadingBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  centerLoadingCard: {
    width: '100%',
    maxWidth: 260,
    borderRadius: 18,
    borderWidth: 1,
    paddingVertical: 24,
    paddingHorizontal: 20,
    alignItems: 'center',
    gap: 10,
  },
  centerLoadingTitle: {
    fontSize: 15,
    fontWeight: '700',
    marginTop: 4,
  },
  centerLoadingSub: {
    fontSize: 12,
    textAlign: 'center',
  },
  ringCardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  ringWrap: {
    width: 86,
    height: 86,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  ringCenterText: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  ringPercent: {
    fontSize: 16,
    fontWeight: '800',
  },
  ringMonth: {
    fontSize: 9.5,
    fontWeight: '600',
  },
  ringStatsCol: {
    flex: 1,
  },
  ringHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  linkText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  miniMetricsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  miniPill: {
    width: '48.5%',
    borderRadius: 8,
    paddingHorizontal: 7,
    paddingVertical: 6,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 4,
  },
  miniPillFull: {
    width: '100%',
    borderRadius: 8,
    paddingHorizontal: 9,
    paddingVertical: 6,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 4,
  },
  miniPillVal: {
    fontSize: 12.5,
    fontWeight: '800',
  },
  miniPillLabel: {
    fontSize: 9.5,
    fontWeight: '600',
    flexShrink: 1,
  },
  quickGrid: {
    gap: 8,
    marginBottom: 12,
  },
  quickRow: {
    flexDirection: 'row',
    gap: 8,
  },
  tileSlot: {
    flex: 1,
    flexBasis: 0,
    minWidth: 0,
  },
  quickTile: {
    flex: 1,
    minHeight: 62,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    gap: 10,
  },
  tileIcon: {
    width: 34,
    height: 34,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileTitle: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  tileDesc: {
    fontSize: 10,
    marginTop: 1,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  holidayRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    borderBottomWidth: 1,
  },
  holidayDateBox: {
    width: 38,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 4,
    marginRight: 10,
  },
  wfhBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
  },
  wfhBadgeText: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  holidayDay: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  holidayMonth: {
    fontSize: 9,
    fontWeight: '600',
    textTransform: 'uppercase',
  },
  holidayName: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  holidayType: {
    fontSize: 10.5,
    marginTop: 1,
  },
  emptyText: {
    fontSize: 12,
    paddingVertical: 6,
  },
});
