import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Animated,
  PanResponder,
  Image,
  ActivityIndicator,
  RefreshControl,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { useRouter, useFocusEffect, useLocalSearchParams } from 'expo-router';
import Svg, { Path, Rect } from 'react-native-svg';
import * as ScreenCapture from 'expo-screen-capture';
import { useTheme } from '../context/ThemeContext';
import useResponsive from '../utils/responsive';
import { getMyIdCard } from '../services/api';
import { resolveStorageUrl } from '../utils/storageUrl';
import { formatDate } from '../utils/dateUtils';
import Card from '../components/ui/Card';

const BRAND_LOGO_FALLBACK = require('../assets/brand-logo.png');

/**
 * Computes balanced font size dynamically so long company names, addresses, or employee titles
 * fit within the portrait ID card without mid-word breaks or awkward overflow.
 */
function getFittedFontSize(text, { maxPx = 15, minPx = 8, charsPerLine = 22, maxLines = 2 } = {}) {
  const s = String(text || '').trim();
  if (!s) return maxPx;
  const words = s.split(/\s+/);
  const longestWord = Math.max(...words.map((w) => w.length), 1);
  let size = maxPx;
  while (size > minPx) {
    const scale = size / maxPx;
    const effectiveCharsPerLine = Math.floor(charsPerLine / scale);
    const neededLines = Math.ceil(s.length / Math.max(effectiveCharsPerLine, 1));
    if (neededLines <= maxLines && longestWord <= effectiveCharsPerLine) {
      break;
    }
    size -= 0.5;
  }
  return size;
}

/**
 * Renders the Attendance QR matrix using a single unified SVG Path inside a white quiet zone
 * for crisp camera scanning.
 */
function MatrixQrSvg({ qrModules, size = 148 }) {
  const pathData = useMemo(() => {
    if (!qrModules || !Array.isArray(qrModules.rows) || !qrModules.size) return '';
    const segments = [];
    for (let r = 0; r < qrModules.size; r += 1) {
      const row = qrModules.rows[r] || '';
      for (let c = 0; c < qrModules.size; c += 1) {
        if (row.charCodeAt(c) === 49) {
          segments.push(`M${c} ${r}h1v1h-1z`);
        }
      }
    }
    return segments.join('');
  }, [qrModules]);

  if (!qrModules || !qrModules.size || !pathData) {
    return null;
  }

  const quiet = 2;
  const vb = `${-quiet} ${-quiet} ${qrModules.size + quiet * 2} ${qrModules.size + quiet * 2}`;

  return (
    <Svg width={size} height={size} viewBox={vb}>
      <Rect
        x={-quiet}
        y={-quiet}
        width={qrModules.size + quiet * 2}
        height={qrModules.size + quiet * 2}
        fill="#FFFFFF"
      />
      <Path d={pathData} fill="#0F172A" />
    </Svg>
  );
}

export default function EmployeeIdCardScreen() {
  const { colors, isDark } = useTheme();
  const router = useRouter();
  const { side } = useLocalSearchParams();
  const startOnFront = side === 'front';
  const { width: windowWidth, isSmallPhone, isTablet, horizontalPadding, containerStyle } = useResponsive();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [idCard, setIdCard] = useState(null);
  const [isFlipped, setIsFlipped] = useState(!startOnFront);
  const [photoError, setPhotoError] = useState(false);
  const [logoError, setLogoError] = useState(false);

  // flipProgress runs over [-1, 2] (half-turn units: 1 unit = 180deg) and normalizes cleanly to 0 (Front) or 1 (Back)
  const flipProgress = useRef(new Animated.Value(startOnFront ? 0 : 1)).current;
  const sideRef = useRef(startOnFront ? 0 : 1); // 0 = Front, 1 = Back
  const isAnimatingRef = useRef(false);

  useEffect(() => {
    const targetSide = startOnFront ? 0 : 1;
    sideRef.current = targetSide;
    flipProgress.setValue(targetSide);
    setIsFlipped(targetSide === 1);
  }, [startOnFront, flipProgress]);

  // Portrait CR80 dimensions (tight vertical balance, minimal empty space across phones & tablets)
  const cardWidth = Math.min(Math.max(windowWidth - (isSmallPhone ? 36 : 56), 248), isTablet ? 340 : 304);
  const cardHeight = Math.round(cardWidth * 1.48);
  const cardWidthRef = useRef(cardWidth);
  cardWidthRef.current = cardWidth;

  // Silently enforce native screenshot / screen-recording prevention while on ID card screen
  useFocusEffect(
    useCallback(() => {
      if (typeof ScreenCapture.preventScreenCaptureAsync === 'function') {
        ScreenCapture.preventScreenCaptureAsync('employee-id-card').catch(() => {});
      }
      return () => {
        if (typeof ScreenCapture.allowScreenCaptureAsync === 'function') {
          ScreenCapture.allowScreenCaptureAsync('employee-id-card').catch(() => {});
        }
      };
    }, [])
  );

  const loadIdCard = useCallback(async (isPullRefresh = false) => {
    if (isPullRefresh) setRefreshing(true);
    else setLoading(true);
    setErrorMsg('');
    try {
      const res = await getMyIdCard();
      if (res.data?.success) {
        setIdCard(res.data.idCard || null);
        setPhotoError(false);
        setLogoError(false);
      } else {
        setErrorMsg(res.data?.message || 'Unable to load Employee ID Card.');
      }
    } catch (err) {
      setErrorMsg(err.response?.data?.message || 'Failed to load your Employee ID Card.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadIdCard(false);
  }, [loadIdCard]);

  /**
   * Animates card flip:
   * - direction === +1 rotates forward clockwise (+180deg)
   * - direction === -1 rotates counter-clockwise (-180deg)
   * - direction === 0 snaps back cleanly to current resting side
   */
  const animateFlip = useCallback((direction) => {
    if (isAnimatingRef.current) return;
    const currentSide = sideRef.current; // 0 or 1
    let toValue = currentSide;
    let nextSide = currentSide;

    if (direction > 0) {
      toValue = currentSide + 1; // 0 -> 1 or 1 -> 2 (always clockwise)
      nextSide = (currentSide + 1) % 2;
    } else if (direction < 0) {
      toValue = currentSide - 1; // 0 -> -1 or 1 -> 0 (counter-clockwise)
      nextSide = (currentSide + 1) % 2;
    }

    isAnimatingRef.current = true;
    Animated.spring(flipProgress, {
      toValue,
      friction: 9,
      tension: 16,
      useNativeDriver: true,
    }).start(() => {
      sideRef.current = nextSide;
      setIsFlipped(nextSide === 1);
      // Normalize modulo 2 invisibly so future clockwise taps & swipes stay bounded within [-1, 2]
      flipProgress.setValue(nextSide);
      isAnimatingRef.current = false;
    });
  }, [flipProgress]);

  const animateFlipRef = useRef(animateFlip);
  animateFlipRef.current = animateFlip;

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        if (isAnimatingRef.current) return;
        flipProgress.stopAnimation();
      },
      onPanResponderMove: (_, gs) => {
        if (isAnimatingRef.current) return;
        const base = sideRef.current;
        const delta = Math.max(-1, Math.min(1, gs.dx / Math.max(cardWidthRef.current, 240)));
        flipProgress.setValue(base + delta);
      },
      onPanResponderRelease: (_, gs) => {
        if (isAnimatingRef.current) return;
        if (Math.abs(gs.dx) < 8 && Math.abs(gs.dy) < 8) {
          // Tap: always rotate forward clockwise
          animateFlipRef.current(1);
          return;
        }
        if (gs.dx > 28 || gs.vx > 0.35) {
          // Slide Right: clockwise
          animateFlipRef.current(1);
        } else if (gs.dx < -28 || gs.vx < -0.35) {
          // Slide Left: counter-clockwise
          animateFlipRef.current(-1);
        } else {
          // Snap back
          animateFlipRef.current(0);
        }
      },
      onPanResponderTerminate: () => {
        animateFlipRef.current(0);
      },
    })
  ).current;

  const frontRotateY = flipProgress.interpolate({
    inputRange: [-1, 0, 1, 2],
    outputRange: ['-180deg', '0deg', '180deg', '360deg'],
  });
  const backRotateY = flipProgress.interpolate({
    inputRange: [-1, 0, 1, 2],
    outputRange: ['0deg', '180deg', '360deg', '540deg'],
  });
  const frontOpacity = flipProgress.interpolate({
    inputRange: [-1, -0.501, -0.499, 0, 0.499, 0.501, 1, 1.499, 1.501, 2],
    outputRange: [0, 0, 1, 1, 1, 0, 0, 0, 1, 1],
  });
  const backOpacity = flipProgress.interpolate({
    inputRange: [-1, -0.501, -0.499, 0, 0.499, 0.501, 1, 1.499, 1.501, 2],
    outputRange: [1, 1, 0, 0, 0, 1, 1, 1, 0, 0],
  });

  const company = idCard?.company || {};
  const emp = idCard?.employee || {};
  const isIssued = Boolean(idCard?.eligible && idCard?.status === 'issued');
  // Use extracted company logo major color everywhere instead of hardcoded blue
  const brandColor = /^#[0-9A-F]{6}$/i.test(company.primary_color || '') ? company.primary_color : '#0F172A';

  const photoUri = emp.profile_photo_url ? resolveStorageUrl(emp.profile_photo_url) : null;
  const logoSource = useMemo(() => {
    const raw = company.logo_url;
    if (!raw) return null;
    if (typeof raw === 'string' && raw.startsWith('/favicon/')) {
      return BRAND_LOGO_FALLBACK;
    }
    const resolved = resolveStorageUrl(raw);
    return resolved ? { uri: resolved } : BRAND_LOGO_FALLBACK;
  }, [company.logo_url]);

  const companyNameFontSize = getFittedFontSize(company.name, { maxPx: 14, minPx: 10, charsPerLine: 22, maxLines: 2 });
  const companyAddrFontSize = getFittedFontSize(company.address, { maxPx: 8.5, minPx: 6.5, charsPerLine: 44, maxLines: 3 });
  const empNameFontSize = getFittedFontSize(emp.name, { maxPx: 16.5, minPx: 12, charsPerLine: 20, maxLines: 2 });
  const roleFontSize = getFittedFontSize(emp.job_role, { maxPx: 13, minPx: 9.5, charsPerLine: 24, maxLines: 2 });
  const deptFontSize = getFittedFontSize(emp.department_name, { maxPx: 11.5, minPx: 8.5, charsPerLine: 20, maxLines: 2 });

  const empInitials = String(emp.name || 'E')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0] || '')
    .join('')
    .toUpperCase() || 'E';

  const issuedFormatted = idCard?.issued_at ? formatDate(idCard.issued_at) : '—';

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.background }]}>
      {/* Minimal 2D Top Bar */}
      <View style={[styles.headerBar, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
        <TouchableOpacity
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)'))}
          style={styles.backBtn}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Feather name="arrow-left" size={20} color={colors.textPrimary} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={[styles.headerTitle, { color: colors.textPrimary }]}>
            {startOnFront ? 'ID Card' : 'QR Pass'}
          </Text>
          <Text style={[styles.headerSub, { color: colors.textSecondary }]}>
            {startOnFront ? 'Digital Employee ID Card' : 'Attendance QR & Employee ID'}
          </Text>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          containerStyle,
          { paddingHorizontal: horizontalPadding },
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => loadIdCard(true)}
            tintColor={brandColor}
            colors={[brandColor]}
          />
        }
      >
        {loading ? (
          <View style={styles.centerBox}>
            <ActivityIndicator size="large" color={brandColor} />
            <Text style={[styles.loadingText, { color: colors.textSecondary }]}>
              Loading Employee ID Card...
            </Text>
          </View>
        ) : errorMsg ? (
          <Card style={styles.stateCard}>
            <View style={styles.centerBox}>
              <Feather name="alert-circle" size={32} color={colors.danger} />
              <Text style={[styles.stateTitle, { color: colors.textPrimary }]}>Unable to Load ID Card</Text>
              <Text style={[styles.stateBody, { color: colors.textSecondary }]}>{errorMsg}</Text>
              <TouchableOpacity
                onPress={() => loadIdCard(false)}
                style={[styles.retryBtn, { backgroundColor: brandColor }]}
              >
                <Feather name="refresh-cw" size={14} color="#FFFFFF" />
                <Text style={styles.retryBtnText}>Try Again</Text>
              </TouchableOpacity>
            </View>
          </Card>
        ) : !isIssued ? (
          /* Incomplete Profile / Unissued Card — Do NOT show any ID card preview */
          <Card style={[styles.stateCard, { borderColor: colors.dangerBorder || colors.border }]}>
            <View style={styles.centerBox}>
              <View
                style={[
                  styles.errorIconCircle,
                  {
                    backgroundColor: colors.dangerBg || '#FEF2F2',
                    borderColor: colors.dangerBorder || '#FECACA',
                  },
                ]}
              >
                <Feather name="alert-circle" size={28} color={colors.danger} />
              </View>
              <Text style={[styles.stateTitle, { color: colors.textPrimary }]}>
                Employee ID Card Unavailable
              </Text>
              <Text style={[styles.stateBody, { color: colors.textSecondary }]}>
                {idCard?.error_message ||
                  'You have not completed the profile details. Please contact the HR department.'}
              </Text>
              <View style={styles.errorActionsRow}>
                <TouchableOpacity
                  onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)'))}
                  style={[styles.secondaryActionBtn, { borderColor: colors.border, backgroundColor: colors.cardElevated }]}
                >
                  <Feather name="arrow-left" size={14} color={colors.textPrimary} />
                  <Text style={[styles.secondaryActionText, { color: colors.textPrimary }]}>Go Back</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => loadIdCard(false)}
                  style={[styles.retryBtn, { backgroundColor: brandColor, marginTop: 0 }]}
                >
                  <Feather name="refresh-cw" size={14} color="#FFFFFF" />
                  <Text style={styles.retryBtnText}>Retry</Text>
                </TouchableOpacity>
              </View>
            </View>
          </Card>
        ) : (
          /* Unified Minimal 2D Portrait ID Card — Supports Finger Slide (Both Ways) + Clockwise Tap */
          <View style={styles.cardStage}>
            <View
              {...panResponder.panHandlers}
              style={{ width: cardWidth, height: cardHeight }}
            >
              {/* FRONT SIDE */}
              <Animated.View
                pointerEvents={isFlipped ? 'none' : 'auto'}
                style={[
                  styles.portraitCard,
                  {
                    width: cardWidth,
                    height: cardHeight,
                    opacity: frontOpacity,
                    transform: [{ perspective: 1200 }, { rotateY: frontRotateY }],
                  },
                ]}
              >
                {/* Brand Header (Logo's major color, NO top lanyard slot) */}
                <View style={[styles.frontHeader, { backgroundColor: brandColor }]}>
                  <View style={styles.headerTopRow}>
                    {logoSource && !logoError ? (
                      <View style={styles.logoBoxWhite}>
                        <Image
                          source={logoSource}
                          style={styles.companyLogoImg}
                          resizeMode="contain"
                          onError={() => setLogoError(true)}
                        />
                      </View>
                    ) : null}
                    <Text
                      style={[styles.companyNameText, { fontSize: companyNameFontSize }]}
                      numberOfLines={2}
                      adjustsFontSizeToFit
                      minimumFontScale={0.75}
                    >
                      {company.name || 'Company'}
                    </Text>
                  </View>

                  {company.address ? (
                    <Text
                      style={[styles.companyAddressText, { fontSize: companyAddrFontSize }]}
                      numberOfLines={3}
                      adjustsFontSizeToFit
                      minimumFontScale={0.8}
                    >
                      {company.address}
                    </Text>
                  ) : null}
                </View>

                {/* Crisp White Card Body — No inner gray card boxes */}
                <View style={styles.frontBody}>
                  {/* Passport Photo with normal thin light frame on PURE WHITE background */}
                  <View style={styles.passportFrameLight}>
                    {photoUri && !photoError ? (
                      <Image
                        source={{ uri: photoUri }}
                        style={styles.passportImg}
                        resizeMode="cover"
                        onError={() => setPhotoError(true)}
                      />
                    ) : (
                      <View style={styles.passportFallback}>
                        <Text style={styles.passportFallbackText}>{empInitials}</Text>
                      </View>
                    )}
                  </View>

                  {/* Employee Name + Job Position in clean plain typography (NO pill badge) */}
                  <View style={styles.identityBlock}>
                    <Text
                      style={[styles.empNameText, { fontSize: empNameFontSize }]}
                      numberOfLines={2}
                      adjustsFontSizeToFit
                      minimumFontScale={0.75}
                    >
                      {emp.name || 'Employee'}
                    </Text>
                    <Text
                      style={[styles.jobRolePlainText, { fontSize: roleFontSize }]}
                      numberOfLines={2}
                      adjustsFontSizeToFit
                      minimumFontScale={0.8}
                    >
                      {emp.job_role || 'Staff Member'}
                    </Text>
                  </View>

                  {/* Hairline Divider & Flat Details (NO inner card box, NO Card No, NO Card Type footer) */}
                  <View style={styles.flatDetailsSection}>
                    <View style={styles.flatRow}>
                      <Text style={styles.detailLabel}>EMPLOYEE ID</Text>
                      <Text style={styles.detailValueMono} numberOfLines={1}>
                        {emp.employee_id || '—'}
                      </Text>
                    </View>
                    <View style={styles.detailDivider} />
                    <View style={styles.flatRow}>
                      <Text style={styles.detailLabel}>DEPARTMENT</Text>
                      <Text
                        style={[styles.detailValue, { fontSize: deptFontSize }]}
                        numberOfLines={2}
                        adjustsFontSizeToFit
                        minimumFontScale={0.8}
                      >
                        {emp.department_name || '—'}
                      </Text>
                    </View>
                  </View>
                </View>

                {/* Clean Brand Accent Bottom Edge */}
                <View style={[styles.bottomBarThin, { backgroundColor: brandColor }]} />
              </Animated.View>

              {/* BACK SIDE (Same Logo + Attendance QR + Address & Office Mobile Number) */}
              <Animated.View
                pointerEvents={isFlipped ? 'auto' : 'none'}
                style={[
                  styles.portraitCard,
                  {
                    width: cardWidth,
                    height: cardHeight,
                    opacity: backOpacity,
                    transform: [{ perspective: 1200 }, { rotateY: backRotateY }],
                  },
                ]}
              >
                {/* Matching Top Brand Header with Logo & Company Name */}
                <View style={[styles.backHeader, { backgroundColor: brandColor }]}>
                  {logoSource && !logoError ? (
                    <View style={styles.logoBoxWhiteSmall}>
                      <Image
                        source={logoSource}
                        style={styles.companyLogoSmall}
                        resizeMode="contain"
                        onError={() => setLogoError(true)}
                      />
                    </View>
                  ) : null}
                  <Text style={styles.backHeaderTitle} numberOfLines={2}>
                    {company.name || 'Company'}
                  </Text>
                </View>

                {/* Clean Flat Back Body — No inner gray card boxes, no Kiosk text, no Card No */}
                <View style={styles.backBody}>
                  <View style={styles.qrDirectWrap}>
                    {idCard?.qr_modules ? (
                      <MatrixQrSvg
                        qrModules={idCard.qr_modules}
                        size={Math.round(cardWidth * 0.40)}
                      />
                    ) : (
                      <View style={{ width: 120, height: 120, alignItems: 'center', justifyContent: 'center' }}>
                        <Feather name="alert-circle" size={26} color="#94A3B8" />
                        <Text style={{ fontSize: 10, color: '#64748B', marginTop: 6, textAlign: 'center' }}>
                          QR unavailable
                        </Text>
                      </View>
                    )}
                  </View>

                  {idCard?.barcode_data_uri ? (
                    <View style={styles.barcodeWrap}>
                      <Image
                        source={{ uri: idCard.barcode_data_uri }}
                        style={{ width: Math.round(cardWidth * 0.72), height: 42 }}
                        resizeMode="contain"
                      />
                    </View>
                  ) : null}

                  <View style={styles.backEmpLine}>
                    <Text style={styles.backEmpIdText}>
                      ID: {emp.employee_id || '—'}   •   Issued: {issuedFormatted}
                    </Text>
                  </View>

                  {/* Flat Lost-Card Return Info (Address + Office Mobile Number) */}
                  <View style={styles.returnBlock}>
                    <Text style={styles.returnHeading}>
                      If found, please return to {company.name || 'HR Office'}
                    </Text>
                    {company.address ? (
                      <Text style={styles.returnAddressText} numberOfLines={3}>
                        {company.address}
                      </Text>
                    ) : null}
                    {company.phone ? (
                      <Text style={styles.returnPhoneText}>
                        Office Phone: {company.phone}
                      </Text>
                    ) : null}
                  </View>
                </View>

                {/* Matching Thin Brand Accent Edge */}
                <View style={[styles.bottomBarThin, { backgroundColor: brandColor }]} />
              </Animated.View>
            </View>

            {/* Clean 2D Flip Button (Rotates clockwise) */}
            <TouchableOpacity
              onPress={() => animateFlip(1)}
              activeOpacity={0.85}
              style={[
                styles.flipActionButton,
                {
                  backgroundColor: isDark ? colors.surface : brandColor,
                  borderColor: isDark ? colors.border : brandColor,
                },
              ]}
            >
              <Feather name="rotate-cw" size={14} color="#FFFFFF" />
              <Text style={styles.flipActionText}>
                {isFlipped ? 'Show Front Side' : 'Flip Card'}
              </Text>
            </TouchableOpacity>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  headerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: 1,
    gap: 10,
  },
  backBtn: {
    padding: 4,
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  headerSub: {
    fontSize: 11,
    marginTop: 1,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingVertical: 20,
    paddingBottom: 32,
    flexGrow: 1,
    justifyContent: 'center',
  },
  centerBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 36,
    paddingHorizontal: 16,
  },
  loadingText: {
    marginTop: 12,
    fontSize: 13,
    fontWeight: '600',
  },
  stateCard: {
    marginTop: 12,
  },
  stateTitle: {
    fontSize: 16,
    fontWeight: '700',
    marginTop: 10,
    textAlign: 'center',
  },
  stateBody: {
    fontSize: 12.5,
    marginTop: 6,
    textAlign: 'center',
    lineHeight: 18,
  },
  retryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 10,
    marginTop: 16,
  },
  retryBtnText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '700',
  },
  errorIconCircle: {
    width: 56,
    height: 56,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  errorActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    marginTop: 18,
  },
  secondaryActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1,
  },
  secondaryActionText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  cardStage: {
    alignItems: 'center',
  },
  portraitCard: {
    position: 'absolute',
    top: 0,
    left: 0,
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  frontHeader: {
    paddingTop: 14,
    paddingBottom: 12,
    paddingHorizontal: 14,
    alignItems: 'center',
  },
  headerTopRow: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    width: '100%',
    marginBottom: 4,
  },
  logoBoxWhite: {
    width: 34,
    height: 34,
    borderRadius: 8,
    backgroundColor: '#FFFFFF',
    padding: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  companyLogoImg: {
    width: 26,
    height: 26,
  },
  logoBoxWhiteSmall: {
    width: 28,
    height: 28,
    borderRadius: 7,
    backgroundColor: '#FFFFFF',
    padding: 2,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  companyLogoSmall: {
    width: 22,
    height: 22,
  },
  companyNameText: {
    color: '#FFFFFF',
    fontWeight: '800',
    textAlign: 'center',
    letterSpacing: 0.2,
  },
  companyAddressText: {
    color: 'rgba(255,255,255,0.9)',
    textAlign: 'center',
    lineHeight: 11,
    paddingHorizontal: 4,
  },
  frontBody: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: 12,
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  passportFrameLight: {
    width: 96,
    height: 114,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#FFFFFF',
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  passportImg: {
    width: '100%',
    height: '100%',
    backgroundColor: '#FFFFFF',
  },
  passportFallback: {
    width: '100%',
    height: '100%',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  passportFallbackText: {
    fontSize: 28,
    fontWeight: '800',
    color: '#0F172A',
  },
  identityBlock: {
    alignItems: 'center',
    width: '100%',
    marginTop: 8,
    gap: 2,
  },
  empNameText: {
    color: '#0F172A',
    fontWeight: '800',
    textAlign: 'center',
  },
  jobRolePlainText: {
    color: '#334155',
    fontWeight: '600',
    textAlign: 'center',
  },
  flatDetailsSection: {
    width: '100%',
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    paddingTop: 8,
    marginTop: 6,
  },
  flatRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 5,
    gap: 8,
  },
  detailDivider: {
    height: 1,
    backgroundColor: '#F1F5F9',
  },
  detailLabel: {
    fontSize: 9,
    fontWeight: '700',
    color: '#64748B',
    letterSpacing: 0.4,
    width: 82,
  },
  detailValue: {
    flex: 1,
    fontWeight: '700',
    color: '#0F172A',
    textAlign: 'right',
  },
  detailValueMono: {
    flex: 1,
    fontSize: 11.5,
    fontWeight: '800',
    color: '#0F172A',
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
  },
  bottomBarThin: {
    height: 7,
    width: '100%',
  },
  backHeader: {
    paddingTop: 12,
    paddingBottom: 10,
    paddingHorizontal: 14,
    alignItems: 'center',
  },
  backHeaderTitle: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '800',
    textAlign: 'center',
  },
  backBody: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 18,
    paddingTop: 14,
    paddingBottom: 12,
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  qrDirectWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
  },
  barcodeWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
    marginTop: 2,
  },
  backEmpLine: {
    width: '100%',
    alignItems: 'center',
    paddingVertical: 2,
  },
  backEmpIdText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#0F172A',
    fontVariant: ['tabular-nums'],
  },
  returnBlock: {
    width: '100%',
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    paddingTop: 9,
    alignItems: 'center',
    gap: 3,
  },
  returnHeading: {
    fontSize: 9.5,
    fontWeight: '700',
    color: '#0F172A',
    textAlign: 'center',
  },
  returnAddressText: {
    fontSize: 8.5,
    color: '#475569',
    textAlign: 'center',
    lineHeight: 11.5,
  },
  returnPhoneText: {
    fontSize: 9.5,
    fontWeight: '700',
    color: '#0F172A',
    textAlign: 'center',
    marginTop: 1,
  },
  flipActionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 18,
    paddingHorizontal: 22,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
  },
  flipActionText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
});
