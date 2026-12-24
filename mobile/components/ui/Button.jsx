import React from 'react';
import { TouchableOpacity, Text, ActivityIndicator, StyleSheet } from 'react-native';
import { useTheme } from '../../context/ThemeContext';

const inferLoadingText = (title = '') => {
  const clean = String(title || '').trim();
  const lower = clean.toLowerCase();
  if (!clean) return 'Submitting...';
  if (lower.includes('sign in')) return 'Signing In...';
  if (lower.includes('check out')) return 'Checking Out...';
  if (lower.includes('check in') || lower.includes('mark attendance')) return 'Checking In...';
  if (lower.includes('send otp')) return 'Sending OTP...';
  if (lower.includes('verify otp')) return 'Verifying OTP...';
  if (lower.includes('verify') || lower.includes('continue')) return 'Verifying...';
  if (lower.includes('reset password')) return 'Resetting Password...';
  if (lower.includes('update password')) return 'Updating Password...';
  if (lower.includes('download')) return 'Downloading...';
  if (lower.includes('save')) return 'Saving...';
  return 'Submitting...';
};

export const Button = ({
  title,
  onPress,
  variant = 'primary', // 'primary' | 'outline' | 'danger' | 'ghost'
  size = 'md',        // 'sm' | 'md' | 'lg'
  loading = false,
  loadingText,
  disabled = false,
  icon,
  style,
  textStyle,
}) => {
  const { colors } = useTheme();
  const isOutline = variant === 'outline';
  const isDanger = variant === 'danger';
  const isGhost = variant === 'ghost';

  const getBackgroundColor = () => {
    if (disabled) return colors.border;
    if (isOutline || isGhost) return 'transparent';
    if (isDanger) return colors.danger;
    return colors.primary; // Admin blue #2563EB
  };

  const getBorderColor = () => {
    if (isOutline) return colors.borderDark;
    if (isDanger && !isOutline) return colors.danger;
    return 'transparent';
  };

  const getTextColor = () => {
    if (disabled) return colors.textMuted;
    if (isOutline) return colors.textPrimary;
    if (isGhost) return colors.primaryBlue;
    return '#FFFFFF';
  };

  return (
    <TouchableOpacity
      activeOpacity={0.75}
      onPress={onPress}
      disabled={disabled || loading}
      style={[
        styles.base,
        styles[size],
        {
          backgroundColor: getBackgroundColor(),
          borderColor: getBorderColor(),
          borderWidth: isOutline ? 1 : 0,
        },
        style,
      ]}
    >
      {loading ? (
        <>
          <ActivityIndicator color={getTextColor()} size="small" />
          <Text
            style={[
              styles.text,
              styles[`text_${size}`],
              { color: getTextColor(), marginLeft: 8 },
              textStyle,
            ]}
            numberOfLines={1}
          >
            {loadingText || inferLoadingText(title)}
          </Text>
        </>
      ) : (
        <>
          {icon ? icon : null}
          <Text
            style={[
              styles.text,
              styles[`text_${size}`],
              { color: getTextColor(), marginLeft: icon ? 8 : 0 },
              textStyle,
            ]}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.86}
          >
            {title}
          </Text>
        </>
      )}
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  base: {
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
  },
  sm: {
    paddingVertical: 11,
    paddingHorizontal: 14,
  },
  md: {
    paddingVertical: 12,
    paddingHorizontal: 16,
  },
  lg: {
    paddingVertical: 14,
    paddingHorizontal: 20,
  },
  text: {
    fontWeight: '600',
  },
  text_sm: {
    fontSize: 14,
  },
  text_md: {
    fontSize: 15,
  },
  text_lg: {
    fontSize: 15,
  },
});

export default Button;
