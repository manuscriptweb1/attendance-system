import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  RefreshControl,
  TouchableOpacity,
  Modal,
  TouchableWithoutFeedback,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getMonthlyAttendance } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { useTutorial, SpotlightTarget } from '../../context/TutorialContext';
import useResponsive from '../../utils/responsive';
import { getCachedData, setCachedData } from '../../utils/cache';
import Card from '../../components/ui/Card';
import StatusBadge from '../../components/ui/StatusBadge';
import Button from '../../components/ui/Button';
import Skeleton from '../../components/ui/Skeleton';
import { formatDate, toYMD } from '../../utils/dateUtils';
import { format24To12Hour, formatHoursMinutes, formatDecimalHoursToHrMin } from '../../utils/formatTime';

const DAY_HEADERS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export default function AttendanceScreen({ isActive = false, attendanceSyncEvent = null }) {
  const { colors } = useTheme();
  const { user } = useAuth();
  const { trackScrollOffset } = useTutorial();
  const scrollViewRef = useRef(null);
  const insets = useSafeAreaInsets();
  const { horizontalPadding, containerStyle } = useResponsive();
  const isActiveRef = useRef(isActive);
  const wasActiveRef = useRef(isActive);
  isActiveRef.current = isActive;

  useEffect(() => {
    if (isActive && !wasActiveRef.current) {
      const now = new Date();
      const curM = now.getMonth() + 1;
      const curY = now.getFullYear();
      setLoading(true);
      setSelectedMonth(curM);
      setSelectedYear(curY);
      const t = setTimeout(() => {
        if (loadedPeriodKeyRef.current === `attendance_${curY}_${curM}`) {
          setLoading(false);
        }
      }, 350);
      wasActiveRef.current = isActive;
      return () => clearTimeout(t);
    }
    wasActiveRef.current = isActive;
  }, [isActive]);
  const fetchInFlightKeyRef = useRef(null);
  const lastFetchedMetaRef = useRef({ key: '', at: 0 });
  const attendanceSyncEventRef = useRef(attendanceSyncEvent);
  attendanceSyncEventRef.current = attendanceSyncEvent;

  const [records, setRecords] = useState([]);
  const [holidays, setHolidays] = useState([]);
  const [permissions, setPermissions] = useState([]);
  const [paidLeaves, setPaidLeaves] = useState([]);
  const [joiningDate, setJoiningDate] = useState(user?.joining_date || null);
  const [serverTodayYmd, setServerTodayYmd] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedMonth, setSelectedMonth] = useState(new Date().getMonth() + 1);
  const [selectedYear, setSelectedYear] = useState(new Date().getFullYear());
  const [selectedDayInfo, setSelectedDayInfo] = useState(null);
  const [loadedPeriodKey, setLoadedPeriodKey] = useState(null);
  const [loadError, setLoadError] = useState(false);

  const cacheKey = `attendance_${selectedYear}_${selectedMonth}`;
  const activeCacheKeyRef = useRef(cacheKey);
  activeCacheKeyRef.current = cacheKey;
  const loadedPeriodKeyRef = useRef(null);
  loadedPeriodKeyRef.current = loadedPeriodKey;

  const mergeSyncedRecord = (list, syncedRec, year, month) => {
    if (!syncedRec?.attendance_date) return list;
    const syncedYmd = toYMD(syncedRec.attendance_date);
    const prefix = `${year}-${String(month).padStart(2, '0')}`;
    if (!syncedYmd || !syncedYmd.startsWith(prefix)) return list;
    const idx = list.findIndex((r) => toYMD(r.attendance_date) === syncedYmd);
    return idx >= 0
      ? list.map((r, i) => (i === idx ? { ...r, ...syncedRec } : r))
      : [...list, syncedRec];
  };

  useEffect(() => {
    let active = true;
    const targetYear = selectedYear;
    const targetMonth = selectedMonth;
    const targetKey = `attendance_${targetYear}_${targetMonth}`;

    setLoading(true);
    setLoadError(false);

    (async () => {
      const cached = await getCachedData(user, targetKey);
      const hasValidCache = Boolean(
        cached && Array.isArray(cached.attendance)
      );
      if (active && hasValidCache) {
        const initialRecords = mergeSyncedRecord(
          cached.attendance || [],
          attendanceSyncEventRef.current?.record,
          targetYear,
          targetMonth
        );
        setRecords(initialRecords);
        setHolidays(cached.holidays || []);
        setPermissions(cached.permissions || []);
        setPaidLeaves(cached.paidLeaves || []);
        if (cached.joiningDate) setJoiningDate(cached.joiningDate);
        if (cached.todayDate) setServerTodayYmd(cached.todayDate);
        loadedPeriodKeyRef.current = targetKey;
        setLoadedPeriodKey(targetKey);
        setLoadError(false);
        setTimeout(() => {
          if (active) setLoading(false);
        }, 350);
        fetchAttendance({
          silent: true,
          targetYear,
          targetMonth,
          targetCacheKey: targetKey,
        });
      } else if (active) {
        setRecords([]);
        setHolidays([]);
        setPermissions([]);
        setPaidLeaves([]);
        fetchAttendance({
          silent: false,
          targetYear,
          targetMonth,
          targetCacheKey: targetKey,
        });
      }
    })();
    return () => {
      active = false;
    };
  }, [selectedMonth, selectedYear]);

  useEffect(() => {
    if (!attendanceSyncEvent?.version) return;
    const markedRec = attendanceSyncEvent.record;
    if (!markedRec || !markedRec.attendance_date) {
      lastFetchedMetaRef.current = { key: '', at: 0 };
      if (isActiveRef.current && loadedPeriodKeyRef.current === cacheKey) {
        fetchAttendance({ silent: true, force: true });
      }
      return;
    }

    const markedYmd = toYMD(markedRec.attendance_date);
    const currentPrefix = `${selectedYear}-${String(selectedMonth).padStart(2, '0')}`;
    if (!markedYmd || !markedYmd.startsWith(currentPrefix)) {
      return;
    }

    // Wait until the full month is loaded before mutating records/cache;
    // otherwise initial attendanceSyncEvent on mount would overwrite cache with 1 day and cause A/A/A.
    if (loadedPeriodKeyRef.current !== cacheKey) {
      return;
    }

    setRecords((prev) => {
      const nextRecords = mergeSyncedRecord(prev, markedRec, selectedYear, selectedMonth);

      setCachedData(user, cacheKey, {
        attendance: nextRecords,
        holidays,
        permissions,
        paidLeaves,
        joiningDate,
        todayDate: serverTodayYmd || markedYmd,
      }).catch(() => {});

      return nextRecords;
    });
    lastFetchedMetaRef.current = { key: cacheKey, at: Date.now() };
  }, [attendanceSyncEvent?.version]);

  useEffect(() => {
    if (!isActive) return;
    if (loadedPeriodKeyRef.current !== cacheKey) return;
    const isSamePeriod = lastFetchedMetaRef.current.key === cacheKey;
    if (isSamePeriod && Date.now() - lastFetchedMetaRef.current.at < 15000) return;
    fetchAttendance({ silent: true });
  }, [isActive, cacheKey]);

  const fetchAttendance = async ({
    silent = false,
    force = false,
    targetYear = selectedYear,
    targetMonth = selectedMonth,
    targetCacheKey = cacheKey,
  } = {}) => {
    const reqKey = `${targetYear}-${targetMonth}`;
    if (fetchInFlightKeyRef.current === reqKey && !force) return;
    if (
      !force &&
      loadedPeriodKeyRef.current === targetCacheKey &&
      lastFetchedMetaRef.current.key === targetCacheKey &&
      Date.now() - lastFetchedMetaRef.current.at < 15000
    ) {
      setLoading(false);
      setRefreshing(false);
      return;
    }
    fetchInFlightKeyRef.current = reqKey;
    try {
      if (!silent) {
        setLoading(true);
        setLoadError(false);
      }
      const res = await getMonthlyAttendance({ month: targetMonth, year: targetYear });
      if (activeCacheKeyRef.current !== targetCacheKey) return;

      if (res.data?.success) {
        const mergedAttendance = mergeSyncedRecord(
          res.data.attendance || [],
          attendanceSyncEventRef.current?.record,
          targetYear,
          targetMonth
        );
        const nextData = {
          attendance: mergedAttendance,
          holidays: res.data.holidays || [],
          permissions: res.data.permissions || [],
          paidLeaves: res.data.paidLeaves || [],
          joiningDate: res.data.joiningDate || user?.joining_date || null,
          todayDate: res.data.todayDate || toYMD(new Date()),
        };
        setRecords(nextData.attendance);
        setHolidays(nextData.holidays);
        setPermissions(nextData.permissions);
        setPaidLeaves(nextData.paidLeaves);
        setJoiningDate(nextData.joiningDate);
        setServerTodayYmd(nextData.todayDate);
        loadedPeriodKeyRef.current = targetCacheKey;
        setLoadedPeriodKey(targetCacheKey);
        setLoadError(false);
        lastFetchedMetaRef.current = { key: targetCacheKey, at: Date.now() };
        setCachedData(user, targetCacheKey, nextData).catch(() => {});

        // Silently prefetch previous month into cache so switching months feels instant
        const prevMonth = targetMonth === 1 ? 12 : targetMonth - 1;
        const prevYear = targetMonth === 1 ? targetYear - 1 : targetYear;
        const prevKey = `attendance_${prevYear}_${prevMonth}`;
        getCachedData(user, prevKey)
          .then((prevCached) => {
            if (prevCached && Array.isArray(prevCached.attendance)) return;
            return getMonthlyAttendance({ month: prevMonth, year: prevYear }).then((pRes) => {
              if (pRes.data?.success) {
                setCachedData(user, prevKey, {
                  attendance: pRes.data.attendance || [],
                  holidays: pRes.data.holidays || [],
                  permissions: pRes.data.permissions || [],
                  paidLeaves: pRes.data.paidLeaves || [],
                  joiningDate: pRes.data.joiningDate || user?.joining_date || null,
                  todayDate: pRes.data.todayDate || toYMD(new Date()),
                }).catch(() => {});
              }
            });
          })
          .catch(() => {});
      } else if (Array.isArray(res.data)) {
        setRecords(res.data);
        setHolidays([]);
        setPermissions([]);
        setPaidLeaves([]);
        loadedPeriodKeyRef.current = targetCacheKey;
        setLoadedPeriodKey(targetCacheKey);
        setLoadError(false);
        lastFetchedMetaRef.current = { key: targetCacheKey, at: Date.now() };
      } else if (loadedPeriodKeyRef.current !== targetCacheKey) {
        setLoadError(true);
      }
    } catch (e) {
      if (
        activeCacheKeyRef.current === targetCacheKey &&
        loadedPeriodKeyRef.current !== targetCacheKey
      ) {
        setLoadError(true);
      }
    } finally {
      if (fetchInFlightKeyRef.current === reqKey) {
        fetchInFlightKeyRef.current = null;
      }
      if (activeCacheKeyRef.current === targetCacheKey) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  };

  const onRefresh = () => {
    setRefreshing(true);
    setLoadError(false);
    fetchAttendance({ silent: true, force: true });
  };

  const handlePrevMonth = () => {
    setLoading(true);
    setLoadError(false);
    if (selectedMonth === 1) {
      setSelectedMonth(12);
      setSelectedYear(selectedYear - 1);
    } else {
      setSelectedMonth(selectedMonth - 1);
    }
  };

  const handleNextMonth = () => {
    setLoading(true);
    setLoadError(false);
    if (selectedMonth === 12) {
      setSelectedMonth(1);
      setSelectedYear(selectedYear + 1);
    } else {
      setSelectedMonth(selectedMonth + 1);
    }
  };

  const todayYmd = serverTodayYmd || toYMD(new Date());
  const joiningYmd = useMemo(() => toYMD(joiningDate || user?.joining_date), [joiningDate, user?.joining_date]);

  // Build lookup maps by YYYY-MM-DD
  const recordMap = useMemo(() => {
    const map = {};
    records.forEach((r) => {
      const ymd = toYMD(r.attendance_date);
      if (ymd) map[ymd] = r;
    });
    return map;
  }, [records]);

  const holidayMap = useMemo(() => {
    const map = {};
    holidays.forEach((h) => {
      const ymd = toYMD(h.holiday_date || h.date);
      if (ymd) map[ymd] = h;
    });
    return map;
  }, [holidays]);

  const permissionMap = useMemo(() => {
    const map = {};
    permissions.forEach((p) => {
      const ymd = toYMD(p.permission_date);
      if (ymd) {
        if (!map[ymd]) map[ymd] = [];
        map[ymd].push(p);
      }
    });
    return map;
  }, [permissions]);

  const paidLeaveMap = useMemo(() => {
    const map = {};
    paidLeaves.forEach((pl) => {
      const ymd = toYMD(pl.leave_date);
      if (ymd) map[ymd] = pl;
    });
    return map;
  }, [paidLeaves]);

  // Matrix Code & Style Resolver
  const resolveCellMeta = (ymd, dayOfWeek) => {
    const isFuture = ymd > todayYmd;
    const hol = holidayMap[ymd] || null;
    const rec = recordMap[ymd] || null;
    const dayPerms = permissionMap[ymd] || [];
    const pl = paidLeaveMap[ymd] || null;

    if (isFuture) {
      if (hol) {
        const isGov = String(hol.holiday_type || '').toLowerCase().includes('government');
        return {
          code: isGov ? 'GH' : 'OH',
          statusLabel: isGov ? 'Government Holiday' : 'Office Holiday',
          bg: isGov ? colors.purpleBg : colors.skyBg,
          border: isGov ? colors.purpleBorder : colors.skyBorder,
          text: isGov ? colors.purple : colors.sky,
          rec: null,
          hol,
          dayPerms,
          pl,
          isFuture: true,
        };
      }
      if (dayOfWeek === 0) {
        return {
          code: 'S',
          statusLabel: 'Sunday',
          bg: colors.sundayBg,
          border: colors.sundayBorder,
          text: colors.sunday,
          rec: null,
          hol: null,
          dayPerms,
          pl: null,
          isFuture: true,
        };
      }
      return {
        code: '-',
        statusLabel: 'Upcoming',
        bg: colors.card,
        border: colors.borderSubtle,
        text: colors.textMuted,
        rec: null,
        hol: null,
        dayPerms,
        pl: null,
        isFuture: true,
      };
    }

    if (hol) {
      const isGov = String(hol.holiday_type || '').toLowerCase().includes('government');
      return {
        code: isGov ? 'GH' : 'OH',
        statusLabel: isGov ? 'Government Holiday' : 'Office Holiday',
        bg: isGov ? colors.purpleBg : colors.skyBg,
        border: isGov ? colors.purpleBorder : colors.skyBorder,
        text: isGov ? colors.purple : colors.sky,
        rec,
        hol,
        dayPerms,
        pl,
        isFuture: false,
      };
    }

    if (dayOfWeek === 0) {
      return {
        code: 'S',
        statusLabel: 'Sunday',
        bg: colors.sundayBg,
        border: colors.sundayBorder,
        text: colors.sunday,
        rec,
        hol: null,
        dayPerms,
        pl,
        isFuture: false,
      };
    }

    const st = String(rec?.attendance_status || '').toLowerCase().trim();
    const hasWorked = Boolean(
      rec && (
        rec.login_time ||
        ['present', 'on time', 'late', 'late check-in', 'work from home', 'wfh', 'early checkout', 'half day'].includes(st)
      )
    );

    if (joiningYmd && ymd < joiningYmd && !hasWorked) {
      return {
        code: '—',
        statusLabel: 'Before Joining',
        bg: colors.card,
        border: colors.borderSubtle,
        text: colors.textMuted,
        rec: null,
        hol: null,
        dayPerms,
        pl: null,
        isFuture: false,
        isPreJoining: true,
      };
    }

    if (st === 'half day') {
      return {
        code: 'HD',
        statusLabel: 'Half Day',
        bg: colors.goldBg,
        border: colors.goldBorder,
        text: colors.gold,
        rec,
        hol: null,
        dayPerms,
        pl: null,
        isFuture: false,
      };
    }
    if (st === 'late' || st === 'late check-in') {
      return {
        code: 'L',
        statusLabel: rec?.attendance_status || 'Late',
        bg: colors.orangeBg,
        border: colors.orangeBorder,
        text: colors.orange,
        rec,
        hol: null,
        dayPerms,
        pl: null,
        isFuture: false,
      };
    }
    if (
      st === 'present' ||
      st === 'on time' ||
      st === 'work from home' ||
      st === 'wfh' ||
      st === 'early checkout' ||
      rec?.login_time
    ) {
      return {
        code: 'P',
        statusLabel: (st === 'work from home' || st === 'wfh') ? 'Present' : (rec?.attendance_status || 'Present'),
        bg: colors.successBg,
        border: colors.successBorder,
        text: colors.success,
        rec,
        hol: null,
        dayPerms,
        pl: null,
        isFuture: false,
      };
    }
    if (ymd === todayYmd && (!rec || !st || st === 'not mention')) {
      return {
        code: '•',
        statusLabel: 'Not Mention',
        bg: colors.card,
        border: colors.primaryBlueBorder,
        text: colors.slate,
        rec,
        hol: null,
        dayPerms,
        pl: null,
        isFuture: false,
        isDashed: true,
      };
    }

    return {
      code: 'A',
      statusLabel: 'Absent',
      bg: colors.dangerBg,
      border: colors.dangerBorder,
      text: colors.danger,
      rec,
      hol: null,
      dayPerms,
      pl: null,
      isFuture: false,
    };
  };

  // Build calendar cells (Monday-first grid: Mon..Sun)
  const calendarCells = useMemo(() => {
    const rawFirstDay = new Date(selectedYear, selectedMonth - 1, 1).getDay(); // 0=Sun..6=Sat
    const leadingEmptyDays = (rawFirstDay + 6) % 7; // Mon=0..Sun=6
    const daysInMonth = new Date(selectedYear, selectedMonth, 0).getDate();
    const totalCells = Math.ceil((leadingEmptyDays + daysInMonth) / 7) * 7;
    const cells = [];

    for (let i = 0; i < totalCells; i++) {
      const dayNum = i - leadingEmptyDays + 1;
      if (dayNum < 1 || dayNum > daysInMonth) {
        cells.push({ empty: true, key: `empty-${i}` });
      } else {
        const ymd = `${selectedYear}-${String(selectedMonth).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
        const dayOfWeek = (i + 1) % 7; // 0=Sun (col 6), 1=Mon (col 0)..6=Sat (col 5)
        const meta = resolveCellMeta(ymd, dayOfWeek);
        cells.push({
          empty: false,
          key: ymd,
          dayNum,
          ymd,
          isToday: ymd === todayYmd,
          ...meta,
        });
      }
    }
    return cells;
  }, [selectedYear, selectedMonth, recordMap, holidayMap, permissionMap, paidLeaveMap, joiningYmd, todayYmd, colors]);

  // Compute Present, Absent, Late, Half Day counts matching Dashboard
  const summaryStats = useMemo(() => {
    let present = 0;
    let absent = 0;
    let late = 0;
    let halfDay = 0;
    calendarCells.forEach((cell) => {
      if (cell.empty || cell.isFuture || cell.isPreJoining) return;
      if (cell.code === 'P') present++;
      else if (cell.code === 'L') late++;
      else if (cell.code === 'HD') halfDay++;
      else if (cell.code === 'A') absent++;
    });
    return { present, absent, late, halfDay };
  }, [calendarCells]);

  const monthName = new Date(selectedYear, selectedMonth - 1).toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  });

  const totalPermMinsForSelected = (selectedDayInfo?.dayPerms || []).reduce(
    (sum, p) => sum + Number(p.duration_minutes || 0),
    0
  );

  const isCalendarLoading =
    loading || refreshing || (loadedPeriodKey !== cacheKey && !loadError);

  return (
          <ScrollView
        ref={scrollViewRef}
        scrollEventThrottle={16}
        onScroll={(e) => trackScrollOffset('tab_1', e.nativeEvent?.contentOffset?.y || 0)}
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
      {/* Month Navigator Header */}
      <View style={styles.navRow}>
        <TouchableOpacity
          onPress={handlePrevMonth}
          style={[styles.navBtn, { backgroundColor: colors.card, borderColor: colors.border }]}
        >
          <Feather name="chevron-left" size={18} color={colors.textPrimary} />
        </TouchableOpacity>
        <Text style={[styles.monthTitle, { color: colors.textPrimary }]}>{monthName}</Text>
        <TouchableOpacity
          onPress={handleNextMonth}
          style={[styles.navBtn, { backgroundColor: colors.card, borderColor: colors.border }]}
        >
          <Feather name="chevron-right" size={18} color={colors.textPrimary} />
        </TouchableOpacity>
      </View>

      {/* KPI Strip: Present, Absent, Late, Half Day */}
      <View style={styles.summaryRow}>
        <View style={[styles.summaryBox, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[styles.summaryLabel, { color: colors.textSecondary }]} numberOfLines={1}>Present</Text>
          {isCalendarLoading ? (
            <Skeleton width={24} height={22} borderRadius={6} style={{ marginTop: 4 }} />
          ) : (
            <Text style={[styles.summaryVal, { color: colors.success }]}>
              {loadError && loadedPeriodKey !== cacheKey ? '—' : summaryStats.present}
            </Text>
          )}
        </View>
        <View style={[styles.summaryBox, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[styles.summaryLabel, { color: colors.textSecondary }]} numberOfLines={1}>Absent</Text>
          {isCalendarLoading ? (
            <Skeleton width={24} height={22} borderRadius={6} style={{ marginTop: 4 }} />
          ) : (
            <Text style={[styles.summaryVal, { color: colors.danger }]}>
              {loadError && loadedPeriodKey !== cacheKey ? '—' : summaryStats.absent}
            </Text>
          )}
        </View>
        <View style={[styles.summaryBox, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[styles.summaryLabel, { color: colors.textSecondary }]} numberOfLines={1}>Late</Text>
          {isCalendarLoading ? (
            <Skeleton width={24} height={22} borderRadius={6} style={{ marginTop: 4 }} />
          ) : (
            <Text style={[styles.summaryVal, { color: colors.orange }]}>
              {loadError && loadedPeriodKey !== cacheKey ? '—' : summaryStats.late}
            </Text>
          )}
        </View>
        <View style={[styles.summaryBox, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[styles.summaryLabel, { color: colors.textSecondary }]} numberOfLines={1}>Half Day</Text>
          {isCalendarLoading ? (
            <Skeleton width={24} height={22} borderRadius={6} style={{ marginTop: 4 }} />
          ) : (
            <Text style={[styles.summaryVal, { color: colors.gold }]}>
              {loadError && loadedPeriodKey !== cacheKey ? '—' : summaryStats.halfDay}
            </Text>
          )}
        </View>
      </View>

      {/* Interactive Attendance Matrix Calendar */}
      <SpotlightTarget id="attendance_calendar" scrollViewRef={scrollViewRef}>
        <Card style={styles.calendarCard}>
        <View style={styles.calendarTopRow}>
          <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>Attendance Calendar</Text>
          <Text style={[styles.tapHint, { color: colors.textMuted }]}>Tap any date for full details</Text>
        </View>

        {/* Weekday Headers */}
        <View style={styles.weekHeaderRow}>
          {DAY_HEADERS.map((d, idx) => (
            <View key={d} style={styles.weekHeaderCell}>
              <Text
                style={[
                  styles.weekHeaderText,
                  { color: idx === 6 ? colors.sunday : colors.textSecondary },
                ]}
              >
                {d}
              </Text>
            </View>
          ))}
        </View>

        {isCalendarLoading ? (
          <View style={styles.gridWrap}>
            {Array.from({ length: 35 }).map((_, idx) => (
              <View key={idx} style={styles.dayCellOuter}>
                <Skeleton width="100%" height={52} borderRadius={8} />
              </View>
            ))}
          </View>
        ) : loadError && loadedPeriodKey !== cacheKey ? (
          <View style={styles.centerContainer}>
            <Feather name="alert-circle" size={24} color={colors.textMuted} />
            <Text style={[styles.loadingText, { color: colors.textSecondary, marginBottom: 12 }]}>
              Unable to load attendance calendar.
            </Text>
            <Button
              title="Retry"
              size="sm"
              onPress={() => fetchAttendance({ silent: false, force: true })}
            />
          </View>
        ) : (
          <View style={styles.gridWrap}>
            {calendarCells.map((cell) => {
              if (cell.empty) {
                return <View key={cell.key} style={styles.dayCellOuter} />;
              }

              return (
                <TouchableOpacity
                  key={cell.key}
                  activeOpacity={0.7}
                  onPress={() => setSelectedDayInfo(cell)}
                  style={styles.dayCellOuter}
                >
                  <View
                    style={[
                      styles.dayCellInner,
                      {
                        backgroundColor: cell.bg === 'transparent' ? colors.card : cell.bg,
                        borderColor: cell.isToday ? colors.primaryBlue : cell.border,
                        borderWidth: cell.isToday ? 2 : 1,
                        borderStyle: cell.isDashed ? 'dashed' : 'solid',
                      },
                      cell.isFuture && cell.code === '-' && { opacity: 0.75 },
                    ]}
                  >
                    <Text style={[styles.dayNumText, { color: colors.textPrimary }]}>
                      {cell.dayNum}
                    </Text>
                    <View style={styles.badgeRow}>
                      <Text style={[styles.codeBadgeText, { color: cell.text }]}>{cell.code}</Text>
                    </View>
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        )}

        {/* Matrix Legend (Permission shown inside date detail modal like Web Attendance Matrix) */}
        <View style={[styles.legendContainer, { borderTopColor: colors.borderSubtle }]}>
          {[
            { code: 'P', label: 'Present', color: colors.success, bg: colors.successBg },
            { code: 'L', label: 'Late', color: colors.orange, bg: colors.orangeBg },
            { code: 'A', label: 'Absent', color: colors.danger, bg: colors.dangerBg },
            { code: 'HD', label: 'Half Day', color: colors.gold, bg: colors.goldBg },
            { code: 'S', label: 'Sunday', color: colors.sunday, bg: colors.sundayBg },
            { code: 'OH', label: 'Office Holiday', color: colors.sky, bg: colors.skyBg },
            { code: 'GH', label: 'Govt Holiday', color: colors.purple, bg: colors.purpleBg },
          ].map((lg) => (
            <View key={lg.code} style={styles.legendItem}>
              <View style={[styles.legendBadge, { backgroundColor: lg.bg }]}>
                <Text style={[styles.legendCode, { color: lg.color }]}>{lg.code}</Text>
              </View>
              <Text style={[styles.legendLabel, { color: colors.textSecondary }]}>{lg.label}</Text>
            </View>
          ))}
        </View>
      </Card>
      </SpotlightTarget>

      {/* Date Details Modal (Same as Report Attendance Matrix Popover) */}
      <Modal
        visible={!!selectedDayInfo}
        transparent
        statusBarTranslucent
        animationType="fade"
        onRequestClose={() => setSelectedDayInfo(null)}
      >
        <TouchableWithoutFeedback onPress={() => setSelectedDayInfo(null)}>
          <View style={[styles.modalOverlay, { backgroundColor: colors.overlay, paddingTop: Math.max(insets.top + 12, 24) }]}>
            <TouchableWithoutFeedback onPress={() => {}}>
              <View
                style={[
                  styles.detailDialog,
                  { backgroundColor: colors.card, borderColor: colors.border },
                ]}
              >
                {selectedDayInfo && (
                  <>
                    <View style={[styles.detailHeader, { borderBottomColor: colors.borderSubtle }]}>
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.detailDateTitle, { color: colors.textPrimary }]}>
                          {formatDate(selectedDayInfo.ymd, {
                            weekday: 'short',
                            day: 'numeric',
                            month: 'short',
                            year: 'numeric',
                          })}
                        </Text>
                        <View style={{ marginTop: 6 }}>
                          <StatusBadge status={selectedDayInfo.statusLabel} size="md" />
                        </View>
                      </View>
                    </View>

                    <ScrollView style={{ maxHeight: 380 }} showsVerticalScrollIndicator={false}>
                      <View style={styles.detailBody}>
                        {/* Holiday Info */}
                        {selectedDayInfo.hol && (
                          <View
                            style={[
                              styles.infoBanner,
                              { backgroundColor: colors.primaryBlueLight, borderColor: colors.primaryBlueBorder },
                            ]}
                          >
                            <Feather name="calendar" size={15} color={colors.primaryBlue} style={{ marginRight: 8 }} />
                            <View style={{ flex: 1 }}>
                              <Text style={[styles.infoBannerTitle, { color: colors.textPrimary }]}>
                                {selectedDayInfo.hol.holiday_title || selectedDayInfo.hol.name || 'Holiday'}
                              </Text>
                              <Text style={[styles.infoBannerSub, { color: colors.textSecondary }]}>
                                {selectedDayInfo.hol.holiday_type || 'Company Holiday'}
                                {selectedDayInfo.hol.holiday_note ? ` — ${selectedDayInfo.hol.holiday_note}` : ''}
                              </Text>
                            </View>
                          </View>
                        )}

                        {/* Paid Leave Info */}
                        {selectedDayInfo.pl && (
                          <View
                            style={[
                              styles.infoBanner,
                              { backgroundColor: colors.tealBg, borderColor: colors.tealBorder },
                            ]}
                          >
                            <Feather name="briefcase" size={15} color={colors.teal} style={{ marginRight: 8 }} />
                            <View style={{ flex: 1 }}>
                              <Text style={[styles.infoBannerTitle, { color: colors.textPrimary }]}>
                                Paid Leave ({selectedDayInfo.pl.reason_category || 'Approved'})
                              </Text>
                              {selectedDayInfo.pl.reason_notes ? (
                                <Text style={[styles.infoBannerSub, { color: colors.textSecondary }]}>
                                  {selectedDayInfo.pl.reason_notes}
                                </Text>
                              ) : null}
                            </View>
                          </View>
                        )}

                        {/* Attendance Matrix Details */}
                        {selectedDayInfo.rec ? (
                          <View
                            style={[
                              styles.matrixBox,
                              { backgroundColor: colors.cardElevated, borderColor: colors.border },
                            ]}
                          >
                            <DetailRow
                              label="Check-In Time"
                              value={
                                selectedDayInfo.rec.login_time
                                  ? format24To12Hour(selectedDayInfo.rec.login_time)
                                  : '—'
                              }
                              colors={colors}
                            />
                            <DetailRow
                              label="Check-Out Time"
                              value={
                                selectedDayInfo.rec.logout_time
                                  ? `${format24To12Hour(selectedDayInfo.rec.logout_time)}${
                                      selectedDayInfo.rec.is_auto_checkout ? ' (Auto)' : ''
                                    }`
                                  : '—'
                              }
                              colors={colors}
                            />
                            <DetailRow
                              label="Working Hours"
                              value={formatDecimalHoursToHrMin(
                                selectedDayInfo.rec.total_working_hours ?? selectedDayInfo.rec.total_hours
                              )}
                              colors={colors}
                            />
                            {Number(selectedDayInfo.rec.late_minutes || 0) > 0 && (
                              <DetailRow
                                label="Late Duration"
                                value={`${formatHoursMinutes(selectedDayInfo.rec.late_minutes)}${
                                  totalPermMinsForSelected > 0
                                    ? ` (Net: ${formatHoursMinutes(
                                        Math.max(0, selectedDayInfo.rec.late_minutes - totalPermMinsForSelected)
                                      )} after permission)`
                                    : ''
                                }`}
                                valueColor={colors.warning}
                                colors={colors}
                              />
                            )}
                            {Number(selectedDayInfo.rec.early_minutes || 0) > 0 && (
                              <DetailRow
                                label="Early Check-Out"
                                value={formatHoursMinutes(selectedDayInfo.rec.early_minutes)}
                                valueColor={colors.purple}
                                colors={colors}
                              />
                            )}
                            {selectedDayInfo.rec.absent_reason ? (
                              <DetailRow
                                label="Remarks / Reason"
                                value={selectedDayInfo.rec.absent_reason}
                                colors={colors}
                              />
                            ) : null}
                            {selectedDayInfo.rec.is_wfh ? (
                              <DetailRow label="Mode" value="Work From Home" colors={colors} />
                            ) : null}
                          </View>
                        ) : !selectedDayInfo.hol && selectedDayInfo.code !== 'S' ? (
                          <Text style={[styles.noRecText, { color: colors.textSecondary }]}>
                            {selectedDayInfo.isFuture
                              ? 'Upcoming workday — no attendance logged yet.'
                              : 'No check-in/check-out punch recorded for this date.'}
                          </Text>
                        ) : null}

                        {/* Permission Details for this Date */}
                        {selectedDayInfo.dayPerms && selectedDayInfo.dayPerms.length > 0 && (
                          <View
                            style={[
                              styles.permSection,
                              { backgroundColor: colors.purpleBg, borderColor: colors.purpleBorder },
                            ]}
                          >
                            <View style={styles.permHeaderRow}>
                              <Feather name="clock" size={14} color={colors.purple} style={{ marginRight: 6 }} />
                              <Text style={[styles.permSectionTitle, { color: colors.purple }]}>
                                Permissions Used ({formatHoursMinutes(totalPermMinsForSelected)})
                              </Text>
                            </View>
                            {selectedDayInfo.dayPerms.map((p, idx) => (
                              <View key={p.id || idx} style={styles.permItem}>
                                <Text style={[styles.permTimeText, { color: colors.textPrimary }]}>
                                  {format24To12Hour(p.from_time)} – {format24To12Hour(p.to_time)} ({formatHoursMinutes(p.duration_minutes)})
                                </Text>
                                {p.reason ? (
                                  <Text style={[styles.permReasonText, { color: colors.textSecondary }]}>
                                    {p.reason}
                                  </Text>
                                ) : null}
                              </View>
                            ))}
                          </View>
                        )}
                      </View>
                    </ScrollView>

                    <View style={[styles.detailFooter, { borderTopColor: colors.borderSubtle }]}>
                      <Button
                        title="Close"
                        size="sm"
                        variant="outline"
                        style={{ backgroundColor: '#F1F5F9', borderColor: '#CBD5E1' }}
                        textStyle={{ color: '#334155' }}
                        onPress={() => setSelectedDayInfo(null)}
                      />
                    </View>
                  </>
                )}
              </View>
            </TouchableWithoutFeedback>
          </View>
        </TouchableWithoutFeedback>
      </Modal>
    </ScrollView>
  );
}

function DetailRow({ label, value, valueColor, colors }) {
  return (
    <View style={[styles.detailRow, { borderBottomColor: colors.borderSubtle }]}>
      <Text style={[styles.detailLabel, { color: colors.textSecondary }]}>{label}</Text>
      <Text style={[styles.detailValue, { color: valueColor || colors.textPrimary }]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: {
    padding: 14,
    paddingBottom: 28,
  },
  navRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  navBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  summaryRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12,
  },
  summaryBox: {
    flex: 1,
    borderRadius: 10,
    borderWidth: 1,
    paddingVertical: 10,
    paddingHorizontal: 6,
    alignItems: 'center',
  },
  summaryLabel: {
    fontSize: 11,
    fontWeight: '600',
  },
  summaryVal: {
    fontSize: 18,
    fontWeight: '800',
    marginTop: 2,
  },
  calendarCard: {
    padding: 14,
  },
  calendarTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  tapHint: {
    fontSize: 10.5,
    fontWeight: '500',
  },
  weekHeaderRow: {
    flexDirection: 'row',
    marginBottom: 6,
  },
  weekHeaderCell: {
    width: '14.285%',
    alignItems: 'center',
  },
  weekHeaderText: {
    fontSize: 11,
    fontWeight: '700',
  },
  gridWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  dayCellOuter: {
    width: '14.285%',
    padding: 2.5,
  },
  dayCellInner: {
    height: 52,
    borderRadius: 8,
    paddingVertical: 4,
    paddingHorizontal: 3,
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  dayNumText: {
    fontSize: 11,
    fontWeight: '600',
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  codeBadgeText: {
    fontSize: 11,
    fontWeight: '800',
  },
  permMiniTag: {
    borderRadius: 3,
    paddingHorizontal: 2.5,
    paddingVertical: 0.5,
  },
  permMiniTagText: {
    color: '#FFFFFF',
    fontSize: 7,
    fontWeight: '800',
  },
  centerContainer: {
    paddingVertical: 32,
    alignItems: 'center',
  },
  loadingText: {
    fontSize: 12,
    marginTop: 8,
  },
  legendContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  legendBadge: {
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: 4,
  },
  legendCode: {
    fontSize: 9.5,
    fontWeight: '800',
  },
  legendLabel: {
    fontSize: 10.5,
    fontWeight: '500',
  },
  modalOverlay: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 18,
  },
  detailDialog: {
    width: '100%',
    maxWidth: 400,
    borderRadius: 14,
    borderWidth: 1,
    overflow: 'hidden',
  },
  detailHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    padding: 16,
    borderBottomWidth: 1,
  },
  detailDateTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  closeBtn: {
    width: 28,
    height: 28,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  detailBody: {
    padding: 16,
    gap: 12,
  },
  infoBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 10,
    padding: 10,
  },
  infoBannerTitle: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  infoBannerSub: {
    fontSize: 11,
    marginTop: 2,
  },
  matrixBox: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 4,
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 9,
    borderBottomWidth: 1,
  },
  detailLabel: {
    fontSize: 12,
    fontWeight: '500',
  },
  detailValue: {
    fontSize: 12.5,
    fontWeight: '700',
    flexShrink: 1,
    textAlign: 'right',
    marginLeft: 10,
  },
  noRecText: {
    fontSize: 12.5,
    textAlign: 'center',
    paddingVertical: 10,
  },
  permSection: {
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
  },
  permHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 6,
  },
  permSectionTitle: {
    fontSize: 12,
    fontWeight: '700',
  },
  permItem: {
    marginTop: 4,
  },
  permTimeText: {
    fontSize: 12,
    fontWeight: '600',
  },
  permReasonText: {
    fontSize: 11,
    marginTop: 1,
  },
  detailFooter: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderTopWidth: 1,
    alignItems: 'flex-end',
  },
});
