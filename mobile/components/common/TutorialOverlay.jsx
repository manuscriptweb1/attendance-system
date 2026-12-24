import React from 'react';
import {
  Dimensions,
  Modal,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTutorial } from '../../context/TutorialContext';
import { useTheme } from '../../context/ThemeContext';

const PAD = 6;

export default function TutorialOverlay() {
  const {
    isTutorialActive,
    currentStepIndex,
    currentStep,
    totalSteps,
    spotlightRect,
    nextStep,
    skipTutorial,
  } = useTutorial();
  const { colors, isDark } = useTheme();
  const insets = useSafeAreaInsets();

  if (!isTutorialActive || !currentStep) return null;

  const { width: winW, height: winH } = Dimensions.get('window');
  const isLast = currentStepIndex === totalSteps - 1;

  const hasRect = spotlightRect && spotlightRect.width > 0 && spotlightRect.height > 0;
  const rx = hasRect ? Math.max(0, spotlightRect.x - PAD) : 0;
  const ry = hasRect ? Math.max(0, spotlightRect.y - PAD) : 0;
  const rw = hasRect ? Math.min(winW - rx, spotlightRect.width + PAD * 2) : 0;
  const rh = hasRect ? Math.min(winH - ry, spotlightRect.height + PAD * 2) : 0;

  // Place tooltip below if there is enough space, otherwise above; if tall card, place in whichever side has more room
  const spaceBelow = hasRect ? winH - insets.bottom - (ry + rh) : 240;
  const spaceAbove = hasRect ? ry - insets.top : 0;
  const showBelow = hasRect ? (spaceBelow >= 200 || spaceBelow >= spaceAbove) : true;
  const tooltipTop = hasRect
    ? showBelow
      ? Math.min(winH - 210 - insets.bottom, ry + rh + 12)
      : Math.max(insets.top + 12, ry - 190)
    : Math.max(120, winH * 0.35);

  const scrimColor = 'rgba(2, 6, 23, 0.72)';

  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent onRequestClose={skipTutorial}>
      <View style={styles.root} pointerEvents="box-none">
        {hasRect ? (
          <>
            {/* Top scrim */}
            <View style={[styles.scrim, { backgroundColor: scrimColor, top: 0, left: 0, right: 0, height: ry }]} />
            {/* Left scrim */}
            <View style={[styles.scrim, { backgroundColor: scrimColor, top: ry, left: 0, width: rx, height: rh }]} />
            {/* Right scrim */}
            <View style={[styles.scrim, { backgroundColor: scrimColor, top: ry, left: rx + rw, right: 0, height: rh }]} />
            {/* Bottom scrim */}
            <View style={[styles.scrim, { backgroundColor: scrimColor, top: ry + rh, left: 0, right: 0, bottom: 0 }]} />
            {/* Spotlight highlight ring */}
            <View
              pointerEvents="none"
              style={[
                styles.spotlightRing,
                {
                  top: ry,
                  left: rx,
                  width: rw,
                  height: rh,
                  borderColor: colors.primaryBlue || '#2563EB',
                },
              ]}
            />
          </>
        ) : (
          <View style={[StyleSheet.absoluteFill, { backgroundColor: scrimColor }]} />
        )}

        {/* Tooltip Card */}
        <View
          style={[
            styles.tooltipCard,
            {
              top: tooltipTop,
              backgroundColor: isDark ? '#0F172A' : '#FFFFFF',
              borderColor: isDark ? '#334155' : '#E2E8F0',
            },
          ]}
        >
          <View style={styles.topRow}>
            <View style={[styles.stepBadge, { backgroundColor: 'rgba(37, 99, 235, 0.12)' }]}>
              <Text style={[styles.stepBadgeText, { color: colors.primaryBlue || '#2563EB' }]}>
                Step {currentStepIndex + 1} of {totalSteps}
              </Text>
            </View>
            <TouchableOpacity
              onPress={skipTutorial}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              style={styles.skipBtn}
            >
              <Text style={[styles.skipText, { color: colors.textSecondary || '#64748B' }]}>Skip</Text>
            </TouchableOpacity>
          </View>

          <Text style={[styles.title, { color: colors.textPrimary || '#0F172A' }]}>
            {currentStep.title}
          </Text>
          <Text style={[styles.desc, { color: colors.textSecondary || '#475569' }]}>
            {currentStep.description}
          </Text>

          <View style={styles.footer}>
            <View style={styles.dotsRow}>
              {Array.from({ length: totalSteps }).map((_, i) => (
                <View
                  key={i}
                  style={[
                    styles.dot,
                    {
                      width: i === currentStepIndex ? 16 : 6,
                      backgroundColor:
                        i === currentStepIndex
                          ? colors.primaryBlue || '#2563EB'
                          : isDark
                          ? '#334155'
                          : '#CBD5E1',
                    },
                  ]}
                />
              ))}
            </View>

            <TouchableOpacity
              onPress={nextStep}
              activeOpacity={0.85}
              style={[styles.nextBtn, { backgroundColor: colors.primaryBlue || '#2563EB' }]}
            >
              <Text style={styles.nextBtnText}>{isLast ? 'Finish' : 'Next'}</Text>
              <Feather name={isLast ? 'check' : 'arrow-right'} size={15} color="#FFFFFF" />
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    position: 'relative',
  },
  scrim: {
    position: 'absolute',
  },
  spotlightRing: {
    position: 'absolute',
    borderRadius: 14,
    borderWidth: 2.5,
  },
  tooltipCard: {
    position: 'absolute',
    left: 16,
    right: 16,
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.22,
    shadowRadius: 16,
    elevation: 14,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  stepBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  stepBadgeText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  skipBtn: {
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  skipText: {
    fontSize: 13,
    fontWeight: '700',
  },
  title: {
    fontSize: 16,
    fontWeight: '800',
    marginBottom: 6,
  },
  desc: {
    fontSize: 13.5,
    lineHeight: 19,
    marginBottom: 14,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  dotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexShrink: 1,
    flexWrap: 'wrap',
  },
  dot: {
    height: 6,
    borderRadius: 3,
  },
  nextBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 10,
  },
  nextBtnText: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '700',
  },
});
