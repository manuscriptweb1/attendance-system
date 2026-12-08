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
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { useDialog } from '../../context/DialogContext';
import useResponsive from '../../utils/responsive';
import { requestPinResetOtp, verifyPinResetOtp } from '../../services/api';
import Card from '../ui/Card';
import Button from '../ui/Button';
import Input from '../ui/Input';

/**
 * Reusable full-screen Forgot App PIN flow:
 * Step 1: Enter Company ID & Employee ID -> OTP sent to registered office email
 * Step 2: Validate 6-digit OTP (with resend timer & company rate limits)
 * Step 3: Set New 4-Digit PIN + Confirm 4-Digit PIN
 */
export default function ForgotPinView({ onBack, onComplete }) {
  const { saveAppPin, verifyAppPin } = useAuth();
  const { colors } = useTheme();
  const { showAlert } = useDialog();
  const { horizontalPadding, authContainerStyle } = useResponsive();

  const [step, setStep] = useState(1);
  const [companyId, setCompanyId] = useState('');
  const [employeeId, setEmployeeId] = useState('');
  const [otp, setOtp] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [maskedEmail, setMaskedEmail] = useState('');
  const [expiryMinutes, setExpiryMinutes] = useState(5);
  const [countdown, setCountdown] = useState(0);
  const [loading, setLoading] = useState(false);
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

  useEffect(() => {
    if (countdown <= 0) return;
    const t = setTimeout(() => setCountdown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [countdown]);

  const handleRequestOtp = async () => {
    const cleanComp = companyId.trim().toUpperCase();
    const cleanEmp = employeeId.trim().toUpperCase();
    const nextErrors = {};
    if (!cleanComp) {
      nextErrors.companyId = 'Please enter your Company ID.';
    }
    if (!cleanEmp) {
      nextErrors.employeeId = 'Please enter your Employee ID.';
    }
    if (Object.keys(nextErrors).length > 0) {
      const firstKey = nextErrors.companyId ? 'companyId' : 'employeeId';
      setFieldErrors(nextErrors);
      scrollToField(firstKey);
      return;
    }
    setFieldErrors({});

    try {
      setLoading(true);
      const res = await requestPinResetOtp(cleanComp, cleanEmp);
      if (res.data?.success) {
        setMaskedEmail(res.data.maskedEmail || 'your registered office email');
        setExpiryMinutes(res.data.expiresInMinutes || 5);
        setCountdown(60);
        setStep(2);
        showAlert({
          type: 'success',
          title: 'OTP Sent',
          message: res.data.maskedEmail
            ? `OTP sent to your registered office email (${res.data.maskedEmail}).`
            : 'OTP sent to your registered office email.',
        });
      } else {
        showAlert({
          type: 'error',
          title: 'Verification Failed',
          message: res.data?.message || 'Could not send OTP.',
        });
      }
    } catch (err) {
      showAlert({
        type: 'error',
        title: 'Verification Failed',
        message: err.response?.data?.message || err.message || 'Could not verify details.',
      });
    } finally {
      setLoading(false);
    }
  };

  const handleResendOtp = async () => {
    if (countdown > 0) return;
    await handleRequestOtp();
  };

  const handleVerifyOtp = async () => {
    if (!/^\d{6}$/.test(otp.trim())) {
      setFieldErrors({ otp: 'Please enter the 6-digit OTP code from your office email.' });
      scrollToField('otp');
      return;
    }
    setFieldErrors({});
    try {
      setLoading(true);
      const res = await verifyPinResetOtp(
        companyId.trim().toUpperCase(),
        employeeId.trim().toUpperCase(),
        otp.trim()
      );
      if (res.data?.success) {
        setNewPin('');
        setConfirmPin('');
        setStep(3);
      } else {
        showAlert({
          type: 'error',
          title: 'Invalid OTP',
          message: res.data?.message || 'Could not verify OTP.',
        });
      }
    } catch (err) {
      showAlert({
        type: 'error',
        title: 'OTP Verification Failed',
        message: err.response?.data?.message || err.message || 'Invalid or expired OTP.',
      });
    } finally {
      setLoading(false);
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
        : 'New PIN and confirm PIN do not match.';
    }
    if (Object.keys(nextErrors).length > 0) {
      const firstKey = nextErrors.newPin ? 'newPin' : 'confirmPin';
      setFieldErrors(nextErrors);
      scrollToField(firstKey);
      return;
    }
    setFieldErrors({});
    await saveAppPin(newPin);
    await verifyAppPin(newPin);
    showAlert({
      type: 'success',
      title: 'App PIN Updated',
      message: 'Your new 4-digit App PIN has been saved.',
    });
    if (onComplete) onComplete();
  };

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.background }]}>
      <View
        style={[
          styles.headerBar,
          { backgroundColor: colors.surface, borderBottomColor: colors.border },
        ]}
      >
        <TouchableOpacity
          onPress={onBack}
          style={styles.backBtn}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Feather name="arrow-left" size={20} color={colors.textPrimary} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: colors.textPrimary }]}>Forgot PIN</Text>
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
            {step === 1 && (
              <View>
                <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
                  Verify Employee Details
                </Text>
                <Text style={[styles.sectionDesc, { color: colors.textSecondary }]}>
                  Enter your Company ID and Employee ID. We will send an OTP to your registered office email.
                </Text>

                <View
                  onLayout={(e) => {
                    fieldYRef.current.companyId = e.nativeEvent.layout.y;
                  }}
                >
                  <Input
                    compact
                    label="Company ID"
                    value={companyId}
                    onChangeText={(v) => {
                      setCompanyId(v.toUpperCase());
                      if (fieldErrors.companyId) setFieldErrors((p) => ({ ...p, companyId: '' }));
                    }}
                    error={fieldErrors.companyId || undefined}
                    placeholder="e.g. MTM-5231"
                    autoCapitalize="characters"
                    leftIcon={<Feather name="briefcase" size={14} color={colors.textMuted} />}
                  />
                </View>

                <View
                  onLayout={(e) => {
                    fieldYRef.current.employeeId = e.nativeEvent.layout.y;
                  }}
                >
                  <Input
                    compact
                    label="Employee ID"
                    value={employeeId}
                    onChangeText={(v) => {
                      setEmployeeId(v.toUpperCase());
                      if (fieldErrors.employeeId) setFieldErrors((p) => ({ ...p, employeeId: '' }));
                    }}
                    error={fieldErrors.employeeId || undefined}
                    placeholder="e.g. EMP-102"
                    autoCapitalize="characters"
                    leftIcon={<Feather name="user" size={14} color={colors.textMuted} />}
                  />
                </View>

                <View style={styles.actionsRow}>
                  <Button
                    title="Cancel"
                    variant="outline"
                    onPress={onBack}
                    style={{ flex: 1, marginRight: 8 }}
                  />
                  <Button
                    title="Send OTP"
                    onPress={handleRequestOtp}
                    loading={loading}
                    icon={<Feather name="send" size={14} color="#FFFFFF" />}
                    style={{ flex: 1.2, marginLeft: 8 }}
                  />
                </View>
              </View>
            )}

            {step === 2 && (
              <View>
                <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
                  Enter Office Email OTP
                </Text>
                <Text style={[styles.sectionDesc, { color: colors.textSecondary }]}>
                  OTP sent to your registered office email ({maskedEmail}). Valid for {expiryMinutes} minutes.
                </Text>

                <View style={styles.labelRow}>
                  <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
                    6-Digit OTP Code
                  </Text>
                  <TouchableOpacity disabled={countdown > 0 || loading} onPress={handleResendOtp}>
                    <Text
                      style={[
                        styles.resendText,
                        { color: countdown > 0 ? colors.textMuted : colors.primaryBlue },
                      ]}
                    >
                      {countdown > 0 ? `Resend in ${countdown}s` : 'Resend OTP'}
                    </Text>
                  </TouchableOpacity>
                </View>

                <View
                  onLayout={(e) => {
                    fieldYRef.current.otp = e.nativeEvent.layout.y;
                  }}
                >
                  <Input
                    compact
                    value={otp}
                    onChangeText={(v) => {
                      setOtp(v.replace(/[^0-9]/g, '').slice(0, 6));
                      if (fieldErrors.otp) setFieldErrors((p) => ({ ...p, otp: '' }));
                    }}
                    error={fieldErrors.otp || undefined}
                    placeholder="123456"
                    keyboardType="number-pad"
                    maxLength={6}
                    autoFocus
                  />
                </View>

                <View style={styles.actionsRow}>
                  <Button
                    title="Back"
                    variant="outline"
                    onPress={() => setStep(1)}
                    style={{ flex: 1, marginRight: 8 }}
                  />
                  <Button
                    title="Verify OTP"
                    onPress={handleVerifyOtp}
                    loading={loading}
                    style={{ flex: 1.2, marginLeft: 8 }}
                  />
                </View>
              </View>
            )}

            {step === 3 && (
              <View>
                <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
                  Set New 4-Digit PIN
                </Text>
                <Text style={[styles.sectionDesc, { color: colors.textSecondary }]}>
                  Enter and confirm your new 4-digit App Lock PIN.
                </Text>

                <View
                  onLayout={(e) => {
                    fieldYRef.current.newPin = e.nativeEvent.layout.y;
                  }}
                >
                  <Input
                    compact
                    label="New 4-Digit PIN"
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

                <Button
                  title="Save New PIN"
                  onPress={handleSaveNewPin}
                  icon={<Feather name="check" size={14} color="#FFFFFF" />}
                />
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
  stepRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
    paddingHorizontal: 12,
  },
  stepItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  stepCircle: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepLabel: {
    fontSize: 12,
  },
  stepLine: {
    flex: 1,
    height: 2,
    marginHorizontal: 8,
    borderRadius: 1,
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
  resendText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  actionsRow: {
    flexDirection: 'row',
    marginTop: 8,
  },
});
