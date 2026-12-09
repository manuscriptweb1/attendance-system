import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  RefreshControl,
  TouchableOpacity,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { getAllHolidays } from '../services/api';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import useResponsive from '../utils/responsive';
import { getCachedData, setCachedData } from '../utils/cache';
import Card from '../components/ui/Card';
import StatusBadge from '../components/ui/StatusBadge';
import Skeleton from '../components/ui/Skeleton';
import EmployeeAvatar from '../components/common/EmployeeAvatar';
import { formatDate, toYMD } from '../utils/dateUtils';

export default function HolidaysScreen() {
  const { colors } = useTheme();
  const { user } = useAuth();
  const router = useRouter();
  const { horizontalPadding, containerStyle } = useResponsive();

  const [holidays, setHolidays] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      const cached = await getCachedData(user, 'holidays');
      if (active && Array.isArray(cached) && cached.length > 0) {
        setHolidays(cached);
        setLoading(false);
        fetchHolidays({ silent: true });
      } else {
        const dashCache = await getCachedData(user, 'dashboard').catch(() => null);
        if (active && Array.isArray(dashCache?.upcoming_holidays) && dashCache.upcoming_holidays.length > 0) {
          setHolidays(dashCache.upcoming_holidays);
          setLoading(false);
          fetchHolidays({ silent: true });
        } else if (active) {
          fetchHolidays({ silent: false });
        }
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const fetchHolidays = async ({ silent = false } = {}) => {
    try {
      if (!silent) setLoading(true);
      const res = await getAllHolidays();
      const rawList = res.data?.holidays || (Array.isArray(res.data) ? res.data : []);
      const normalized = rawList
        .filter((h) => h.is_enabled !== false)
        .map((h) => ({
          ...h,
          date: h.holiday_date || h.date,
          name: h.holiday_title || h.name || 'Holiday',
          type: h.holiday_type || h.type || 'Office Holiday',
        }));
      setHolidays(normalized);
      setCachedData(user, 'holidays', normalized).catch(() => {});
    } catch (e) {
      // handled silently
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  const onRefresh = () => {
    setRefreshing(true);
    fetchHolidays({ silent: true });
  };

  const todayYmd = toYMD(new Date());
  const getHolidayYmd = (raw) => {
    if (!raw) return null;
    const str = String(raw).trim();
    const dateOnly = str.includes('T') ? str.split('T')[0] : str.substring(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(dateOnly)) return dateOnly;
    const d = new Date(str);
    return isNaN(d.getTime()) ? null : toYMD(d);
  };

  const groupedHolidays = useMemo(() => {
    const map = new Map();
    const sorted = [...holidays].sort((a, b) => {
      const ya = getHolidayYmd(a.date) || '';
      const yb = getHolidayYmd(b.date) || '';
      return yb.localeCompare(ya);
    });
    sorted.forEach((h) => {
      const ymd = getHolidayYmd(h.date);
      let key = '0000-00';
      let label = 'Other';
      if (ymd) {
        key = ymd.slice(0, 7);
        const [yr, mo] = key.split('-').map(Number);
        const d = new Date(yr, (mo || 1) - 1, 1);
        if (!isNaN(d.getTime())) {
          label = d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
        }
      }
      if (!map.has(key)) {
        map.set(key, { key, label, items: [] });
      }
      map.get(key).items.push({ ...h, _ymd: ymd });
    });
    return Array.from(map.values()).sort((a, b) => b.key.localeCompare(a.key));
  }, [holidays]);

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.background }]}>
      {/* Header with Back Button */}
      <View style={[styles.headerBar, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
        <TouchableOpacity
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)'))}
          style={styles.backBtn}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Feather name="arrow-left" size={20} color={colors.textPrimary} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: colors.textPrimary }]}>Holiday Calendar</Text>
        <TouchableOpacity onPress={() => router.push('/(tabs)/profile')}>
          <EmployeeAvatar user={user} size={30} />
        </TouchableOpacity>
      </View>

      <ScrollView
        style={styles.container}
        contentContainerStyle={[
          styles.content,
          containerStyle,
          { paddingHorizontal: horizontalPadding },
        ]}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primaryBlue} />
        }
      >
        {/* Compact Banner */}
        <Card style={styles.banner}>
          <View style={[styles.bannerIcon, { backgroundColor: colors.primaryBlueLight, borderColor: colors.primaryBlueBorder }]}>
            <Feather name="calendar" size={20} color={colors.primaryBlue} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.bannerTitle, { color: colors.textPrimary }]}>Company Holiday Calendar</Text>
            <Text style={[styles.bannerSub, { color: colors.textSecondary }]}>
              Official non-working days & public holidays
            </Text>
          </View>
        </Card>

        {/* Month-by-Month Holidays */}
        <Card>
          <Text style={[styles.sectionTitle, { color: colors.textPrimary, marginBottom: 10 }]}>
            Holidays ({holidays.length})
          </Text>

          {loading || refreshing ? (
            <View style={{ gap: 10 }}>
              {[0, 1, 2, 3].map((k) => (
                <View key={k} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6 }}>
                  <Skeleton width={52} height={54} borderRadius={12} />
                  <View style={{ flex: 1, gap: 8 }}>
                    <Skeleton width="68%" height={14} borderRadius={6} />
                    <Skeleton width={90} height={11} borderRadius={6} />
                  </View>
                </View>
              ))}
            </View>
          ) : groupedHolidays.length === 0 ? (
            <Text style={[styles.emptyText, { color: colors.textMuted }]}>No holidays scheduled.</Text>
          ) : (
            groupedHolidays.map((group, gIdx) => (
              <View key={group.key} style={gIdx > 0 ? { marginTop: 14 } : undefined}>
                <View style={[styles.monthGroupHeader, { borderBottomColor: colors.borderSubtle }]}>
                  <Text style={[styles.monthGroupTitle, { color: colors.textSecondary }]}>
                    {group.label}
                  </Text>
                  <Text style={[styles.monthGroupCount, { color: colors.textMuted }]}>
                    {group.items.length}
                  </Text>
                </View>
                {group.items.map((h, i) => {
                  const isUpcoming = h._ymd ? h._ymd >= todayYmd : true;
                  return <HolidayRow key={h.id || `${group.key}-${i}`} item={h} isUpcoming={isUpcoming} colors={colors} />;
                })}
              </View>
            ))
          )}
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}

function HolidayRow({ item, isUpcoming, colors }) {
  const hDate = item.date || item.holiday_date;
  const d = hDate ? new Date(hDate) : new Date();
  const dayNum = !isNaN(d.getDate()) ? d.getDate() : '--';
  const monthName = !isNaN(d.getTime()) ? d.toLocaleDateString('en-US', { month: 'short' }) : '--';
  const weekday = !isNaN(d.getTime()) ? d.toLocaleDateString('en-US', { weekday: 'short' }) : '';
  const hTitle = item.name || item.holiday_title || 'Holiday';
  const hType = item.type || item.holiday_type || 'Office Holiday';

  const isGov = String(hType).toLowerCase().includes('government');

  return (
    <View
      style={[
        styles.row,
        { borderBottomColor: colors.borderSubtle },
        !isUpcoming && { opacity: 0.65 },
      ]}
    >
      <View style={styles.dateBox}>
        <Text style={[styles.dateDay, { color: isGov ? colors.purple : colors.teal }]}>{dayNum}</Text>
        <Text style={[styles.dateMonth, { color: colors.textSecondary }]}>{monthName}</Text>
      </View>

      <View style={styles.infoCol}>
        <Text style={[styles.holidayTitle, { color: colors.textPrimary }]}>{hTitle}</Text>
        <Text style={[styles.holidayWeekday, { color: colors.textSecondary }]}>
          {weekday}{hDate ? ` • ${formatDate(hDate)}` : ''}
        </Text>
        {item.notes || item.holiday_note ? (
          <Text style={[styles.holidayNotes, { color: colors.textMuted }]}>{item.notes || item.holiday_note}</Text>
        ) : null}
      </View>

      <StatusBadge
        status={isGov ? 'Government Holiday' : 'Office Holiday'}
        size="sm"
        style={{ alignSelf: 'center' }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  headerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  backBtn: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  container: { flex: 1 },
  content: {
    padding: 14,
    paddingBottom: 40,
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
  },
  bannerIcon: {
    width: 40,
    height: 40,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  bannerTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  bannerSub: {
    fontSize: 11.5,
    marginTop: 2,
  },
  sectionTitle: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  monthGroupHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 6,
    borderBottomWidth: 1,
    marginBottom: 4,
  },
  monthGroupTitle: {
    fontSize: 11.5,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  monthGroupCount: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  centerContainer: {
    paddingVertical: 24,
    alignItems: 'center',
  },
  loadingText: {
    fontSize: 12,
    marginTop: 8,
  },
  emptyText: {
    fontSize: 12,
    paddingVertical: 12,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  dateBox: {
    width: 42,
    paddingVertical: 5,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  dateDay: {
    fontSize: 14,
    fontWeight: '800',
  },
  dateMonth: {
    fontSize: 9,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  infoCol: {
    flex: 1,
    paddingRight: 8,
  },
  holidayTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  holidayWeekday: {
    fontSize: 11,
    marginTop: 2,
  },
  holidayNotes: {
    fontSize: 11,
    marginTop: 2,
  },
});
