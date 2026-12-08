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
import useResponsive from '../utils/responsive';
import { getActiveAnnouncements } from '../services/api';
import { formatDate } from '../utils/dateUtils';
import Card from '../components/ui/Card';
import Skeleton from '../components/ui/Skeleton';

export default function AnnouncementsScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  const { horizontalPadding, containerStyle } = useResponsive();
  const [announcements, setAnnouncements] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadAnnouncements = useCallback(async () => {
    try {
      const res = await getActiveAnnouncements();
      if (res.data?.success) {
        setAnnouncements(res.data.announcements || []);
      }
    } catch {
      // Keep existing state on error
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAnnouncements();
  }, [loadAnnouncements]);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadAnnouncements();
    setRefreshing(false);
  };

  const getCategoryStyle = (category) => {
    const c = String(category || 'General').toLowerCase();
    if (c === 'urgent') return { bg: colors.dangerBg, text: colors.danger, icon: 'alert-triangle' };
    if (c === 'event') return { bg: colors.purpleBg, text: colors.purple, icon: 'calendar' };
    if (c === 'policy') return { bg: colors.goldBg, text: colors.gold, icon: 'shield' };
    return { bg: colors.primaryBlueLight, text: colors.primaryBlue, icon: 'volume-2' };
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
        ) : (
          announcements.map((item, idx) => {
            const cat = getCategoryStyle(item.category);
            return (
              <Card key={item.id || idx} style={styles.itemCard}>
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
          })
        )}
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
