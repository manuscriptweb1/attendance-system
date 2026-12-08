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
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useTheme } from '../context/ThemeContext';
import { useDialog } from '../context/DialogContext';
import useResponsive from '../utils/responsive';
import {
  requestPasswordReset,
  verifyResetOTP,
  resetPassword,
  resendOTP,
} from '../services/api';
import Card from '../components/ui/Card';
import Button from '../components/ui/Button';
import Input from '../components/ui/Input';

function PwRule({ met, label, colors }) {
  return (
    <View style={styles.ruleRow}>
      <Feather
        name={met ? 'check-circle' : 'circle'}
        size={13}
        color={met ? colors.success : colors.textMuted}
      />
      <Text style={[styles.ruleText, { color: met ? colors.success : colors.textSecondary }]}>
        {label}
      </Text>
    </View>
  );
}

export default function ForgotPasswordScreen() {
  const params = useLocalSearchParams();
  const router = useRouter();
  const { colors } = useTheme();
  const { showAlert } = useDialog();
  const { horizontalPadding, authContainerStyle } = useResponsive();

  const fromChangePassword = params?.from === 'change-password';

  const [step, setStep] = useState(1);
  const [email, setEmail] = useState(params?.email ? String(params.email) : '');
  const [otp, setOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [maskedEmail, setMaskedEmail] = useState('');
  const [expiryMinutes, setExpiryMinutes] = useState(5);
  const [countdown, setCountdown] = useState(0);
  const [showPwdText, setShowPwdText] = useState(false);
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

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace(fromChangePassword ? '/settings' : '/(auth)/login');
  };

  const handleRequestOTP = async () => {
    const clean = email.trim();
    if (!clean || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
      setFieldErrors({ email: 'Please enter your registered email address.' });
      scrollToField('email');
      return;
    }
    setFieldErrors({});
    try {
      setLoading(true);
      const res = await requestPasswordReset(clean);
      if (res.data?.success) {
        setMaskedEmail(res.data.maskedEmail || clean);
        setExpiryMinutes(res.data.expiresInMinutes || 5);
        setCountdown(60);
        setStep(2);
        showAlert({
          type: 'success',
          title: 'OTP Sent',
          message: 'If your account exists, an OTP verification code has been sent to your email.',
        });
      }
    } catch (err) {
      showAlert({
        type: 'error',
        title: 'Failed to Send OTP',
        message: err.response?.data?.message || err.message || 'Could not send OTP.',
      });
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOTP = async () => {
    if (!/^\d{6}$/.test(otp.trim())) {
      setFieldErrors({ otp: 'Please enter the 6-digit OTP code from your email.' });
      scrollToField('otp');
      return;
    }
    setFieldErrors({});
    try {
      setLoading(true);
      const res = await verifyResetOTP(email.trim(), otp.trim());
      if (res.data?.success) {
        setStep(3);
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

  const handleResendOTP = async () => {
    if (countdown > 0) return;
    try {
      setLoading(true);
      const res = await resendOTP(email.trim(), 'password_reset');
      if (res.data?.success) {
        setCountdown(60);
        showAlert({
          type: 'success',
          title: 'OTP Resent',
          message: 'A new OTP code has been sent to your email.',
        });
      }
    } catch (err) {
      showAlert({
        type: 'error',
        title: 'Resend Failed',
        message: err.response?.data?.message || err.message || 'Failed to resend OTP.',
      });
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async () => {
    const nextErrors = {};
    if (!newPassword) {
      nextErrors.newPassword = 'Please enter a new password.';
    }
    if (!confirmNewPassword) {
      nextErrors.confirmNewPassword = 'Please confirm your new password.';
    } else if (newPassword && newPassword !== confirmNewPassword) {
      nextErrors.confirmNewPassword = 'New password and confirmation do not match.';
    }
    if (Object.keys(nextErrors).length > 0) {
      const firstKey = nextErrors.newPassword ? 'newPassword' : 'confirmNewPassword';
      setFieldErrors(nextErrors);
      scrollToField(firstKey);
      return;
    }
    setFieldErrors({});
    try {
      setLoading(true);
      const res = await resetPassword(
        email.trim(),
        otp.trim(),
        newPassword,
        confirmNewPassword
      );
      if (res.data?.success) {
        setStep(4);
      }
    } catch (err) {
      const errs = err.response?.data?.errors;
      showAlert({
        type: 'error',
        title: 'Reset Failed',
        message: Array.isArray(errs) && errs.length > 0
          ? errs.join('\n')
          : err.response?.data?.message || err.message || 'Failed to reset password.',
      });
    } finally {
      setLoading(false);
    }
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
          onPress={goBack}
          style={styles.backBtn}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Feather name="arrow-left" size={20} color={colors.textPrimary} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: colors.textPrimary }]}>Reset Password</Text>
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
                  Forgot Password
                </Text>
                <Text style={[styles.sectionDesc, { color: colors.textSecondary }]}>
                  Enter your registered email address to receive a 6-digit verification OTP.
                </Text>

                <View
                  onLayout={(e) => {
                    fieldYRef.current.email = e.nativeEvent.layout.y;
                  }}
                >
                  <Input
                    compact
                    label="Registered Email"
                    value={email}
                    onChangeText={(v) => {
                      setEmail(v);
                      if (fieldErrors.email) setFieldErrors((p) => ({ ...p, email: '' }));
                    }}
                    error={fieldErrors.email || undefined}
                    placeholder="you@company.com"
                    keyboardType="email-address"
                    autoCapitalize="none"
                    leftIcon={<Feather name="mail" size={14} color={colors.textMuted} />}
                  />
                </View>

                <Button
                  title="Send OTP"
                  onPress={handleRequestOTP}
                  loading={loading}
                  icon={<Feather name="send" size={14} color="#FFFFFF" />}
                />
              </View>
            )}

            {step === 2 && (
              <View>
                <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
                  Enter Verification OTP
                </Text>
                <Text style={[styles.sectionDesc, { color: colors.textSecondary }]}>
                  Enter the 6-digit code sent to {maskedEmail || email}. Valid for {expiryMinutes} minutes.
                </Text>

                <View style={styles.labelRow}>
                  <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
                    6-Digit OTP Code
                  </Text>
                  <TouchableOpacity
                    disabled={countdown > 0 || loading}
                    onPress={handleResendOTP}
                  >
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
                    onPress={handleVerifyOTP}
                    loading={loading}
                    style={{ flex: 1.2, marginLeft: 8 }}
                  />
                </View>
              </View>
            )}

            {step === 3 && (
              <View>
                <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
                  Create New Password
                </Text>
                <Text style={[styles.sectionDesc, { color: colors.textSecondary }]}>
                  Choose a strong new password for your employee account.
                </Text>

                <View
                  onLayout={(e) => {
                    fieldYRef.current.newPassword = e.nativeEvent.layout.y;
                  }}
                >
                  <Input
                    compact
                    label="New Password"
                    value={newPassword}
                    onChangeText={(v) => {
                      setNewPassword(v);
                      if (fieldErrors.newPassword) setFieldErrors((p) => ({ ...p, newPassword: '' }));
                    }}
                    error={fieldErrors.newPassword || undefined}
                    placeholder="Enter new password"
                    secureTextEntry={!showPwdText}
                    rightIcon={
                      <TouchableOpacity onPress={() => setShowPwdText(!showPwdText)}>
                        <Feather
                          name={showPwdText ? 'eye-off' : 'eye'}
                          size={17}
                          color={colors.textSecondary}
                        />
                      </TouchableOpacity>
                    }
                  />
                </View>

                <View
                  onLayout={(e) => {
                    fieldYRef.current.confirmNewPassword = e.nativeEvent.layout.y;
                  }}
                >
                  <Input
                    compact
                    label="Confirm New Password"
                    value={confirmNewPassword}
                    onChangeText={(v) => {
                      setConfirmNewPassword(v);
                      if (fieldErrors.confirmNewPassword) setFieldErrors((p) => ({ ...p, confirmNewPassword: '' }));
                    }}
                    error={fieldErrors.confirmNewPassword || undefined}
                    placeholder="Re-enter new password"
                    secureTextEntry={!showPwdText}
                  />
                </View>

                <View
                  style={[
                    styles.rulesBox,
                    { backgroundColor: colors.cardElevated, borderColor: colors.border },
                  ]}
                >
                  <PwRule met={newPassword.length >= 8} label="At least 8 characters" colors={colors} />
                  <PwRule
                    met={/[A-Z]/.test(newPassword) && /[a-z]/.test(newPassword)}
                    label="Upper & lowercase letters"
                    colors={colors}
                  />
                  <PwRule met={/[0-9]/.test(newPassword)} label="At least one number" colors={colors} />
                  <PwRule
                    met={/[!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?]/.test(newPassword)}
                    label="One special character (e.g. @, #, $)"
                    colors={colors}
                  />
                </View>

                <Button
                  title="Reset Password"
                  onPress={handleResetPassword}
                  loading={loading}
                  icon={<Feather name="check" size={14} color="#FFFFFF" />}
                />
              </View>
            )}

            {step === 4 && (
              <View style={styles.successWrap}>
                <View
                  style={[
                    styles.successIcon,
                    { backgroundColor: colors.successBg, borderColor: colors.successBorder },
                  ]}
                >
                  <Feather name="check-circle" size={28} color={colors.success} />
                </View>
                <Text style={[styles.successTitle, { color: colors.textPrimary }]}>
                  Password Updated
                </Text>
                <Text style={[styles.successSub, { color: colors.textSecondary }]}>
                  Your password has been reset successfully.
                </Text>
                <Button
                  title={fromChangePassword ? 'Back to Settings' : 'Return to Sign In'}
                  onPress={() =>
                    router.replace(fromChangePassword ? '/settings' : '/(auth)/login')
                  }
                  style={{ marginTop: 18, width: '100%' }}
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
  rulesBox: {
    borderWidth: 1,
    borderRadius: 10,
    padding: 10,
    gap: 5,
    marginBottom: 14,
  },
  ruleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  ruleText: {
    fontSize: 11.5,
    fontWeight: '500',
  },
  actionsRow: {
    flexDirection: 'row',
    marginTop: 6,
  },
  successWrap: {
    alignItems: 'center',
    paddingVertical: 14,
  },
  successIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  successTitle: {
    fontSize: 17,
    fontWeight: '700',
  },
  successSub: {
    fontSize: 12.5,
    marginTop: 4,
    textAlign: 'center',
  },
});
