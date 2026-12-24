import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import { Slot, useGlobalSearchParams, useRouter, useSegments } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useAuth } from '../../context/AuthContext';
import {
  FILES_PERMISSION_ASKED_KEY,
  hasFilesPermission,
  requestFilesPermission,
} from '../../utils/filePermissions';
import { useTheme } from '../../context/ThemeContext';
import { useDialog } from '../../context/DialogContext';
import { useNetwork } from '../../context/NetworkContext';
import { useTutorial } from '../../context/TutorialContext';
import useResponsive from '../../utils/responsive';
import AppLogo from '../../components/common/AppLogo';
import EmployeeAvatar from '../../components/common/EmployeeAvatar';
import HomeTab from '../../components/tabs/HomeTab';
import AttendanceTab from '../../components/tabs/AttendanceTab';
import RequestsTab from '../../components/tabs/RequestsTab';
import ProfileTab from '../../components/tabs/ProfileTab';

const TABS = [
  { key: 'index', title: 'Home', headerTitle: 'Dashboard', icon: 'home' },
  { key: 'attendance', title: 'Attendance', headerTitle: 'Attendance', icon: 'clock' },
  { key: 'requests', title: 'Requests', headerTitle: 'Requests Hub', icon: 'file-text' },
  { key: 'profile', title: 'Profile', headerTitle: 'Profile', icon: 'user' },
];

const ROUTE_TO_INDEX = {
  index: 0,
  attendance: 1,
  requests: 2,
  profile: 3,
};

const PILL_WIDTH = 48;
const PILL_HEIGHT = 30;

export default function TabsLayout() {
  const { user, pendingCount, unreadNotificationCount, suppressNextBackgroundLock } = useAuth();
  const { colors } = useTheme();
  const { showConfirm } = useDialog();
  const { isOffline, reconnectCount, checkConnectivity } = useNetwork();
  const { registerTabNavigator, registerOnTutorialFinish, maybeStartFirstTimeTutorial } = useTutorial();
  const router = useRouter();
  const segments = useSegments();
  const params = useGlobalSearchParams();
  const insets = useSafeAreaInsets();
  const { width: windowWidth, isSmallPhone, isTablet, horizontalPadding, containerStyle } = useResponsive();
  const screenWidth = Math.max(windowWidth || 360, 1);

  const pagerRef = useRef(null);
  const scrollX = useRef(new Animated.Value(0)).current;
  const currentScrollXRef = useRef(0);
  const activeTabRef = useRef(0);
  const pillTabRef = useRef(0);
  const tapTargetRef = useRef(null);
  const tapTargetTimeoutRef = useRef(null);
  const [activeTabIndex, setActiveTabIndex] = useState(0);
  const [pillTabIndex, setPillTabIndex] = useState(0);
  const [mountedTabs, setMountedTabs] = useState({ 0: true });
  const [attendanceSyncEvent, setAttendanceSyncEvent] = useState(null);
  const [tabBarWidth, setTabBarWidth] = useState(screenWidth);
  const [openProfileFormTrigger, setOpenProfileFormTrigger] = useState(0);
  const isProfileIncompleteRef = useRef(false);
  const hasPromptedIncompleteRef = useRef(false);

  const ensureTabMounted = useCallback((idx) => {
    setMountedTabs((prev) => (prev[idx] ? prev : { ...prev, [idx]: true }));
  }, []);

  const bottomInset = insets.bottom > 0 ? insets.bottom : Platform.OS === 'android' ? 12 : 8;
  const tabHeight = 64 + bottomInset;
  const tabSlotWidth = Math.max(tabBarWidth || screenWidth, 1) / TABS.length;

  const clearTapTargetLock = useCallback(() => {
    tapTargetRef.current = null;
    if (tapTargetTimeoutRef.current) {
      clearTimeout(tapTargetTimeoutRef.current);
      tapTargetTimeoutRef.current = null;
    }
  }, []);

  useEffect(() => clearTapTargetLock, [clearTapTargetLock]);

  const maybePromptFilesPermission = useCallback(async () => {
    if (Platform.OS !== 'android') return;
    try {
      const alreadyAllowed = await hasFilesPermission();
      if (alreadyAllowed) return;
      const alreadyAsked = await AsyncStorage.getItem(FILES_PERMISSION_ASKED_KEY);
      if (alreadyAsked === 'true') return;
      await AsyncStorage.setItem(FILES_PERMISSION_ASKED_KEY, 'true');
      showConfirm({
        type: 'info',
        title: 'Allow Downloads Folder Access',
        message:
          'Allow access to your Downloads folder so monthly payslips save directly to your phone?',
        cancelText: 'Later',
        confirmText: 'Allow',
        onConfirm: () => {
          suppressNextBackgroundLock();
          void requestFilesPermission();
        },
      });
    } catch {
      // ignore
    }
  }, [showConfirm, suppressNextBackgroundLock]);

  useEffect(() => {
    registerTabNavigator((idx) => {
      scrollToTab(idx, false);
    });
    registerOnTutorialFinish(() => {
      if (!hasPromptedIncompleteRef.current && isProfileIncompleteRef.current) {
        hasPromptedIncompleteRef.current = true;
        showConfirm({
          type: 'warning',
          title: 'Profile Incomplete',
          message:
            'Your employee profile request is pending. Please complete your profile details to generate your ID card.',
          cancelText: 'Later',
          confirmText: 'Open Form',
          onConfirm: () => {
            scrollToTab(3, true);
            setTimeout(() => setOpenProfileFormTrigger((n) => n + 1), 350);
          },
          onCancel: () => {
            void maybePromptFilesPermission();
          },
        });
      } else {
        void maybePromptFilesPermission();
      }
    });
  }, [registerTabNavigator, registerOnTutorialFinish, scrollToTab, showConfirm, maybePromptFilesPermission]);

  const scrollToTab = useCallback(
    (index, animated = true) => {
      if (isOffline) {
        checkConnectivity({ fromUserRetry: false });
        return;
      }

      const clamped = Math.max(0, Math.min(TABS.length - 1, index));
      ensureTabMounted(clamped);
      const targetX = clamped * screenWidth;
      const alreadyAtTarget = Math.abs(currentScrollXRef.current - targetX) <= 2;

      clearTapTargetLock();
      activeTabRef.current = clamped;
      setActiveTabIndex(clamped);

      if (!animated || alreadyAtTarget) {
        currentScrollXRef.current = targetX;
        pillTabRef.current = clamped;
        setPillTabIndex(clamped);
      } else {
        tapTargetRef.current = clamped;
        pillTabRef.current = -1;
        setPillTabIndex(-1);
        tapTargetTimeoutRef.current = setTimeout(() => {
          const settled = tapTargetRef.current;
          tapTargetRef.current = null;
          tapTargetTimeoutRef.current = null;
          if (settled !== null) {
            if (activeTabRef.current !== settled) {
              activeTabRef.current = settled;
              setActiveTabIndex(settled);
            }
            if (pillTabRef.current !== settled) {
              pillTabRef.current = settled;
              setPillTabIndex(settled);
            }
          }
        }, 700);
      }
      pagerRef.current?.scrollTo({ x: targetX, y: 0, animated });
    },
    [checkConnectivity, clearTapTargetLock, ensureTabMounted, isOffline, screenWidth]
  );

  // Sync when external screens navigate to /(tabs)/attendance, /(tabs)/profile
  useEffect(() => {
    if (segments[0] !== '(tabs)') return;
    const subRoute = segments[1] || 'index';
    const targetIdx = ROUTE_TO_INDEX[subRoute];
    if (typeof targetIdx === 'number' && targetIdx !== activeTabRef.current) {
      scrollToTab(targetIdx, true);
    }
  }, [segments, scrollToTab]);

  // Keep pager aligned if screen dimensions change
  useEffect(() => {
    const x = activeTabRef.current * screenWidth;
    currentScrollXRef.current = x;
    clearTapTargetLock();
    pagerRef.current?.scrollTo({ x, y: 0, animated: false });
  }, [clearTapTargetLock, screenWidth]);

  const handleScrollNative = useCallback(
    (event) => {
      const x = event.nativeEvent?.contentOffset?.x ?? 0;
      currentScrollXRef.current = x;
      const pageFloat = x / screenWidth;
      const nearest = Math.max(0, Math.min(TABS.length - 1, Math.round(pageFloat)));
      if (!mountedTabs[nearest]) {
        ensureTabMounted(nearest);
      }

      // While sliding smoothly from a bottom-nav button press, lock header title & active tab
      // directly to the pressed tab instead of flashing intermediate tab titles.
      if (tapTargetRef.current !== null) {
        const target = tapTargetRef.current;
        if (Math.abs(pageFloat - target) <= 0.03) {
          clearTapTargetLock();
          if (activeTabRef.current !== target) {
            activeTabRef.current = target;
            setActiveTabIndex(target);
          }
          if (pillTabRef.current !== target) {
            pillTabRef.current = target;
            setPillTabIndex(target);
          }
        }
        return;
      }

      if (nearest !== activeTabRef.current) {
        activeTabRef.current = nearest;
        setActiveTabIndex(nearest);
      }
      const nextPillTab = Math.abs(pageFloat - nearest) <= 0.05 ? nearest : -1;
      if (nextPillTab !== pillTabRef.current) {
        pillTabRef.current = nextPillTab;
        setPillTabIndex(nextPillTab);
      }
    },
    [clearTapTargetLock, ensureTabMounted, mountedTabs, screenWidth]
  );

  const onScrollEvent = useMemo(
    () =>
      Animated.event([{ nativeEvent: { contentOffset: { x: scrollX } } }], {
        useNativeDriver: true,
        listener: handleScrollNative,
      }),
    [handleScrollNative, scrollX]
  );

  const handleMomentumEnd = useCallback(
    (event) => {
      const x = event.nativeEvent?.contentOffset?.x ?? 0;
      currentScrollXRef.current = x;
      clearTapTargetLock();
      const settled = Math.max(0, Math.min(TABS.length - 1, Math.round(x / screenWidth)));
      if (settled !== activeTabRef.current) {
        activeTabRef.current = settled;
        setActiveTabIndex(settled);
      }
      if (settled !== pillTabRef.current) {
        pillTabRef.current = settled;
        setPillTabIndex(settled);
      }
    },
    [clearTapTargetLock, ensureTabMounted, mountedTabs, screenWidth]
  );

  const pillOutputRange = useMemo(
    () => TABS.map((_, i) => i * tabSlotWidth + (tabSlotWidth - PILL_WIDTH) / 2),
    [tabSlotWidth]
  );

  const pillTranslateX = scrollX.interpolate({
    inputRange: [0, screenWidth, screenWidth * 2, screenWidth * 3],
    outputRange: pillOutputRange,
    extrapolate: 'clamp',
  });

  // Morph full selected pill -> sliding dot between tabs -> expand back to full pill on target tab, keeping icons always legible
  const morphRanges = useMemo(() => {
    const input = [0];
    const pillScaleX = [1];
    const pillScaleY = [1];
    const pillOpacity = [1];
    const dotOpacity = [0];
    const dotScale = [0.7];

    for (let k = 0; k < TABS.length - 1; k++) {
      input.push(
        (k + 0.05) * screenWidth,
        (k + 0.14) * screenWidth,
        (k + 0.22) * screenWidth,
        (k + 0.78) * screenWidth,
        (k + 0.86) * screenWidth,
        (k + 0.95) * screenWidth,
        (k + 1) * screenWidth
      );
      pillScaleX.push(1, 0.45, 0.22, 0.22, 0.45, 1, 1);
      pillScaleY.push(1, 0.55, 0.34, 0.34, 0.55, 1, 1);
      pillOpacity.push(1, 0, 0, 0, 0, 1, 1);
      dotOpacity.push(0, 0.5, 1, 1, 0.5, 0, 0);
      dotScale.push(0.7, 0.95, 1.05, 1.05, 0.95, 0.7, 0.7);
    }
    return { input, pillScaleX, pillScaleY, pillOpacity, dotOpacity, dotScale };
  }, [screenWidth]);

  const pillScaleX = scrollX.interpolate({
    inputRange: morphRanges.input,
    outputRange: morphRanges.pillScaleX,
    extrapolate: 'clamp',
  });
  const pillScaleY = scrollX.interpolate({
    inputRange: morphRanges.input,
    outputRange: morphRanges.pillScaleY,
    extrapolate: 'clamp',
  });
  const pillOpacity = scrollX.interpolate({
    inputRange: morphRanges.input,
    outputRange: morphRanges.pillOpacity,
    extrapolate: 'clamp',
  });
  const dotOpacity = scrollX.interpolate({
    inputRange: morphRanges.input,
    outputRange: morphRanges.dotOpacity,
    extrapolate: 'clamp',
  });
  const dotScale = scrollX.interpolate({
    inputRange: morphRanges.input,
    outputRange: morphRanges.dotScale,
    extrapolate: 'clamp',
  });

  const currentTabMeta = TABS[activeTabIndex] || TABS[0];

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      {/* Hidden Slot keeps Expo Router child route registration intact without extra render overhead */}
      <View style={styles.hiddenSlot} pointerEvents="none">
        <Slot />
      </View>

      {/* Top Header Bar */}
      <View
        style={[
          styles.headerBar,
          {
            backgroundColor: colors.surface,
            borderBottomColor: colors.border,
            paddingTop: insets.top,
            height: 56 + insets.top,
            paddingHorizontal: horizontalPadding,
          },
        ]}
      >
        <View style={[styles.headerInner, containerStyle]}>
          <View style={[styles.headerLeftWrap, isSmallPhone && { width: 58 }]}>
            <AppLogo size={isSmallPhone ? 26 : 28} />
          </View>

          <Text style={[styles.headerTitle, { color: colors.textPrimary }]} numberOfLines={1}>
            {currentTabMeta.headerTitle}
          </Text>

          <View style={[styles.headerRightWrap, isSmallPhone && { width: 58, gap: 6 }]}>
            <TouchableOpacity
              onPress={async () => {
                const online = await checkConnectivity({ fromUserRetry: false });
                if (online) router.push('/notifications');
              }}
              activeOpacity={0.75}
              style={styles.bellBtn}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityLabel="Notifications"
            >
              <Feather name="bell" size={20} color={colors.textPrimary} />
              {unreadNotificationCount > 0 && (
                <View style={[styles.bellBadge, { backgroundColor: colors.danger }]}>
                  <Text style={[styles.bellBadgeText, { color: '#FFFFFF' }]}>
                    {unreadNotificationCount > 9 ? '9+' : unreadNotificationCount}
                  </Text>
                </View>
              )}
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => scrollToTab(3, true)}
              activeOpacity={0.75}
              accessibilityLabel="View employee profile"
            >
              <EmployeeAvatar user={user} size={isSmallPhone ? 28 : 32} />
            </TouchableOpacity>
          </View>
        </View>
      </View>

      {/* WhatsApp-Style Side-by-Side Horizontal Pager (Native 60fps Android/iOS Physics) */}
      <Animated.ScrollView
        ref={pagerRef}
        horizontal
        pagingEnabled
        bounces={false}
        showsHorizontalScrollIndicator={false}
        scrollEventThrottle={16}
        directionalLockEnabled
        nestedScrollEnabled
        keyboardShouldPersistTaps="handled"
        decelerationRate="fast"
        onScroll={onScrollEvent}
        onScrollBeginDrag={clearTapTargetLock}
        onMomentumScrollEnd={handleMomentumEnd}
        style={styles.pager}
        contentContainerStyle={{ width: screenWidth * TABS.length }}
      >
        <View style={{ width: screenWidth, flex: 1 }}>
          <HomeTab
            onNavigateTab={(tabIdx) => {
              scrollToTab(tabIdx, true);
            }}
            onProfileStatus={(isIncomplete) => {
              isProfileIncompleteRef.current = Boolean(isIncomplete);
              maybeStartFirstTimeTutorial(() => {
                if (!hasPromptedIncompleteRef.current && isProfileIncompleteRef.current) {
                  hasPromptedIncompleteRef.current = true;
                  showConfirm({
                    type: 'warning',
                    title: 'Profile Incomplete',
                    message:
                      'Your employee profile request is pending. Please complete your profile details to generate your ID card.',
                    cancelText: 'Later',
                    confirmText: 'Open Form',
                    onConfirm: () => {
                      scrollToTab(3, true);
                      setTimeout(() => setOpenProfileFormTrigger((n) => n + 1), 350);
                    },
                    onCancel: () => {
                      void maybePromptFilesPermission();
                    },
                  });
                } else {
                  void maybePromptFilesPermission();
                }
              });
            }}
            onDashboardRefresh={(todayAttendance) => {
              if (todayAttendance) {
                setAttendanceSyncEvent({ record: todayAttendance, version: Date.now() });
              }
            }}
            onAttendanceMarked={(record) =>
              setAttendanceSyncEvent({ record: record || null, version: Date.now() })
            }
          />
        </View>
        <View style={{ width: screenWidth, flex: 1 }}>
          {mountedTabs[1] ? (
            <AttendanceTab
              isActive={activeTabIndex === 1}
              attendanceSyncEvent={attendanceSyncEvent}
            />
          ) : null}
        </View>
        <View style={{ width: screenWidth, flex: 1 }}>
          {mountedTabs[2] ? <RequestsTab isActive={activeTabIndex === 2} /> : null}
        </View>
        <View style={{ width: screenWidth, flex: 1 }}>
          {mountedTabs[3] ? (
            <ProfileTab isActive={activeTabIndex === 3} openFormTrigger={openProfileFormTrigger} />
          ) : null}
        </View>
      </Animated.ScrollView>

      {/* Custom Bottom Navigation Bar with Continuous Sliding Active Blue Pill */}
      <View
        style={[
          styles.tabBar,
          {
            backgroundColor: colors.surface,
            borderTopColor: colors.border,
            height: tabHeight,
            paddingBottom: bottomInset + 4,
            paddingTop: 8,
          },
        ]}
      >
        <View
          onLayout={(e) => {
            const w = e.nativeEvent?.layout?.width;
            if (w && w > 0 && Math.abs(w - tabBarWidth) > 0.5) {
              setTabBarWidth(w);
            }
          }}
          style={[
            styles.tabBarInner,
            isTablet && { maxWidth: 580, alignSelf: 'center' },
          ]}
        >
        {/* WhatsApp-style Smooth Sliding Capsule Indicator (Behind icons) */}
        <Animated.View
          pointerEvents="none"
          collapsable={false}
          style={[
            styles.slidingIndicatorWrap,
            { transform: [{ translateX: pillTranslateX }], zIndex: 0 },
          ]}
        >
          <View
            style={[
              styles.slidingPillShape,
              {
                backgroundColor: colors.primaryBlueLight,
              },
            ]}
          />
        </Animated.View>

        {TABS.map((tab, idx) => {
          const isFocused = activeTabIndex === idx;

          return (
            <Pressable
              key={tab.key}
              onPress={() => scrollToTab(idx, true)}
              style={({ pressed }) => [
                styles.tabBtn,
                { opacity: pressed ? 0.72 : 1 },
              ]}
              accessibilityRole="tab"
              accessibilityState={{ selected: isFocused }}
              accessibilityLabel={tab.title}
            >
              <View style={styles.tabIconWrap}>
                <Feather
                  name={tab.icon}
                  size={19}
                  color={isFocused ? colors.primaryBlue : colors.textMuted}
                />

                {tab.key === 'requests' && pendingCount > 0 && (
                  <View style={[styles.tabBadge, { backgroundColor: colors.danger }]}>
                    <Text style={styles.tabBadgeText}>
                      {pendingCount > 9 ? '9+' : pendingCount}
                    </Text>
                  </View>
                )}
              </View>

              <Text
                style={[
                  styles.tabLabel,
                  { color: isFocused ? colors.primaryBlue : colors.textMuted },
                ]}
                numberOfLines={1}
              >
                {tab.title}
              </Text>
            </Pressable>
          );
        })}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  hiddenSlot: {
    width: 0,
    height: 0,
    overflow: 'hidden',
  },
  headerBar: {
    borderBottomWidth: 1,
    justifyContent: 'center',
  },
  headerInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flex: 1,
  },
  headerLeftWrap: {
    width: 72,
    alignItems: 'flex-start',
    justifyContent: 'center',
  },
  headerTitle: {
    flex: 1,
    textAlign: 'center',
    fontSize: 16,
    fontWeight: '700',
  },
  headerRightWrap: {
    width: 72,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 10,
  },
  bellBtn: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bellBadge: {
    position: 'absolute',
    top: -1,
    right: -3,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    paddingHorizontal: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bellBadgeText: {
    color: '#FFFFFF',
    fontSize: 9.5,
    fontWeight: '800',
    lineHeight: 11,
  },
  pager: {
    flex: 1,
  },
  tabBar: {
    borderTopWidth: 1,
    position: 'relative',
  },
  tabBarInner: {
    flex: 1,
    width: '100%',
    flexDirection: 'row',
    position: 'relative',
  },
  slidingIndicatorWrap: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: PILL_WIDTH,
    height: PILL_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 0,
  },
  slidingPillShape: {
    width: PILL_WIDTH,
    height: PILL_HEIGHT,
    borderRadius: 15,
  },
  slidingDotShape: {
    position: 'absolute',
    top: (PILL_HEIGHT - 10) / 2,
    left: (PILL_WIDTH - 10) / 2,
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  tabBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'flex-start',
    backgroundColor: 'transparent',
    zIndex: 2,
  },
  tabIconWrap: {
    width: PILL_WIDTH,
    height: PILL_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  tabBadge: {
    position: 'absolute',
    top: -2,
    right: -6,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    paddingHorizontal: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabBadgeText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '700',
    lineHeight: 12,
  },
  tabLabel: {
    marginTop: 3,
    fontSize: 10.5,
    fontWeight: '700',
  },
});
