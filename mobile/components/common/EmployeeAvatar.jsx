import React, { useState } from 'react';
import { View, Text, Image, StyleSheet } from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import { resolveStorageUrl } from '../../utils/storageUrl';

/**
 * EmployeeAvatar — Renders employee photo if available, falling back to employee name character initial.
 */
export default function EmployeeAvatar({ user, size = 34, style }) {
  const { colors } = useTheme();
  const [imgErr, setImgErr] = useState(false);

  const rawPhoto = user?.profile_photo_url || user?.photo_url || user?.profile_photo || null;
  const photoUrl = rawPhoto ? resolveStorageUrl(rawPhoto) : null;
  const name = user?.name || 'Employee';
  const initial = String(name).trim().charAt(0).toUpperCase() || 'E';

  if (photoUrl && !imgErr) {
    return (
      <Image
        source={{ uri: photoUrl }}
        style={[
          styles.avatarImg,
          {
            width: size,
            height: size,
            borderRadius: size / 2,
            borderColor: colors.border,
          },
          style,
        ]}
        onError={() => setImgErr(true)}
      />
    );
  }

  return (
    <View
      style={[
        styles.fallbackCircle,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: colors.primary,
        },
        style,
      ]}
    >
      <Text style={[styles.initialText, { fontSize: Math.round(size * 0.42) }]}>{initial}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  avatarImg: {
    borderWidth: 1,
  },
  fallbackCircle: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  initialText: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
});
