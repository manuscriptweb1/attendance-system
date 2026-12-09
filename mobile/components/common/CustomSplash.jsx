import React, { useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Animated,
  Easing,
  TouchableOpacity,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle } from 'react-native-svg';
import { Feather } from '@expo/vector-icons';
import AppLogo from './AppLogo';
import { useTheme } from '../../context/ThemeContext';
import useResponsive from '../../utils/responsive';

/**
 * CustomSplash — Clean Enterprise HRMS Startup Screen (Zoho People / greytHR style).
 * Centered brand emblem on a crisp light canvas with a minimal bottom-docked
 * 60fps ring spinner, status label, and timeout retry fallback.
 */
export default function CustomSplash({
  message = 'Initializing session...',
  isSlow = false,
  timedOut = false,
  onRetry,
}) {
  const { brandName } = useTheme();
  const insets = useSafeAreaInsets();
  const { isSmallPhone, isTablet, fs } = useResponsive();

  const spinAnim = useRef(new Animated.Value(0)).current;
  const logoFade = useRef(new Animated.Value(0)).current;
  const logoScale = useRef(new Animated.Value(0.95)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(logoFade, {
        toValue: 1,
        duration: 320,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(logoScale, {
        toValue: 1,
        duration: 360,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start();
  }, [logoFade, logoScale]);

  useEffect(() => {
    if (timedOut) {
      spinAnim.setValue(0);
      return undefined;
    }

    const loop = Animated.loop(
      Animated.timing(spinAnim, {
        toValue: 1,
        duration: 850,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    );
    loop.start();
    return () => loop.stop();
  }, [spinAnim, timedOut]);

  const rotate = spinAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });

  const logoSize = isTablet ? 86 : isSmallPhone ? 64 : 74;
  const ringSize = isTablet ? 30 : 26;
  const strokeWidth = 2.6;
  const radius = (ringSize - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;

  return (
    <View
      style={[
        styles.container,
        {
          paddingTop: insets.top + 24,
          paddingBottom: Math.max(insets.bottom, 20) + 20,
        },
      ]}
    >
      {/* Top spacer for balanced optical centering */}
      <View style={styles.topSpacer} />

      {/* Centered Enterprise Brand Lockup (No box/border clutter) */}
      <Animated.View
        style={[
          styles.heroCenter,
          {
            opacity: logoFade,
            transform: [{ scale: logoScale }],
          },
        ]}
      >
        <View style={styles.logoWrap}>
          <AppLogo size={logoSize} />
        </View>

        <Text
          style={[
            styles.appName,
            { fontSize: fs(isTablet ? 25 : isSmallPhone ? 20 : 22.5) },
          ]}
        >
          {brandName || 'MTM Attendance'}
        </Text>

        <Text style={[styles.subtitle, { fontSize: fs(isSmallPhone ? 12 : 13) }]}>
          Employee Self-Service Portal
        </Text>
      </Animated.View>

      {/* Bottom Minimal Ring Loader / Timeout Retry */}
      <View style={styles.bottomZone}>
        {timedOut ? (
          <View style={styles.retryCard}>
            <View style={styles.retryHeaderRow}>
              <Feather name="alert-circle" size={16} color="#B45309" />
              <Text style={styles.timeoutTitle}>{message}</Text>
            </View>
            <Text style={styles.timeoutSub}>
              Unable to reach the server. Please check your connection and try again.
            </Text>
            {typeof onRetry === 'function' && (
              <TouchableOpacity
                activeOpacity={0.85}
                onPress={onRetry}
                style={styles.retryButton}
              >
                <Feather name="refresh-cw" size={14} color="#FFFFFF" />
                <Text style={styles.retryButtonText}>Retry</Text>
              </TouchableOpacity>
            )}
          </View>
        ) : (
          <View style={styles.spinnerBlock}>
            <Animated.View style={{ transform: [{ rotate }] }}>
              <Svg width={ringSize} height={ringSize}>
                <Circle
                  cx={ringSize / 2}
                  cy={ringSize / 2}
                  r={radius}
                  stroke="#E2E8F0"
                  strokeWidth={strokeWidth}
                  fill="none"
                />
                <Circle
                  cx={ringSize / 2}
                  cy={ringSize / 2}
                  r={radius}
                  stroke="#DC2626"
                  strokeWidth={strokeWidth}
                  strokeDasharray={`${circumference * 0.28} ${circumference}`}
                  strokeLinecap="round"
                  fill="none"
                />
              </Svg>
            </Animated.View>

            <Text style={[styles.statusText, { fontSize: fs(12.5) }]}>
              {message}
            </Text>

            {isSlow && (
              <Text style={[styles.slowSubText, { fontSize: fs(11.5) }]}>
                Establishing a secure connection, please wait
              </Text>
            )}
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 24,
  },
  topSpacer: {
    height: 28,
  },
  heroCenter: {
    alignItems: 'center',
    justifyContent: 'center',
    maxWidth: 420,
    width: '100%',
  },
  logoWrap: {
    marginBottom: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  appName: {
    fontWeight: '800',
    color: '#0F172A',
    letterSpacing: -0.4,
    textAlign: 'center',
  },
  subtitle: {
    fontWeight: '500',
    color: '#64748B',
    marginTop: 4,
    textAlign: 'center',
    letterSpacing: 0.1,
  },
  bottomZone: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'flex-end',
    minHeight: 88,
  },
  spinnerBlock: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  statusText: {
    fontWeight: '600',
    color: '#334155',
    textAlign: 'center',
  },
  slowSubText: {
    fontWeight: '400',
    color: '#94A3B8',
    textAlign: 'center',
    marginTop: -4,
  },
  retryCard: {
    width: '100%',
    maxWidth: 310,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    padding: 14,
    alignItems: 'center',
  },
  retryHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  timeoutTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F172A',
    textAlign: 'center',
  },
  timeoutSub: {
    fontSize: 11.5,
    color: '#64748B',
    textAlign: 'center',
    marginTop: 4,
    lineHeight: 16,
  },
  retryButton: {
    marginTop: 12,
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#DC2626',
    paddingVertical: 10,
    borderRadius: 8,
  },
  retryButtonText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
