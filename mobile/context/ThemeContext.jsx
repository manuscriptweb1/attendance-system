import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { useColorScheme } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LightColors, DarkColors } from '../constants/colors';
import { getSystemPortalConfig } from '../services/api';
import { resolveStorageUrl } from '../utils/storageUrl';

const THEME_STORAGE_KEY = 'mtm_app_theme_preference';
const BRAND_NAME_KEY = 'mtm_platform_brand_name';
const BRAND_LOGO_KEY = 'mtm_platform_brand_logo';

const ThemeContext = createContext(null);

export const ThemeProvider = ({ children }) => {
  const systemScheme = useColorScheme();
  // Default theme is 'light' as requested
  const [themeMode, setThemeModeState] = useState('light'); // 'light' | 'dark' | 'system'
  const [brandName, setBrandName] = useState('MTM Attendance');
  const [brandLogoUrl, setBrandLogoUrl] = useState(null);
  const [themeLoaded, setThemeLoaded] = useState(false);

  const loadThemeAndBrand = useCallback(async () => {
    try {
      const [savedTheme, savedName, savedLogo] = await Promise.all([
        AsyncStorage.getItem(THEME_STORAGE_KEY).catch(() => null),
        AsyncStorage.getItem(BRAND_NAME_KEY).catch(() => null),
        AsyncStorage.getItem(BRAND_LOGO_KEY).catch(() => null),
      ]);

      if (savedTheme === 'light' || savedTheme === 'dark' || savedTheme === 'system') {
        setThemeModeState(savedTheme);
      }
      if (savedName) setBrandName(savedName);
      if (savedLogo) setBrandLogoUrl(savedLogo);
    } catch (e) {
      // ignore storage errors
    } finally {
      setThemeLoaded(true);
    }

    // Fetch latest Founder Panel platform brand in background
    try {
      const res = await getSystemPortalConfig();
      if (res.data?.success) {
        if (res.data.platformName) {
          setBrandName(res.data.platformName);
          AsyncStorage.setItem(BRAND_NAME_KEY, res.data.platformName).catch(() => {});
        }
        if (res.data.platformLogo) {
          const resolved = resolveStorageUrl(res.data.platformLogo);
          setBrandLogoUrl(resolved);
          if (resolved) {
            AsyncStorage.setItem(BRAND_LOGO_KEY, resolved).catch(() => {});
          } else {
            AsyncStorage.removeItem(BRAND_LOGO_KEY).catch(() => {});
          }
        }
      }
    } catch (err) {
      // Use cached / bundled fallback silently
    }
  }, []);

  useEffect(() => {
    loadThemeAndBrand();
  }, [loadThemeAndBrand]);

  const setThemeMode = async (mode) => {
    const validMode = ['light', 'dark', 'system'].includes(mode) ? mode : 'light';
    setThemeModeState(validMode);
    try {
      await AsyncStorage.setItem(THEME_STORAGE_KEY, validMode);
    } catch (e) {
      // ignore
    }
  };

  const isDark =
    themeMode === 'dark' || (themeMode === 'system' && systemScheme === 'dark');

  const colors = isDark ? DarkColors : LightColors;

  return (
    <ThemeContext.Provider
      value={{
        themeMode,
        setThemeMode,
        isDark,
        colors,
        themeLoaded,
        brandName,
        brandLogoUrl,
        refreshBrand: loadThemeAndBrand,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
};

export const useTheme = () => {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    return {
      themeMode: 'light',
      setThemeMode: () => {},
      isDark: false,
      colors: LightColors,
      themeLoaded: true,
      brandName: 'MTM Attendance',
      brandLogoUrl: null,
      refreshBrand: () => {},
    };
  }
  return ctx;
};

export default ThemeContext;
