import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import {
  OFFLINE_ERROR_MESSAGE,
  checkInternetConnectivity,
  warmBackendConnection,
  setOnOfflineStatusChange,
} from '../services/api';

const NetworkContext = createContext({
  isOffline: false,
  isChecking: false,
  offlineError: OFFLINE_ERROR_MESSAGE,
  retryAttemptedOffline: false,
  reconnectCount: 0,
  checkConnectivity: async () => true,
});

export function NetworkProvider({ children }) {
  const [isOffline, setIsOffline] = useState(false);
  const [isChecking, setIsChecking] = useState(false);
  const [retryAttemptedOffline, setRetryAttemptedOffline] = useState(false);
  const [reconnectCount, setReconnectCount] = useState(0);
  const isOfflineRef = useRef(false);
  const checkingPromiseRef = useRef(null);

  const applyOfflineState = useCallback((nextOffline, fromUserRetry = false) => {
    const prev = isOfflineRef.current;
    isOfflineRef.current = nextOffline;
    setIsOffline(nextOffline);

    if (nextOffline && fromUserRetry) {
      setRetryAttemptedOffline(true);
    } else if (!nextOffline) {
      setRetryAttemptedOffline(false);
      if (prev) {
        setReconnectCount((c) => c + 1);
      }
    }
  }, []);

  const checkConnectivity = useCallback(
    async ({ fromUserRetry = false } = {}) => {
      if (checkingPromiseRef.current) {
        return checkingPromiseRef.current;
      }
      if (fromUserRetry) {
        setIsChecking(true);
      }
      const run = (async () => {
        try {
          let online = await checkInternetConnectivity();
          // Confirm twice with a brief pause before locking an online session behind OfflineScreen
          if (!online && !fromUserRetry && !isOfflineRef.current) {
            await new Promise((resolve) => setTimeout(resolve, 700));
            online = await checkInternetConnectivity();
          }
          applyOfflineState(!online, fromUserRetry);
          return online;
        } finally {
          if (fromUserRetry) {
            setIsChecking(false);
          }
          checkingPromiseRef.current = null;
        }
      })();
      checkingPromiseRef.current = run;
      return run;
    },
    [applyOfflineState]
  );

  // Instant listener from Axios network errors & responses
  useEffect(() => {
    setOnOfflineStatusChange((offline) => {
      if (offline) {
        checkConnectivity({ fromUserRetry: false });
      } else if (isOfflineRef.current) {
        applyOfflineState(false, false);
      }
    });
    return () => setOnOfflineStatusChange(null);
  }, [applyOfflineState, checkConnectivity]);

  // Startup & foreground resume connectivity checks (400ms settle delay avoids false offline on radio wake)
  useEffect(() => {
    checkConnectivity({ fromUserRetry: false });
    let resumeTimer = null;

    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        if (resumeTimer) clearTimeout(resumeTimer);
        resumeTimer = setTimeout(() => {
          void warmBackendConnection();
          checkConnectivity({ fromUserRetry: false });
        }, 350);
      }
    });

    return () => {
      if (resumeTimer) clearTimeout(resumeTimer);
      sub?.remove?.();
    };
  }, [checkConnectivity]);

  // Only poll when actively offline (4s auto-recovery); when online, avoid stressing Wi-Fi sockets with periodic probes
  useEffect(() => {
    if (!isOffline) return undefined;
    const interval = setInterval(() => {
      if (AppState.currentState === 'active') {
        checkConnectivity({ fromUserRetry: false });
      }
    }, 4000);

    return () => {
      clearInterval(interval);
    };
  }, [checkConnectivity, isOffline]);

  return (
    <NetworkContext.Provider
      value={{
        isOffline,
        isChecking,
        offlineError: OFFLINE_ERROR_MESSAGE,
        retryAttemptedOffline,
        reconnectCount,
        checkConnectivity,
      }}
    >
      {children}
    </NetworkContext.Provider>
  );
}

export const useNetwork = () => useContext(NetworkContext);
