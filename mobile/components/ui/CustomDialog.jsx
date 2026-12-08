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
 * Reusable CustomDialog — Unified Option A enterprise mobile dialog matching Web:
 * - 3px semantic top accent + crisp 1px border
 * - Left 36x36 soft-tinted icon badge + title + aligned message/callout column
 * - Dark slate primary OK CTA (reserving rose for destructive confirm actions)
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
  const { colors, isDark } = useTheme();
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

  const neutralBtnBg = isDark ? '#F8FAFC' : '#0F172A';
  const neutralBtnText = isDark ? '#0F172A' : '#FFFFFF';

  const typeConfig = {
    success: {
      icon: 'check-circle',
      topAccent: colors.success,
      iconColor: colors.success,
      iconBg: colors.successBg,
      iconBorder: colors.successBorder,
      calloutBg: null,
      calloutBorder: null,
      calloutText: colors.textSecondary,
      btnColor: neutralBtnBg,
      btnTextColor: neutralBtnText,
    },
    error: {
      icon: 'alert-circle',
      topAccent: colors.danger,
      iconColor: colors.danger,
      iconBg: colors.dangerBg,
      iconBorder: colors.dangerBorder,
      calloutBg: colors.dangerBg,
      calloutBorder: colors.dangerBorder,
      calloutText: colors.danger,
      btnColor: neutralBtnBg,
      btnTextColor: neutralBtnText,
    },
    danger: {
      icon: 'alert-triangle',
      topAccent: colors.danger,
      iconColor: colors.danger,
      iconBg: colors.dangerBg,
      iconBorder: colors.dangerBorder,
      calloutBg: colors.dangerBg,
      calloutBorder: colors.dangerBorder,
      calloutText: colors.danger,
      btnColor: colors.danger,
      btnTextColor: '#FFFFFF',
    },
    warning: {
      icon: 'alert-triangle',
      topAccent: colors.warning,
      iconColor: colors.warning,
      iconBg: colors.warningBg,
      iconBorder: colors.warningBorder,
      calloutBg: colors.warningBg,
      calloutBorder: colors.warningBorder,
      calloutText: colors.warning,
      btnColor: secondaryText ? colors.warning : neutralBtnBg,
      btnTextColor: secondaryText ? '#FFFFFF' : neutralBtnText,
    },
    confirm: {
      icon: 'help-circle',
      topAccent: colors.primaryBlue,
      iconColor: colors.primaryBlue,
      iconBg: colors.primaryBlueLight,
      iconBorder: colors.primaryBlueBorder,
      calloutBg: null,
      calloutBorder: null,
      calloutText: colors.textSecondary,
      btnColor: colors.primary,
      btnTextColor: '#FFFFFF',
    },
    info: {
      icon: 'info',
      topAccent: colors.primaryBlue,
      iconColor: colors.primaryBlue,
      iconBg: colors.primaryBlueLight,
      iconBorder: colors.primaryBlueBorder,
      calloutBg: null,
      calloutBorder: null,
      calloutText: colors.textSecondary,
      btnColor: neutralBtnBg,
      btnTextColor: neutralBtnText,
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
              {/* 3px Semantic Top Accent */}
              <View style={[styles.topAccent, { backgroundColor: cfg.topAccent }]} />

              <View style={styles.cardBody}>
                {/* Left Icon Badge + Aligned Title & Message Column */}
                <View style={styles.headerRow}>
                  <View
                    style={[
                      styles.iconBadge,
                      { backgroundColor: cfg.iconBg, borderColor: cfg.iconBorder },
                    ]}
                  >
                    <Feather name={cfg.icon} size={18} color={cfg.iconColor} />
                  </View>

                  <View style={styles.contentCol}>
                    <Text style={[styles.title, { color: colors.textPrimary }]}>
                      {title}
                    </Text>

                    {!!message && (
                      cfg.calloutBg ? (
                        <View
                          style={[
                            styles.calloutBox,
                            {
                              backgroundColor: cfg.calloutBg,
                              borderColor: cfg.calloutBorder,
                            },
                          ]}
                        >
                          <Text style={[styles.calloutText, { color: cfg.calloutText }]}>
                            {message}
                          </Text>
                        </View>
                      ) : (
                        <Text style={[styles.message, { color: colors.textSecondary }]}>
                          {message}
                        </Text>
                      )
                    )}
                  </View>
                </View>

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
                    <Text style={[styles.primaryBtnText, { color: cfg.btnTextColor }]}>
                      {primaryText}
                    </Text>
                  </TouchableOpacity>
                </View>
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
    paddingHorizontal: 20,
  },
  dialogCard: {
    width: '100%',
    maxWidth: 360,
    borderRadius: 18,
    borderWidth: 1,
    overflow: 'hidden',
    elevation: 0,
    shadowOpacity: 0,
    shadowRadius: 0,
  },
  topAccent: {
    height: 3,
    width: '100%',
  },
  cardBody: {
    padding: 20,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  iconBadge: {
    width: 36,
    height: 36,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  contentCol: {
    flex: 1,
  },
  title: {
    fontSize: 15.5,
    fontWeight: '700',
    textAlign: 'left',
    letterSpacing: -0.2,
    lineHeight: 21,
  },
  message: {
    marginTop: 6,
    fontSize: 13.5,
    lineHeight: 19.5,
    textAlign: 'left',
  },
  calloutBox: {
    marginTop: 8,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  calloutText: {
    fontSize: 13,
    lineHeight: 19,
    fontWeight: '500',
    textAlign: 'left',
  },
  actionsRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 18,
  },
  actionsRowSplit: {
    gap: 10,
  },
  actionBtn: {
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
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
    fontSize: 14,
    fontWeight: '600',
  },
});
