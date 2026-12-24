import React, { useEffect, useState, useRef, useCallback } from 'react';
import { AppState, View, StyleSheet } from 'react-native';
import { Stack, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import * as Notifications from 'expo-notifications';
import * as Updates from 'expo-updates';
import { ThemeProvider, useTheme } from '../context/ThemeContext';
import { DialogProvider, useDialog } from '../context/DialogContext';
import { AuthProvider, useAuth } from '../context/AuthContext';
import { NetworkProvider, useNetwork } from '../context/NetworkContext';
import { TutorialProvider } from '../context/TutorialContext';
import TutorialOverlay from '../components/common/TutorialOverlay';
import { checkDeviceSecurity } from '../utils/security';
import { setOnNetworkError, wakeUpBackend } from '../services/api';
import {
  configureNotificationHandler,
  ensureAndroidNotificationChannel,
  registerDeviceForPushNotificationsAsync,
} from '../utils/pushNotifications';
import CustomSplash from '../components/common/CustomSplash';
import AppLockScreen from '../components/common/AppLockScreen';
import OfflineScreen from '../components/common/OfflineScreen';
import DeveloperOptionsScreen from '../components/common/DeveloperOptionsScreen';

// Show push notifications in the top mobile notification panel even while app is open
configureNotificationHandler();

function RootNavigation() {
  const { isAuthenticated, isLoading, isAppUnlocked, refreshUnreadNotifications, syncSessionWithBackend } = useAuth();
  const { isDark, themeLoaded } = useTheme();
  const { showAlert } = useDialog();
  const { isOffline, checkConnectivity } = useNetwork();
  const segments = useSegments();
  const router = useRouter();
  const segmentsKey = segments.join('/');
  const [backendReady, setBackendReady] = useState(false);
  const [wakeupPhase, setWakeupPhase] = useState('connecting');
  const wakeupInFlightRef = useRef(false);
  const wasOfflineBeforeReadyRef = useRef(false);
  const lastHandledNotifKeyRef = useRef(null);

  const wakeupStartedRef = useRef(false);

  const startBackendWakeup = useCallback(async () => {
    if (wakeupInFlightRef.current) return;
    wakeupInFlightRef.current = true;
    const startedAt = Date.now();
    setWakeupPhase('connecting');

    try {
      const result = await wakeUpBackend({
        timeoutMs: 60000,
        onSlow: () => {
          setWakeupPhase((prev) => (prev === 'connecting' ? 'waking' : prev));
        },
      });

      if (result.ok) {
        if (isAuthenticated) {
          void syncSessionWithBackend().catch(() => {});
        }
        const elapsed = Date.now() - startedAt;
        if (elapsed < 750) {
          await new Promise((resolve) => setTimeout(resolve, 750 - elapsed));
        }
        setWakeupPhase('ready');
        setBackendReady(true);
      } else if (result.offline) {
        setWakeupPhase('connecting');
        checkConnectivity({ fromUserRetry: false });
      } else {
        setWakeupPhase('timeout');
      }
    } finally {
      wakeupInFlightRef.current = false;
    }
  }, [checkConnectivity, isAuthenticated, syncSessionWithBackend]);

  useEffect(() => {
    if (isLoading || wakeupStartedRef.current) return;
    wakeupStartedRef.current = true;
    void startBackendWakeup();
  }, [isLoading, startBackendWakeup]);

  // If app booted offline and user reconnects inside OfflineScreen, automatically resume backend wakeup
  useEffect(() => {
    if (!backendReady && isOffline) {
      wasOfflineBeforeReadyRef.current = true;
    } else if (!backendReady && !isOffline && wasOfflineBeforeReadyRef.current) {
      wasOfflineBeforeReadyRef.current = false;
      startBackendWakeup();
    }
  }, [backendReady, isOffline, startBackendWakeup]);

  useEffect(() => {
    ensureAndroidNotificationChannel();
    setOnNetworkError(() => {
      checkConnectivity({ fromUserRetry: false });
    });

    if (!__DEV__ && Updates?.isEnabled) {
      (async () => {
        try {
          const check = await Updates.checkForUpdateAsync();
          if (check.isAvailable) {
            await Updates.fetchUpdateAsync();
          }
        } catch {
          // Non-blocking OTA check; fetched update applies cleanly on next launch
        }
      })();
    }

    return () => setOnNetworkError(null);
  }, [checkConnectivity]);

  // Re-check connectivity on route transitions when recovering from an offline state
  useEffect(() => {
    if (isOffline) {
      checkConnectivity({ fromUserRetry: false });
    }
  }, [segmentsKey, isOffline, checkConnectivity]);

  // Listen for foreground push arrivals & notification taps (including cold start)
  useEffect(() => {
    if (!isAuthenticated) return;

    if (backendReady) {
      void registerDeviceForPushNotificationsAsync(false).catch(() => {});
    }

    const navigateFromNotification = (response) => {
      const reqId = response?.notification?.request?.identifier || null;
      if (reqId && lastHandledNotifKeyRef.current === reqId) return;
      if (reqId) lastHandledNotifKeyRef.current = reqId;

      const data = response?.notification?.request?.content?.data || {};
      const notifId = data.notification_id ?? data.notificationId;
      refreshUnreadNotifications();

      if (data.route === '/announcements' || data.type === 'announcement') {
        router.push('/announcements');
        return;
      }

      if (notifId) {
        router.push({
          pathname: '/notifications/[id]',
          params: {
            id: String(notifId),
            type: data.type ? String(data.type) : 'general',
          },
        });
        return;
      }

      const notifType = data.type;
      if (notifType === 'request') {
        router.push('/(tabs)/requests');
      } else if (notifType === 'attendance') {
        router.push('/(tabs)/attendance');
      } else if (notifType === 'holiday') {
        router.push('/holidays');
      } else if (notifType === 'profile') {
        router.push('/(tabs)/profile');
      } else if (notifType === 'payroll') {
        router.push({
          pathname: '/payslip',
          params: data.month && data.year ? { month: String(data.month), year: String(data.year) } : {},
        });
      } else {
        router.push('/notifications');
      }
    };

    const receivedSub = Notifications.addNotificationReceivedListener(() => {
      refreshUnreadNotifications();
    });

    const responseSub = Notifications.addNotificationResponseReceivedListener(navigateFromNotification);

    if (backendReady && isAppUnlocked) {
      Notifications.getLastNotificationResponseAsync()
        .then((lastResponse) => {
          if (lastResponse) {
            navigateFromNotification(lastResponse);
          }
        })
        .catch(() => {});
    }

    return () => {
      receivedSub.remove();
      responseSub.remove();
    };
  }, [isAuthenticated, backendReady, isAppUnlocked, refreshUnreadNotifications, router]);

  const [securityBlock, setSecurityBlock] = useState({
    checked: false,
    blocked: false,
    developerOptionsEnabled: false,
    usbDebuggingEnabled: false,
  });
  const [checkingSecurity, setCheckingSecurity] = useState(false);
  const rootedAlertShownRef = useRef(false);

  const runSecurityGateCheck = useCallback(async () => {
    setCheckingSecurity(true);
    try {
      const sec = await checkDeviceSecurity();
      setSecurityBlock({
        checked: true,
        blocked: Boolean(sec?.blocked),
        developerOptionsEnabled: Boolean(sec?.developerOptionsEnabled),
        usbDebuggingEnabled: Boolean(sec?.usbDebuggingEnabled),
      });
      if (sec?.isRooted && sec?.warning && !sec?.blocked && !rootedAlertShownRef.current) {
        rootedAlertShownRef.current = true;
        showAlert({
          type: 'warning',
          title: 'Device Security Alert',
          message: sec.warning,
        });
      }
    } catch {
      setSecurityBlock((prev) => ({ ...prev, checked: true }));
    } finally {
      setCheckingSecurity(false);
    }
  }, [showAlert]);

  // Enforce Developer Options / USB Debugging block on startup and whenever app returns to foreground
  useEffect(() => {
    runSecurityGateCheck();
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        runSecurityGateCheck();
      }
    });
    return () => sub?.remove?.();
  }, [runSecurityGateCheck]);

  useEffect(() => {
    if (!backendReady || isLoading || !themeLoaded || securityBlock.blocked) return;

    const isPublicRoute = segments[0] === '(auth)' || segments[0] === 'forgot-password';

    if (!isAuthenticated && !isPublicRoute) {
      router.replace('/(auth)/login');
    } else if (isAuthenticated && segments[0] === '(auth)') {
      router.replace('/(tabs)');
    }
  }, [backendReady, isAuthenticated, isLoading, themeLoaded, segments, securityBlock.blocked]);

  // Block entire application before splash/login/tabs whenever Developer Options or USB Debugging is enabled
  if (securityBlock.blocked) {
    return (
      <>
        <StatusBar style="dark" />
        <DeveloperOptionsScreen
          visible
          developerOptionsEnabled={securityBlock.developerOptionsEnabled}
          usbDebuggingEnabled={securityBlock.usbDebuggingEnabled}
          checking={checkingSecurity}
          onRecheck={runSecurityGateCheck}
        />
      </>
    );
  }

  // Hold flat 2D loading screen until backend cold-start wakeup & auth hydration complete
  if (!backendReady || isLoading || !themeLoaded || !securityBlock.checked) {
    return (
      <>
        <StatusBar style="dark" />
        <CustomSplash
          message={
            wakeupPhase === 'timeout'
              ? 'Connection timed out'
              : wakeupPhase === 'waking'
              ? 'Connecting to server...'
              : 'Initializing session...'
          }
          isSlow={wakeupPhase === 'waking'}
          timedOut={wakeupPhase === 'timeout'}
          onRetry={startBackendWakeup}
        />
        {isOffline && <OfflineScreen />}
      </>
    );
  }

  // Keep Stack always mounted once loaded; render AppLockScreen as a top-level overlay so Expo Router never unmounts/deadlocks.
  return (
    <View style={{ flex: 1 }}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="(auth)" options={{ headerShown: false }} />
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="forgot-password" options={{ headerShown: false }} />
        <Stack.Screen name="change-password" options={{ headerShown: false }} />
        <Stack.Screen name="app-pin" options={{ headerShown: false }} />
        <Stack.Screen name="holidays" options={{ headerShown: false }} />
        <Stack.Screen name="id-card" options={{ headerShown: false }} />
        <Stack.Screen name="settings" options={{ headerShown: false }} />
        <Stack.Screen name="notifications/index" options={{ headerShown: false }} />
        <Stack.Screen name="notifications/[id]" options={{ headerShown: false }} />
      </Stack>

      {isAuthenticated && !isAppUnlocked && !isOffline && (
        <View style={[StyleSheet.absoluteFill, { zIndex: 9999, elevation: 9999 }]}>
          <AppLockScreen />
        </View>
      )}

      {isOffline && <OfflineScreen />}
    </View>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <DialogProvider>
          <NetworkProvider>
            <AuthProvider>
              <TutorialProvider>
                <RootNavigation />
                <TutorialOverlay />
              </TutorialProvider>
            </AuthProvider>
          </NetworkProvider>
        </DialogProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
