import React, { useState, useCallback, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  RefreshControl,
  TouchableOpacity,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { useRouter, useFocusEffect } from 'expo-router';
import * as Notifications from 'expo-notifications';
import {
  getMyNotifications,
  markNotificationsRead,
} from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import useResponsive from '../../utils/responsive';
import { getCachedData, setCachedData } from '../../utils/cache';
import Skeleton from '../../components/ui/Skeleton';
import { formatDateDMY, formatNotificationTextDates } from '../../utils/dateUtils';

const TYPE_META = {
  holiday: { icon: 'calendar', color: '#7C3AED', bg: 'rgba(124, 58, 237, 0.12)' },
  request: { icon: 'file-text', color: '#059669', bg: 'rgba(5, 150, 105, 0.12)' },
  attendance: { icon: 'clock', color: '#D97706', bg: 'rgba(217, 119, 6, 0.12)' },
  payroll: { icon: 'credit-card', color: '#4F46E5', bg: 'rgba(79, 70, 229, 0.12)' },
  profile: { icon: 'user', color: '#0891B2', bg: 'rgba(8, 145, 178, 0.12)' },
  general: { icon: 'bell', color: '#2563EB', bg: 'rgba(59, 130, 246, 0.12)' },
};

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function toIstParts(isoStr) {
  if (!isoStr) return null;
  const raw = String(isoStr).trim();
  const normalized = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}/.test(raw) && !/[Zz]|[+-]\d{2}:?\d{2}$/.test(raw)
    ? `${raw.replace(' ', 'T')}Z`
    : raw;
  const d = new Date(normalized);
  if (isNaN(d.getTime())) return null;
  const ist = new Date(d.getTime() + IST_OFFSET_MS);
  const dd = String(ist.getUTCDate()).padStart(2, '0');
  const mmm = MONTHS_SHORT[ist.getUTCMonth()];
  const yyyy = ist.getUTCFullYear();
  const h24 = ist.getUTCHours();
  const min = String(ist.getUTCMinutes()).padStart(2, '0');
  const ampm = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 || 12;
  return {
    dateKey: `${yyyy}-${String(ist.getUTCMonth() + 1).padStart(2, '0')}-${dd}`,
    datePart: `${dd} ${mmm} ${yyyy}`,
    timePart: `${h12}:${min} ${ampm}`,
  };
}

function formatSmsTimestamp(isoStr) {
  const parts = toIstParts(isoStr);
  if (!parts) return '';
  const nowParts = toIstParts(new Date().toISOString());
  if (nowParts && parts.dateKey === nowParts.dateKey) {
    return parts.timePart;
  }
  const yestParts = toIstParts(new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString());
  if (yestParts && parts.dateKey === yestParts.dateKey) {
    return 'Yesterday';
  }
  return parts.datePart;
}

function NotificationListSkeleton() {
  return (
    <View style={styles.skeletonList}>
      {Array.from({ length: 7 }).map((_, idx) => (
        <View key={idx} style={styles.skeletonRow}>
          <Skeleton width={46} height={46} borderRadius={23} />
          <View style={styles.skeletonBody}>
            <View style={styles.skeletonTop}>
              <Skeleton width="58%" height={15} borderRadius={6} />
              <Skeleton width={48} height={11} borderRadius={6} />
            </View>
            <Skeleton width="88%" height={12} borderRadius={6} style={{ marginTop: 8 }} />
          </View>
        </View>
      ))}
    </View>
  );
}

export default function NotificationsInboxScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const { user, setUnreadNotificationCount, refreshUnreadNotifications } = useAuth();
  const { containerStyle } = useResponsive();

  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [markingAll, setMarkingAll] = useState(false);

  useEffect(() => {
    let active = true;
    getCachedData(user, 'notifications_inbox')
      .then((cached) => {
        if (active && Array.isArray(cached) && cached.length > 0) {
          setNotifications(cached);
          setLoading(false);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [user]);

  const loadNotifications = useCallback(async ({ silent = false } = {}) => {
    try {
      if (!silent) setLoading(true);
      const res = await getMyNotifications({ page: 1, limit: 30 });
      const list = res.data?.notifications || [];
      setNotifications(list);
      setCachedData(user, 'notifications_inbox', list).catch(() => {});
      const unread = list.filter((n) => !n.is_read).length;
      setUnreadNotificationCount(unread);
      Notifications.setBadgeCountAsync(unread).catch(() => {});
    } catch {
      // keep existing items on transient network failure
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [setUnreadNotificationCount, user]);

  useFocusEffect(
    useCallback(() => {
      loadNotifications({ silent: notifications.length > 0 });
    }, [loadNotifications, notifications.length])
  );

  const handleRefresh = () => {
    setRefreshing(true);
    loadNotifications({ silent: true });
  };

  const handleMarkAllRead = async () => {
    if (markingAll) return;
    try {
      setMarkingAll(true);
      await markNotificationsRead({ all: true });
      setNotifications((prev) => {
        const updated = prev.map((item) => ({ ...item, is_read: true }));
        setCachedData(user, 'notifications_inbox', updated).catch(() => {});
        return updated;
      });
      setUnreadNotificationCount(0);
      Notifications.setBadgeCountAsync(0).catch(() => {});
      refreshUnreadNotifications();
    } catch {
      // ignore failure
    } finally {
      setMarkingAll(false);
    }
  };

  const openNotificationDetail = (item) => {
    // Optimistically reflect read status locally; detail screen persists via API
    setNotifications((prev) =>
      prev.map((n) => (n.id === item.id ? { ...n, is_read: true } : n))
    );
    router.push({
      pathname: '/notifications/[id]',
      params: {
        id: String(item.id),
        title: item.title || '',
        body: item.body || '',
        type: item.type || 'general',
        reference_id: item.reference_id || '',
        created_at: item.created_at || '',
        is_read: String(Boolean(item.is_read)),
        month: item.data?.month ? String(item.data.month) : '',
        year: item.data?.year ? String(item.data.year) : '',
      },
    });
  };

  const unreadCount = notifications.filter((n) => !n.is_read).length;

  const renderItem = ({ item }) => {
    const meta = TYPE_META[item.type] || TYPE_META.general;
    const isUnread = !item.is_read;

    return (
      <TouchableOpacity
        activeOpacity={0.72}
        onPress={() => openNotificationDetail(item)}
        style={[
          styles.rowItem,
          {
            backgroundColor: isUnread ? 'rgba(59, 130, 246, 0.06)' : colors.surface,
            borderBottomColor: colors.border,
          },
        ]}
      >
        <View style={[styles.avatarCircle, { backgroundColor: meta.bg }]}>
          <Feather name={meta.icon} size={20} color={meta.color} />
        </View>

        <View style={styles.rowCenter}>
          <View style={styles.rowHeader}>
            <Text
              numberOfLines={1}
              ellipsizeMode="tail"
              style={[
                styles.rowTitle,
                {
                  color: colors.textPrimary,
                  fontWeight: isUnread ? '800' : '600',
                },
              ]}
            >
              {formatNotificationTextDates(item.title || 'Notification')}
            </Text>

            <View style={styles.rowMetaRight}>
              <Text
                style={[
                  styles.timeText,
                  {
                    color: isUnread ? colors.textPrimary : colors.textMuted,
                    fontWeight: isUnread ? '700' : '500',
                  },
                ]}
              >
                {formatSmsTimestamp(item.created_at)}
              </Text>
              {isUnread && (
                <View style={[styles.unreadDot, { backgroundColor: '#2563EB' }]} />
              )}
            </View>
          </View>

          <Text
            numberOfLines={1}
            ellipsizeMode="tail"
            style={[
              styles.previewText,
              {
                color: isUnread ? colors.textPrimary : colors.textSecondary,
                fontWeight: isUnread ? '500' : '400',
              },
            ]}
          >
            {formatNotificationTextDates(String(item.body || '').replace(/\s+/g, ' ').trim())}
          </Text>
        </View>

        <Feather name="chevron-right" size={16} color={colors.textMuted} style={{ marginLeft: 4 }} />
      </TouchableOpacity>
    );
  };

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.background }]}>
      {/* Samsung SMS-Style Top Header */}
      <View
        style={[
          styles.headerBar,
          { backgroundColor: colors.surface, borderBottomColor: colors.border },
        ]}
      >
        <TouchableOpacity
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)'))}
          style={styles.backBtn}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          accessibilityLabel="Go back"
        >
          <Feather name="arrow-left" size={20} color={colors.textPrimary} />
        </TouchableOpacity>

        <View style={styles.headerTitleWrap}>
          <Text style={[styles.headerTitle, { color: colors.textPrimary }]}>Notifications</Text>
          {unreadCount > 0 && (
            <View style={[styles.unreadChip, { backgroundColor: '#2563EB' }]}>
              <Text style={[styles.unreadChipText, { color: '#FFFFFF' }]}>{unreadCount}</Text>
            </View>
          )}
        </View>

        {unreadCount > 0 ? (
          <TouchableOpacity
            onPress={handleMarkAllRead}
            disabled={markingAll}
            style={[
              styles.markAllBtn,
              {
                backgroundColor: colors.cardElevated,
                borderColor: colors.border,
              },
            ]}
          >
            <Text style={[styles.markAllText, { color: colors.textPrimary }]}>
              {markingAll ? '...' : 'Read all'}
            </Text>
          </TouchableOpacity>
        ) : (
          <View style={{ width: 64 }} />
        )}
      </View>

      {(loading && notifications.length === 0) || refreshing ? (
        <View style={[styles.listWrapper, containerStyle, { backgroundColor: colors.surface }]}>
          <NotificationListSkeleton />
        </View>
      ) : (
        <FlatList
          data={notifications}
          keyExtractor={(item, idx) => String(item.id || idx)}
          renderItem={renderItem}
          contentContainerStyle={[
            notifications.length === 0 ? styles.emptyContainer : styles.listContent,
            containerStyle,
          ]}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={handleRefresh}
              tintColor={colors.primaryBlue}
            />
          }
          ListEmptyComponent={
            <View style={styles.emptyState}>
              <View
                style={[
                  styles.emptyIconCircle,
                  { backgroundColor: colors.primaryBlueLight, borderColor: colors.primaryBlueBorder },
                ]}
              >
                <Feather name="bell-off" size={26} color={colors.primaryBlue} />
              </View>
              <Text style={[styles.emptyTitle, { color: colors.textPrimary }]}>
                No Notifications Yet
              </Text>
              <Text style={[styles.emptySub, { color: colors.textSecondary }]}>
                Company holidays, attendance alerts, and request updates will appear here.
              </Text>
            </View>
          }
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  headerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  backBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerTitle: { fontSize: 17, fontWeight: '800' },
  unreadChip: {
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unreadChipText: { color: '#FFFFFF', fontSize: 11, fontWeight: '800' },
  markAllBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
  },
  markAllText: { fontSize: 12, fontWeight: '700' },
  listWrapper: { flex: 1 },
  listContent: { paddingBottom: 24 },
  rowItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 12,
  },
  avatarCircle: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowCenter: {
    flex: 1,
    minWidth: 0,
  },
  rowHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 4,
  },
  rowTitle: {
    flex: 1,
    fontSize: 15,
  },
  rowMetaRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  timeText: {
    fontSize: 11.5,
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  previewText: {
    fontSize: 13.5,
  },
  skeletonList: { paddingVertical: 6 },
  skeletonRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
    gap: 12,
  },
  skeletonBody: { flex: 1 },
  skeletonTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  emptyContainer: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: 32,
  },
  emptyState: {
    alignItems: 'center',
    gap: 10,
  },
  emptyIconCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  emptyTitle: { fontSize: 16, fontWeight: '700' },
  emptySub: { fontSize: 13, textAlign: 'center', lineHeight: 19 },
});
