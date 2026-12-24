import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as Notifications from 'expo-notifications';
import {
  getMyNotifications,
  markNotificationsRead,
} from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import useResponsive from '../../utils/responsive';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Skeleton, { SkeletonCard } from '../../components/ui/Skeleton';
import { formatDateDMY, formatNotificationTextDates } from '../../utils/dateUtils';

const CATEGORY_MAP = {
  holiday: { label: 'Company Holiday', icon: 'calendar', route: '/holidays', cta: 'View Holiday Calendar' },
  request: { label: 'Request Update', icon: 'file-text', route: '/(tabs)/requests', cta: 'Open Requests Hub' },
  attendance: { label: 'Attendance Alert', icon: 'clock', route: '/(tabs)/attendance', cta: 'View Attendance' },
  payroll: { label: 'Payroll Notice', icon: 'credit-card', route: '/payslip', cta: 'Open Payslip' },
  profile: { label: 'Profile Update', icon: 'user', route: '/(tabs)/profile', cta: 'View Profile' },
  general: { label: 'Company Notice', icon: 'bell', route: null, cta: null },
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

function formatFullTimestamp(isoStr) {
  const parts = toIstParts(isoStr);
  if (!parts) return isoStr ? String(isoStr) : '';
  return `${parts.datePart} · ${parts.timePart}`;
}

export default function NotificationDetailScreen() {
  const params = useLocalSearchParams();
  const router = useRouter();
  const { colors } = useTheme();
  const { setUnreadNotificationCount, refreshUnreadNotifications } = useAuth();
  const { horizontalPadding, containerStyle } = useResponsive();

  const notifId = params.id ? String(params.id) : '';
  const hasInlineContent = Boolean(params.title || params.body);

  const [item, setItem] = useState(
    hasInlineContent
      ? {
          id: notifId,
          title: String(params.title || ''),
          body: String(params.body || ''),
          type: String(params.type || 'general'),
          reference_id: params.reference_id ? String(params.reference_id) : null,
          created_at: params.created_at ? String(params.created_at) : '',
          is_read: params.is_read === 'true',
          data: {
            month: params.month ? Number(params.month) : undefined,
            year: params.year ? Number(params.year) : undefined,
          },
        }
      : null
  );
  const [loading, setLoading] = useState(!hasInlineContent);

  useEffect(() => {
    let mounted = true;

    const syncAndMarkRead = async () => {
      try {
        // When opened from an OS push notification deep-link, load full text by ID
        if (!hasInlineContent && notifId) {
          const res = await getMyNotifications({ page: 1, limit: 30 });
          const list = res.data?.notifications || [];
          const found = list.find((n) => String(n.id) === notifId);
          if (mounted) {
            setItem(
              found || {
                id: notifId,
                title: 'Notification',
                body: 'This notification is no longer available or has expired.',
                type: String(params.type || 'general'),
                created_at: '',
                is_read: true,
              }
            );
          }
        }

        // Persist single-message read status cleanly
        const numericId = Number(notifId);
        if (notifId && !Number.isNaN(numericId)) {
          await markNotificationsRead({ ids: [numericId] }).catch(() => {});
          const updatedCount = await refreshUnreadNotifications();
          if (typeof updatedCount === 'number') {
            setUnreadNotificationCount(updatedCount);
            Notifications.setBadgeCountAsync(updatedCount).catch(() => {});
          }
        }
      } finally {
        if (mounted) setLoading(false);
      }
    };

    syncAndMarkRead();
    return () => {
      mounted = false;
    };
  }, [notifId, hasInlineContent, params.type, refreshUnreadNotifications, setUnreadNotificationCount]);

  const meta = CATEGORY_MAP[item?.type] || CATEGORY_MAP.general;

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.background }]}>
      <View
        style={[
          styles.headerBar,
          { backgroundColor: colors.surface, borderBottomColor: colors.border },
        ]}
      >
        <TouchableOpacity
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/notifications'))}
          style={styles.backBtn}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          accessibilityLabel="Back to notifications"
        >
          <Feather name="arrow-left" size={20} color={colors.textPrimary} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: colors.textPrimary }]}>
          Notification Details
        </Text>
        <View style={{ width: 36 }} />
      </View>

      <ScrollView
        style={styles.container}
        contentContainerStyle={[
          styles.content,
          containerStyle,
          { paddingHorizontal: horizontalPadding },
        ]}
      >
        {loading || !item ? (
          <SkeletonCard>
            <View style={styles.senderRow}>
              <Skeleton width={44} height={44} borderRadius={22} />
              <View style={{ flex: 1, gap: 8 }}>
                <Skeleton width={120} height={14} borderRadius={6} />
                <Skeleton width={170} height={11} borderRadius={6} />
              </View>
            </View>
            <Skeleton width="82%" height={20} borderRadius={8} style={{ marginTop: 18 }} />
            <Skeleton width="100%" height={14} borderRadius={6} style={{ marginTop: 14 }} />
            <Skeleton width="92%" height={14} borderRadius={6} style={{ marginTop: 8 }} />
            <Skeleton width="70%" height={14} borderRadius={6} style={{ marginTop: 8 }} />
          </SkeletonCard>
        ) : (
          <Card>
            {/* Sender & Category Header */}
            <View style={[styles.senderRow, { borderBottomColor: colors.border }]}>
              <View
                style={[
                  styles.senderIcon,
                  {
                    backgroundColor: colors.cardElevated,
                    borderColor: colors.border,
                  },
                ]}
              >
                <Feather name={meta.icon} size={20} color={colors.textPrimary} />
              </View>

              <View style={{ flex: 1 }}>
                <Text style={[styles.categoryPlainText, { color: colors.textPrimary }]}>
                  {meta.label}
                </Text>
                {!!item.created_at && (
                  <Text style={[styles.dateText, { color: colors.textSecondary }]}>
                    {formatFullTimestamp(item.created_at)}
                  </Text>
                )}
              </View>
            </View>

            {/* Full Untruncated Title & Complete Message Bubble */}
            <Text selectable style={[styles.fullTitle, { color: colors.textPrimary }]}>
              {formatNotificationTextDates(item.title || 'Notification')}
            </Text>

            <View
              style={[
                styles.messageBubble,
                {
                  backgroundColor: colors.cardElevated,
                  borderColor: colors.border,
                },
              ]}
            >
              <Text selectable style={[styles.fullBody, { color: colors.textPrimary }]}>
                {formatNotificationTextDates(item.body || 'No additional details.')}
              </Text>
            </View>

            {meta.route && (
              <Button
                title={meta.cta}
                onPress={() => {
                  if (meta.route === '/payslip') {
                    const m = item?.data?.month || (params.month ? Number(params.month) : null);
                    const y = item?.data?.year || (params.year ? Number(params.year) : null);
                    router.push({
                      pathname: '/payslip',
                      params: m && y ? { month: String(m), year: String(y) } : {},
                    });
                    return;
                  }
                  router.push(meta.route);
                }}
                style={{ marginTop: 18, backgroundColor: '#334155', borderColor: '#334155' }}
                textStyle={{ color: '#FFFFFF' }}
              />
            )}
          </Card>
        )}
      </ScrollView>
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
  headerTitle: { fontSize: 17, fontWeight: '800' },
  container: { flex: 1 },
  content: { padding: 16, paddingBottom: 32 },
  senderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingBottom: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  senderIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  categoryPlainText: { fontSize: 13.5, fontWeight: '700', marginBottom: 2 },
  dateText: { fontSize: 12, fontWeight: '500' },
  fullTitle: {
    fontSize: 19,
    fontWeight: '800',
    lineHeight: 26,
    marginTop: 16,
    marginBottom: 12,
  },
  messageBubble: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 16,
  },
  fullBody: {
    fontSize: 15,
    lineHeight: 23,
  },
});
