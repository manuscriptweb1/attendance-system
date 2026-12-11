import React, { createContext, useContext, useState, useEffect, useRef, useCallback } from 'react';
import { AppState } from 'react-native';
import * as LocalAuthentication from 'expo-local-authentication';
import * as Notifications from 'expo-notifications';
import {
  getAccessToken,
  getRefreshToken,
  setAccessToken,
  setRefreshToken,
  getUserData,
  setUserData,
  clearAuthSession,
  isBiometricEnabled,
  setBiometricEnabled,
  clearSavedLoginCredentials,
  getAppPin,
  setAppPin,
  isAppLockEnabled,
  setAppLockEnabled,
  getAppLockTimeout,
  setAppLockTimeout,
  getLastLockActivityAt,
  setLastLockActivityAt,
  getPinLockState,
  setPinLockState,
  clearPinLockState,
  setStoredCompanyTimezone,
  getStoredCompanyTimezone,
} from '../utils/secureStorage';
import {
  employeeLogin,
  employeeLogout,
  getMyProfile,
  getUnreadNotificationCount,
  getPinLockStatus,
  recordPinLockAttempt,
  setOnSessionExpired,
} from '../services/api';
import {
  registerDeviceForPushNotificationsAsync,
  unregisterDevicePushTokenAsync,
} from '../utils/pushNotifications';
import { clearUserCache } from '../utils/cache';
import { setCompanyTimeZone } from '../utils/formatTime';

const AuthContext = createContext(null);

const DEFAULT_PIN_LOCK = {
  isBlocked: false,
  lockedUntilMs: null,
  currentTier: 0,
  failedAttempts: 0,
  forceSignOut: false,
  message: null,
};

function formatRemainingDuration(ms) {
  const totalSec = Math.max(1, Math.ceil(ms / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hrs > 0) {
    return `${hrs}h ${String(mins).padStart(2, '0')}m`;
  }
  if (mins > 0) {
    return `${mins}m ${String(secs).padStart(2, '0')}s`;
  }
  return `${secs}s`;
}

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isBiometricSupported, setIsBiometricSupported] = useState(false);
  const [biometricEnabled, setBiometricEnabledState] = useState(false);
  const [appPinSet, setAppPinSet] = useState(false);
  const [appLockEnabled, setAppLockEnabledState] = useState(false);
  const [appLockTimeout, setAppLockTimeoutState] = useState('immediate');
  const [isAppUnlocked, setIsAppUnlocked] = useState(true);
  const [pinLockState, setPinLockStateInternal] = useState(DEFAULT_PIN_LOCK);
  const [sessionError, setSessionError] = useState(null);
  const [pendingCount, setPendingCount] = useState(0);
  const [unreadNotificationCount, setUnreadNotificationCount] = useState(0);

  const appStateRef = useRef(AppState.currentState);
  const suppressNextLockRef = useRef(false);
  const isAuthenticatingRef = useRef(false);
  const backgroundedAtRef = useRef(null);
  const lastUnlockedAtRef = useRef(0);
  const isBootstrappingRef = useRef(true);
  const lastNotifRefreshAtRef = useRef(0);

  const syncCompanyTimezone = useCallback(async (tz) => {
    if (!tz) return;
    setCompanyTimeZone(tz);
    await setStoredCompanyTimezone(tz).catch(() => {});
  }, []);

  const applyServerPinLockout = useCallback(async (serverLock) => {
    if (!serverLock) return null;
    const lockedUntilMs = serverLock.lockedUntil ? new Date(serverLock.lockedUntil).getTime() : null;
    const activeBlock = Boolean(serverLock.isBlocked && lockedUntilMs && lockedUntilMs > Date.now());
    const next = {
      isBlocked: activeBlock,
      lockedUntilMs: activeBlock ? lockedUntilMs : null,
      currentTier: Number(serverLock.currentTier || 0),
      failedAttempts: Number(serverLock.failedAttempts || 0),
      forceSignOut: Boolean(serverLock.forceSignOut),
      message: serverLock.message || null,
    };
    setPinLockStateInternal(next);
    await setPinLockState(next).catch(() => {});
    return next;
  }, []);

  const isPinCurrentlyLocked = useCallback(() => {
    return Boolean(pinLockState.lockedUntilMs && pinLockState.lockedUntilMs > Date.now());
  }, [pinLockState.lockedUntilMs]);

  const getPinLockWarningMessage = useCallback(() => {
    if (pinLockState.lockedUntilMs && pinLockState.lockedUntilMs > Date.now()) {
      const rem = formatRemainingDuration(pinLockState.lockedUntilMs - Date.now());
      return `App Lock is temporarily blocked due to multiple incorrect PIN attempts. Try again in ${rem}, or Sign Out to verify with your account password.`;
    }
    return null;
  }, [pinLockState.lockedUntilMs]);

  const getTimeoutMs = useCallback((mode) => {
    if (mode === '5m') return 5 * 60 * 1000;
    if (mode === '15m') return 15 * 60 * 1000;
    return 0;
  }, []);

  const refreshUnreadNotifications = useCallback(async ({ force = false } = {}) => {
    if (!force && lastNotifRefreshAtRef.current > 0 && Date.now() - lastNotifRefreshAtRef.current < 15000) {
      return;
    }
    try {
      const res = await getUnreadNotificationCount();
      if (res.data?.success) {
        lastNotifRefreshAtRef.current = Date.now();
        const count = Number(res.data.count || 0);
        setUnreadNotificationCount(count);
        Notifications.setBadgeCountAsync(count).catch(() => {});
      }
    } catch {
      // keep existing count if offline
    }
  }, []);

  const suppressNextBackgroundLock = () => {
    suppressNextLockRef.current = true;
    setTimeout(() => {
      if (!isAuthenticatingRef.current) {
        suppressNextLockRef.current = false;
      }
    }, 5000);
  };

  // Initialize Auth & App Lock state from SecureStore
  useEffect(() => {
    const initAuth = async () => {
      isBootstrappingRef.current = true;
      try {
        setOnSessionExpired((msg) => {
          if (!isBootstrappingRef.current) {
            setSessionError(msg);
          }
          setUser(null);
          setToken(null);
          setIsAppUnlocked(true);
        });

        const [
          hasHardware,
          isEnrolled,
          authTypes,
          bioEnabled,
          savedPin,
          lockEnabled,
          lockTimeout,
          storedToken,
          storedRefreshToken,
          storedUser,
          lastLockActivity,
          storedPinLock,
          storedTz,
        ] = await Promise.all([
          LocalAuthentication.hasHardwareAsync().catch(() => false),
          LocalAuthentication.isEnrolledAsync().catch(() => false),
          LocalAuthentication.supportedAuthenticationTypesAsync().catch(() => []),
          isBiometricEnabled(),
          getAppPin(),
          isAppLockEnabled(),
          getAppLockTimeout(),
          getAccessToken(),
          getRefreshToken(),
          getUserData(),
          getLastLockActivityAt(),
          getPinLockState(),
          getStoredCompanyTimezone(),
        ]);

        const hasFingerprint =
          authTypes.length === 0 || authTypes.includes(LocalAuthentication.AuthenticationType.FINGERPRINT);
        const bioSupported = Boolean(hasHardware && isEnrolled && hasFingerprint);
        setIsBiometricSupported(bioSupported);

        if (storedUser?.company_timezone) {
          setCompanyTimeZone(storedUser.company_timezone);
        } else if (storedTz) {
          setCompanyTimeZone(storedTz);
        }

        setBiometricEnabledState(bioEnabled);
        setAppPinSet(!!savedPin);
        setAppLockEnabledState(lockEnabled);
        setAppLockTimeoutState(lockTimeout);

        let effectivePinLock = DEFAULT_PIN_LOCK;
        if (storedPinLock) {
          const activeBlock = Boolean(storedPinLock.lockedUntilMs && storedPinLock.lockedUntilMs > Date.now());
          effectivePinLock = {
            ...DEFAULT_PIN_LOCK,
            ...storedPinLock,
            isBlocked: activeBlock,
            lockedUntilMs: activeBlock ? storedPinLock.lockedUntilMs : null,
          };
          setPinLockStateInternal(effectivePinLock);
        }

        if (storedToken && !storedRefreshToken) {
          await clearAuthSession().catch(() => {});
          setIsAppUnlocked(true);
        } else if (storedToken) {
          setToken(storedToken);
          if (storedUser) {
            setUser(storedUser);
          } else {
            setUser({ id: 'authenticated' });
          }

          // If PIN lock timer is actively running, keep app locked regardless of timeout
          if (effectivePinLock.isBlocked) {
            setIsAppUnlocked(false);
          } else if (lockEnabled && (savedPin || (bioEnabled && bioSupported))) {
            const timeoutMs = getTimeoutMs(lockTimeout);
            if (
              lockTimeout !== 'immediate' &&
              timeoutMs > 0 &&
              lastLockActivity &&
              Date.now() - lastLockActivity < timeoutMs
            ) {
              lastUnlockedAtRef.current = Date.now();
              setLastLockActivityAt(Date.now()).catch(() => {});
              setIsAppUnlocked(true);
            } else {
              setIsAppUnlocked(false);
            }
          } else {
            setIsAppUnlocked(true);
          }

          // Session sync is orchestrated after backend /api/health wakes up in syncSessionWithBackend()
        } else {
          setIsAppUnlocked(true);
        }
      } catch (err) {
        console.error('Auth initialization error:', err);
      } finally {
        isBootstrappingRef.current = false;
        setIsLoading(false);
      }
    };

    initAuth();
  }, [applyServerPinLockout, getTimeoutMs, syncCompanyTimezone]);

  const syncSessionWithBackend = useCallback(async () => {
    try {
      const [storedToken, storedRefreshToken] = await Promise.all([
        getAccessToken(),
        getRefreshToken(),
      ]);
      if (!storedToken || !storedRefreshToken) {
        return;
      }

      registerDeviceForPushNotificationsAsync(false).catch(() => {});
      refreshUnreadNotifications();

      const syncCalls = Promise.allSettled([
        getPinLockStatus().then(async (lockRes) => {
          if (lockRes.data?.success && lockRes.data?.lockout) {
            const synced = await applyServerPinLockout(lockRes.data.lockout);
            if (synced?.isBlocked) {
              setIsAppUnlocked(false);
            }
          }
        }),
        getMyProfile().then(async (profileRes) => {
          if (profileRes.data?.success && profileRes.data?.employee) {
            const freshEmp = profileRes.data.employee;
            setUser(freshEmp);
            await setUserData(freshEmp).catch(() => {});
            if (freshEmp.company_timezone) {
              await syncCompanyTimezone(freshEmp.company_timezone);
            }
          }
        }),
      ]);

      await Promise.race([
        syncCalls,
        new Promise((resolve) => setTimeout(resolve, 10000)),
      ]);
    } catch {
      // Non-fatal: dashboard will gracefully refresh if profile call failed
    }
  }, [applyServerPinLockout, refreshUnreadNotifications, syncCompanyTimezone]);

  // Re-lock app when returning from background according to selected App Lock timeout
  useEffect(() => {
    const sub = AppState.addEventListener('change', async (nextState) => {
      const prevState = appStateRef.current;
      appStateRef.current = nextState;

      if (nextState === 'background') {
        if (token && !isAuthenticatingRef.current && !suppressNextLockRef.current) {
          const now = Date.now();
          backgroundedAtRef.current = now;
          setLastLockActivityAt(now).catch(() => {});
        }
        return;
      }

      if (prevState === 'background' && nextState === 'active') {
        if (token) {
          refreshUnreadNotifications();
        }
        if (isAuthenticatingRef.current || suppressNextLockRef.current) {
          suppressNextLockRef.current = false;
          backgroundedAtRef.current = null;
          return;
        }
        if (Date.now() - lastUnlockedAtRef.current < 2500) {
          backgroundedAtRef.current = null;
          return;
        }
        if (
          token &&
          appLockEnabled &&
          isAppUnlocked &&
          (appPinSet || (biometricEnabled && isBiometricSupported))
        ) {
          const timeoutMs = getTimeoutMs(appLockTimeout);
          const bgAt = backgroundedAtRef.current || (await getLastLockActivityAt().catch(() => null));
          backgroundedAtRef.current = null;
          if (timeoutMs === 0 || (bgAt && Date.now() - bgAt >= timeoutMs)) {
            setIsAppUnlocked(false);
          } else {
            setLastLockActivityAt(Date.now()).catch(() => {});
          }
        } else {
          backgroundedAtRef.current = null;
        }
      }
    });
    return () => sub.remove();
  }, [
    token,
    appLockEnabled,
    appLockTimeout,
    isAppUnlocked,
    appPinSet,
    biometricEnabled,
    isBiometricSupported,
    getTimeoutMs,
    refreshUnreadNotifications,
  ]);

  const hasSyncedPostDashRef = useRef(false);

  const syncFromDashboard = useCallback(
    async (dashData) => {
      if (!dashData) return;
      if (dashData.company_timezone) {
        await syncCompanyTimezone(dashData.company_timezone);
      }
      if (dashData.pin_lockout) {
        if (dashData.pin_lockout.isBlocked) {
          const synced = await applyServerPinLockout(dashData.pin_lockout);
          if (synced?.isBlocked) {
            setIsAppUnlocked(false);
          }
        } else {
          await clearPinLockState().catch(() => {});
          setPinLockStateInternal(DEFAULT_PIN_LOCK);
        }
      }
      if (dashData.employee) {
        setUser((prev) => {
          const merged = { ...(prev || {}), ...dashData.employee };
          setUserData(merged).catch(() => {});
          return merged;
        });
      }
      if (dashData.unread_notification_count !== undefined && dashData.unread_notification_count !== null) {
        const cnt = Number(dashData.unread_notification_count || 0);
        setUnreadNotificationCount(cnt);
        Notifications.setBadgeCountAsync(cnt).catch(() => {});
      }
      if (!hasSyncedPostDashRef.current) {
        hasSyncedPostDashRef.current = true;
        registerDeviceForPushNotificationsAsync(false).catch(() => {});
        refreshUnreadNotifications();
      }
    },
    [applyServerPinLockout, refreshUnreadNotifications, syncCompanyTimezone]
  );

  const login = async (employee_id, password) => {
    setSessionError(null);
    const cleanEmpId = String(employee_id || '').trim().toUpperCase();

    const res = await employeeLogin({
      employee_id: cleanEmpId,
      password,
    });

    if (res.data?.success) {
      const accessToken = res.data.token || res.data.accessToken;
      const refreshToken = res.data.refreshToken;
      const loggedUser = res.data.user || {};
      const serverPinLock = res.data.pin_lockout || null;
      const nowMs = Date.now();

      // Batch critical SecureStore writes in parallel instead of sequential Keystore round-trips
      const criticalWrites = [
        setAccessToken(accessToken),
        refreshToken ? setRefreshToken(refreshToken) : Promise.resolve(),
        setUserData(loggedUser),
        loggedUser?.company_timezone ? syncCompanyTimezone(loggedUser.company_timezone) : Promise.resolve(),
        setLastLockActivityAt(nowMs).catch(() => {}),
      ];

      let pinLockPromise;
      if (serverPinLock?.resetDone) {
        setPinLockStateInternal(DEFAULT_PIN_LOCK);
        setIsAppUnlocked(true);
        pinLockPromise = clearPinLockState().catch(() => {});
      } else if (serverPinLock?.isBlocked && serverPinLock?.lockedUntil) {
        pinLockPromise = applyServerPinLockout(serverPinLock).then((synced) => {
          setIsAppUnlocked(!synced?.isBlocked);
        });
      } else {
        pinLockPromise = getPinLockState().then((localStored) => {
          if (localStored?.lockedUntilMs && localStored.lockedUntilMs > Date.now()) {
            setPinLockStateInternal({ ...DEFAULT_PIN_LOCK, ...localStored, isBlocked: true });
            setIsAppUnlocked(false);
            return;
          }
          setPinLockStateInternal(DEFAULT_PIN_LOCK);
          setIsAppUnlocked(true);
          return clearPinLockState().catch(() => {});
        });
      }
      criticalWrites.push(pinLockPromise);

      await Promise.all(criticalWrites);

      setToken(accessToken);
      setUser(loggedUser);
      lastUnlockedAtRef.current = nowMs;

      // Scrub any legacy stored login credentials and trigger push/badge sync quietly
      void clearSavedLoginCredentials().catch(() => {});
      registerDeviceForPushNotificationsAsync(true).catch(() => {});
      refreshUnreadNotifications();

      return { success: true, user: loggedUser };
    }
    throw new Error(res.data?.message || 'Login failed');
  };

  const logout = async () => {
    try {
      await unregisterDevicePushTokenAsync();
      await employeeLogout();
    } catch {
      // Ignore network errors
    } finally {
      await clearUserCache(user);
      await clearAuthSession();
      setToken(null);
      setUser(null);
      setPendingCount(0);
      setUnreadNotificationCount(0);
      Notifications.setBadgeCountAsync(0).catch(() => {});
      setIsAppUnlocked(true);
    }
  };

  const runFingerprintCheck = async (promptMessage = 'Verify your fingerprint') => {
    if (isAuthenticatingRef.current) return false;

    const [hasHardware, isEnrolled, authTypes] = await Promise.all([
      LocalAuthentication.hasHardwareAsync().catch(() => false),
      LocalAuthentication.isEnrolledAsync().catch(() => false),
      LocalAuthentication.supportedAuthenticationTypesAsync().catch(() => []),
    ]);
    const hasFingerprint =
      authTypes.length === 0 || authTypes.includes(LocalAuthentication.AuthenticationType.FINGERPRINT);
    const supported = Boolean(hasHardware && isEnrolled && hasFingerprint);
    setIsBiometricSupported(supported);
    if (!supported) return false;

    isAuthenticatingRef.current = true;
    suppressNextLockRef.current = true;
    try {
      const authPromise = LocalAuthentication.authenticateAsync({
        promptMessage,
        cancelLabel: 'Cancel',
        disableDeviceFallback: true,
        biometricsSecurityLevel: 'strong',
      });
      const timeoutPromise = new Promise((resolve) =>
        setTimeout(() => resolve({ success: false, error: 'timeout' }), 20000)
      );
      const result = await Promise.race([authPromise, timeoutPromise]);
      return Boolean(result?.success);
    } catch {
      return false;
    } finally {
      backgroundedAtRef.current = null;
      isAuthenticatingRef.current = false;
      setTimeout(() => {
        suppressNextLockRef.current = false;
      }, 600);
    }
  };

  const toggleBiometrics = async (enabled) => {
    if (isPinCurrentlyLocked()) {
      return { ok: false, locked: true, message: getPinLockWarningMessage() };
    }
    const promptMessage = enabled
      ? 'Scan a fingerprint to enable Fingerprint Unlock'
      : 'Verify your fingerprint to turn off Fingerprint Unlock';
    const verified = await runFingerprintCheck(promptMessage);
    if (!verified) {
      return false;
    }
    await setBiometricEnabled(enabled);
    setBiometricEnabledState(enabled);
    if (enabled && !appLockEnabled) {
      await setAppLockEnabled(true);
      setAppLockEnabledState(true);
    }
    if (!enabled && !appPinSet && appLockEnabled) {
      await setAppLockEnabled(false);
      setAppLockEnabledState(false);
    }
    return true;
  };

  const saveAppPin = async (pin) => {
    await setAppPin(pin);
    setAppPinSet(!!pin);
    if (pin) {
      await setAppLockEnabled(true);
      setAppLockEnabledState(true);
    }
  };

  const removeAppPin = async () => {
    await setAppPin(null);
    setAppPinSet(false);
    if (!biometricEnabled) {
      await setAppLockEnabled(false);
      setAppLockEnabledState(false);
    }
  };

  const toggleAppLock = async (enabled) => {
    await setAppLockEnabled(enabled);
    setAppLockEnabledState(enabled);
    if (enabled) {
      lastUnlockedAtRef.current = Date.now();
      await setLastLockActivityAt(Date.now()).catch(() => {});
    } else {
      lastUnlockedAtRef.current = Date.now();
      backgroundedAtRef.current = null;
      await setLastLockActivityAt(null).catch(() => {});
      setIsAppUnlocked(true);
    }
  };

  const updateAppLockTimeout = async (timeoutMode) => {
    await setAppLockTimeout(timeoutMode);
    setAppLockTimeoutState(timeoutMode);
    await setLastLockActivityAt(Date.now()).catch(() => {});
  };

  const verifyAppPinDetailed = async (enteredPin) => {
    if (isPinCurrentlyLocked()) {
      return {
        valid: false,
        locked: true,
        lockedUntilMs: pinLockState.lockedUntilMs,
        message: getPinLockWarningMessage(),
      };
    }

    const saved = await getAppPin();
    if (saved && String(enteredPin) === String(saved)) {
      const now = Date.now();
      lastUnlockedAtRef.current = now;
      backgroundedAtRef.current = null;
      await setLastLockActivityAt(now).catch(() => {});
      await clearPinLockState().catch(() => {});
      setPinLockStateInternal(DEFAULT_PIN_LOCK);
      recordPinLockAttempt(true).catch(() => {});
      setIsAppUnlocked(true);
      return { valid: true };
    }

    // Wrong PIN: compute next attempt/tier locally AND sync with server
    let nextAttempts = (pinLockState.failedAttempts || 0) + 1;
    let nextTier = pinLockState.currentTier || 0;
    let penaltyMinutes = 0;
    let forceSignOut = false;

    if (nextAttempts >= 6) {
      nextAttempts = 0;
      if (nextTier === 0) {
        nextTier = 1;
        penaltyMinutes = 30;
      } else if (nextTier === 1) {
        nextTier = 2;
        penaltyMinutes = 60;
      } else if (nextTier === 2) {
        nextTier = 3;
        penaltyMinutes = 120;
      } else {
        nextTier = 4;
        forceSignOut = true;
      }
    }

    let lockedUntilMs = penaltyMinutes > 0 ? Date.now() + penaltyMinutes * 60 * 1000 : null;
    let serverMsg = null;

    try {
      const res = await recordPinLockAttempt(false);
      if (res.data?.success && res.data?.lockout) {
        const srv = res.data.lockout;
        nextTier = Number(srv.currentTier ?? nextTier);
        nextAttempts = Number(srv.failedAttempts ?? nextAttempts);
        forceSignOut = Boolean(srv.forceSignOut || forceSignOut);
        if (srv.lockedUntil) {
          lockedUntilMs = new Date(srv.lockedUntil).getTime();
        }
        serverMsg = srv.message || null;
      }
    } catch {
      // keep local calculation when offline
    }

    if (forceSignOut) {
      await clearPinLockState().catch(() => {});
      setPinLockStateInternal(DEFAULT_PIN_LOCK);
      setSessionError('Too many incorrect PIN attempts. Please sign in again.');
      await logout();
      return {
        valid: false,
        forceSignOut: true,
        message: serverMsg || 'Too many incorrect PIN attempts. You have been signed out. Please sign in with your password.',
      };
    }

    const nextLock = {
      isBlocked: Boolean(lockedUntilMs && lockedUntilMs > Date.now()),
      lockedUntilMs,
      currentTier: nextTier,
      failedAttempts: nextAttempts,
      forceSignOut: false,
      message: serverMsg,
    };
    setPinLockStateInternal(nextLock);
    await setPinLockState(nextLock).catch(() => {});

    if (nextLock.isBlocked) {
      return {
        valid: false,
        locked: true,
        lockedUntilMs,
        message:
          serverMsg ||
          `App PIN temporarily blocked for ${formatRemainingDuration(lockedUntilMs - Date.now())} due to 6 incorrect attempts.`,
      };
    }

    const remainingTries = Math.max(0, 6 - nextAttempts);
    return {
      valid: false,
      locked: false,
      remainingAttempts: remainingTries,
      message: `Incorrect PIN. ${remainingTries} attempt${remainingTries === 1 ? '' : 's'} remaining before lock.`,
    };
  };

  const verifyAppPin = async (enteredPin) => {
    const res = await verifyAppPinDetailed(enteredPin);
    return Boolean(res?.valid);
  };

  const authenticateWithBiometrics = async () => {
    if (isPinCurrentlyLocked()) {
      return { ok: false, locked: true, message: getPinLockWarningMessage() };
    }
    const ok = await runFingerprintCheck('Unlock with your fingerprint');
    if (ok) {
      const now = Date.now();
      lastUnlockedAtRef.current = now;
      backgroundedAtRef.current = null;
      await setLastLockActivityAt(now).catch(() => {});
      await clearPinLockState().catch(() => {});
      setPinLockStateInternal(DEFAULT_PIN_LOCK);
      recordPinLockAttempt(true).catch(() => {});
      setIsAppUnlocked(true);
      return { ok: true };
    }
    return { ok: false };
  };

  const clearExpiredPinLock = useCallback(async () => {
    if (pinLockState.lockedUntilMs && pinLockState.lockedUntilMs <= Date.now()) {
      const next = { ...pinLockState, isBlocked: false, lockedUntilMs: null };
      setPinLockStateInternal(next);
      await setPinLockState(next).catch(() => {});
    }
  }, [pinLockState]);

  return (
    <AuthContext.Provider
      value={{
        user,
        setUser,
        token,
        isAuthenticated: !!token && !!user,
        isLoading,
        isBiometricSupported,
        biometricEnabled,
        toggleBiometrics,
        authenticateWithBiometrics,
        appPinSet,
        appLockEnabled,
        appLockTimeout,
        updateAppLockTimeout,
        isAppUnlocked,
        setIsAppUnlocked,
        pinLockState,
        isPinCurrentlyLocked,
        getPinLockWarningMessage,
        clearExpiredPinLock,
        saveAppPin,
        removeAppPin,
        toggleAppLock,
        verifyAppPin,
        verifyAppPinDetailed,
        suppressNextBackgroundLock,
        syncCompanyTimezone,
        login,
        logout,
        sessionError,
        setSessionError,
        pendingCount,
        setPendingCount,
        unreadNotificationCount,
        setUnreadNotificationCount,
        refreshUnreadNotifications,
        syncSessionWithBackend,
        syncFromDashboard,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

export default AuthContext;
