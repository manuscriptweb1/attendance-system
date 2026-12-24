import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Switch,
  Linking,
  AppState,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import * as Location from 'expo-location';
import * as Notifications from 'expo-notifications';
import { Camera } from 'expo-camera';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { useDialog } from '../context/DialogContext';
import { useTutorial } from '../context/TutorialContext';
import useResponsive from '../utils/responsive';
import { registerDeviceForPushNotificationsDetailed } from '../utils/pushNotifications';
import {
  hasFilesPermission,
  requestFilesPermission,
  revokeFilesPermission,
} from '../utils/filePermissions';
import Card from '../components/ui/Card';
import Button from '../components/ui/Button';
import Input from '../components/ui/Input';
import StatusBadge from '../components/ui/StatusBadge';
import EmployeeAvatar from '../components/common/EmployeeAvatar';
import KeyboardAwareModal from '../components/common/KeyboardAwareModal';
import ForgotPinView from '../components/common/ForgotPinView';

const THEME_OPTIONS = [
  { id: 'light', label: 'Light', icon: 'sun' },
  { id: 'dark', label: 'Dark', icon: 'moon' },
  { id: 'system', label: 'System', icon: 'smartphone' },
];

const LOCK_TIMEOUT_OPTIONS = [
  { id: 'immediate', label: 'Immediate' },
  { id: '5m', label: 'After 5 min' },
  { id: '15m', label: 'After 15 min' },
];

export default function SettingsScreen() {
  const {
    user,
    isBiometricSupported,
    biometricEnabled,
    toggleBiometrics,
    appPinSet,
    appLockEnabled,
    appLockTimeout,
    updateAppLockTimeout,
    verifyAppPinDetailed,
    removeAppPin,
    toggleAppLock,
    isPinCurrentlyLocked,
    getPinLockWarningMessage,
    suppressNextBackgroundLock,
    logout,
  } = useAuth();
  const { themeMode, setThemeMode, colors } = useTheme();
  const { showAlert, showConfirm } = useDialog();
  const { replayTutorial } = useTutorial();
  const router = useRouter();
  const { horizontalPadding, containerStyle } = useResponsive();

  // OS Permission states
  const [locationStatus, setLocationStatus] = useState('unknown');
  const [cameraStatus, setCameraStatus] = useState('unknown');
  const [notifStatus, setNotifStatus] = useState('unknown');
  const [filesAllowed, setFilesAllowed] = useState(false);

  // PIN verification modal state when disabling PIN or App Lock
  const [pinVerifyModal, setPinVerifyModal] = useState({ visible: false, action: null });
  const [verifyPinInput, setVerifyPinInput] = useState('');
  const [verifyPinError, setVerifyPinError] = useState('');
  const [verifyingPin, setVerifyingPin] = useState(false);
  const [showForgotPinModal, setShowForgotPinModal] = useState(false);

  useEffect(() => {
    refreshPermissions();
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        refreshPermissions();
      }
    });
    return () => sub.remove();
  }, []);

  const refreshPermissions = async () => {
    try {
      const loc = await Location.getForegroundPermissionsAsync();
      setLocationStatus(loc.status);
    } catch {
      setLocationStatus('undetermined');
    }
    try {
      const cam = await Camera.getCameraPermissionsAsync();
      setCameraStatus(cam.status);
    } catch {
      setCameraStatus('undetermined');
    }
    try {
      const notif = await Notifications.getPermissionsAsync();
      setNotifStatus(notif.status);
    } catch {
      setNotifStatus('undetermined');
    }
    try {
      const filesOk = await hasFilesPermission();
      setFilesAllowed(filesOk);
    } catch {
      setFilesAllowed(false);
    }
  };

  const handleRequestCamera = async () => {
    try {
      suppressNextBackgroundLock();
      const res = await Camera.requestCameraPermissionsAsync();
      setCameraStatus(res.status);
      if (res.status === 'granted') {
        showAlert({
          type: 'success',
          title: 'Camera Enabled',
          message: 'Camera access granted for attendance selfie verification.',
        });
      } else if (!res.canAskAgain) {
        showConfirm({
          type: 'info',
          title: 'Camera Permission Blocked',
          message: 'Please enable Camera permission in your phone Settings to capture attendance selfies.',
          confirmText: 'Open Settings',
          onConfirm: () => Linking.openSettings(),
        });
      }
    } catch (e) {
      showAlert({ type: 'error', title: 'Error', message: 'Could not request camera permission.' });
    }
  };

  const handleRequestLocation = async () => {
    try {
      suppressNextBackgroundLock();
      const res = await Location.requestForegroundPermissionsAsync();
      setLocationStatus(res.status);
      if (res.status === 'granted') {
        showAlert({
          type: 'success',
          title: 'Location Enabled',
          message: 'Location access granted for geofenced attendance check-in/out.',
        });
      } else if (!res.canAskAgain) {
        showConfirm({
          type: 'info',
          title: 'Location Permission Blocked',
          message: 'Please enable Location permission in your phone Settings to use geofenced attendance.',
          confirmText: 'Open Settings',
          onConfirm: () => Linking.openSettings(),
        });
      }
    } catch (e) {
      showAlert({ type: 'error', title: 'Error', message: 'Could not request location permission.' });
    }
  };

  const handleRequestNotifications = async () => {
    if (notifStatus === 'granted') {
      showAlert({
        type: 'success',
        title: 'Notifications Allowed',
        message: 'Notifications are allowed on this device.',
      });
      return;
    }
    try {
      suppressNextBackgroundLock();
      const res = await Notifications.requestPermissionsAsync();
      setNotifStatus(res.status);
      if (res.status === 'granted') {
        registerDeviceForPushNotificationsDetailed(false).catch(() => {});
        showAlert({
          type: 'success',
          title: 'Notifications Allowed',
          message: 'Notifications are allowed on this device.',
        });
      } else if (!res.canAskAgain) {
        showConfirm({
          type: 'info',
          title: 'Notification Permission Blocked',
          message: 'Please enable Notifications in your phone Settings.',
          confirmText: 'Open Settings',
          onConfirm: () => Linking.openSettings(),
        });
      }
    } catch (e) {
      showAlert({ type: 'error', title: 'Error', message: 'Could not request notification permission.' });
    }
  };

  const handleFilesPermissionPress = async () => {
    if (filesAllowed) {
      showConfirm({
        type: 'warning',
        title: 'Remove Files Permission',
        message:
          'File Manager / Downloads access is currently allowed for saving payslips directly. Do you want to remove this permission?',
        cancelText: 'Cancel',
        confirmText: 'Remove',
        onConfirm: async () => {
          await revokeFilesPermission();
          setFilesAllowed(false);
        },
      });
      return;
    }
    try {
      suppressNextBackgroundLock();
      const res = await requestFilesPermission();
      setFilesAllowed(Boolean(res?.granted));
      if (res?.granted) {
        showAlert({
          type: 'success',
          title: 'Files Access Allowed',
          message: 'Payslips will now save directly to your selected Downloads folder.',
        });
      }
    } catch {
      showAlert({ type: 'error', title: 'Error', message: 'Could not request Downloads folder permission.' });
    }
  };

  const openPinVerifyModal = (action) => {
    if (isPinCurrentlyLocked && isPinCurrentlyLocked()) {
      showAlert({
        type: 'warning',
        title: 'App Lock Blocked',
        message: getPinLockWarningMessage() || 'App PIN is temporarily blocked.',
      });
      return;
    }
    setVerifyPinInput('');
    setVerifyPinError('');
    setPinVerifyModal({ visible: true, action });
  };

  const closePinVerifyModal = () => {
    if (verifyingPin) return;
    setPinVerifyModal({ visible: false, action: null });
    setVerifyPinInput('');
    setVerifyPinError('');
  };

  const handleConfirmPinVerify = async () => {
    if (isPinCurrentlyLocked && isPinCurrentlyLocked()) {
      closePinVerifyModal();
      showAlert({
        type: 'warning',
        title: 'App Lock Blocked',
        message: getPinLockWarningMessage() || 'App PIN is temporarily blocked.',
      });
      return;
    }
    if (!/^\d{4}$/.test(verifyPinInput)) {
      setVerifyPinError('Please enter your 4-digit App PIN.');
      return;
    }
    try {
      setVerifyingPin(true);
      const res = await verifyAppPinDetailed(verifyPinInput);
      if (!res?.valid) {
        setVerifyPinInput('');
        if (res?.forceSignOut || res?.locked) {
          setPinVerifyModal({ visible: false, action: null });
          setVerifyPinError('');
          showAlert({
            type: res?.forceSignOut ? 'error' : 'warning',
            title: res?.forceSignOut ? 'Signed Out for Security' : 'App PIN Locked',
            message: res?.message || 'Too many incorrect PIN attempts.',
          });
          return;
        }
        setVerifyPinError(res?.message || 'Incorrect PIN. Please try again.');
        return;
      }

      const action = pinVerifyModal.action;
      setPinVerifyModal({ visible: false, action: null });
      setVerifyPinInput('');
      setVerifyPinError('');

      if (action === 'disable_pin') {
        await removeAppPin();
        showAlert({
          type: 'info',
          title: 'App PIN Turned Off',
          message: 'Your 4-digit App PIN has been turned off and cleared. Enabling it again will ask for a new PIN.',
        });
      } else if (action === 'disable_app_lock') {
        if (biometricEnabled && isBiometricSupported) {
          const bioOk = await toggleBiometrics(false);
          if (bioOk && bioOk.locked) {
            showAlert({
              type: 'warning',
              title: 'App Lock Blocked',
              message: bioOk.message || 'App Lock is temporarily blocked.',
            });
            return;
          }
          if (bioOk !== true) {
            showAlert({
              type: 'error',
              title: 'Fingerprint Verification Failed',
              message: 'Fingerprint verification failed or was cancelled. App Lock remains active.',
            });
            return;
          }
        }
        await removeAppPin();
        await toggleAppLock(false);
        showAlert({
          type: 'info',
          title: 'App Lock Turned Off',
          message: 'App Lock has been turned off. Re-enabling PIN or Fingerprint will require new setup.',
        });
      }
    } finally {
      setVerifyingPin(false);
    }
  };

  const handleAppLockToggle = async (nextVal) => {
    if (isPinCurrentlyLocked && isPinCurrentlyLocked()) {
      showAlert({
        type: 'warning',
        title: 'App Lock Blocked',
        message: getPinLockWarningMessage() || 'App Lock is temporarily blocked.',
      });
      return;
    }
    if (nextVal) {
      if (!appPinSet && !(biometricEnabled && isBiometricSupported)) {
        router.push('/app-pin');
        return;
      }
      await toggleAppLock(true);
      return;
    }

    // Turning OFF App Lock requires current PIN / Fingerprint verification first
    if (appPinSet) {
      openPinVerifyModal('disable_app_lock');
      return;
    }
    if (biometricEnabled && isBiometricSupported) {
      const bioOk = await toggleBiometrics(false);
      if (bioOk && bioOk.locked) {
        showAlert({
          type: 'warning',
          title: 'App Lock Blocked',
          message: bioOk.message || 'App Lock is temporarily blocked.',
        });
        return;
      }
      if (bioOk !== true) {
        showAlert({
          type: 'error',
          title: 'Fingerprint Verification Failed',
          message: 'Fingerprint verification failed or was cancelled. App Lock remains active.',
        });
        return;
      }
      await toggleAppLock(false);
      return;
    }
    await toggleAppLock(false);
  };

  const handleFingerprintToggle = async (nextVal) => {
    if (isPinCurrentlyLocked && isPinCurrentlyLocked()) {
      showAlert({
        type: 'warning',
        title: 'App Lock Blocked',
        message: getPinLockWarningMessage() || 'App Lock is temporarily blocked.',
      });
      return;
    }
    const ok = await toggleBiometrics(nextVal);
    if (ok && ok.locked) {
      showAlert({
        type: 'warning',
        title: 'App Lock Blocked',
        message: ok.message || 'App Lock is temporarily blocked.',
      });
      return;
    }
    if (nextVal) {
      if (ok === true) {
        showAlert({
          type: 'success',
          title: 'Fingerprint Enabled',
          message: 'Your fingerprint has been verified and enabled for app unlock.',
        });
      } else {
        showAlert({
          type: 'error',
          title: 'Fingerprint Not Verified',
          message: 'Fingerprint verification failed or was cancelled. Fingerprint unlock remains off.',
        });
      }
    } else {
      if (ok === true) {
        showAlert({
          type: 'info',
          title: 'Fingerprint Disabled',
          message: 'Fingerprint unlock has been turned off. Turning it back on will ask for fingerprint verification again.',
        });
      } else {
        showAlert({
          type: 'error',
          title: 'Verification Failed',
          message: 'Fingerprint verification failed or was cancelled. Fingerprint unlock remains active.',
        });
      }
    }
  };

  const handlePinToggle = (nextVal) => {
    if (isPinCurrentlyLocked && isPinCurrentlyLocked()) {
      showAlert({
        type: 'warning',
        title: 'App Lock Blocked',
        message: getPinLockWarningMessage() || 'App PIN is temporarily blocked.',
      });
      return;
    }
    if (nextVal) {
      // Old PIN is cleared on disable, so turning PIN ON always asks for a NEW 4-digit PIN
      router.push('/app-pin');
      return;
    }
    openPinVerifyModal('disable_pin');
  };

  const handleLogoutPress = () => {
    showConfirm({
      type: 'danger',
      title: 'Sign Out',
      message: 'Are you sure you want to sign out of your employee account?',
      confirmText: 'Sign Out',
      cancelText: 'Cancel',
      onConfirm: logout,
    });
  };

  if (showForgotPinModal) {
    return (
      <ForgotPinView
        onBack={() => setShowForgotPinModal(false)}
        onComplete={() => setShowForgotPinModal(false)}
      />
    );
  }

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.background }]}>
      {/* Header Bar */}
      <View style={[styles.headerBar, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
        <TouchableOpacity
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)'))}
          style={styles.backBtn}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Feather name="arrow-left" size={20} color={colors.textPrimary} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: colors.textPrimary }]}>Settings</Text>
        <TouchableOpacity onPress={() => router.push('/(tabs)/profile')}>
          <EmployeeAvatar user={user} size={30} />
        </TouchableOpacity>
      </View>

      <ScrollView
        style={styles.container}
        contentContainerStyle={[
          styles.content,
          containerStyle,
          { paddingHorizontal: horizontalPadding },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* 1. Theme Selection */}
        <Card>
          <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>Appearance Theme</Text>
          <Text style={[styles.sectionDesc, { color: colors.textSecondary }]}>
            Choose your preferred app theme (default: Light)
          </Text>
          <View style={styles.themeRow}>
            {THEME_OPTIONS.map((opt) => {
              const active = themeMode === opt.id;
              return (
                <TouchableOpacity
                  key={opt.id}
                  onPress={() => setThemeMode(opt.id)}
                  activeOpacity={0.75}
                  style={[
                    styles.themeCard,
                    {
                      backgroundColor: active ? colors.primary : colors.cardElevated,
                      borderColor: active ? colors.primary : colors.border,
                    },
                  ]}
                >
                  <Feather
                    name={opt.icon}
                    size={16}
                    color={active ? '#FFFFFF' : colors.textSecondary}
                  />
                  <Text
                    style={[
                      styles.themeLabel,
                      { color: active ? '#FFFFFF' : colors.textPrimary },
                    ]}
                  >
                    {opt.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </Card>

        {/* 2. App Lock (PIN & Fingerprint) */}
        <Card>
          <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>App Lock & Security</Text>
          <Text style={[styles.sectionDesc, { color: colors.textSecondary }]}>
            Protect the app with a 4-digit PIN or Fingerprint lock
          </Text>

          <View style={[styles.switchRow, { borderBottomColor: colors.borderSubtle }]}>
            <View style={{ flex: 1, paddingRight: 12 }}>
              <Text style={[styles.rowLabel, { color: colors.textPrimary }]}>Require App Lock</Text>
              <Text style={[styles.rowSub, { color: colors.textSecondary }]}>
                Prompt PIN or Fingerprint when opening or returning to app
              </Text>
            </View>
            <Switch
              value={appLockEnabled}
              onValueChange={handleAppLockToggle}
              trackColor={{ false: colors.border, true: colors.primary }}
              thumbColor="#FFFFFF"
            />
          </View>

          {appLockEnabled && (
            <View style={[styles.timeoutBlock, { borderBottomColor: colors.borderSubtle }]}>
              <Text style={[styles.rowLabel, { color: colors.textPrimary }]}>Auto-Lock Timing</Text>
              <Text style={[styles.rowSub, { color: colors.textSecondary, marginBottom: 8 }]}>
                Choose when to re-lock after leaving the app
              </Text>
              <View style={styles.timeoutRow}>
                {LOCK_TIMEOUT_OPTIONS.map((opt) => {
                  const active = (appLockTimeout || 'immediate') === opt.id;
                  return (
                    <TouchableOpacity
                      key={opt.id}
                      onPress={() => updateAppLockTimeout(opt.id)}
                      activeOpacity={0.75}
                      style={[
                        styles.timeoutChip,
                        {
                          backgroundColor: active ? colors.primary : colors.cardElevated,
                          borderColor: active ? colors.primary : colors.border,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.timeoutChipText,
                          { color: active ? '#FFFFFF' : colors.textPrimary },
                        ]}
                      >
                        {opt.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          )}

          {isBiometricSupported && (
            <View style={[styles.switchRow, { borderBottomColor: colors.borderSubtle }]}>
              <View style={{ flex: 1, paddingRight: 12 }}>
                <Text style={[styles.rowLabel, { color: colors.textPrimary }]}>Fingerprint Unlock</Text>
                <Text style={[styles.rowSub, { color: colors.textSecondary }]}>
                  {biometricEnabled
                    ? 'Verified fingerprint required to unlock or turn off'
                    : 'Scan fingerprint to enable unlock'}
                </Text>
              </View>
              <Switch
                value={biometricEnabled}
                onValueChange={handleFingerprintToggle}
                trackColor={{ false: colors.border, true: colors.primary }}
                thumbColor="#FFFFFF"
              />
            </View>
          )}

          <View
            style={[
              styles.switchRow,
              { borderBottomColor: appPinSet ? colors.borderSubtle : 'transparent' },
            ]}
          >
            <View style={{ flex: 1, paddingRight: 12 }}>
              <Text style={[styles.rowLabel, { color: colors.textPrimary }]}>4-Digit App PIN</Text>
              <Text style={[styles.rowSub, { color: colors.textSecondary }]}>
                {appPinSet
                  ? 'Verify current PIN to turn off App PIN'
                  : 'Turn on to create a new 4-digit PIN'}
              </Text>
            </View>
            <Switch
              value={appPinSet}
              onValueChange={handlePinToggle}
              trackColor={{ false: colors.border, true: colors.primary }}
              thumbColor="#FFFFFF"
            />
          </View>

          {appPinSet && (
            <View style={styles.pinActionsRow}>
              <Button
                title="Change 4-Digit PIN"
                variant="outline"
                size="sm"
                onPress={() => {
                  if (isPinCurrentlyLocked && isPinCurrentlyLocked()) {
                    showAlert({
                      type: 'warning',
                      title: 'App Lock Blocked',
                      message: getPinLockWarningMessage() || 'App PIN is temporarily blocked.',
                    });
                    return;
                  }
                  router.push('/app-pin');
                }}
                icon={<Feather name="key" size={14} color={colors.textPrimary} />}
                style={{ flex: 1 }}
              />
            </View>
          )}
        </Card>

        {/* 3. Device Permissions */}
        <Card>
          <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>Device Permissions</Text>
          <Text style={[styles.sectionDesc, { color: colors.textSecondary }]}>
            Manage access for attendance geofencing and alerts
          </Text>

          <TouchableOpacity
            onPress={handleRequestLocation}
            activeOpacity={0.7}
            style={[styles.permRow, { borderBottomColor: colors.borderSubtle }]}
          >
            <View style={[styles.permIcon, { backgroundColor: 'rgba(59, 130, 246, 0.12)' }]}>
              <Feather name="map-pin" size={16} color="#2563EB" />
            </View>
            <View style={{ flex: 1, flexShrink: 1, paddingRight: 10 }}>
              <Text style={[styles.rowLabel, { color: colors.textPrimary }]}>Location Access</Text>
              <Text style={[styles.rowSub, { color: colors.textSecondary }]}>
                Required for office geofence check-in/out
              </Text>
            </View>
            {locationStatus === 'granted' ? (
              <StatusBadge status="Allowed" size="sm" />
            ) : (
              <TouchableOpacity
                onPress={handleRequestLocation}
                activeOpacity={0.75}
                style={[styles.allowBtn, { backgroundColor: colors.primary }]}
              >
                <Text style={styles.allowBtnText}>Allow</Text>
              </TouchableOpacity>
            )}
          </TouchableOpacity>

          <TouchableOpacity
            onPress={handleRequestCamera}
            activeOpacity={0.7}
            style={[styles.permRow, { borderBottomColor: colors.borderSubtle }]}
          >
            <View style={[styles.permIcon, { backgroundColor: 'rgba(13, 148, 136, 0.12)' }]}>
              <Feather name="camera" size={16} color="#0D9488" />
            </View>
            <View style={{ flex: 1, flexShrink: 1, paddingRight: 10 }}>
              <Text style={[styles.rowLabel, { color: colors.textPrimary }]}>Camera Access</Text>
              <Text style={[styles.rowSub, { color: colors.textSecondary }]}>
                Required for check-in/out selfie verification
              </Text>
            </View>
            {cameraStatus === 'granted' ? (
              <StatusBadge status="Allowed" size="sm" />
            ) : (
              <TouchableOpacity
                onPress={handleRequestCamera}
                activeOpacity={0.75}
                style={[styles.allowBtn, { backgroundColor: colors.primary }]}
              >
                <Text style={styles.allowBtnText}>Allow</Text>
              </TouchableOpacity>
            )}
          </TouchableOpacity>

          <TouchableOpacity
            onPress={handleRequestNotifications}
            activeOpacity={0.7}
            style={[styles.permRow, { borderBottomColor: colors.borderSubtle }]}
          >
            <View style={[styles.permIcon, { backgroundColor: colors.purpleBg }]}>
              <Feather name="bell" size={16} color={colors.purple} />
            </View>
            <View style={{ flex: 1, paddingRight: 10 }}>
              <Text style={[styles.rowLabel, { color: colors.textPrimary }]}>Notifications</Text>
              <Text style={[styles.rowSub, { color: colors.textSecondary }]}>
                {'Allow alerts & notifications\non this device'}
              </Text>
            </View>
            {notifStatus === 'granted' ? (
              <TouchableOpacity onPress={handleRequestNotifications} activeOpacity={0.75}>
                <StatusBadge status="Allowed" size="sm" />
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                onPress={handleRequestNotifications}
                activeOpacity={0.75}
                style={[styles.allowBtn, { backgroundColor: colors.primary }]}
              >
                <Text style={styles.allowBtnText}>Allow</Text>
              </TouchableOpacity>
            )}
          </TouchableOpacity>

          <TouchableOpacity
            onPress={handleFilesPermissionPress}
            activeOpacity={0.7}
            style={[styles.permRow, { borderBottomColor: 'transparent' }]}
          >
            <View style={[styles.permIcon, { backgroundColor: 'rgba(22, 163, 74, 0.12)' }]}>
              <Feather name="folder" size={16} color="#16A34A" />
            </View>
            <View style={{ flex: 1, flexShrink: 1, paddingRight: 10 }}>
              <Text style={[styles.rowLabel, { color: colors.textPrimary }]}>Files &amp; Downloads</Text>
              <Text style={[styles.rowSub, { color: colors.textSecondary }]}>
                Required to save monthly payslips to Downloads
              </Text>
            </View>
            {filesAllowed ? (
              <TouchableOpacity onPress={handleFilesPermissionPress} activeOpacity={0.75}>
                <StatusBadge status="Allowed" size="sm" />
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                onPress={handleFilesPermissionPress}
                activeOpacity={0.75}
                style={[styles.allowBtn, { backgroundColor: colors.primary }]}
              >
                <Text style={styles.allowBtnText}>Allow</Text>
              </TouchableOpacity>
            )}
          </TouchableOpacity>
        </Card>

        {/* 4. Account Password & Sign Out */}
        <Card>
          <Text style={[styles.sectionTitle, { color: colors.textPrimary, marginBottom: 10 }]}>
            Account Actions
          </Text>

          <Button
            title="Replay App Tutorial"
            variant="outline"
            onPress={() => {
              router.back();
              setTimeout(() => replayTutorial(), 260);
            }}
            icon={<Feather name="help-circle" size={15} color={colors.textPrimary} />}
            style={{ marginBottom: 10 }}
          />

          <Button
            title="Change Account Password"
            variant="outline"
            onPress={() => router.push('/change-password')}
            icon={<Feather name="lock" size={15} color={colors.textPrimary} />}
            style={{ marginBottom: 10 }}
          />

          <Button
            title="Sign Out"
            variant="danger"
            onPress={handleLogoutPress}
            icon={<Feather name="log-out" size={15} color="#FFFFFF" />}
          />
        </Card>
      </ScrollView>

      {/* Verify Current App PIN Modal before turning off PIN or App Lock */}
      <KeyboardAwareModal
        visible={pinVerifyModal.visible}
        onClose={closePinVerifyModal}
        title={pinVerifyModal.action === 'disable_app_lock' ? 'Turn Off App Lock' : 'Turn Off 4-Digit PIN'}
        subtitle="Enter your current 4-digit PIN to confirm"
      >
        <View style={{ paddingTop: 4 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
            <Text style={{ fontSize: 12, fontWeight: '600', color: colors.textSecondary }}>
              Current 4-Digit PIN
            </Text>
            <TouchableOpacity
              onPress={() => {
                setPinVerifyModal({ visible: false, action: null });
                setVerifyPinInput('');
                setVerifyPinError('');
                setShowForgotPinModal(true);
              }}
              hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
            >
              <Text style={{ fontSize: 12, fontWeight: '700', color: colors.primaryBlue }}>
                Forgot PIN?
              </Text>
            </TouchableOpacity>
          </View>

          <Input
            compact
            value={verifyPinInput}
            onChangeText={(v) => {
              setVerifyPinInput(v.replace(/[^0-9]/g, '').slice(0, 4));
              if (verifyPinError) setVerifyPinError('');
            }}
            placeholder="••••"
            keyboardType="number-pad"
            secureTextEntry
            maxLength={4}
            autoFocus
            error={verifyPinError || undefined}
            onSubmitEditing={handleConfirmPinVerify}
          />

          <View style={styles.modalActions}>
            <Button
              title="Cancel"
              variant="outline"
              onPress={closePinVerifyModal}
              disabled={verifyingPin}
              style={{ flex: 1, marginRight: 8 }}
            />
            <Button
              title="Verify & Turn Off"
              onPress={handleConfirmPinVerify}
              loading={verifyingPin}
              style={{ flex: 1.2, marginLeft: 8 }}
            />
          </View>
        </View>
      </KeyboardAwareModal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  headerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  backBtn: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  allowBtn: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  allowBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  container: { flex: 1 },
  content: {
    padding: 14,
    paddingBottom: 32,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  sectionDesc: {
    fontSize: 11.5,
    marginTop: 2,
    marginBottom: 12,
  },
  themeRow: {
    flexDirection: 'row',
    gap: 8,
  },
  themeCard: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    gap: 6,
  },
  themeLabel: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  rowLabel: {
    fontSize: 13,
    fontWeight: '600',
  },
  rowSub: {
    fontSize: 11,
    marginTop: 2,
  },
  pinActionsRow: {
    flexDirection: 'row',
    marginTop: 12,
  },
  timeoutBlock: {
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  timeoutRow: {
    flexDirection: 'row',
    gap: 8,
  },
  timeoutChip: {
    flex: 1,
    paddingVertical: 8,
    paddingHorizontal: 6,
    borderRadius: 9,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  timeoutChipText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  permRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  permIcon: {
    width: 34,
    height: 34,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  modalSubtitle: {
    fontSize: 11.5,
    marginTop: 2,
  },
  modalActions: {
    flexDirection: 'row',
    marginTop: 6,
  },
});
