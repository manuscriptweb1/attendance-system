import React, { useState } from 'react';
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  TouchableWithoutFeedback,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { useRouter, usePathname } from 'expo-router';
import { useTheme } from '../../context/ThemeContext';
import { useAuth } from '../../context/AuthContext';
import useResponsive from '../../utils/responsive';
import AppLogo from './AppLogo';
import EmployeeAvatar from './EmployeeAvatar';

const SIDEBAR_SECTIONS = [
  {
    label: 'Overview',
    items: [
      { route: '/(tabs)', match: '/', icon: 'home', label: 'Dashboard' },
    ],
  },
  {
    label: 'Attendance',
    items: [
      { route: '/(tabs)/attendance', match: '/attendance', icon: 'clock', label: 'Attendance' },
      { route: '/holidays', match: '/holidays', icon: 'calendar', label: 'Company Holidays' },
    ],
  },
  {
    label: 'Account',
    items: [
      { route: '/(tabs)/profile', match: '/profile', icon: 'user', label: 'Profile' },
      { route: '/id-card', match: '/id-card', icon: 'credit-card', label: 'QR Pass' },
      { route: '/settings', match: '/settings', icon: 'settings', label: 'Settings' },
    ],
  },
];

/**
 * Collapsible & Expandable Side Panel matching Web Admin Sidebar.js.
 * Opened by tapping the top-left Founder Panel logo.
 * Intentionally excludes Sign Out (kept exclusively inside Settings as requested).
 */
export default function SideDrawer({ visible, onClose }) {
  const { colors, brandName } = useTheme();
  const { user, pendingCount } = useAuth();
  const { width, isTablet } = useResponsive();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const pathname = usePathname();
  const drawerWidth = Math.min(Math.max(Math.round(width * 0.74), 240), isTablet ? 320 : 284);

  if (!visible) return null;

  const isRouteActive = (item) => {
    if (item.match === '/') {
      return pathname === '/' || pathname === '/index';
    }
    if (item.match === '/requests?apply') return false;
    return pathname === item.match || pathname.endsWith(item.match);
  };

  const handleNavigate = (route) => {
    onClose();
    router.push(route);
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdropRow}>
        {/* Sidebar Panel */}
        <View
          style={[
            styles.sidebar,
            {
              width: drawerWidth,
              backgroundColor: colors.sidebarBg,
              borderRightColor: colors.sidebarBorder,
              paddingTop: insets.top + 8,
              paddingBottom: insets.bottom + 12,
            },
          ]}
        >
          {/* Top Brand Header */}
          <View style={[styles.brandRow, { borderBottomColor: colors.sidebarBorder }]}>
            <View style={styles.brandLeft}>
              <View style={styles.logoFrame}>
                <AppLogo size={24} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.brandTitle} numberOfLines={1}>
                  {brandName || 'MTM Attendance'}
                </Text>
                <Text style={styles.brandTag}>EMPLOYEE PORTAL</Text>
              </View>
            </View>
            <TouchableOpacity
              onPress={onClose}
              style={styles.collapseBtn}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityLabel="Close menu"
            >
              <Feather name="x" size={16} color="#94A3B8" />
            </TouchableOpacity>
          </View>

          {/* Employee Status Bar */}
          <TouchableOpacity
            onPress={() => handleNavigate('/(tabs)/profile')}
            activeOpacity={0.8}
            style={[styles.userBar, { borderBottomColor: colors.sidebarBorder }]}
          >
            <EmployeeAvatar user={user} size={32} />
            <View style={{ flex: 1, marginLeft: 10 }}>
              <Text style={styles.userName} numberOfLines={1}>
                {user?.name || 'Employee'}
              </Text>
              <Text style={styles.userCode} numberOfLines={1}>
                {user?.employee_id || user?.email || 'Employee Account'}
              </Text>
            </View>
          </TouchableOpacity>

          {/* Navigation Sections */}
          <ScrollView
            style={styles.navScroll}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ paddingVertical: 10 }}
          >
            {SIDEBAR_SECTIONS.map((sec) => (
              <View key={sec.label} style={styles.sectionBlock}>
                <Text style={styles.sectionLabel}>{sec.label}</Text>

                {sec.items.map((item) => {
                  const active = isRouteActive(item);
                  return (
                    <TouchableOpacity
                      key={item.label}
                      activeOpacity={0.75}
                      onPress={() => handleNavigate(item.route)}
                      style={[
                        styles.navItem,
                        active && styles.navItemActive,
                      ]}
                    >
                      <Feather
                        name={item.icon}
                        size={17}
                        color={active ? '#FFFFFF' : '#94A3B8'}
                      />
                      <Text
                        style={[
                          styles.navLabel,
                          active && styles.navLabelActive,
                        ]}
                        numberOfLines={1}
                      >
                        {item.label}
                      </Text>
                      {item.showBadge && pendingCount > 0 && (
                        <View style={styles.countBadge}>
                          <Text style={styles.countBadgeText}>{pendingCount}</Text>
                        </View>
                      )}
                    </TouchableOpacity>
                  );
                })}
              </View>
            ))}
          </ScrollView>
        </View>

        {/* Dismiss Backdrop */}
        <TouchableWithoutFeedback onPress={onClose}>
          <View style={styles.dismissArea} />
        </TouchableWithoutFeedback>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdropRow: {
    flex: 1,
    flexDirection: 'row',
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
  },
  dismissArea: {
    flex: 1,
  },
  sidebar: {
    height: '100%',
    borderRightWidth: 1,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingBottom: 12,
    borderBottomWidth: 1,
  },
  brandLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 6,
  },
  logoFrame: {
    width: 34,
    height: 34,
    borderRadius: 9,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
    padding: 3,
  },
  brandTitle: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  brandTag: {
    color: '#60A5FA',
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 0.7,
    marginTop: 1,
  },
  collapseBtn: {
    width: 28,
    height: 28,
    borderRadius: 7,
    backgroundColor: '#18181B',
    alignItems: 'center',
    justifyContent: 'center',
  },
  expandLogoBtn: {
    width: 44,
    height: 44,
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    position: 'relative',
  },
  expandBadge: {
    position: 'absolute',
    bottom: -4,
    right: -4,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: '#B91C1C',
    alignItems: 'center',
    justifyContent: 'center',
  },
  userBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  userName: {
    color: '#F8FAFC',
    fontSize: 12.5,
    fontWeight: '600',
  },
  userCode: {
    color: '#94A3B8',
    fontSize: 10.5,
    marginTop: 1,
  },
  navScroll: {
    flex: 1,
    paddingHorizontal: 10,
  },
  sectionBlock: {
    marginBottom: 14,
  },
  sectionLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: '#64748B',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    paddingHorizontal: 8,
    marginBottom: 6,
  },
  navItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 10,
    borderRadius: 10,
    marginBottom: 3,
  },
  navItemCollapsed: {
    justifyContent: 'center',
    paddingHorizontal: 0,
    width: 46,
    height: 44,
    alignSelf: 'center',
  },
  navItemActive: {
    backgroundColor: '#B91C1C', // Exact Admin Panel Sapphire Blue (#1D4ED8)
  },
  navLabel: {
    color: '#CBD5E1',
    fontSize: 13,
    fontWeight: '500',
    marginLeft: 10,
    flex: 1,
  },
  navLabelActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  countBadge: {
    backgroundColor: '#DC2626',
    borderRadius: 10,
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    minWidth: 20,
    alignItems: 'center',
  },
  countBadgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '700',
  },
  footerBar: {
    borderTopWidth: 1,
    paddingTop: 10,
    paddingHorizontal: 14,
  },
  footerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 6,
    gap: 8,
  },
  footerText: {
    color: '#94A3B8',
    fontSize: 12,
    fontWeight: '600',
  },
});
