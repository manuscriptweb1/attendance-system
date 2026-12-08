import React, { useEffect, useRef } from 'react';
import {
  Animated,
  BackHandler,
  Modal,
  StyleSheet,
  Text,
  TouchableWithoutFeedback,
  View,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useTheme } from '../../context/ThemeContext';
import { useNetwork } from '../../context/NetworkContext';
import Button from '../ui/Button';

/**
 * Blocking custom pop-up dialog rendered centered over a dimmed backdrop across
 * the entire mobile app whenever internet connectivity drops, and auto-closing
 * as soon as connectivity returns.
 */
export default function OfflineScreen() {
  const { colors } = useTheme();
  const { isOffline, isChecking, offlineError, retryAttemptedOffline, checkConnectivity } = useNetwork();
  const scaleAnim = useRef(new Animated.Value(0.95)).current;
  const opacityAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (isOffline) {
      scaleAnim.setValue(0.95);
      opacityAnim.setValue(0);
      Animated.parallel([
        Animated.timing(scaleAnim, {
          toValue: 1,
          duration: 160,
          useNativeDriver: true,
        }),
        Animated.timing(opacityAnim, {
          toValue: 1,
          duration: 160,
          useNativeDriver: true,
        }),
      ]).start();
    }
  }, [isOffline, scaleAnim, opacityAnim]);

  // Prevent Android hardware back button from dismissing the blocking dialog while offline
  useEffect(() => {
    if (!isOffline) return undefined;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => true);
    return () => sub.remove();
  }, [isOffline]);

  if (!isOffline) return null;

  const handleRetry = () => {
    checkConnectivity({ fromUserRetry: true });
  };

  return (
    <Modal
      visible={isOffline}
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={() => {}}
    >
      <TouchableWithoutFeedback onPress={() => {}}>
        <View style={[styles.overlay, { backgroundColor: colors.overlay }]}>
          <TouchableWithoutFeedback onPress={() => {}}>
            <Animated.View
              style={[
                styles.dialogCard,
                {
                  backgroundColor: colors.card,
                  borderColor: colors.border,
                  opacity: opacityAnim,
                  transform: [{ scale: scaleAnim }],
                },
              ]}
            >
              <View
                style={[
                  styles.iconCircle,
                  {
                    backgroundColor: colors.dangerBg,
                    borderColor: colors.dangerBorder,
                  },
                ]}
              >
                <Feather name="wifi-off" size={22} color={colors.danger} />
              </View>

              <Text style={[styles.title, { color: colors.textPrimary }]}>
                No Internet Connection
              </Text>

              <Text style={[styles.message, { color: colors.textSecondary }]}>
                {offlineError || 'No internet connection. Please check your Wi-Fi or mobile data and try again.'}
              </Text>

              {retryAttemptedOffline && !isChecking && (
                <View
                  style={[
                    styles.errorBanner,
                    { backgroundColor: colors.dangerBg, borderColor: colors.dangerBorder },
                  ]}
                >
                  <Feather name="alert-circle" size={14} color={colors.danger} style={{ marginRight: 6 }} />
                  <Text style={[styles.errorBannerText, { color: colors.danger }]}>
                    Still offline. Turn on Wi-Fi or mobile data.
                  </Text>
                </View>
              )}

              <View style={styles.actionsWrap}>
                <Button
                  title="Try Again"
                  loadingText="Checking Connection..."
                  loading={isChecking}
                  onPress={handleRetry}
                  icon={<Feather name="refresh-cw" size={15} color="#FFFFFF" />}
                  style={{ width: '100%' }}
                />
              </View>
            </Animated.View>
          </TouchableWithoutFeedback>
        </View>
      </TouchableWithoutFeedback>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  dialogCard: {
    width: '100%',
    maxWidth: 340,
    borderRadius: 16,
    borderWidth: 1,
    paddingTop: 24,
    paddingBottom: 20,
    paddingHorizontal: 20,
    alignItems: 'center',
    elevation: 0,
    shadowOpacity: 0,
    shadowRadius: 0,
  },
  iconCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  title: {
    fontSize: 17,
    fontWeight: '700',
    textAlign: 'center',
    letterSpacing: -0.2,
    marginBottom: 6,
  },
  message: {
    fontSize: 13.5,
    lineHeight: 20,
    textAlign: 'center',
    marginBottom: 18,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginBottom: 14,
    width: '100%',
  },
  errorBannerText: {
    fontSize: 12,
    fontWeight: '600',
    flexShrink: 1,
  },
  actionsWrap: {
    width: '100%',
  },
});
