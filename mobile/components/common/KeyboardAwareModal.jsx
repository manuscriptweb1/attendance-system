import React from 'react';
import {
  Modal,
  View,
  Text,
  KeyboardAvoidingView,
  ScrollView,
  Platform,
  StyleSheet,
  Pressable,
  TouchableOpacity,
  Keyboard,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../context/ThemeContext';

/**
 * KeyboardAwareModal — Reusable bottom-sheet or full-screen modal with a pinned top header
 * (stays fixed at top while only the inner body scrolls), optional pinned footer, and safe-area spacing.
 */
export default function KeyboardAwareModal({
  visible,
  onClose,
  title,
  subtitle,
  header,
  footer,
  fullScreen = false,
  children,
  maxHeight = '86%',
  scrollRef,
}) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const hasPinnedHeader = Boolean(header || title);

  return (
    <Modal
      visible={visible}
      animationType={fullScreen ? 'slide' : 'fade'}
      transparent={!fullScreen}
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View
        style={[
          styles.flex,
          {
            backgroundColor: fullScreen
              ? (colors.background || colors.card)
              : colors.overlay,
          },
        ]}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.flex}
          keyboardVerticalOffset={0}
        >
          <View
            style={[
              styles.overlay,
              fullScreen
                ? { backgroundColor: colors.background || colors.card, paddingTop: 0 }
                : {
                    backgroundColor: 'transparent',
                    paddingTop: Math.max(insets.top + 14, 34),
                  },
            ]}
          >
          {!fullScreen && <Pressable style={StyleSheet.absoluteFill} onPress={Keyboard.dismiss} />}
          <View
            style={[
              fullScreen ? styles.fullSheet : styles.sheet,
              {
                backgroundColor: colors.card,
                borderColor: colors.border,
              },
              !fullScreen && { maxHeight },
            ]}
          >
            {hasPinnedHeader && (
              <View
                style={[
                  styles.pinnedHeader,
                  {
                    backgroundColor: colors.card,
                    borderBottomColor: colors.borderSubtle,
                  },
                  fullScreen && { paddingTop: Math.max(insets.top + 12, 24) },
                ]}
              >
                {header ? (
                  header
                ) : (
                  <View style={styles.headerRow}>
                    <View style={{ flex: 1, paddingRight: fullScreen ? 10 : 0 }}>
                      <Text style={[styles.pinnedTitle, { color: colors.textPrimary }]}>
                        {title}
                      </Text>
                      {!!subtitle && (
                        <Text style={[styles.pinnedSub, { color: colors.textSecondary }]}>
                          {subtitle}
                        </Text>
                      )}
                    </View>
                    {fullScreen && typeof onClose === 'function' && (
                      <TouchableOpacity
                        onPress={onClose}
                        hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                        style={[
                          styles.closeIconBtn,
                          { backgroundColor: colors.cardElevated, borderColor: colors.border },
                        ]}
                      >
                        <Feather name="x" size={18} color={colors.textPrimary} />
                      </TouchableOpacity>
                    )}
                  </View>
                )}
              </View>
            )}

            <ScrollView
              ref={scrollRef}
              style={fullScreen ? styles.flex : styles.scrollView}
              nestedScrollEnabled
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={true}
              bounces={false}
              automaticallyAdjustKeyboardInsets={true}
              contentContainerStyle={[
                styles.scrollBody,
                hasPinnedHeader && { paddingTop: 14 },
                {
                  paddingBottom: footer
                    ? 18
                    : Math.max(insets.bottom + 20, 28),
                },
              ]}
            >
              {children}
            </ScrollView>

            {footer ? (
              <View
                style={[
                  styles.pinnedFooter,
                  {
                    backgroundColor: colors.card,
                    borderTopColor: colors.borderSubtle,
                    paddingBottom: Math.max(insets.bottom + 12, 16),
                  },
                ]}
              >
                {footer}
              </View>
            ) : null}
          </View>
        </View>
      </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheet: {
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderTopWidth: 1,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    width: '100%',
    flexShrink: 1,
    overflow: 'hidden',
  },
  fullSheet: {
    flex: 1,
    width: '100%',
    height: '100%',
  },
  scrollView: {
    flexShrink: 1,
  },
  pinnedHeader: {
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 14,
    borderBottomWidth: 1,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
  },
  closeIconBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pinnedTitle: {
    fontSize: 17,
    fontWeight: '700',
  },
  pinnedSub: {
    fontSize: 12,
    marginTop: 2,
  },
  scrollBody: {
    paddingHorizontal: 20,
    paddingTop: 20,
  },
  pinnedFooter: {
    paddingHorizontal: 20,
    paddingTop: 12,
    borderTopWidth: 1,
  },
});
