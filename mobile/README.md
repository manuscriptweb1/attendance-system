# MTM Attendance — Mobile Application (React Native + Expo)

Production-grade cross-platform mobile client for the MTM Attendance & Workforce SaaS platform.

---

## 🚀 Connected Cloud Backend

The mobile application is directly configured to connect to the live production Render backend:

- **API Base URL**: `https://attendance-system-a7vq.onrender.com/api`
- **Environment Config**: Defined in `.env` (`EXPO_PUBLIC_API_URL`)
- **Authentication**: JWT Bearer token with automatic refresh token rotation (`/api/auth/refresh-token`)
- **Storage**: Hardware-backed AES-256 encrypted storage via Android Keystore / iOS Keychain (`expo-secure-store`)

---

## 📱 How to Run & Test on Your Mobile Phone

You can test this app immediately on your physical Android or iPhone in less than 2 minutes using **Expo Go** (no USB cable or Android Studio required!).

### Step 1: Install Expo Go on your Phone
- **Android**: Download **Expo Go** from [Google Play Store](https://play.google.com/store/apps/details?id=host.exp.exponent)
- **iOS**: Download **Expo Go** from [Apple App Store](https://apps.apple.com/app/expo-go/id982107779)

### Step 2: Start the Expo Development Server
In your computer's terminal:
```bash
cd C:\Mushraf\Project\project-attendance\mobile
npx expo start
```
*(Or use tunnel mode if your phone and computer are on different Wi-Fi networks: `npx expo start --tunnel`)*

### Step 3: Open the App on Your Phone
1. **Android**: Open the **Expo Go** app on your phone and tap **"Scan QR Code"**, then scan the QR code displayed in your computer terminal.
2. **iPhone**: Open the default **Camera** app and scan the QR code, then tap the prompt to open in Expo Go.
3. The app will bundle and load directly on your phone with live Fast Refresh!

---

## 📦 How to Build Standalone APK (Android Installable File)

If you want to generate a standalone `.apk` file that you or your employees can install directly on any Android phone without Expo Go:

1. Install EAS CLI globally (if not already installed):
   ```bash
   npm install -g eas-cli
   ```
2. Log in to your free Expo account:
   ```bash
   eas login
   ```
3. Configure EAS Build:
   ```bash
   eas build:configure
   ```
4. Build the installable APK:
   ```bash
   eas build -p android --profile preview
   ```
5. Expo Cloud will compile the native Android binary and provide a direct download link / QR code to download the `.apk` file directly onto your phone!

---

## 📂 Project Architecture

```text
mobile/
├── app/                      # Expo Router (file-based navigation)
│   ├── (auth)/
│   │   ├── _layout.jsx       # Auth stack navigation
│   │   └── login.jsx         # Sign in screen with biometrics & error handling
│   ├── (tabs)/
│   │   ├── _layout.jsx       # Bottom tab bar (Home, Attendance, Requests, Holidays, Profile)
│   │   ├── index.jsx         # Home / Dashboard
│   │   ├── attendance.jsx    # Attendance check-in/out & monthly history
│   │   ├── requests.jsx      # Leave, permission & technical support requests
│   │   ├── holidays.jsx      # Company holiday calendar
│   │   └── profile.jsx       # Full Employee Profile & Update Requests
│   └── _layout.jsx           # Root layout with AuthProvider & safe areas
├── components/
│   └── ui/                   # Flat 2D Badges, Cards, Inputs, Buttons
├── constants/
│   └── colors.js             # Shared Slate & Semantic color palette
├── context/
│   └── AuthContext.jsx       # Authentication state, login, logout, biometrics
├── services/
│   └── api.js                # Axios client with auto-refresh interceptors
└── utils/
    ├── formatTime.js         # Mandatory 12-hour format utility
    ├── dateUtils.js          # Tenure and date helpers
    ├── storageUrl.js         # Cloudflare R2 proxy URL resolver
    └── secureStorage.js      # AES-256 secure storage wrapper
```

---

## 🔑 Key Features Implemented

1. **Hardware Biometrics**: Local fingerprint and Face ID login integration.
2. **Employee Profile (Phase 1 & 2 Focus)**:
   - Full personal, employment, and KYC document status display.
   - Profile photo upload directly from mobile gallery/camera.
   - Official Profile Update Request flow to HR.
   - Dynamic tenure breakdown and remaining paid leave balance.
3. **Attendance**: 
   - Instant Check-In & Check-Out with live time display.
   - Working hours and monthly attendance summary.
4. **Leave & Requests**:
   - Submit Leave, Half Day, Paid Leave, Permission, and Tech Support.
   - Track request status by tracking number.
5. **Holidays**:
   - Company holiday calendar with distinct 2D badges for Government and Office holidays.
