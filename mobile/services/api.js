/**
 * Mobile API Service & Network Layer
 * Mirror of Web API with Automatic JWT Refresh & Device Hardware Storage
 */
import axios from 'axios';
import * as Network from 'expo-network';
import { getAccessToken, getRefreshToken, setAccessToken, setRefreshToken, clearAuthSession } from '../utils/secureStorage';
import { getMobileDeviceId } from '../utils/deviceId';

export const API_URL = process.env.EXPO_PUBLIC_API_URL || 'https://attendance-system-hixe.onrender.com/api';

const api = axios.create({
  baseURL: API_URL,
  timeout: 45000,
  headers: {
    'Content-Type': 'application/json',
    'Accept': 'application/json',
  },
});

let isRefreshing = false;
let failedQueue = [];

const processQueue = (error, token = null) => {
  failedQueue.forEach(prom => {
    if (error) {
      prom.reject(error);
    } else {
      prom.resolve(token);
    }
  });
  failedQueue = [];
};

export const OFFLINE_ERROR_MESSAGE = 'No internet connection. Please check your internet';

export const isOfflineNetworkError = (err) => {
  if (!err || axios.isCancel(err)) return false;
  if (err.isOffline === true) return true;
  if (err.isOffline === false) return false;
  if (!err.response && Boolean(err.request)) {
    const msg = String(err.message || '').toLowerCase();
    const isTimeout =
      err.code === 'ECONNABORTED' || err.code === 'ETIMEDOUT' || msg.includes('timeout');
    if (isTimeout) return false;
    return err.code === 'ERR_NETWORK' || msg.includes('network error');
  }
  return false;
};

// Global session expired callback (registered by AuthContext)
let onSessionExpiredCallback = null;
export const setOnSessionExpired = (cb) => {
  onSessionExpiredCallback = cb;
};

// Global offline/network exception callback (registered by NetworkProvider / RootNavigation)
let onNetworkErrorCallback = null;
let onOfflineStatusCallback = null;
let lastNetworkErrorAlertAt = 0;
export const setOnNetworkError = (cb) => {
  onNetworkErrorCallback = cb;
};
export const setOnOfflineStatusChange = (cb) => {
  onOfflineStatusCallback = cb;
};
export const notifyOfflineStatus = (offline) => {
  if (onOfflineStatusCallback) {
    onOfflineStatusCallback(Boolean(offline));
  }
};

/**
 * Active multi-endpoint connectivity probe (no native modules required; safe for OTA).
 * Resolves true as soon as ANY endpoint (our backend ping or major global CDNs) responds,
 * preventing false "No Internet Connection" alerts when one endpoint is blocked or slow on Wi-Fi.
 */
const probeConnectivityUrl = (url, timeoutMs = 5500) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  return fetch(url, {
    method: 'GET',
    signal: controller.signal,
  }).finally(() => clearTimeout(timer));
};

const raceFirstResolved = (promises) =>
  new Promise((resolve, reject) => {
    let remaining = promises.length;
    if (remaining === 0) {
      reject(new Error('No connectivity probes configured'));
      return;
    }
    promises.forEach((p) => {
      Promise.resolve(p).then(resolve, () => {
        remaining -= 1;
        if (remaining === 0) {
          reject(new Error('All connectivity probes failed'));
        }
      });
    });
  });

let connectivityInFlight = null;

export const checkInternetConnectivity = ({ skipOsFastPath = false } = {}) => {
  if (connectivityInFlight) return connectivityInFlight;
  const now = Date.now();
  connectivityInFlight = (async () => {
    try {
      const netState = await Network.getNetworkStateAsync().catch(() => null);
      if (netState && netState.isConnected === false) {
        return false;
      }
      if (!skipOsFastPath && netState && netState.isConnected === true && netState.isInternetReachable === true) {
        return true;
      }
    } catch {
      // Fallback to multi-CDN probe race below
    }

    return raceFirstResolved([
      probeConnectivityUrl(`${API_URL}/ping?_t=${now}`, 2800),
      probeConnectivityUrl(`https://clients3.google.com/generate_204?_t=${now}`, 2800),
      probeConnectivityUrl(`https://1.1.1.1/cdn-cgi/trace?_t=${now}`, 2800),
    ])
      .then(() => true)
      .catch(() => false);
  })().finally(() => {
    connectivityInFlight = null;
  });
  return connectivityInFlight;
};

/**
 * Flushes stale Wi-Fi NAT / OkHttp HTTP/2 sockets silently on resume.
 */
export const warmBackendConnection = () => {
  return probeConnectivityUrl(`${API_URL}/ping?_t=${Date.now()}`, 2200)
    .then(() => true)
    .catch(() => false);
};

let confirmOfflineInFlight = null;
/**
 * Confirms genuine offline state across two separated checks using native OS network state
 * plus multi-CDN probes so transient Wi-Fi / OkHttp drops never trigger false OfflineScreen modals.
 */
export const confirmOfflineConnectivity = () => {
  if (confirmOfflineInFlight) return confirmOfflineInFlight;
  confirmOfflineInFlight = (async () => {
    const firstTry = await checkInternetConnectivity({ skipOsFastPath: false });
    if (firstTry) return true;
    await new Promise((resolve) => setTimeout(resolve, 500));
    return await checkInternetConnectivity({ skipOsFastPath: false });
  })().finally(() => {
    confirmOfflineInFlight = null;
  });
  return confirmOfflineInFlight;
};

/**
 * Cold-start backend wakeup gate.
 * Probes fast /api/ping until Render wakes up (HTTP 200), device goes offline (confirmed twice), or timeoutMs (60s) elapses.
 */
export const wakeUpBackend = async ({ timeoutMs = 60000, onSlow } = {}) => {
  const startedAt = Date.now();
  let slowNotified = false;
  const slowTimer = setTimeout(() => {
    if (!slowNotified) {
      slowNotified = true;
      onSlow?.();
    }
  }, 3500);

  try {
    while (Date.now() - startedAt < timeoutMs) {
      const elapsed = Date.now() - startedAt;
      const attemptTimeout = Math.min(6500, Math.max(900, timeoutMs - elapsed));
      try {
        const res = await probeConnectivityUrl(`${API_URL}/ping?_t=${Date.now()}`, attemptTimeout);
        if (res && res.ok) {
          notifyOfflineStatus(false);
          return { ok: true, offline: false, timedOut: false };
        }
      } catch {
        // Distinguish real offline state from a sleeping Render dyno using confirmed multi-CDN probe
        const isOnline = await confirmOfflineConnectivity();
        if (!isOnline) {
          notifyOfflineStatus(true);
          return { ok: false, offline: true, timedOut: false };
        }
      }

      if (!slowNotified && Date.now() - startedAt >= 3500) {
        slowNotified = true;
        onSlow?.();
      }

      const remaining = timeoutMs - (Date.now() - startedAt);
      if (remaining <= 0) break;
      await new Promise((resolve) => setTimeout(resolve, Math.min(1500, remaining)));
    }

    return { ok: false, offline: false, timedOut: true };
  } finally {
    clearTimeout(slowTimer);
  }
};

// Request Interceptor: Attach Bearer JWT & Mobile Device Identity
api.interceptors.request.use(
  async (config) => {
    try {
      const [token, deviceId] = await Promise.all([
        getAccessToken(),
        getMobileDeviceId().catch(() => null),
      ]);
      if (token) {
        config.headers.Authorization = `Bearer ${token}`;
      }
      config.headers['X-App-Platform'] = 'mobile';
      if (deviceId) {
        config.headers['X-Mobile-Device-Id'] = deviceId;
      }
      // Allow up to 20s for GET requests on cloud-hosted Render/Supabase before failing
      if (
        String(config.method || 'get').toLowerCase() === 'get' &&
        (!config.timeout || config.timeout === 45000)
      ) {
        config.timeout = 20000;
      }
    } catch (e) {
      console.warn('Error reading token from SecureStore:', e);
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Response Interceptor: Handle 401 & Automatic Refresh
api.interceptors.response.use(
  async (response) => {
    notifyOfflineStatus(false);
    const resUrl = String(response?.config?.url || '');
    if (
      resUrl.includes('/auth/change-password/complete') &&
      response.data?.success &&
      (response.data?.token || response.data?.accessToken)
    ) {
      const freshToken = response.data.token || response.data.accessToken;
      const freshRefresh = response.data.refreshToken;
      await setAccessToken(freshToken).catch(() => {});
      if (freshRefresh) await setRefreshToken(freshRefresh).catch(() => {});
      api.defaults.headers.common.Authorization = `Bearer ${freshToken}`;
    }
    return response;
  },
  async (error) => {
    const originalRequest = error.config;

    // Any HTTP response from our backend confirms active internet & server connectivity
    if (error.response) {
      notifyOfflineStatus(false);
    }

    // Check for Account Deactivation / Company Suspension / Revoked Session
    const errCode = error.response?.data?.code;
    if (
      error.response?.status === 403 &&
      ['ACCOUNT_DEACTIVATED', 'COMPANY_SUSPENDED', 'SESSION_REVOKED'].includes(errCode)
    ) {
      await clearAuthSession();
      if (onSessionExpiredCallback) {
        onSessionExpiredCallback(
          error.response?.data?.message ||
            'Your session has ended. Please sign in again.'
        );
      }
      return Promise.reject(error);
    }

    // Do NOT intercept or refresh on authentication requests (login, refresh),
    // EXCEPT verify true offline state if request received no response.
    const reqUrl = String(originalRequest?.url || '');
    if (
      reqUrl.includes('/auth/employee/login') ||
      reqUrl.includes('/auth/login') ||
      reqUrl.includes('/auth/refresh-token') ||
      reqUrl.includes('/auth/portal/login')
    ) {
      if (!error.response && error.request && !axios.isCancel(error)) {
        const msg = String(error.message || '').toLowerCase();
        const isTimeout =
          error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT' || msg.includes('timeout');
        if (!isTimeout) {
          const isOnline = await checkInternetConnectivity();
          if (!isOnline) {
            error.isOffline = true;
            error.userMessage = OFFLINE_ERROR_MESSAGE;
            notifyOfflineStatus(true);
          } else {
            error.isOffline = false;
            error.userMessage = 'Unable to reach server right now. Please try again.';
          }
        }
      }
      return Promise.reject(error);
    }

    // 401 Unauthorized -> Attempt Refresh
    if (error.response?.status === 401 && !originalRequest._retry) {
      if (isRefreshing) {
        return new Promise((resolve, reject) => {
          failedQueue.push({ resolve, reject });
        })
          .then((token) => {
            originalRequest.headers.Authorization = `Bearer ${token}`;
            return api(originalRequest);
          })
          .catch((err) => Promise.reject(err));
      }

      originalRequest._retry = true;
      isRefreshing = true;

      let hadStoredSession = false;
      try {
        const [storedAccessToken, storedRefreshToken] = await Promise.all([
          getAccessToken(),
          getRefreshToken(),
        ]);
        hadStoredSession = Boolean(storedAccessToken || storedRefreshToken);

        if (!storedRefreshToken) {
          throw new Error('No refresh token available');
        }

        // Call refresh endpoint directly using clean axios instance
        const refreshResponse = await axios.post(
          `${API_URL}/auth/refresh-token`,
          { refreshToken: storedRefreshToken },
          { timeout: 45000 }
        );

        const newAccessToken = refreshResponse.data?.accessToken || refreshResponse.data?.token;
        const newRefreshToken = refreshResponse.data?.refreshToken;

        if (newAccessToken) {
          await setAccessToken(newAccessToken);
          if (newRefreshToken) await setRefreshToken(newRefreshToken);

          api.defaults.headers.common.Authorization = `Bearer ${newAccessToken}`;
          originalRequest.headers.Authorization = `Bearer ${newAccessToken}`;
          processQueue(null, newAccessToken);
          return api(originalRequest);
        } else {
          throw new Error('Invalid token response from server');
        }
        } catch (refreshErr) {
        processQueue(refreshErr, null);
        await clearAuthSession();
        // Never flash "Session expired" if the user was logged out / fresh install with no tokens
        const refreshErrCode = refreshErr.response?.data?.code;
        const kickoutMsg =
          refreshErr.response?.status === 403 &&
          ['ACCOUNT_DEACTIVATED', 'COMPANY_SUSPENDED', 'SESSION_REVOKED'].includes(refreshErrCode)
            ? refreshErr.response?.data?.message ||
              'Your session has ended. Please sign in again.'
            : 'Your session has expired. Please sign in again.';
        if (hadStoredSession && onSessionExpiredCallback) {
          onSessionExpiredCallback(kickoutMsg);
        }
        return Promise.reject(refreshErr);
      } finally {
        isRefreshing = false;
      }
    }

    // Network / Wi-Fi / Mobile data unreachable -> quickly retry idempotent GET once (including stalled Wi-Fi timeouts)
    // before probing, then require two-step confirmation before locking UI into OfflineScreen.
    if (!error.response && error.request && !axios.isCancel(error)) {
      const msg = String(error.message || '').toLowerCase();
      const isTimeout =
        error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT' || msg.includes('timeout');
      const method = String(originalRequest?.method || 'get').toLowerCase();
      const retryCount = Number(originalRequest?._networkRetryCount || 0);

      if (originalRequest && method === 'get' && retryCount === 0) {
        originalRequest._networkRetryCount = 1;
        await warmBackendConnection();
        return api(originalRequest);
      }

      if (!isTimeout) {
        const isOnline = await confirmOfflineConnectivity();
        if (isOnline) {
          if (originalRequest && method === 'get' && retryCount < 2) {
            originalRequest._networkRetryCount = retryCount + 1;
            await new Promise((resolve) => setTimeout(resolve, 350));
            return api(originalRequest);
          }
          error.isOffline = false;
          error.userMessage = 'Temporary server connection hiccup. Please try again.';
          notifyOfflineStatus(false);
        } else {
          error.isOffline = true;
          error.userMessage = OFFLINE_ERROR_MESSAGE;
          notifyOfflineStatus(true);
          const skipGlobalPopup =
            reqUrl.includes('/auth/employee/login') ||
            reqUrl.includes('/public/system-portal-config') ||
            Boolean(originalRequest?.skipOfflineAlert);

          if (!skipGlobalPopup && onNetworkErrorCallback && Date.now() - lastNetworkErrorAlertAt > 8000) {
            lastNetworkErrorAlertAt = Date.now();
            onNetworkErrorCallback(OFFLINE_ERROR_MESSAGE);
          }
        }
      }
    }

    return Promise.reject(error);
  }
);

/* -------------------------------------------------------------
   Authentication API
------------------------------------------------------------- */
export const employeeLogin = (credentials, maybePassword) => {
  let payload;
  if (typeof credentials === 'object' && credentials !== null) {
    payload = {
      employee_id: (credentials.employee_id || '').trim().toUpperCase(),
      password: credentials.password,
    };
  } else {
    payload = {
      employee_id: String(credentials || '').trim().toUpperCase(),
      password: maybePassword,
    };
  }
  return api.post('/auth/employee/login', payload, { timeout: 65000 });
};

export const employeeLogout = async () => {
  try {
    const refreshToken = await getRefreshToken();
    await api.post('/auth/logout', refreshToken ? { refreshToken } : {});
  } catch {
    // Ignore network errors on sign-out
  }
};

export const requestPasswordChange = (data) =>
  api.post('/auth/change-password/request', data);

export const completePasswordChange = (data) =>
  api.post('/auth/change-password/complete', data);

export const requestPasswordReset = (email) =>
  api.post('/auth/forgot-password', { email });

export const verifyResetOTP = (email, otp) =>
  api.post('/auth/verify-otp', { email, otp });

export const resetPassword = (email, otp, newPassword, confirmNewPassword) =>
  api.post('/auth/reset-password', { email, otp, newPassword, confirmNewPassword });

export const resendOTP = (email, purpose = 'password_reset') =>
  api.post('/auth/resend-otp', { email, purpose });

export const requestPinResetOtp = (employee_id) =>
  api.post('/auth/forgot-pin/request', { employee_id });

export const verifyPinResetOtp = (employee_id, otp) =>
  api.post('/auth/forgot-pin/verify', { employee_id, otp });

/* -------------------------------------------------------------
   Employee Profile API
------------------------------------------------------------- */
export const getMyProfile = () =>
  api.get('/employees/my-profile');

const postMultipart = async (path, formData, timeoutMs = 45000) => {
  const sendWithToken = (token) =>
    new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', `${API_URL}${path}`);
      xhr.timeout = timeoutMs;
      xhr.setRequestHeader('Accept', 'application/json');
      if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);
      xhr.onload = () => {
        let json = {};
        try {
          json = JSON.parse(xhr.responseText || '{}');
        } catch {
          json = {};
        }
        resolve({ status: xhr.status, ok: xhr.status >= 200 && xhr.status < 300, data: json });
      };
      xhr.onerror = () => reject(new Error('Network error while uploading. Please try again.'));
      xhr.ontimeout = () => {
        const tErr = new Error('Request timed out. Please try again.');
        tErr.code = 'ECONNABORTED';
        reject(tErr);
      };
      xhr.send(formData);
    });

  let token = await getAccessToken();
  let result = await sendWithToken(token);

  if (result.status === 401) {
    const refreshToken = await getRefreshToken();
    if (refreshToken) {
      const refreshRes = await axios
        .post(`${API_URL}/auth/refresh-token`, { refreshToken }, { timeout: 15000 })
        .catch(() => null);
      const newAccess = refreshRes?.data?.accessToken;
      if (newAccess) {
        await setAccessToken(newAccess);
        if (refreshRes?.data?.refreshToken) {
          await setRefreshToken(refreshRes.data.refreshToken);
        }
        result = await sendWithToken(newAccess);
      }
    }
  }

  if (!result.ok) {
    const err = new Error(result.data?.message || 'Upload failed.');
    err.response = { status: result.status, data: result.data };
    throw err;
  }
  return { data: result.data };
};

export const uploadProfilePhoto = (formData) =>
  postMultipart('/employees/photo', formData);

export const createProfileUpdateRequest = (payload) => {
  if (typeof FormData !== 'undefined' && payload instanceof FormData) {
    return postMultipart('/profile-update-requests', payload);
  }
  return api.post('/profile-update-requests', payload);
};

export const getMyProfileUpdateRequests = () =>
  api.get('/profile-update-requests/my-requests');

export const getMyProfileDraft = () =>
  api.get('/profile-update-requests/draft');

export const saveMyProfileDraft = (payload) =>
  api.put('/profile-update-requests/draft', payload);

/* -------------------------------------------------------------
   Mobile Dashboard API (Aggregated)
------------------------------------------------------------- */
export const getMobileDashboardData = () =>
  api.get('/mobile/dashboard', { timeout: 55000 });

export const getPinLockStatus = () =>
  api.get('/mobile/pin-lock/status');

export const recordPinLockAttempt = (success) =>
  api.post('/mobile/pin-lock/attempt', { success: Boolean(success) });

/* -------------------------------------------------------------
   Attendance API
------------------------------------------------------------- */
export const getTodayAttendance = () =>
  api.get('/attendance/today');

export const validateAttendanceLocation = async (data = {}) => {
  const deviceId = await getMobileDeviceId().catch(() => null);
  return api.post('/attendance/validate-location', {
    ...data,
    channel: 'mobile',
    device_id: deviceId,
  });
};

export const checkIn = async (data = {}) => {
  const deviceId = await getMobileDeviceId().catch(() => null);
  return api.post('/attendance/checkin', {
    ...data,
    channel: 'mobile',
    device_id: deviceId,
  });
};

export const checkOut = async (data = {}) => {
  const deviceId = await getMobileDeviceId().catch(() => null);
  return api.post('/attendance/checkout', {
    ...data,
    channel: 'mobile',
    device_id: deviceId,
  });
};

export const getMonthlyAttendance = (params) =>
  api.get('/attendance/monthly', { params });

/* -------------------------------------------------------------
   Holidays API
------------------------------------------------------------- */
export const getAllHolidays = () =>
  api.get('/holidays');

export const checkHolidayStatus = (date) =>
  api.get('/holidays/check', { params: { date } });

/* -------------------------------------------------------------
   Announcements API
------------------------------------------------------------- */
export const getActiveAnnouncements = () =>
  api.get('/announcements/active');

/* -------------------------------------------------------------
   Settings & Public Config API
------------------------------------------------------------- */
export const getSettings = () =>
  api.get('/settings');

export const getPublicStorageLimits = () =>
  api.get('/public/storage-limits');

export const getSystemPortalConfig = () =>
  api.get('/public/system-portal-config', { params: { _t: Date.now() } });

/* -------------------------------------------------------------
   Mobile Push Notifications API
------------------------------------------------------------- */
export const registerPushToken = (token) =>
  api.post('/mobile/notifications/register-token', { token });

export const removePushToken = () =>
  api.delete('/mobile/notifications/remove-token');

export const getMyNotifications = (params = {}) =>
  api.get('/mobile/notifications', { params });

export const markNotificationsRead = (payload = { all: true }) =>
  api.put('/mobile/notifications/read', payload);

export const getUnreadNotificationCount = () =>
  api.get('/mobile/notifications/unread-count');

export const getMyIdCard = () =>
  api.get('/mobile/id-card');

/* -------------------------------------------------------------
   Employee Requests API (Absent, Half-Day, Permission)
------------------------------------------------------------- */
export const getMyRequests = () =>
  api.get('/requests/my');

export const submitRequest = (payload) =>
  api.post('/requests', payload);

export const cancelRequest = (id, reason = '') =>
  api.post(`/requests/${id}/cancel`, { reason });

export const requestCancelApproved = (id, reason) =>
  api.post(`/requests/${id}/request-cancel`, { reason });

/* -------------------------------------------------------------
   Employee Monthly Payslip API
------------------------------------------------------------- */
export const getMyPayslip = (month, year) =>
  api.get('/mobile/payslip', { params: { month, year } });

export const getMyPayslipDownloadToken = (month, year) =>
  api.get('/mobile/payslip/download-token', { params: { month, year } });

export const getPermissionQuota = (month, year) =>
  api.get('/requests/permission-quota', { params: { month, year } });

export default api;
