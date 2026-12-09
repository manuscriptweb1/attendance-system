import React, { useEffect, useRef } from 'react';
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  TouchableWithoutFeedback,
  Animated,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useTheme } from '../../context/ThemeContext';

/**
 * Reusable CustomDialog — Clean flat 2D mobile dialog matching our app's Card & Surface tokens
 * (zero heavy elevation/shine glow, crisp 1px border, centered mobile icon & pill actions).
 */
export default function CustomDialog({
  visible,
  onClose,
  type = 'info',
  title = 'Notice',
  message = '',
  primaryText = 'OK',
  onPrimary,
  secondaryText,
  onSecondary,
  dismissible = true,
}) {
  const { colors } = useTheme();
  const scaleAnim = useRef(new Animated.Value(0.96)).current;
  const opacityAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (visible) {
      scaleAnim.setValue(0.96);
      opacityAnim.setValue(0);
      Animated.parallel([
        Animated.timing(scaleAnim, {
          toValue: 1,
          duration: 150,
          useNativeDriver: true,
        }),
        Animated.timing(opacityAnim, {
          toValue: 1,
          duration: 150,
          useNativeDriver: true,
        }),
      ]).start();
    }
  }, [visible, scaleAnim, opacityAnim]);

  if (!visible) return null;

  const typeConfig = {
    success: {
      icon: 'check-circle',
      iconColor: colors.success,
      iconBg: colors.cardElevated,
      iconBorder: colors.border,
      btnColor: colors.primary,
    },
    error: {
      icon: 'alert-circle',
      iconColor: colors.danger,
      iconBg: colors.cardElevated,
      iconBorder: colors.border,
      btnColor: colors.danger,
    },
    danger: {
      icon: 'alert-triangle',
      iconColor: colors.danger,
      iconBg: colors.cardElevated,
      iconBorder: colors.border,
      btnColor: colors.danger,
    },
    warning: {
      icon: 'alert-triangle',
      iconColor: colors.warning,
      iconBg: colors.cardElevated,
      iconBorder: colors.border,
      btnColor: colors.primary,
    },
    confirm: {
      icon: 'help-circle',
      iconColor: colors.primaryBlue,
      iconBg: colors.cardElevated,
      iconBorder: colors.border,
      btnColor: colors.primary,
    },
    info: {
      icon: 'bell',
      iconColor: colors.textPrimary,
      iconBg: colors.cardElevated,
      iconBorder: colors.border,
      btnColor: colors.primary,
    },
  };

  const cfg = typeConfig[type] || typeConfig.info;

  const handlePrimary = () => {
    if (onPrimary) onPrimary();
    else if (onClose) onClose();
  };

  const handleSecondary = () => {
    if (onSecondary) onSecondary();
    else if (onClose) onClose();
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={dismissible ? onClose : undefined}
    >
      <TouchableWithoutFeedback onPress={dismissible ? onClose : undefined}>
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
              {/* Centered Flat Icon Badge */}
              <View
                style={[
                  styles.iconCircle,
                  { backgroundColor: cfg.iconBg, borderColor: cfg.iconBorder },
                ]}
              >
                <Feather name={cfg.icon} size={22} color={cfg.iconColor} />
              </View>

              {/* Title & Message */}
              <Text style={[styles.title, { color: colors.textPrimary }]}>
                {title}
              </Text>

              {!!message && (
                <Text style={[styles.message, { color: colors.textSecondary }]}>
                  {message}
                </Text>
              )}

              {/* Action Buttons */}
              <View style={[styles.actionsRow, secondaryText && styles.actionsRowSplit]}>
                {secondaryText ? (
                  <TouchableOpacity
                    activeOpacity={0.78}
                    onPress={handleSecondary}
                    style={[
                      styles.actionBtn,
                      styles.secondaryBtn,
                      {
                        backgroundColor: colors.cardElevated,
                        borderColor: colors.border,
                      },
                    ]}
                  >
                    <Text style={[styles.secondaryBtnText, { color: colors.textPrimary }]}>
                      {secondaryText}
                    </Text>
                  </TouchableOpacity>
                ) : null}

                <TouchableOpacity
                  activeOpacity={0.82}
                  onPress={handlePrimary}
                  style={[
                    styles.actionBtn,
                    styles.primaryBtn,
                    { backgroundColor: cfg.btnColor },
                    !secondaryText && styles.fullWidthBtn,
                  ]}
                >
                  <Text style={styles.primaryBtnText}>{primaryText}</Text>
                </TouchableOpacity>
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
    paddingHorizontal: 26,
  },
  dialogCard: {
    width: '100%',
    maxWidth: 340,
    borderRadius: 14,
    borderWidth: 1,
    paddingTop: 22,
    paddingBottom: 18,
    paddingHorizontal: 20,
    alignItems: 'center',
    elevation: 0,
    shadowOpacity: 0,
    shadowRadius: 0,
  },
  iconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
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
    marginBottom: 20,
  },
  actionsRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
  },
  actionsRowSplit: {
    gap: 10,
  },
  actionBtn: {
    height: 42,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  secondaryBtn: {
    flex: 1,
    borderWidth: 1,
  },
  primaryBtn: {
    flex: 1,
  },
  fullWidthBtn: {
    width: '100%',
  },
  secondaryBtnText: {
    fontSize: 14,
    fontWeight: '600',
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
  },
});
