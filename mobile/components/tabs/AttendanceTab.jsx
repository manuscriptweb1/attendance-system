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
import useResponsive from '../../utils/responsive';
import { getCachedData, setCachedData } from '../../utils/cache';
import Card from '../ui/Card';
import StatusBadge from '../ui/StatusBadge';
import Button from '../ui/Button';
import Skeleton from '../ui/Skeleton';
import { formatDate, toYMD } from '../../utils/dateUtils';
import { format24To12Hour, formatDecimalHoursToHrMin } from '../../utils/formatTime';

const FILTERS = ['All', 'Present', 'Late', 'Half Day', 'Absent', 'WFH'];
const DAY_HEADERS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export default function AttendanceScreen({ isActive = false, attendanceSyncEvent = null }) {
  const { colors } = useTheme();
  const { user } = useAuth();
  const insets = useSafeAreaInsets();
  const { horizontalPadding, containerStyle } = useResponsive();
  const isActiveRef = useRef(isActive);
  isActiveRef.current = isActive;

  const [records, setRecords] = useState([]);
  const [holidays, setHolidays] = useState([]);
  const [permissions, setPermissions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedMonth, setSelectedMonth] = useState(new Date().getMonth() + 1);
  const [selectedYear, setSelectedYear] = useState(new Date().getFullYear());
  const [activeFilter, setActiveFilter] = useState('All');
  const [viewMode, setViewMode] = useState('timeline');
  const [selectedDayInfo, setSelectedDayInfo] = useState(null);
  const [loadError, setLoadError] = useState(false);

  const cacheKey = `attendance_${selectedYear}_${selectedMonth}`;

  const fetchAttendance = async ({ silent = false } = {}) => {
    try {
      if (!silent) setLoading(true);
      setLoadError(false);
      const res = await getMonthlyAttendance({ month: selectedMonth, year: selectedYear });
      if (res.data?.success) {
        const recs = res.data.attendance || res.data.records || [];
        const hols = res.data.holidays || [];
        const perms = res.data.permissions || [];
        setRecords(recs);
        setHolidays(hols);
        setPermissions(perms);
        setCachedData(user, cacheKey, { records: recs, holidays: hols, permissions: perms }).catch(() => {});
      }
    } catch {
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    (async () => {
      const cached = await getCachedData(user, cacheKey).catch(() => null);
      if (active && cached) {
        setRecords(cached.records || []);
        setHolidays(cached.holidays || []);
        setPermissions(cached.permissions || []);
        setLoading(false);
      }
      if (active) {
        fetchAttendance({ silent: Boolean(cached) });
      }
    })();
    return () => {
      active = false;
    };
  }, [selectedMonth, selectedYear]);

  // Sync live check-in/out from HomeTab
  useEffect(() => {
    if (!attendanceSyncEvent?.record) return;
    const rec = attendanceSyncEvent.record;
    const recYmd = toYMD(rec.attendance_date);
    if (!recYmd) return;
    const [y, m] = recYmd.split('-').map(Number);
    if (y === selectedYear && m === selectedMonth) {
      setRecords((prev) => {
        const idx = prev.findIndex((r) => toYMD(r.attendance_date) === recYmd);
        if (idx >= 0) {
          const next = [...prev];
          next[idx] = { ...next[idx], ...rec };
          return next;
        }
        return [rec, ...prev];
      });
    }
  }, [attendanceSyncEvent, selectedMonth, selectedYear]);

  const onRefresh = async () => {
    setRefreshing(true);
    await fetchAttendance({ silent: true });
    setRefreshing(false);
  };

  const changeMonth = (delta) => {
    let m = selectedMonth + delta;
    let y = selectedYear;
    if (m < 1) {
      m = 12;
      y -= 1;
    } else if (m > 12) {
      m = 1;
      y += 1;
    }
    setSelectedMonth(m);
    setSelectedYear(y);
  };

  const monthLabel = useMemo(() => {
    const dt = new Date(selectedYear, selectedMonth - 1, 1);
    return dt.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  }, [selectedMonth, selectedYear]);

  const holidayMap = useMemo(() => {
    const map = {};
    (holidays || []).forEach((h) => {
      const ymd = toYMD(h.holiday_date || h.date);
      if (ymd) map[ymd] = h;
    });
    return map;
  }, [holidays]);

  const permMap = useMemo(() => {
    const map = {};
    (permissions || []).forEach((p) => {
      const ymd = toYMD(p.permission_date || p.date);
      if (ymd) {
        map[ymd] = map[ymd] ? [...map[ymd], p] : [p];
      }
    });
    return map;
  }, [permissions]);

  const recordMap = useMemo(() => {
    const map = {};
    (records || []).forEach((r) => {
      const ymd = toYMD(r.attendance_date);
      if (ymd) map[ymd] = r;
    });
    return map;
  }, [records]);

  const calendarCells = useMemo(() => {
    const daysInMonth = new Date(selectedYear, selectedMonth, 0).getDate();
    const firstDow = new Date(selectedYear, selectedMonth - 1, 1).getDay(); // 0=Sun..6=Sat
    const leadingBlanks = (firstDow + 6) % 7; // Mon=0..Sun=6
    const cells = [];
    for (let i = 0; i < leadingBlanks; i += 1) cells.push(null);
    for (let d = 1; d <= daysInMonth; d += 1) {
      const ymd = `${selectedYear}-${String(selectedMonth).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      cells.push({ day: d, ymd, record: recordMap[ymd] || null, holiday: holidayMap[ymd] || null });
    }
    return cells;
  }, [selectedYear, selectedMonth, recordMap, holidayMap]);

  // Compute summary stats
  const stats = useMemo(() => {
    let present = 0;
    let halfDay = 0;
    let absent = 0;
    let totalHours = 0;
    (records || []).forEach((r) => {
      const st = String(r.attendance_status || '').toLowerCase();
      if (st === 'present' || st === 'late' || st === 'wfh') present += 1;
      else if (st === 'half day' || st === 'half_day') halfDay += 1;
      else if (st === 'absent') absent += 1;
      if (r.total_working_hours) totalHours += Number(r.total_working_hours) || 0;
    });
    return { present, halfDay, absent, totalHours };
  }, [records]);

  const sortedTimeline = useMemo(() => {
    const list = [...(records || [])].sort((a, b) => {
      const da = toYMD(a.attendance_date) || '';
      const db = toYMD(b.attendance_date) || '';
      return db.localeCompare(da);
    });
    if (activeFilter === 'All') return list;
    return list.filter((r) => {
      const st = String(r.attendance_status || '').toLowerCase();
      if (activeFilter === 'WFH') return Boolean(r.is_wfh) || st === 'wfh';
      if (activeFilter === 'Half Day') return st === 'half day' || st === 'half_day';
      return st === activeFilter.toLowerCase();
    });
  }, [records, activeFilter]);

  const formatTimeDisplay = (val) => {
    if (!val) return '--:--';
    const d = new Date(val);
    if (!isNaN(d.getTime())) {
      return d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });
    }
    return format24To12Hour(String(val)) || String(val);
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingHorizontal: horizontalPadding },
          containerStyle,
        ]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            colors={[colors.primaryBlue]}
            tintColor={colors.primaryBlue}
          />
        }
        showsVerticalScrollIndicator={false}
      >
        {/* Month Switcher + View Toggle */}
        <Card style={styles.monthCard}>
          <TouchableOpacity onPress={() => changeMonth(-1)} style={styles.navBtn}>
            <Feather name="chevron-left" size={20} color={colors.textPrimary} />
          </TouchableOpacity>
          <View style={styles.monthCenter}>
            <Feather name="calendar" size={15} color={colors.primaryBlue} />
            <Text style={[styles.monthText, { color: colors.textPrimary }]}>{monthLabel}</Text>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <TouchableOpacity
              onPress={() => setViewMode((m) => (m === 'timeline' ? 'calendar' : 'timeline'))}
              style={[
                styles.viewToggleBtn,
                {
                  backgroundColor: viewMode === 'calendar' ? colors.primaryBlueLight : colors.surfaceSubtle,
                  borderColor: viewMode === 'calendar' ? colors.primaryBlue : colors.borderSubtle,
                },
              ]}
              hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
            >
              <Feather
                name={viewMode === 'timeline' ? 'grid' : 'list'}
                size={15}
                color={viewMode === 'calendar' ? colors.primaryBlue : colors.textSecondary}
              />
            </TouchableOpacity>
            <TouchableOpacity onPress={() => changeMonth(1)} style={styles.navBtn}>
              <Feather name="chevron-right" size={20} color={colors.textPrimary} />
            </TouchableOpacity>
          </View>
        </Card>

        {/* Compact Summary KPI Strip */}
        <View style={styles.kpiRow}>
          <View style={[styles.kpiPill, { backgroundColor: colors.successBg, borderColor: colors.border }]}>
            <Text style={[styles.kpiVal, { color: colors.success }]}>{stats.present}</Text>
            <Text style={[styles.kpiLbl, { color: colors.textSecondary }]}>Present</Text>
          </View>
          <View style={[styles.kpiPill, { backgroundColor: colors.goldBg, borderColor: colors.border }]}>
            <Text style={[styles.kpiVal, { color: colors.gold }]}>{stats.halfDay}</Text>
            <Text style={[styles.kpiLbl, { color: colors.textSecondary }]}>Half Day</Text>
          </View>
          <View style={[styles.kpiPill, { backgroundColor: colors.dangerBg, borderColor: colors.border }]}>
            <Text style={[styles.kpiVal, { color: colors.danger }]}>{stats.absent}</Text>
            <Text style={[styles.kpiLbl, { color: colors.textSecondary }]}>Absent</Text>
          </View>
          <View style={[styles.kpiPill, { backgroundColor: colors.primaryBlueLight, borderColor: colors.border }]}>
            <Text style={[styles.kpiVal, { color: colors.primaryBlue }]}>
              {formatDecimalHoursToHrMin(stats.totalHours)}
            </Text>
            <Text style={[styles.kpiLbl, { color: colors.textSecondary }]}>Hours</Text>
          </View>
        </View>

        {/* Compact Calendar Grid (when toggled) */}
        {viewMode === 'calendar' ? (
          <Card style={styles.calCard}>
            <View style={styles.calHeaderRow}>
              {DAY_HEADERS.map((dh) => (
                <Text key={dh} style={[styles.calHeaderTxt, { color: colors.textMuted }]}>
                  {dh}
                </Text>
              ))}
            </View>
            <View style={styles.calGrid}>
              {calendarCells.map((cell, i) => {
                if (!cell) return <View key={`blank-${i}`} style={styles.calCell} />;
                const st = String(cell.record?.attendance_status || '').toLowerCase();
                let dotColor = null;
                if (cell.holiday) dotColor = colors.purple;
                else if (cell.record?.is_wfh || st === 'wfh') dotColor = colors.teal;
                else if (st === 'present') dotColor = colors.success;
                else if (st === 'late') dotColor = colors.orange;
                else if (st === 'half day' || st === 'half_day') dotColor = colors.gold;
                else if (st === 'absent') dotColor = colors.danger;

                return (
                  <TouchableOpacity
                    key={cell.ymd}
                    style={[
                      styles.calCell,
                      {
                        backgroundColor: dotColor ? colors.surfaceSubtle : 'transparent',
                        borderColor: dotColor ? colors.borderSubtle : 'transparent',
                      },
                    ]}
                    disabled={!cell.record && !cell.holiday}
                    onPress={() =>
                      setSelectedDayInfo({
                        record: cell.record || { attendance_status: cell.holiday?.holiday_title || 'Holiday' },
                        holiday: cell.holiday,
                        permissions: permMap[cell.ymd] || [],
                        ymd: cell.ymd,
                      })
                    }
                  >
                    <Text
                      style={[
                        styles.calDayTxt,
                        { color: cell.record || cell.holiday ? colors.textPrimary : colors.textMuted },
                      ]}
                    >
                      {cell.day}
                    </Text>
                    {dotColor ? <View style={[styles.calDot, { backgroundColor: dotColor }]} /> : null}
                  </TouchableOpacity>
                );
              })}
            </View>
          </Card>
        ) : null}

        {/* Filter Chips */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterRow}
        >
          {FILTERS.map((f) => {
            const active = activeFilter === f;
            return (
              <TouchableOpacity
                key={f}
                onPress={() => setActiveFilter(f)}
                style={[
                  styles.filterChip,
                  {
                    backgroundColor: active ? colors.primaryBlue : colors.card,
                    borderColor: active ? colors.primaryBlue : colors.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.filterText,
                    { color: active ? '#FFFFFF' : colors.textSecondary },
                  ]}
                >
                  {f}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {/* Daily Timeline Feed */}
        {loading ? (
          <View style={{ gap: 10 }}>
            <Skeleton height={88} borderRadius={16} />
            <Skeleton height={88} borderRadius={16} />
            <Skeleton height={88} borderRadius={16} />
          </View>
        ) : loadError && records.length === 0 ? (
          <Card style={styles.emptyCard}>
            <Feather name="wifi-off" size={28} color={colors.textMuted} />
            <Text style={[styles.emptyTitle, { color: colors.textPrimary }]}>
              Unable to load attendance
            </Text>
            <Button title="Retry" onPress={() => fetchAttendance()} size="sm" />
          </Card>
        ) : sortedTimeline.length === 0 ? (
          <Card style={styles.emptyCard}>
            <Feather name="clock" size={28} color={colors.textMuted} />
            <Text style={[styles.emptyTitle, { color: colors.textPrimary }]}>
              No records for {activeFilter === 'All' ? monthLabel : activeFilter}
            </Text>
            <Text style={[styles.emptySub, { color: colors.textSecondary }]}>
              Daily check-in & check-out timeline cards will appear here.
            </Text>
          </Card>
        ) : (
          <View style={styles.timelineList}>
            {sortedTimeline.map((rec, idx) => {
              const ymd = toYMD(rec.attendance_date);
              const dt = ymd ? new Date(`${ymd}T00:00:00`) : new Date();
              const dayNum = !isNaN(dt.getDate()) ? String(dt.getDate()).padStart(2, '0') : '--';
              const weekday = !isNaN(dt.getTime())
                ? dt.toLocaleDateString('en-US', { weekday: 'short' })
                : '';
              const hours = Number(rec.total_working_hours || 0);
              const progressPct = Math.min(100, Math.round((hours / 9) * 100));
              const hol = holidayMap[ymd];
              const dayPerms = permMap[ymd] || [];

              return (
                <TouchableOpacity
                  key={rec.id || ymd || idx}
                  activeOpacity={0.82}
                  onPress={() => setSelectedDayInfo({ record: rec, holiday: hol, permissions: dayPerms, ymd })}
                >
                  <Card style={styles.dayCard}>
                    <View style={styles.dayCardTop}>
                      {/* Date Badge */}
                      <View
                        style={[
                          styles.dateBadge,
                          { backgroundColor: colors.surfaceSubtle, borderColor: colors.borderSubtle },
                        ]}
                      >
                        <Text style={[styles.dateDayNum, { color: colors.textPrimary }]}>{dayNum}</Text>
                        <Text style={[styles.dateWeekday, { color: colors.textSecondary }]}>{weekday}</Text>
                      </View>

                      {/* Punch Times & Tags */}
                      <View style={styles.dayMiddle}>
                        <View style={styles.statusRow}>
                          <StatusBadge status={rec.attendance_status || 'Present'} size="sm" />
                          {rec.is_wfh ? (
                            <View style={[styles.wfhPill, { backgroundColor: colors.tealBg }]}>
                              <Feather name="home" size={10} color={colors.teal} />
                              <Text style={[styles.wfhText, { color: colors.teal }]}>WFH</Text>
                            </View>
                          ) : null}
                          {hol ? (
                            <View style={[styles.wfhPill, { backgroundColor: colors.purpleBg }]}>
                              <Text style={[styles.wfhText, { color: colors.purple }]}>Holiday</Text>
                            </View>
                          ) : null}
                        </View>

                        <View style={styles.punchRow}>
                          <Feather name="log-in" size={12} color={colors.success} />
                          <Text style={[styles.punchText, { color: colors.textPrimary }]}>
                            {formatTimeDisplay(rec.login_time)}
                          </Text>
                          <Feather name="arrow-right" size={11} color={colors.textMuted} />
                          <Feather name="log-out" size={12} color={colors.danger} />
                          <Text style={[styles.punchText, { color: colors.textPrimary }]}>
                            {formatTimeDisplay(rec.logout_time)}
                          </Text>
                        </View>

                        {/* Hours Progress Bar */}
                        <View style={[styles.progressTrack, { backgroundColor: colors.borderSubtle }]}>
                          <View
                            style={[
                              styles.progressFill,
                              {
                                width: `${progressPct}%`,
                                backgroundColor:
                                  hours >= 8 ? colors.success : hours >= 4 ? colors.primaryBlue : colors.gold,
                              },
                            ]}
                          />
                        </View>
                      </View>

                      {/* Total Hours */}
                      <View style={styles.hoursCol}>
                        <Text style={[styles.hoursVal, { color: colors.textPrimary }]}>
                          {hours > 0 ? formatDecimalHoursToHrMin(hours) : '--'}
                        </Text>
                        <Feather name="chevron-right" size={15} color={colors.textMuted} />
                      </View>
                    </View>
                  </Card>
                </TouchableOpacity>
              );
            })}
          </View>
        )}
      </ScrollView>

      {/* Day Detail Modal */}
      <Modal
        visible={Boolean(selectedDayInfo)}
        transparent
        animationType="fade"
        onRequestClose={() => setSelectedDayInfo(null)}
      >
        <TouchableWithoutFeedback onPress={() => setSelectedDayInfo(null)}>
          <View style={styles.modalOverlay}>
            <TouchableWithoutFeedback>
              <View
                style={[
                  styles.modalBox,
                  {
                    backgroundColor: colors.card,
                    borderColor: colors.border,
                    paddingBottom: Math.max(20, insets.bottom + 12),
                  },
                ]}
              >
                {selectedDayInfo ? (
                  <>
                    <View style={styles.modalHeader}>
                      <Text style={[styles.modalTitle, { color: colors.textPrimary }]}>
                        {formatDate(selectedDayInfo.ymd)}
                      </Text>
                      <TouchableOpacity onPress={() => setSelectedDayInfo(null)}>
                        <Feather name="x" size={20} color={colors.textSecondary} />
                      </TouchableOpacity>
                    </View>
                    <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
                      <StatusBadge status={selectedDayInfo.record?.attendance_status || 'Present'} />
                      {selectedDayInfo.record?.is_wfh ? <StatusBadge status="WFH" /> : null}
                    </View>
                    <View style={[styles.detailRow, { borderBottomColor: colors.borderSubtle }]}>
                      <Text style={[styles.detailLbl, { color: colors.textSecondary }]}>Check In</Text>
                      <Text style={[styles.detailVal, { color: colors.textPrimary }]}>
                        {formatTimeDisplay(selectedDayInfo.record?.login_time)}
                      </Text>
                    </View>
                    <View style={[styles.detailRow, { borderBottomColor: colors.borderSubtle }]}>
                      <Text style={[styles.detailLbl, { color: colors.textSecondary }]}>Check Out</Text>
                      <Text style={[styles.detailVal, { color: colors.textPrimary }]}>
                        {formatTimeDisplay(selectedDayInfo.record?.logout_time)}
                      </Text>
                    </View>
                    <View style={[styles.detailRow, { borderBottomColor: colors.borderSubtle }]}>
                      <Text style={[styles.detailLbl, { color: colors.textSecondary }]}>Total Hours</Text>
                      <Text style={[styles.detailVal, { color: colors.primaryBlue }]}>
                        {selectedDayInfo.record?.total_working_hours
                          ? formatDecimalHoursToHrMin(Number(selectedDayInfo.record.total_working_hours))
                          : '--'}
                      </Text>
                    </View>
                    {selectedDayInfo.record?.address_login ? (
                      <View style={[styles.detailRow, { borderBottomColor: colors.borderSubtle }]}>
                        <Text style={[styles.detailLbl, { color: colors.textSecondary }]}>Location</Text>
                        <Text style={[styles.detailVal, { color: colors.textPrimary, flex: 1, textAlign: 'right' }]}>
                          {selectedDayInfo.record.address_login}
                        </Text>
                      </View>
                    ) : null}
                  </>
                ) : null}
              </View>
            </TouchableWithoutFeedback>
          </View>
        </TouchableWithoutFeedback>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { paddingTop: 14, paddingBottom: 32, gap: 12 },
  monthCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  navBtn: { padding: 6 },
  viewToggleBtn: {
    width: 30,
    height: 30,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  calCard: { padding: 12, gap: 8 },
  calHeaderRow: { flexDirection: 'row' },
  calHeaderTxt: { flex: 1, textAlign: 'center', fontSize: 11, fontWeight: '700' },
  calGrid: { flexDirection: 'row', flexWrap: 'wrap' },
  calCell: {
    width: '14.285%',
    aspectRatio: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
    borderWidth: 1,
    gap: 3,
  },
  calDayTxt: { fontSize: 12.5, fontWeight: '700' },
  calDot: { width: 5, height: 5, borderRadius: 999 },
  monthCenter: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  monthText: { fontSize: 15, fontWeight: '700' },
  kpiRow: { flexDirection: 'row', gap: 8 },
  kpiPill: {
    flex: 1,
    paddingVertical: 10,
    paddingHorizontal: 6,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
  },
  kpiVal: { fontSize: 15, fontWeight: '800' },
  kpiLbl: { fontSize: 11, fontWeight: '600', marginTop: 2 },
  filterRow: { gap: 8, paddingVertical: 2 },
  filterChip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
  },
  filterText: { fontSize: 12.5, fontWeight: '700' },
  timelineList: { gap: 10 },
  dayCard: { padding: 12 },
  dayCardTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  dateBadge: {
    width: 48,
    height: 52,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dateDayNum: { fontSize: 17, fontWeight: '800', lineHeight: 20 },
  dateWeekday: { fontSize: 11, fontWeight: '600', textTransform: 'uppercase' },
  dayMiddle: { flex: 1, gap: 6 },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  wfhPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
  },
  wfhText: { fontSize: 10.5, fontWeight: '700' },
  punchRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  punchText: { fontSize: 12.5, fontWeight: '600' },
  progressTrack: { height: 4, borderRadius: 999, overflow: 'hidden' },
  progressFill: { height: 4, borderRadius: 999 },
  hoursCol: { alignItems: 'flex-end', gap: 4 },
  hoursVal: { fontSize: 12.5, fontWeight: '700' },
  emptyCard: { padding: 28, alignItems: 'center', gap: 8 },
  emptyTitle: { fontSize: 15, fontWeight: '700' },
  emptySub: { fontSize: 12.5, textAlign: 'center' },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'flex-end',
  },
  modalBox: {
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderWidth: 1,
    padding: 20,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  modalTitle: { fontSize: 17, fontWeight: '800' },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderBottomWidth: 1,
    gap: 12,
  },
  detailLbl: { fontSize: 13, fontWeight: '600' },
  detailVal: { fontSize: 13, fontWeight: '700' },
});
