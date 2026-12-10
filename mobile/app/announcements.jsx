import React, { useState, useEffect, useCallback } from 'react';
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
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import useResponsive from '../utils/responsive';
import { getActiveAnnouncements } from '../services/api';
import { getCachedData, setCachedData } from '../utils/cache';
import { formatDate, toYMD } from '../utils/dateUtils';
import Card from '../components/ui/Card';
import Skeleton from '../components/ui/Skeleton';

export default function AnnouncementsScreen() {
  const { colors } = useTheme();
  const { user } = useAuth();
  const router = useRouter();
  const { horizontalPadding, containerStyle } = useResponsive();
  const [announcements, setAnnouncements] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadAnnouncements = useCallback(async ({ silent = false } = {}) => {
    try {
      if (!silent) setLoading(true);
      const res = await getActiveAnnouncements();
      if (res.data?.success) {
        const list = res.data.announcements || [];
        setAnnouncements(list);
        setCachedData(user, 'announcements_list', list).catch(() => {});
      }
    } catch {
      // Keep existing state on error
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    let active = true;
    (async () => {
      const cached = await getCachedData(user, 'announcements_list').catch(() => null);
      if (active && Array.isArray(cached) && cached.length > 0) {
        setAnnouncements(cached);
        setLoading(false);
        loadAnnouncements({ silent: true });
      } else {
        const dashCache = await getCachedData(user, 'dashboard').catch(() => null);
        if (active && Array.isArray(dashCache?.announcements) && dashCache.announcements.length > 0) {
          setAnnouncements(dashCache.announcements);
          setLoading(false);
          loadAnnouncements({ silent: true });
        } else if (active) {
          loadAnnouncements({ silent: false });
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [loadAnnouncements, user]);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadAnnouncements();
    setRefreshing(false);
  };

  const getCategoryStyle = (category) => {
    const c = String(category || 'General').toLowerCase();
    if (c === 'urgent') return { bg: '#FFEDD5', text: '#EA580C', icon: 'alert-triangle' };
    if (c === 'event') return { bg: colors.purpleBg, text: colors.purple, icon: 'calendar' };
    if (c === 'policy') return { bg: colors.goldBg, text: colors.gold, icon: 'shield' };
    if (c === 'general') return { bg: colors.borderSubtle || '#E2E8F0', text: colors.textSecondary || '#475569', icon: 'volume-2' };
    return { bg: '#CCFBF1', text: '#0D9488', icon: 'tag' };
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
      {/* Header */}
      <View
        style={[
          styles.header,
          { backgroundColor: colors.surface, borderBottomColor: colors.border },
        ]}
      >
        <TouchableOpacity
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)'))}
          style={styles.backBtn}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        >
          <Feather name="arrow-left" size={20} color={colors.textPrimary} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: colors.textPrimary }]}>Announcements</Text>
        <View style={{ width: 28 }} />
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.scroll,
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
        {loading ? (
          <View style={{ gap: 12 }}>
            <Skeleton height={110} borderRadius={16} />
            <Skeleton height={110} borderRadius={16} />
            <Skeleton height={110} borderRadius={16} />
          </View>
        ) : announcements.length === 0 ? (
          <Card style={styles.emptyCard}>
            <Feather name="volume-2" size={32} color={colors.textMuted} />
            <Text style={[styles.emptyTitle, { color: colors.textPrimary }]}>
              No Active Announcements
            </Text>
            <Text style={[styles.emptySub, { color: colors.textSecondary }]}>
              Company updates from HR and Admin will appear here.
            </Text>
          </Card>
        ) : (() => {
          const todayYmd = toYMD(new Date());
          const upcomingList = announcements.filter((item) => {
            const d = item.announcement_date ? String(item.announcement_date).slice(0, 10) : '';
            return !d || d >= todayYmd;
          });
          const pastList = announcements.filter((item) => {
            const d = item.announcement_date ? String(item.announcement_date).slice(0, 10) : '';
            return Boolean(d && d < todayYmd);
          });

          const renderItem = (item, idx, isPast = false) => {
            const cat = getCategoryStyle(item.category);
            return (
              <Card key={item.id || `${isPast ? 'past' : 'up'}-${idx}`} style={[styles.itemCard, isPast && { opacity: 0.72 }]}>
                <View style={styles.topRow}>
                  <View style={[styles.catBadge, { backgroundColor: cat.bg }]}>
                    <Feather name={cat.icon} size={12} color={cat.text} />
                    <Text style={[styles.catText, { color: cat.text }]}>
                      {item.category || 'General'}
                    </Text>
                  </View>
                  <Text style={[styles.dateText, { color: colors.textMuted }]}>
                    {item.announcement_date ? formatDate(item.announcement_date) : ''}
                  </Text>
                </View>

                <Text style={[styles.title, { color: colors.textPrimary }]}>{item.title}</Text>
                <Text style={[styles.message, { color: colors.textSecondary }]}>{item.message}</Text>

                {item.created_by_name ? (
                  <Text style={[styles.meta, { color: colors.textMuted }]}>
                    Posted by {item.created_by_name}
                  </Text>
                ) : null}
              </Card>
            );
          };

          return (
            <>
              {upcomingList.length > 0 && (
                <View style={{ marginBottom: 14 }}>
                  <Text style={{ fontSize: 11.5, fontWeight: '700', color: colors.textSecondary, textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 8 }}>
                    Active & Upcoming ({upcomingList.length})
                  </Text>
                  {upcomingList.map((item, idx) => renderItem(item, idx, false))}
                </View>
              )}
              {pastList.length > 0 && (
                <View>
                  <Text style={{ fontSize: 11.5, fontWeight: '700', color: colors.textMuted, textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 8 }}>
                    Past Announcements ({pastList.length})
                  </Text>
                  {pastList.map((item, idx) => renderItem(item, idx, true))}
                </View>
              )}
            </>
          );
        })()}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
  },
  backBtn: { padding: 4 },
  headerTitle: { fontSize: 17, fontWeight: '700' },
  scroll: { paddingTop: 16, paddingBottom: 40, gap: 12 },
  emptyCard: { padding: 32, alignItems: 'center', gap: 8 },
  emptyTitle: { fontSize: 16, fontWeight: '700', marginTop: 4 },
  emptySub: { fontSize: 13, textAlign: 'center' },
  itemCard: { padding: 16, gap: 8 },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  catBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  catText: { fontSize: 11, fontWeight: '700' },
  dateText: { fontSize: 12, fontWeight: '500' },
  title: { fontSize: 16, fontWeight: '700', marginTop: 2 },
  message: { fontSize: 14, lineHeight: 20 },
  meta: { fontSize: 11, marginTop: 2 },
});
