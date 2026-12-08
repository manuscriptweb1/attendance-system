import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { useDialog } from '../context/DialogContext';
import useResponsive from '../utils/responsive';
import Card from '../components/ui/Card';
import Button from '../components/ui/Button';
import Input from '../components/ui/Input';
import ForgotPinView from '../components/common/ForgotPinView';

export default function AppPinScreen() {
  const { appPinSet, verifyAppPinDetailed, saveAppPin, isPinCurrentlyLocked, getPinLockWarningMessage } = useAuth();
  const { colors } = useTheme();
  const { showAlert } = useDialog();
  const router = useRouter();
  const { horizontalPadding, authContainerStyle } = useResponsive();

  const isChangeMode = Boolean(appPinSet);
  const [showForgotPin, setShowForgotPin] = useState(false);
  const [step, setStep] = useState(isChangeMode ? 1 : 2);
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});
  const scrollRef = useRef(null);
  const fieldYRef = useRef({});

  const scrollToField = (key) => {
    const y = fieldYRef.current[key];
    setTimeout(() => {
      scrollRef.current?.scrollTo({
        y: typeof y === 'number' ? Math.max(0, y - 16) : 0,
        animated: true,
      });
    }, 60);
  };

  // Ensure turning PIN back ON after turning it OFF always prompts for a brand-new PIN
  useEffect(() => {
    setStep(appPinSet ? 1 : 2);
    setCurrentPin('');
    setNewPin('');
    setConfirmPin('');
    setShowForgotPin(false);
  }, [appPinSet]);

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/settings');
  };

  const handleVerifyCurrentPin = async () => {
    if (isPinCurrentlyLocked && isPinCurrentlyLocked()) {
      showAlert({
        type: 'warning',
        title: 'App Lock Blocked',
        message: getPinLockWarningMessage() || 'App PIN is temporarily blocked.',
      });
      return;
    }
    if (!/^\d{4}$/.test(currentPin)) {
      setFieldErrors({ currentPin: 'Please enter your current 4-digit PIN.' });
      scrollToField('currentPin');
      return;
    }
    setFieldErrors({});
    try {
      setVerifying(true);
      const res = await verifyAppPinDetailed(currentPin);
      if (!res?.valid) {
        setCurrentPin('');
        showAlert({
          type: res?.locked ? 'warning' : 'error',
          title: res?.locked ? 'App PIN Locked' : 'Incorrect PIN',
          message: res?.message || 'The current PIN you entered is incorrect. Please try again.',
        });
        return;
      }
      setCurrentPin('');
      setNewPin('');
      setConfirmPin('');
      setStep(2);
    } finally {
      setVerifying(false);
    }
  };

  const handleSaveNewPin = async () => {
    const nextErrors = {};
    if (!/^\d{4}$/.test(newPin)) {
      nextErrors.newPin = 'Please enter a valid 4-digit numeric PIN.';
    }
    if (!confirmPin || newPin !== confirmPin) {
      nextErrors.confirmPin = !confirmPin
        ? 'Please confirm your 4-digit PIN.'
        : 'The two PIN entries do not match.';
    }
    if (Object.keys(nextErrors).length > 0) {
      const firstKey = nextErrors.newPin ? 'newPin' : 'confirmPin';
      setFieldErrors(nextErrors);
      scrollToField(firstKey);
      return;
    }
    setFieldErrors({});
    await saveAppPin(newPin);
    showAlert({
      type: 'success',
      title: isChangeMode ? 'App PIN Updated' : 'App PIN Saved',
      message: 'Your 4-digit App PIN is active. It will be requested whenever you open the app.',
    });
    goBack();
  };

  if (showForgotPin) {
    return (
      <ForgotPinView
        onBack={() => setShowForgotPin(false)}
        onComplete={goBack}
      />
    );
  }

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.background }]}>
      <View
        style={[
          styles.headerBar,
          { backgroundColor: colors.surface, borderBottomColor: colors.border },
        ]}
      >
        <TouchableOpacity
          onPress={goBack}
          style={styles.backBtn}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Feather name="arrow-left" size={20} color={colors.textPrimary} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: colors.textPrimary }]}>
          {isChangeMode ? 'Change App PIN' : 'Set App PIN'}
        </Text>
        <View style={{ width: 34 }} />
      </View>

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={{ flex: 1 }}
      >
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={[
            styles.content,
            authContainerStyle,
            { paddingHorizontal: horizontalPadding },
          ]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <Card>
            <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
              {step === 1
                ? 'Verify Current PIN'
                : isChangeMode
                ? 'Enter New 4-Digit PIN'
                : 'Set 4-Digit App PIN'}
            </Text>
            <Text style={[styles.sectionDesc, { color: colors.textSecondary }]}>
              {step === 1
                ? 'Enter your existing 4-digit App PIN before setting a new one.'
                : 'This PIN protects your app whenever it is opened.'}
            </Text>

            {step === 1 ? (
              <View>
                <View style={styles.labelRow}>
                  <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
                    Current 4-Digit PIN
                  </Text>
                  <TouchableOpacity
                    onPress={() => setShowForgotPin(true)}
                    hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                  >
                    <Text style={[styles.forgotLink, { color: colors.primaryBlue }]}>
                      Forgot PIN?
                    </Text>
                  </TouchableOpacity>
                </View>
                <View
                  onLayout={(e) => {
                    fieldYRef.current.currentPin = e.nativeEvent.layout.y;
                  }}
                >
                  <Input
                    compact
                    value={currentPin}
                    onChangeText={(v) => {
                      setCurrentPin(v.replace(/[^0-9]/g, '').slice(0, 4));
                      if (fieldErrors.currentPin) setFieldErrors((p) => ({ ...p, currentPin: '' }));
                    }}
                    error={fieldErrors.currentPin || undefined}
                    placeholder="••••"
                    keyboardType="number-pad"
                    secureTextEntry
                    maxLength={4}
                    autoFocus
                  />
                </View>
                <View style={styles.actionsRow}>
                  <Button
                    title="Cancel"
                    variant="outline"
                    onPress={goBack}
                    style={{ flex: 1, marginRight: 8 }}
                  />
                  <Button
                    title="Continue"
                    onPress={handleVerifyCurrentPin}
                    loading={verifying}
                    style={{ flex: 1.2, marginLeft: 8 }}
                  />
                </View>
              </View>
            ) : (
              <View>
                <View
                  onLayout={(e) => {
                    fieldYRef.current.newPin = e.nativeEvent.layout.y;
                  }}
                >
                  <Input
                    compact
                    label={isChangeMode ? 'New 4-Digit PIN' : 'Enter New 4-Digit PIN'}
                    value={newPin}
                    onChangeText={(v) => {
                      setNewPin(v.replace(/[^0-9]/g, '').slice(0, 4));
                      if (fieldErrors.newPin) setFieldErrors((p) => ({ ...p, newPin: '' }));
                    }}
                    error={fieldErrors.newPin || undefined}
                    placeholder="••••"
                    keyboardType="number-pad"
                    secureTextEntry
                    maxLength={4}
                    autoFocus
                  />
                </View>
                <View
                  onLayout={(e) => {
                    fieldYRef.current.confirmPin = e.nativeEvent.layout.y;
                  }}
                >
                  <Input
                    compact
                    label="Confirm 4-Digit PIN"
                    value={confirmPin}
                    onChangeText={(v) => {
                      setConfirmPin(v.replace(/[^0-9]/g, '').slice(0, 4));
                      if (fieldErrors.confirmPin) setFieldErrors((p) => ({ ...p, confirmPin: '' }));
                    }}
                    error={fieldErrors.confirmPin || undefined}
                    placeholder="••••"
                    keyboardType="number-pad"
                    secureTextEntry
                    maxLength={4}
                  />
                </View>
                <View style={styles.actionsRow}>
                  <Button
                    title="Cancel"
                    variant="outline"
                    onPress={goBack}
                    style={{ flex: 1, marginRight: 8 }}
                  />
                  <Button
                    title="Save PIN"
                    onPress={handleSaveNewPin}
                    style={{ flex: 1.2, marginLeft: 8 }}
                  />
                </View>
              </View>
            )}
          </Card>
        </ScrollView>
      </KeyboardAvoidingView>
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
  headerTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  content: {
    padding: 14,
    paddingBottom: 32,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  sectionDesc: {
    fontSize: 12,
    marginTop: 3,
    marginBottom: 16,
    lineHeight: 18,
  },
  actionsRow: {
    flexDirection: 'row',
    marginTop: 8,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 5,
  },
  fieldLabel: {
    fontSize: 11,
    fontWeight: '600',
  },
  forgotLink: {
    fontSize: 11.5,
    fontWeight: '700',
  },
});
