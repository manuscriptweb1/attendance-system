import React, { useState, useEffect } from 'react';
import { Image, View } from 'react-native';
import { SvgUri } from 'react-native-svg';
import { useTheme } from '../../context/ThemeContext';

/**
 * AppLogo — Always displays the Founder Panel Platform Logo (matching Web Admin Sidebar),
 * supporting raster URLs, SVG URLs via SvgUri, and bundled brand-logo.png fallback.
 */
export default function AppLogo({ size = 36, style }) {
  const { brandLogoUrl } = useTheme();
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [brandLogoUrl]);

  const isSvg = typeof brandLogoUrl === 'string' && brandLogoUrl.toLowerCase().includes('.svg');

  if (brandLogoUrl && !imgError) {
    if (isSvg) {
      return (
        <View style={[{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }, style]}>
          <SvgUri
            uri={brandLogoUrl}
            width={size}
            height={size}
            onError={() => setImgError(true)}
          />
        </View>
      );
    }

    return (
      <Image
        source={{ uri: brandLogoUrl }}
        style={[{ width: size, height: size }, style]}
        resizeMode="contain"
        onError={() => setImgError(true)}
      />
    );
  }

  return (
    <Image
      source={require('../../assets/brand-logo.png')}
      style={[{ width: size, height: size }, style]}
      resizeMode="contain"
    />
  );
}
