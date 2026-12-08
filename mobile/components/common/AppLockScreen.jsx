import React, { useState, useEffect, useRef } from 'react';
import { AppState, View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Feather, MaterialCommunityIcons } from '@expo/vector-icons';
import { useTheme } from '../../context/ThemeContext';
import { useAuth } from '../../context/AuthContext';
import { useDialog } from '../../context/DialogContext';
import useResponsive from '../../utils/responsive';
import AppLogo from './AppLogo';
import ForgotPinView from './ForgotPinView';

function formatCountdown(ms) {
  const totalSec = Math.max(1, Math.ceil(ms / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hrs > 0) {
    return `${hrs}h ${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s`;
  }
  return `${mins}m ${String(secs).padStart(2, '0')}s`;
}

/**
 * AppLockScreen — Shown on app open / resume when PIN or Fingerprint Lock is enabled,
 * or when an active App PIN rate-limit lockout is still counting down.
 */
export default function AppLockScreen() {
  const { colors, brandName } = useTheme();
  const {
    user,
    appPinSet,
    biometricEnabled,
    isBiometricSupported,
    verifyAppPinDetailed,
    authenticateWithBiometrics,
    pinLockState,
    isPinCurrentlyLocked,
    getPinLockWarningMessage,
    clearExpiredPinLock,
    logout,
  } = useAuth();
  const { showAlert, showConfirm } = useDialog();
  const { isSmallPhone, isShortScreen, isTablet } = useResponsive();
  const keySize = isShortScreen || isSmallPhone ? 58 : isTablet ? 74 : 66;
  const keypadRowGap = isSmallPhone ? 14 : isTablet ? 22 : 18;
  const keypadColGap = isShortScreen ? 10 : isTablet ? 14 : 12;

  const [pin, setPin] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [showForgotPin, setShowForgotPin] = useState(false);
  const [nowTick, setNowTick] = useState(Date.now());
  const promptedRef = useRef(false);

  const lockedUntilMs = pinLockState?.lockedUntilMs || null;
  const isLocked = Boolean(lockedUntilMs && lockedUntilMs > nowTick);
  const remainingMs = isLocked ? Math.max(0, lockedUntilMs - nowTick) : 0;

  useEffect(() => {
    if (!lockedUntilMs) return;
    setNowTick(Date.now());
    const id = setInterval(() => {
      const now = Date.now();
      setNowTick(now);
      if (now >= lockedUntilMs) {
        clearInterval(id);
        clearExpiredPinLock();
        setErrorMsg('');
      }
    }, 1000);
    return () => clearInterval(id);
  }, [lockedUntilMs, clearExpiredPinLock]);

  useEffect(() => {
    if (isLocked) return undefined;
    if (!promptedRef.current && biometricEnabled && isBiometricSupported) {
      let cancelled = false;
      const timer = setTimeout(() => {
        if (cancelled) return;
        if (AppState.currentState === 'active' && !promptedRef.current) {
          promptedRef.current = true;
          handleBiometricPrompt();
        }
      }, 450);
      return () => {
        cancelled = true;
        clearTimeout(timer);
      };
    }
    return undefined;
  }, [biometricEnabled, isBiometricSupported, isLocked]);

  const showLockedWarning = () => {
    const msg =
      getPinLockWarningMessage() ||
      `App Lock is temporarily blocked. Try again in ${formatCountdown(remainingMs)}, or Sign Out to verify with your account password.`;
    showAlert({
      type: 'warning',
      title: 'App Lock Blocked',
      message: msg,
    });
  };

  const handleBiometricPrompt = async () => {
    if (isPinCurrentlyLocked() || isLocked) {
      showLockedWarning();
      return;
    }
    setErrorMsg('');
    const res = await authenticateWithBiometrics();
    if (res?.locked) {
      showLockedWarning();
      return;
    }
    if (!res?.ok && !appPinSet) {
      setErrorMsg('Fingerprint verification failed. Please try again.');
    }
  };

  const handleDigitPress = async (digit) => {
    if (isLocked || isPinCurrentlyLocked()) {
      showLockedWarning();
      return;
    }
    if (pin.length >= 4) return;
    setErrorMsg('');
    const nextPin = pin + digit;
    setPin(nextPin);

    if (nextPin.length === 4) {
      const res = await verifyAppPinDetailed(nextPin);
      if (!res?.valid) {
        if (res?.forceSignOut) {
          showAlert({
            type: 'error',
            title: 'Signed Out for Security',
            message: res.message,
          });
          return;
        }
        if (res?.locked) {
          setErrorMsg(res.message);
          showAlert({
            type: 'warning',
            title: 'App PIN Locked',
            message: res.message,
          });
        } else {
          setErrorMsg(res?.message || 'Incorrect PIN. Please try again.');
        }
        setTimeout(() => setPin(''), 300);
      }
    }
  };

  const handleBackspace = () => {
    if (isLocked) return;
    setErrorMsg('');
    setPin((p) => p.slice(0, -1));
  };

  const handleOpenForgotPin = () => {
    if (isLocked || isPinCurrentlyLocked()) {
      showLockedWarning();
      return;
    }
    setShowForgotPin(true);
  };

  const handleSignOutReset = () => {
    showConfirm({
      type: 'danger',
      title: 'Reset Lock & Sign Out',
      message: 'Signing out will return you to the login screen so you can sign in with your password.',
      confirmText: 'Sign Out',
      onConfirm: logout,
    });
  };

  const firstName = user?.name ? user.name.split(' ')[0] : 'Employee';

  if (showForgotPin) {
    return (
      <ForgotPinView
        onBack={() => setShowForgotPin(false)}
        onComplete={() => setShowForgotPin(false)}
      />
    );
  }

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: colors.background,
          paddingVertical: isShortScreen ? 24 : isTablet ? 56 : 48,
          paddingHorizontal: isSmallPhone ? 16 : 24,
        },
      ]}
    >
      <View style={[styles.header, isShortScreen && { marginTop: 4 }]}>
        <View style={[styles.logoWrap, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <AppLogo size={38} />
        </View>
        <Text style={[styles.appName, { color: colors.textPrimary }]}>{brandName || 'MTM Attendance'}</Text>
        <Text style={[styles.welcomeText, { color: colors.textSecondary }]}>
          Welcome back, {firstName}
        </Text>
      </View>

      {isLocked ? (
        <View style={styles.bioOnlyBox}>
          <View style={[styles.bioCircle, { backgroundColor: colors.dangerBg, borderColor: colors.dangerBorder }]}>
            <Feather name="lock" size={38} color={colors.danger} />
          </View>
          <Text style={[styles.pinPrompt, { color: colors.danger, marginTop: 16, marginBottom: 6 }]}>
            App Lock Temporarily Blocked
          </Text>
          <Text style={{ fontSize: 13, color: colors.textSecondary, textAlign: 'center', lineHeight: 19, paddingHorizontal: 12 }}>
            Too many incorrect PIN attempts. Try again in{' '}
            <Text style={{ fontWeight: '800', color: colors.textPrimary }}>{formatCountdown(remainingMs)}</Text>
            {' '}or Sign Out to log in with your password.
          </Text>
          {biometricEnabled && isBiometricSupported && (
            <TouchableOpacity
              onPress={showLockedWarning}
              style={[styles.unlockBtn, { backgroundColor: colors.cardElevated, borderWidth: 1, borderColor: colors.border }]}
            >
              <Text style={{ color: colors.textSecondary, fontSize: 13, fontWeight: '700' }}>
                Fingerprint Locked ({formatCountdown(remainingMs)})
              </Text>
            </TouchableOpacity>
          )}
        </View>
      ) : appPinSet ? (
        <View style={styles.pinSection}>
          <Text style={[styles.pinPrompt, { color: colors.textPrimary }]}>Enter your 4-digit App PIN</Text>

          <View style={styles.dotsRow}>
            {[0, 1, 2, 3].map((idx) => {
              const filled = idx < pin.length;
              return (
                <View
                  key={idx}
                  style={[
                    styles.pinDot,
                    {
                      borderColor: errorMsg ? colors.danger : filled ? colors.primary : colors.borderDark,
                      backgroundColor: filled ? colors.primary : 'transparent',
                    },
                  ]}
                />
              );
            })}
          </View>

          {errorMsg ? (
            <Text style={[styles.errorText, { color: colors.danger }]}>{errorMsg}</Text>
          ) : (
            <View style={{ height: 18 }} />
          )}

          {/* Numeric Keypad */}
          <View style={[styles.keypad, { gap: keypadColGap, marginTop: isShortScreen ? 10 : 16 }]}>
            {[
              ['1', '2', '3'],
              ['4', '5', '6'],
              ['7', '8', '9'],
              ['bio', '0', 'del'],
            ].map((row, rIdx) => (
              <View key={rIdx} style={[styles.keypadRow, { gap: keypadRowGap }]}>
                {row.map((key) => {
                  const dynamicBtnSize = { width: keySize, height: keySize, borderRadius: keySize / 2 };
                  if (key === 'bio') {
                    return biometricEnabled && isBiometricSupported ? (
                      <TouchableOpacity
                        key={key}
                        onPress={handleBiometricPrompt}
                        activeOpacity={0.7}
                        style={[styles.keyBtn, dynamicBtnSize, { backgroundColor: colors.primaryBlueLight, borderColor: colors.primaryBlueBorder }]}
                      >
                        <MaterialCommunityIcons name="fingerprint" size={24} color={colors.primaryBlue} />
                      </TouchableOpacity>
                    ) : (
                      <View key={key} style={dynamicBtnSize} />
                    );
                  }
                  if (key === 'del') {
                    return (
                      <TouchableOpacity
                        key={key}
                        onPress={handleBackspace}
                        activeOpacity={0.7}
                        style={[styles.keyBtn, dynamicBtnSize, { backgroundColor: colors.cardElevated, borderColor: colors.border }]}
                      >
                        <Feather name="delete" size={20} color={colors.textPrimary} />
                      </TouchableOpacity>
                    );
                  }
                  return (
                    <TouchableOpacity
                      key={key}
                      onPress={() => handleDigitPress(key)}
                      activeOpacity={0.7}
                      style={[styles.keyBtn, dynamicBtnSize, { backgroundColor: colors.card, borderColor: colors.border }]}
                    >
                      <Text style={[styles.keyText, { color: colors.textPrimary }]}>{key}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            ))}
          </View>
        </View>
      ) : (
        <View style={styles.bioOnlyBox}>
          <TouchableOpacity
            onPress={handleBiometricPrompt}
            style={[styles.bioCircle, { backgroundColor: colors.primaryBlueLight, borderColor: colors.primaryBlueBorder }]}
          >
            <MaterialCommunityIcons name="fingerprint" size={44} color={colors.primaryBlue} />
          </TouchableOpacity>
          <Text style={[styles.pinPrompt, { color: colors.textPrimary, marginTop: 16 }]}>
            Fingerprint Authentication Required
          </Text>
          {errorMsg ? <Text style={[styles.errorText, { color: colors.danger, marginTop: 8 }]}>{errorMsg}</Text> : null}
          <TouchableOpacity
            onPress={handleBiometricPrompt}
            style={[styles.unlockBtn, { backgroundColor: colors.primary }]}
          >
            <Text style={styles.unlockBtnText}>Scan Fingerprint to Unlock</Text>
          </TouchableOpacity>
        </View>
      )}

      <View style={styles.footerActionsRow}>
        {appPinSet && (
          <TouchableOpacity onPress={handleOpenForgotPin} style={styles.signOutLink}>
            <Text style={[styles.signOutText, { color: isLocked ? colors.textMuted : colors.primaryBlue }]}>
              Forgot PIN?
            </Text>
          </TouchableOpacity>
        )}
        {appPinSet && (
          <Text style={[styles.footerDivider, { color: colors.textMuted }]}>•</Text>
        )}
        <TouchableOpacity onPress={handleSignOutReset} style={styles.signOutLink}>
          <Text style={[styles.signOutText, { color: colors.danger }]}>Sign Out</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 48,
    paddingHorizontal: 24,
  },
  header: {
    alignItems: 'center',
    marginTop: 16,
  },
  logoWrap: {
    width: 64,
    height: 64,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  appName: {
    fontSize: 18,
    fontWeight: '800',
  },
  welcomeText: {
    fontSize: 13,
    marginTop: 4,
  },
  pinSection: {
    alignItems: 'center',
    width: '100%',
  },
  pinPrompt: {
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 18,
  },
  dotsRow: {
    flexDirection: 'row',
    gap: 18,
    marginBottom: 12,
  },
  pinDot: {
    width: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: 2,
  },
  errorText: {
    fontSize: 12,
    fontWeight: '500',
    minHeight: 18,
    textAlign: 'center',
  },
  keypad: {
    marginTop: 16,
    gap: 12,
  },
  keypadRow: {
    flexDirection: 'row',
    gap: 18,
  },
  keyBtn: {
    width: 66,
    height: 66,
    borderRadius: 33,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keySpacer: {
    width: 66,
    height: 66,
  },
  keyText: {
    fontSize: 22,
    fontWeight: '700',
  },
  bioOnlyBox: {
    alignItems: 'center',
  },
  bioCircle: {
    width: 84,
    height: 84,
    borderRadius: 42,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unlockBtn: {
    marginTop: 20,
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 10,
  },
  unlockBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  footerActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  footerDivider: {
    fontSize: 12,
  },
  signOutLink: {
    paddingVertical: 8,
  },
  signOutText: {
    fontSize: 12,
    fontWeight: '700',
  },
});
