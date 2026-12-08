import React, { useEffect } from 'react';
import {
  BackHandler,
  Linking,
  Modal,
  Platform,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useTheme } from '../../context/ThemeContext';
import Button from '../ui/Button';

/**
 * Full-screen security gate rendered whenever Android Developer Options or
 * USB Debugging (ADB) is enabled on a built APK.
 */
export default function DeveloperOptionsScreen({
  visible = false,
  developerOptionsEnabled = false,
  usbDebuggingEnabled = false,
  checking = false,
  onRecheck,
}) {
  const { colors } = useTheme();

  useEffect(() => {
    if (!visible) return undefined;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => true);
    return () => sub.remove();
  }, [visible]);

  if (!visible) return null;

  const detectedLabel =
    developerOptionsEnabled && usbDebuggingEnabled
      ? 'Developer Options and USB Debugging are currently enabled on this device.'
      : usbDebuggingEnabled
      ? 'USB Debugging (ADB) is currently enabled on this device.'
      : 'Developer Options is currently enabled on this device.';

  const openDeviceSettings = async () => {
    if (Platform.OS === 'android') {
      try {
        await Linking.sendIntent('android.settings.APPLICATION_DEVELOPMENT_SETTINGS');
        return;
      } catch {
        // Fallback to general settings
      }
    }
    Linking.openSettings().catch(() => {});
  };

  return (
    <Modal
      visible={visible}
      transparent={false}
      animationType="none"
      statusBarTranslucent
      onRequestClose={() => {}}
    >
      <View style={[styles.container, { backgroundColor: colors.background }]}>
        <View
          style={[
            styles.card,
            {
              backgroundColor: colors.card,
              borderColor: colors.border,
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
            <Feather name="shield-off" size={28} color={colors.danger} />
          </View>

          <Text style={[styles.title, { color: colors.textPrimary }]}>
            Developer Options Detected
          </Text>

          <Text style={[styles.message, { color: colors.textSecondary }]}>
            {detectedLabel}
            {'\n\n'}
            For workplace security and attendance integrity, this application cannot be opened while Developer Options or USB Debugging is turned on.
          </Text>

          <View
            style={[
              styles.stepsBox,
              { backgroundColor: colors.cardElevated, borderColor: colors.borderSubtle },
            ]}
          >
            <Text style={[styles.stepsTitle, { color: colors.textPrimary }]}>
              How to fix:
            </Text>
            <Text style={[styles.stepsBody, { color: colors.textSecondary }]}>
              1. Tap &ldquo;Open Settings&rdquo; below.{'\n'}
              2. Turn OFF Developer Options (and USB Debugging).{'\n'}
              3. Return to this app and tap &ldquo;Re-check&rdquo;.
            </Text>
          </View>

          <View style={styles.actionsWrap}>
            <Button
              title="Open Settings"
              onPress={openDeviceSettings}
              icon={<Feather name="settings" size={15} color="#FFFFFF" />}
              style={{ width: '100%' }}
            />
            <Button
              title="Re-check Device Security"
              loadingText="Checking..."
              loading={checking}
              variant="secondary"
              onPress={onRecheck}
              icon={<Feather name="refresh-cw" size={15} color={colors.primaryBlue} />}
              style={{ width: '100%', marginTop: 10 }}
            />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 22,
  },
  card: {
    width: '100%',
    maxWidth: 400,
    borderRadius: 20,
    borderWidth: 1,
    paddingHorizontal: 22,
    paddingVertical: 26,
    alignItems: 'center',
  },
  iconCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  title: {
    fontSize: 19,
    fontWeight: '700',
    textAlign: 'center',
    marginBottom: 10,
  },
  message: {
    fontSize: 13.5,
    lineHeight: 20,
    textAlign: 'center',
    marginBottom: 16,
  },
  stepsBox: {
    width: '100%',
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    marginBottom: 18,
  },
  stepsTitle: {
    fontSize: 12.5,
    fontWeight: '700',
    marginBottom: 4,
  },
  stepsBody: {
    fontSize: 12.5,
    lineHeight: 19,
  },
  actionsWrap: {
    width: '100%',
  },
});
