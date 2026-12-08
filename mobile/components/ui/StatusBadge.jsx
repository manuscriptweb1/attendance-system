import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useTheme } from '../../context/ThemeContext';

/**
 * StatusBadge — Clean pill badge without dot indicator (text-only pill as requested).
 * Verified / Active / Present / Approved render in green.
 */
export const StatusBadge = ({ status, size = 'sm', style }) => {
  const { colors } = useTheme();

  if (!status) return null;
  const key = String(status).toLowerCase().trim();

  const resolveStyle = () => {
    // GREEN: Active, Present, Approved, Verified, Checked In, Completed
    if (
      key === 'active' ||
      key === 'present' ||
      key === 'verified' ||
      key === 'allowed' ||
      key === 'approved' ||
      key === 'checked_in' ||
      key === 'checked in' ||
      key === 'checked_out' ||
      key === 'checked out' ||
      key === 'completed' ||
      key === 'work from home' ||
      key === 'wfh'
    ) {
      return { bg: colors.successBg, border: colors.successBorder, text: colors.success };
    }

    // PURPLE: Holidays
    if (key.includes('government')) {
      return { bg: colors.purpleBg, border: colors.purpleBorder, text: colors.purple };
    }
    if (key.includes('holiday')) {
      return { bg: colors.primaryBlueLight, border: colors.primaryBlueBorder, text: colors.primaryBlue };
    }

    // TEAL: Paid Leave
    if (key.includes('paid leave') || key === 'paid_leave' || key === 'pl') {
      return { bg: colors.tealBg, border: colors.tealBorder, text: colors.teal };
    }

    // INDIGO: Cancelled, Withdrawn
    if (key === 'cancelled' || key === 'withdrawn') {
      return {
        bg: colors.cancelledBg || '#EEF2FF',
        border: colors.cancelledBorder || '#C7D2FE',
        text: colors.cancelled || '#4338CA',
      };
    }

    // RED: Absent, Rejected, Inactive, Resigned
    if (
      key === 'absent' ||
      key === 'rejected' ||
      key === 'resigned' ||
      key === 'inactive' ||
      key === 'not uploaded'
    ) {
      return { bg: colors.dangerBg, border: colors.dangerBorder, text: colors.danger };
    }

    // GOLD / YELLOW: Half Day (distinct from OH Blue, GH Purple, Late Orange)
    if (key.includes('half')) {
      return {
        bg: colors.goldBg || '#FEFCE8',
        border: colors.goldBorder || '#FDE047',
        text: colors.gold || '#CA8A04',
      };
    }

    // ORANGE: Late / Late Check-In
    if (key === 'late' || key === 'late check-in') {
      return {
        bg: colors.orangeBg || '#FFF7ED',
        border: colors.orangeBorder || '#FED7AA',
        text: colors.orange || '#EA580C',
      };
    }

    // SLATE GRAY: Sunday
    if (key === 'sunday') {
      return {
        bg: colors.sundayBg || '#E2E8F0',
        border: colors.sundayBorder || '#CBD5E1',
        text: colors.sunday || '#475569',
      };
    }

    // AMBER: Pending, Under Review
    if (
      key.includes('pending') ||
      key.includes('review')
    ) {
      return { bg: colors.warningBg, border: colors.warningBorder, text: colors.warning };
    }

    // SLATE: Not Mention / N/A
    return { bg: colors.slateBg, border: colors.slateBorder, text: colors.slate };
  };

  const cfg = resolveStyle();
  const formatted = (key === 'work from home' || key === 'wfh')
    ? 'Present'
    : String(status)
        .replace(/_/g, ' ')
        .replace(/\b\w/g, (c) => c.toUpperCase());

  return (
    <View
      style={[
        styles.badge,
        { backgroundColor: cfg.bg, borderColor: cfg.border },
        size === 'md' ? styles.badgeMd : styles.badgeSm,
        style,
      ]}
    >
      <Text style={[styles.text, { color: cfg.text }]} numberOfLines={1}>
        {formatted}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 6,
    borderWidth: 1,
    alignSelf: 'flex-start',
  },
  badgeSm: {
    paddingHorizontal: 8,
    paddingVertical: 2.5,
  },
  badgeMd: {
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  text: {
    fontSize: 11,
    fontWeight: '600',
  },
});

export default StatusBadge;
