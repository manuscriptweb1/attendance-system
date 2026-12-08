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
import {
  requestPasswordChange,
  completePasswordChange,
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
      <Text
        style={[
          styles.ruleText,
          { color: met ? colors.success : colors.textSecondary },
        ]}
      >
        {label}
      </Text>
    </View>
  );
}

export default function ChangePasswordScreen() {
  const { user } = useAuth();
  const { colors } = useTheme();
  const { showAlert } = useDialog();
  const router = useRouter();
  const { horizontalPadding, authContainerStyle } = useResponsive();

  const [step, setStep] = useState(1);
  const [currentPassword, setCurrentPassword] = useState('');
  const [otp, setOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [maskedEmail, setMaskedEmail] = useState('');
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
    else router.replace('/settings');
  };

  const handleRequestOtp = async () => {
    if (!currentPassword) {
      setFieldErrors({ currentPassword: 'Please enter your current password.' });
      scrollToField('currentPassword');
      return;
    }
    setFieldErrors({});
    try {
      setLoading(true);
      const res = await requestPasswordChange({ currentPassword });
      if (res.data?.success) {
        setMaskedEmail(res.data.maskedEmail || user?.email || 'your registered email');
        setCountdown(60);
        setStep(2);
        showAlert({
          type: 'success',
          title: 'Verification Code Sent',
          message: res.data.message || 'An OTP code has been sent to your registered email.',
        });
      } else {
        showAlert({
          type: 'error',
          title: 'Request Failed',
          message: res.data?.message || 'Could not send verification code.',
        });
      }
    } catch (err) {
      showAlert({
        type: 'error',
        title: 'Verification Error',
        message: err.response?.data?.message || err.message || 'Failed to verify current password.',
      });
    } finally {
      setLoading(false);
    }
  };

  const handleResendOtp = async () => {
    if (countdown > 0 || !user?.email) return;
    try {
      setLoading(true);
      const res = await resendOTP(user.email, 'password_change');
      if (res.data?.success) {
        setCountdown(60);
        showAlert({
          type: 'success',
          title: 'OTP Resent',
          message: 'A new verification OTP has been sent to your registered email.',
        });
      }
    } catch (err) {
      showAlert({
        type: 'error',
        title: 'Resend Failed',
        message: err.response?.data?.message || err.message || 'Could not resend OTP.',
      });
    } finally {
      setLoading(false);
    }
  };

  const handleCompleteChange = async () => {
    const nextErrors = {};
    if (!otp.trim()) {
      nextErrors.otp = 'Please enter the 6-digit OTP code.';
    } else if (!/^\d{6}$/.test(otp.trim())) {
      nextErrors.otp = 'OTP must be 6 digits.';
    }
    if (!newPassword) {
      nextErrors.newPassword = 'Please enter a new password.';
    }
    if (newPassword && newPassword !== confirmNewPassword) {
      nextErrors.confirmNewPassword = 'New password and confirmation do not match.';
    }
    if (Object.keys(nextErrors).length > 0) {
      const firstKey = nextErrors.otp
        ? 'otp'
        : nextErrors.newPassword
        ? 'newPassword'
        : 'confirmNewPassword';
      setFieldErrors(nextErrors);
      scrollToField(firstKey);
      return;
    }
    setFieldErrors({});
    try {
      setLoading(true);
      const res = await completePasswordChange({
        otp: otp.trim(),
        newPassword,
        confirmNewPassword,
      });
      if (res.data?.success) {
        showAlert({
          type: 'success',
          title: 'Password Updated',
          message: 'Your account password has been changed successfully.',
        });
        goBack();
      } else {
        showAlert({
          type: 'error',
          title: 'Update Failed',
          message: res.data?.message || 'Could not update password.',
        });
      }
    } catch (err) {
      const errs = err.response?.data?.errors;
      showAlert({
        type: 'error',
        title: 'Update Error',
        message: Array.isArray(errs) && errs.length > 0
          ? errs.join('\n')
          : err.response?.data?.message || err.message || 'Could not update password.',
      });
    } finally {
      setLoading(false);
    }
  };

  const openForgotPasswordFlow = () => {
    router.push({
      pathname: '/forgot-password',
      params: {
        email: user?.email || '',
        from: 'change-password',
      },
    });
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
        <Text style={[styles.headerTitle, { color: colors.textPrimary }]}>Change Password</Text>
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
              {step === 1 ? 'Verify Current Password' : 'Verify OTP & Set New Password'}
            </Text>
            <Text style={[styles.sectionDesc, { color: colors.textSecondary }]}>
              {step === 1
                ? 'A 6-digit verification OTP will be sent to your registered email.'
                : `Enter the OTP sent to ${maskedEmail} along with your new password.`}
            </Text>

            {step === 1 ? (
              <View>
                <View style={styles.labelRow}>
                  <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
                    Current Password
                  </Text>
                  <TouchableOpacity
                    onPress={openForgotPasswordFlow}
                    hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                  >
                    <Text style={[styles.forgotLink, { color: colors.primaryBlue }]}>
                      Forgot Password?
                    </Text>
                  </TouchableOpacity>
                </View>
                <View
                  onLayout={(e) => {
                    fieldYRef.current.currentPassword = e.nativeEvent.layout.y;
                  }}
                >
                  <Input
                    compact
                    value={currentPassword}
                    onChangeText={(v) => {
                      setCurrentPassword(v);
                      if (fieldErrors.currentPassword) setFieldErrors((p) => ({ ...p, currentPassword: '' }));
                    }}
                    error={fieldErrors.currentPassword || undefined}
                    placeholder="Enter current password"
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

                <View style={styles.actionsRow}>
                  <Button
                    title="Cancel"
                    variant="outline"
                    onPress={goBack}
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
            ) : (
              <View>
                <View style={styles.labelRow}>
                  <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
                    6-Digit OTP Code
                  </Text>
                  {user?.email ? (
                    <TouchableOpacity
                      disabled={countdown > 0 || loading}
                      onPress={handleResendOtp}
                    >
                      <Text
                        style={[
                          styles.forgotLink,
                          { color: countdown > 0 ? colors.textMuted : colors.primaryBlue },
                        ]}
                      >
                        {countdown > 0 ? `Resend in ${countdown}s` : 'Resend OTP'}
                      </Text>
                    </TouchableOpacity>
                  ) : null}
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
                    placeholder="e.g. 123456"
                    keyboardType="number-pad"
                    maxLength={6}
                    autoFocus
                  />
                </View>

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
                    placeholder="Enter strong new password"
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

                <View style={styles.actionsRow}>
                  <Button
                    title="Back"
                    variant="outline"
                    onPress={() => setStep(1)}
                    style={{ flex: 1, marginRight: 8 }}
                  />
                  <Button
                    title="Update Password"
                    onPress={handleCompleteChange}
                    loading={loading}
                    icon={<Feather name="check" size={14} color="#FFFFFF" />}
                    style={{ flex: 1.4, marginLeft: 8 }}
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
  rulesBox: {
    borderWidth: 1,
    borderRadius: 10,
    padding: 10,
    gap: 5,
    marginBottom: 12,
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
});
