import React, { useCallback, useMemo, useRef } from 'react';
import { Animated, Dimensions, Easing, PanResponder } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';

const TAB_ORDER = [
  '/(tabs)',
  '/(tabs)/attendance',
  '/(tabs)/requests',
  '/(tabs)/profile',
];

const SCREEN_WIDTH = Dimensions.get('window').width || 360;

// Shared transition state across tab mounts so both swipes and tab taps animate smoothly in direction order.
let lastActiveTabIndex = null;
let pendingSlideDirection = 0;

/**
 * Mobile-only horizontal swipe & smooth slide transition container across bottom tabs:
 * - Interactive live finger drag with rubber-band edge resistance
 * - Native-driver Easing.out(Easing.cubic) slide transitions in both directions
 */
export default function TabSwipeContainer({ currentTabIndex = 0, children, style }) {
  const router = useRouter();
  const translateX = useRef(new Animated.Value(0)).current;
  const opacity = useRef(new Animated.Value(1)).current;
  const isNavigatingRef = useRef(false);

  useFocusEffect(
    useCallback(() => {
      isNavigatingRef.current = false;
      let dir = pendingSlideDirection;
      if (dir === 0 && lastActiveTabIndex !== null && lastActiveTabIndex !== currentTabIndex) {
        dir = currentTabIndex > lastActiveTabIndex ? 1 : -1;
      }
      lastActiveTabIndex = currentTabIndex;
      pendingSlideDirection = 0;

      if (dir !== 0) {
        const entryOffset = dir * Math.min(72, Math.round(SCREEN_WIDTH * 0.2));
        translateX.setValue(entryOffset);
        opacity.setValue(0.84);
        Animated.parallel([
          Animated.timing(translateX, {
            toValue: 0,
            duration: 220,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
          Animated.timing(opacity, {
            toValue: 1,
            duration: 185,
            easing: Easing.out(Easing.quad),
            useNativeDriver: true,
          }),
        ]).start();
      } else {
        translateX.setValue(0);
        opacity.setValue(1);
      }

      return () => {
        translateX.stopAnimation();
        opacity.stopAnimation();
      };
    }, [currentTabIndex, opacity, translateX])
  );

  const resetPosition = useCallback(() => {
    Animated.parallel([
      Animated.spring(translateX, {
        toValue: 0,
        speed: 22,
        bounciness: 3,
        useNativeDriver: true,
      }),
      Animated.timing(opacity, {
        toValue: 1,
        duration: 140,
        useNativeDriver: true,
      }),
    ]).start();
  }, [opacity, translateX]);

  const navigateWithSlide = useCallback(
    (nextIndex, direction) => {
      if (isNavigatingRef.current) return;
      isNavigatingRef.current = true;
      pendingSlideDirection = direction;

      Animated.parallel([
        Animated.timing(translateX, {
          toValue: -direction * 36,
          duration: 75,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(opacity, {
          toValue: 0.78,
          duration: 75,
          useNativeDriver: true,
        }),
      ]).start(() => {
        router.navigate(TAB_ORDER[nextIndex]);
      });
    },
    [opacity, router, translateX]
  );

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_evt, gestureState) => {
          const absDx = Math.abs(gestureState.dx);
          const absDy = Math.abs(gestureState.dy);
          return absDx > 16 && absDx > absDy * 1.5;
        },
        onPanResponderMove: (_evt, gestureState) => {
          const { dx } = gestureState;
          const atLeftEdge = currentTabIndex === 0 && dx > 0;
          const atRightEdge = currentTabIndex === TAB_ORDER.length - 1 && dx < 0;

          if (atLeftEdge || atRightEdge) {
            translateX.setValue(Math.max(-24, Math.min(24, dx * 0.16)));
            return;
          }

          const clamped = Math.max(-96, Math.min(96, dx * 0.45));
          translateX.setValue(clamped);
          opacity.setValue(Math.max(0.86, 1 - Math.abs(dx) / (SCREEN_WIDTH * 2)));
        },
        onPanResponderRelease: (_evt, gestureState) => {
          const { dx, vx } = gestureState;
          const isLeftSwipe = dx < -48 || (dx < -24 && vx < -0.3);
          const isRightSwipe = dx > 48 || (dx > 24 && vx > 0.3);

          if (isLeftSwipe && currentTabIndex < TAB_ORDER.length - 1) {
            navigateWithSlide(currentTabIndex + 1, 1);
          } else if (isRightSwipe && currentTabIndex > 0) {
            navigateWithSlide(currentTabIndex - 1, -1);
          } else {
            resetPosition();
          }
        },
        onPanResponderTerminate: () => {
          resetPosition();
        },
      }),
    [currentTabIndex, navigateWithSlide, opacity, resetPosition, translateX]
  );

  return (
    <Animated.View
      style={[{ flex: 1, transform: [{ translateX }], opacity }, style]}
      {...panResponder.panHandlers}
    >
      {children}
    </Animated.View>
  );
}
