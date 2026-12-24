import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AppState, Dimensions, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

export const TUTORIAL_STORAGE_KEY = 'app_tutorial_completed_v1';

export const TUTORIAL_STEPS = [
  {
    id: 'home_attendance_rate',
    tab: 0,
    title: 'Attendance Rate & Summary',
    description:
      'Track your monthly attendance percentage along with Present, Absent, Late, and Half-Day counts at a glance.',
  },
  {
    id: 'home_qr_pass',
    tab: 0,
    title: 'QR Pass (Back QR Code)',
    description:
      'Tap QR Pass to open the back side of your ID card with your Attendance QR & Barcode for fast Smart Attendance scanning.',
  },
  {
    id: 'home_id_card',
    tab: 0,
    title: 'Digital ID Card',
    description:
      'Open your official Digital Employee ID Card anytime. Swipe or tap the card to flip between the front ID and back QR code.',
  },
  {
    id: 'home_payslip',
    tab: 0,
    title: 'Monthly Payslip',
    description:
      'View your monthly salary breakdown, switch between paid months, and download your signed PDF payslip directly to your phone.',
  },
  {
    id: 'home_holidays_tile',
    tab: 0,
    title: 'Holidays',
    description:
      'Check all upcoming Government and Office holidays scheduled by your organization.',
  },
  {
    id: 'home_settings_tile',
    tab: 0,
    title: 'App Settings',
    description:
      'Manage Dark/Light theme, App PIN & biometric lock, security options, and replay this tutorial anytime.',
  },
  {
    id: 'home_announcements',
    tab: 0,
    title: 'Announcements',
    description:
      'Stay updated with company notices, policy updates, and urgent team announcements.',
  },
  {
    id: 'home_upcoming_holidays',
    tab: 0,
    title: 'Upcoming Holidays List',
    description:
      'Preview the next scheduled company holidays right from your dashboard.',
  },
  {
    id: 'attendance_calendar',
    tab: 1,
    title: 'Tap Any Date for Details',
    description:
      'Tap any date on this calendar to view full attendance details including check-in/out time, working hours, location, and status.',
  },
  {
    id: 'requests_apply',
    tab: 2,
    title: 'Requests Hub & Apply',
    description:
      'Tap "+ Apply" to submit Absent/Leave, Half-Day, or Permission requests, and track Admin/HR approval or withdrawal status.',
  },
  {
    id: 'profile_request_edit',
    tab: 3,
    title: 'Profile & Request Edit',
    description:
      'Review your personal, bank, and document details. Tap "Request Edit" to complete a pending profile or send update requests to HR.',
  },
];

const TutorialContext = createContext({
  isTutorialActive: false,
  currentStepIndex: 0,
  currentStep: null,
  totalSteps: TUTORIAL_STEPS.length,
  spotlightRect: null,
  startTutorial: () => {},
  replayTutorial: () => {},
  nextStep: () => {},
  skipTutorial: () => {},
  registerTarget: () => () => {},
  registerTabNavigator: () => {},
  registerOnTutorialFinish: () => {},
  maybeStartFirstTimeTutorial: () => {},
  refreshSpotlight: () => {},
});

export function TutorialProvider({ children }) {
  const [isTutorialActive, setIsTutorialActive] = useState(false);
  const [currentStepIndex, setCurrentStepIndex] = useState(0);
  const [spotlightRect, setSpotlightRect] = useState(null);

  const targetsRef = useRef({});
  const scrollOffsetsRef = useRef({});
  const tabNavigatorRef = useRef(null);
  const onFinishCallbackRef = useRef(null);
  const hasCheckedStartupRef = useRef(false);
  const measureTimerRef = useRef(null);

  const clearMeasureTimer = () => {
    if (measureTimerRef.current) {
      clearTimeout(measureTimerRef.current);
      measureTimerRef.current = null;
    }
  };

  useEffect(() => () => clearMeasureTimer(), []);

  const registerTabNavigator = useCallback((fn) => {
    tabNavigatorRef.current = fn;
  }, []);

  const registerOnTutorialFinish = useCallback((fn) => {
    onFinishCallbackRef.current = fn;
  }, []);

  const registerTarget = useCallback((id, ref, scrollViewRef = null) => {
    if (!id) return () => {};
    targetsRef.current[id] = { ref, scrollViewRef };
    return () => {
      if (targetsRef.current[id]?.ref === ref) {
        delete targetsRef.current[id];
      }
    };
  }, []);

  const trackScrollOffset = useCallback((scrollKey, y) => {
    scrollOffsetsRef.current[scrollKey] = y;
  }, []);

  const measureAndScrollStep = useCallback((stepIdx) => {
    clearMeasureTimer();
    const step = TUTORIAL_STEPS[stepIdx];
    if (!step) return;

    if (typeof tabNavigatorRef.current === 'function') {
      tabNavigatorRef.current(step.tab);
    }

    const attemptMeasure = (retryCount = 0, didScroll = false, prevRect = null) => {
      const entry = targetsRef.current[step.id];
      const node = entry?.ref?.current;
      const scrollNode = entry?.scrollViewRef?.current;

      if (!node || typeof node.measureInWindow !== 'function') {
        if (retryCount < 15) {
          measureTimerRef.current = setTimeout(() => attemptMeasure(retryCount + 1, didScroll, null), 120);
        } else {
          setSpotlightRect(null);
        }
        return;
      }

      node.measureInWindow((x, y, width, height) => {
        if (!width || !height) {
          if (retryCount < 15) {
            measureTimerRef.current = setTimeout(() => attemptMeasure(retryCount + 1, didScroll, null), 120);
          }
          return;
        }

        const { width: winW, height: winH } = Dimensions.get('window');

        // Ensure horizontal tab pager has settled on screen before locking spotlight
        if (x < -4 || x + width > winW + 4) {
          if (retryCount < 15) {
            measureTimerRef.current = setTimeout(() => attemptMeasure(retryCount + 1, didScroll, null), 100);
            return;
          }
        }

        // Wait for layout/animation to stabilize across two consecutive checks
        if (!prevRect || Math.abs(x - prevRect.x) > 1.5 || Math.abs(y - prevRect.y) > 1.5) {
          if (retryCount < 15) {
            measureTimerRef.current = setTimeout(
              () => attemptMeasure(retryCount + 1, didScroll, { x, y, width, height }),
              80
            );
            return;
          }
        }

        const safeTop = 95;
        const safeBottom = winH - 90;

        if (!didScroll && scrollNode && typeof scrollNode.scrollTo === 'function' && (y < safeTop || y + height > safeBottom)) {
          const scrollKey = `tab_${step.tab}`;
          const currentY = scrollOffsetsRef.current[scrollKey] || 0;
          const desiredTop = height > winH * 0.45 ? 110 : Math.max(115, (winH - 260) * 0.32);
          const targetScrollY = Math.max(0, currentY + (y - desiredTop));
          scrollNode.scrollTo({ y: targetScrollY, animated: true });
          scrollOffsetsRef.current[scrollKey] = targetScrollY;
          measureTimerRef.current = setTimeout(() => attemptMeasure(retryCount + 1, true, null), 420);
          return;
        }

        setSpotlightRect({ x, y, width, height });
      });
    };

    measureTimerRef.current = setTimeout(() => attemptMeasure(0, false, null), 220);
  }, []);

  const finishTutorial = useCallback(async () => {
    clearMeasureTimer();
    setIsTutorialActive(false);
    setSpotlightRect(null);
    setCurrentStepIndex(0);
    await AsyncStorage.setItem(TUTORIAL_STORAGE_KEY, 'true').catch(() => {});
    if (typeof tabNavigatorRef.current === 'function') {
      tabNavigatorRef.current(0);
    }
    if (typeof onFinishCallbackRef.current === 'function') {
      setTimeout(() => {
        onFinishCallbackRef.current?.();
      }, 320);
    }
  }, []);

  const startTutorial = useCallback(() => {
    setCurrentStepIndex(0);
    setSpotlightRect(null);
    setIsTutorialActive(true);
    measureAndScrollStep(0);
  }, [measureAndScrollStep]);

  const replayTutorial = useCallback(() => {
    startTutorial();
  }, [startTutorial]);

  const nextStep = useCallback(() => {
    const next = currentStepIndex + 1;
    if (next >= TUTORIAL_STEPS.length) {
      finishTutorial();
      return;
    }
    setCurrentStepIndex(next);
    setSpotlightRect(null);
    measureAndScrollStep(next);
  }, [currentStepIndex, finishTutorial, measureAndScrollStep]);

  const skipTutorial = useCallback(() => {
    finishTutorial();
  }, [finishTutorial]);

  const maybeStartFirstTimeTutorial = useCallback(async (onAlreadyCompleted) => {
    if (hasCheckedStartupRef.current) return;
    hasCheckedStartupRef.current = true;
    try {
      const done = await AsyncStorage.getItem(TUTORIAL_STORAGE_KEY);
      if (done === 'true') {
        if (typeof onAlreadyCompleted === 'function') {
          onAlreadyCompleted();
        }
        return;
      }

      const launchWhenActive = () => {
        if (AppState.currentState === 'active') {
          setTimeout(() => {
            startTutorial();
          }, 800);
        } else {
          const sub = AppState.addEventListener('change', (nextState) => {
            if (nextState === 'active') {
              sub?.remove?.();
              setTimeout(() => {
                startTutorial();
              }, 800);
            }
          });
        }
      };

      launchWhenActive();
    } catch {
      if (typeof onAlreadyCompleted === 'function') {
        onAlreadyCompleted();
      }
    }
  }, [startTutorial]);

  const currentStep = isTutorialActive ? TUTORIAL_STEPS[currentStepIndex] || null : null;

  return (
    <TutorialContext.Provider
      value={{
        isTutorialActive,
        currentStepIndex,
        currentStep,
        totalSteps: TUTORIAL_STEPS.length,
        spotlightRect,
        startTutorial,
        replayTutorial,
        nextStep,
        skipTutorial,
        registerTarget,
        trackScrollOffset,
        registerTabNavigator,
        registerOnTutorialFinish,
        maybeStartFirstTimeTutorial,
        refreshSpotlight: () => measureAndScrollStep(currentStepIndex),
      }}
    >
      {children}
    </TutorialContext.Provider>
  );
}

export function useTutorial() {
  return useContext(TutorialContext);
}

export function SpotlightTarget({ id, scrollViewRef = null, style, children }) {
  const targetRef = useRef(null);
  const { registerTarget } = useTutorial();

  useEffect(() => {
    return registerTarget(id, targetRef, scrollViewRef);
  }, [id, registerTarget, scrollViewRef]);

  return (
    <View ref={targetRef} collapsable={false} style={style}>
      {children}
    </View>
  );
}
