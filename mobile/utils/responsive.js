import { useMemo } from 'react';
import { useWindowDimensions } from 'react-native';

const BASE_WIDTH = 390;

/**
 * Responsive display helper for small phones (<360dp), standard/large phones (360-599dp),
 * tablets & foldables (>=600dp), and compact vertical displays (<680dp height).
 */
export function useResponsive() {
  const { width, height, fontScale: systemFontScale } = useWindowDimensions();

  return useMemo(() => {
    const safeWidth = Math.max(width || BASE_WIDTH, 1);
    const safeHeight = Math.max(height || 760, 1);

    const isSmallPhone = safeWidth < 360;
    const isLargePhone = safeWidth >= 412 && safeWidth < 600;
    const isTablet = safeWidth >= 600;
    const isShortScreen = safeHeight < 680;
    const isLandscape = safeWidth > safeHeight;

    const widthRatio = safeWidth / BASE_WIDTH;
    const scaleFactor = Math.min(Math.max(widthRatio, 0.86), 1.24);
    const fontFactor = Math.min(Math.max(widthRatio, 0.9), 1.12);

    const s = (size) => Math.round(size * scaleFactor);
    const fs = (size) => Math.round(size * fontFactor * 10) / 10;

    const horizontalPadding = isTablet ? 24 : isSmallPhone ? 10 : 14;
    const maxContentWidth = isTablet ? 640 : undefined;
    const maxAuthWidth = isTablet ? 460 : undefined;

    return {
      width: safeWidth,
      height: safeHeight,
      systemFontScale: systemFontScale || 1,
      isSmallPhone,
      isLargePhone,
      isTablet,
      isShortScreen,
      isLandscape,
      scaleFactor,
      fontFactor,
      s,
      fs,
      horizontalPadding,
      maxContentWidth,
      maxAuthWidth,
      containerStyle: isTablet
        ? { width: '100%', maxWidth: 640, alignSelf: 'center' }
        : { width: '100%' },
      authContainerStyle: isTablet
        ? { width: '100%', maxWidth: 460, alignSelf: 'center' }
        : { width: '100%' },
    };
  }, [width, height, systemFontScale]);
}

export default useResponsive;
