import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  TouchableOpacity,
  Keyboard,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { useDialog } from '../../context/DialogContext';
import useResponsive from '../../utils/responsive';
import { clearSavedLoginCredentials } from '../../utils/secureStorage';
import { OFFLINE_ERROR_MESSAGE, isOfflineNetworkError } from '../../services/api';
import AppLogo from '../../components/common/AppLogo';
import Input from '../../components/ui/Input';
import Button from '../../components/ui/Button';

export default function LoginScreen() {
  const {
    login,
    token,
    authenticateWithBiometrics,
    isBiometricSupported,
    biometricEnabled,
    sessionError,
  } = useAuth();
  const { colors, brandName } = useTheme();
  const { showAlert } = useDialog();
  const router = useRouter();
  const { isSmallPhone, isShortScreen, authContainerStyle } = useResponsive();

  const [employeeId, setEmployeeId] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState(sessionError || '');
  const [fieldErrors, setFieldErrors] = useState({});
  const [keyboardOpen, setKeyboardOpen] = useState(false);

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

  // Scrub any legacy saved company codes / local password entries so OS autofill handles only Employee ID & Password
  useEffect(() => {
    void clearSavedLoginCredentials().catch(() => {});
  }, []);

  useEffect(() => {
    const showSub = Keyboard.addListener('keyboardDidShow', () => setKeyboardOpen(true));
    const hideSub = Keyboard.addListener('keyboardDidHide', () => setKeyboardOpen(false));
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  useEffect(() => {
    if (sessionError) setErrorMsg(sessionError);
  }, [sessionError]);

  const scrollToPassword = () => {
    setTimeout(() => {
      scrollRef.current?.scrollToEnd({ animated: true });
    }, 120);
  };

  const handleLogin = async () => {
    const nextErrors = {};
    if (!employeeId.trim()) {
      nextErrors.employeeId = 'Please enter your Employee ID (e.g. EMP-101).';
    }
    if (!password) {
      nextErrors.password = 'Please enter your password.';
    }
    if (Object.keys(nextErrors).length > 0) {
      const firstKey = nextErrors.employeeId ? 'employeeId' : 'password';
      setFieldErrors(nextErrors);
      setErrorMsg(nextErrors[firstKey]);
      scrollToField(firstKey);
      return;
    }
    setFieldErrors({});

    try {
      setLoading(true);
      setErrorMsg('');
      Keyboard.dismiss();
      await login(employeeId.trim(), password);
    } catch (err) {
      const rawMsg = String(err?.message || '');
      const isTimeout =
        err?.code === 'ECONNABORTED' ||
        rawMsg.toLowerCase().includes('timeout');
      const isNetworkDown = isOfflineNetworkError(err);

      const msg = isNetworkDown
        ? OFFLINE_ERROR_MESSAGE
        : isTimeout
        ? 'Server is waking up or took too long to respond. Please tap Sign In again.'
        : err.response?.data?.message ||
          rawMsg ||
          'Sign in failed. Please check your credentials.';
      if (isNetworkDown) {
        setErrorMsg('');
      } else {
        setErrorMsg(msg);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleBiometricLogin = async () => {
    const success = await authenticateWithBiometrics();
    if (!success) {
      showAlert({
        type: 'warning',
        title: 'Fingerprint Sign-In Cancelled',
        message: 'Please sign in with your Employee ID and password.',
      });
    }
  };

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.background }]}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.flex}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 16}
      >
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={[
            styles.scrollContent,
            authContainerStyle,
            isSmallPhone && { paddingHorizontal: 14 },
            keyboardOpen && { justifyContent: 'flex-start', paddingTop: 12, paddingBottom: 28 },
          ]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          scrollEnabled={keyboardOpen || isShortScreen}
          bounces={false}
          automaticallyAdjustKeyboardInsets={true}
        >
          {/* Compact Brand Header (Founder Panel Logo + Platform Name) */}
          <View style={styles.brandHeader}>
            <View
              style={[
                styles.logoBox,
                { backgroundColor: colors.card, borderColor: colors.border },
              ]}
            >
              <AppLogo size={38} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.appName, { color: colors.textPrimary }]} numberOfLines={1}>
                {brandName || 'MTM Attendance'}
              </Text>
              <Text style={[styles.appSubtitle, { color: colors.textSecondary }]}>
                Workforce & Attendance Platform
              </Text>
            </View>
          </View>

          {/* Compact Scroll-Free Login Card */}
          <View
            style={[
              styles.formCard,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
          >
            <View style={[styles.cardHeader, { borderBottomColor: colors.borderSubtle }]}>
              <Text style={[styles.formTitle, { color: colors.textPrimary }]}>
                Employee Sign In
              </Text>
              <Text style={[styles.formSubtitle, { color: colors.textSecondary }]}>
                Authorized employee account access
              </Text>
            </View>

            {errorMsg ? (
              <View
                style={[
                  styles.errorBanner,
                  { backgroundColor: colors.dangerBg, borderColor: colors.dangerBorder },
                ]}
              >
                <Feather
                  name="alert-circle"
                  size={15}
                  color={colors.danger}
                  style={{ marginTop: 1 }}
                />
                <Text style={[styles.errorBannerText, { color: colors.danger }]}>
                  {errorMsg}
                </Text>
              </View>
            ) : null}

            <View
              onLayout={(e) => {
                fieldYRef.current.employeeId = e.nativeEvent.layout.y;
              }}
            >
              <Input
                compact
                label="Employee ID"
                value={employeeId}
                onChangeText={(val) => {
                  setEmployeeId(val.toUpperCase());
                  if (errorMsg) setErrorMsg('');
                  if (fieldErrors.employeeId) setFieldErrors((p) => ({ ...p, employeeId: '' }));
                }}
                error={fieldErrors.employeeId || undefined}
                placeholder="e.g. EMP-101"
                autoCapitalize="characters"
                autoCorrect={false}
                autoComplete="username"
                textContentType="username"
                importantForAutofill="yes"
                leftIcon={<Feather name="user" size={14} color={colors.textMuted} />}
              />
            </View>

            <View
              onLayout={(e) => {
                fieldYRef.current.password = e.nativeEvent.layout.y;
              }}
            >
              <View style={styles.passwordLabelRow}>
                <Text style={[styles.passwordLabelText, { color: colors.textSecondary }]}>
                  Password
                </Text>
                <TouchableOpacity
                  onPress={() => router.push('/forgot-password')}
                  hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                >
                  <Text style={[styles.forgotLinkText, { color: colors.primaryBlue }]}>
                    Forgot Password?
                  </Text>
                </TouchableOpacity>
              </View>
              <Input
                compact
                value={password}
                onChangeText={(val) => {
                  setPassword(val);
                  if (errorMsg) setErrorMsg('');
                  if (fieldErrors.password) setFieldErrors((p) => ({ ...p, password: '' }));
                }}
                error={fieldErrors.password || undefined}
                onFocus={scrollToPassword}
                placeholder="Enter password"
                secureTextEntry={!showPassword}
                autoComplete="current-password"
                textContentType="password"
                importantForAutofill="yes"
                leftIcon={<Feather name="lock" size={14} color={colors.textMuted} />}
                rightIcon={
                  <TouchableOpacity
                    onPress={() => setShowPassword(!showPassword)}
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                  >
                    <Feather
                      name={showPassword ? 'eye-off' : 'eye'}
                      size={16}
                      color={colors.textSecondary}
                    />
                  </TouchableOpacity>
                }
                returnKeyType="done"
                onSubmitEditing={handleLogin}
              />
            </View>

            <Button
              title="Sign In"
              onPress={handleLogin}
              loading={loading}
              icon={<Feather name="log-in" size={15} color="#FFFFFF" />}
              style={styles.loginBtn}
            />

            {Boolean(token) && !sessionError && isBiometricSupported && biometricEnabled && (
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={handleBiometricLogin}
                style={[
                  styles.biometricBtn,
                  {
                    backgroundColor: colors.primaryBlueLight,
                    borderColor: colors.primaryBlueBorder,
                  },
                ]}
              >
                <Feather
                  name="shield"
                  size={15}
                  color={colors.primaryBlue}
                  style={{ marginRight: 8 }}
                />
                <Text style={[styles.biometricText, { color: colors.primaryBlue }]}>
                  Unlock with Fingerprint
                </Text>
              </TouchableOpacity>
            )}
          </View>

          <Text style={[styles.footerNote, { color: colors.textMuted }]}>
            Credentials managed by your Company HR / Admin
          </Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  flex: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 20,
    paddingVertical: 14,
  },
  brandHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
    paddingHorizontal: 4,
  },
  logoBox: {
    width: 52,
    height: 52,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
    padding: 4,
  },
  appName: {
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  appSubtitle: {
    fontSize: 12,
    fontWeight: '500',
    marginTop: 2,
  },
  formCard: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 18,
  },
  cardHeader: {
    paddingBottom: 12,
    marginBottom: 12,
    borderBottomWidth: 1,
  },
  formTitle: {
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  formSubtitle: {
    fontSize: 12,
    fontWeight: '500',
    marginTop: 2,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    borderWidth: 1,
    borderRadius: 10,
    padding: 10,
    marginBottom: 12,
    gap: 8,
  },
  errorBannerText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '500',
    lineHeight: 16,
  },
  companyCodeInput: {
    fontWeight: '700',
    letterSpacing: 1,
  },
  passwordLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 5,
  },
  passwordLabelText: {
    fontSize: 11,
    fontWeight: '600',
  },
  forgotLinkText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  loginBtn: {
    marginTop: 4,
  },
  biometricBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 10,
    marginTop: 10,
  },
  biometricText: {
    fontSize: 13,
    fontWeight: '600',
  },
  footerNote: {
    textAlign: 'center',
    fontSize: 11,
    marginTop: 14,
    fontWeight: '500',
  },
});
