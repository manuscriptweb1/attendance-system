import React, { lazy, Suspense, useEffect, useState } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useNavigate, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AdminThemeProvider } from './context/AdminThemeContext';
import { AdminSidebarProvider } from './context/AdminSidebarContext';
import Loader from './components/Loader';
import LogoutWarningDialog from './components/LogoutWarningDialog';
import GlobalErrorDialog from './components/GlobalErrorDialog';
import AdminAssistantBot from './components/AdminAssistantBot';
import NetworkAndServerStatus from './components/NetworkAndServerStatus';

// Public Pages
const LandingPage = lazy(() => import('./pages/LandingPage'));
const AboutPage = lazy(() => import('./pages/AboutPage'));
const FeaturesPage = lazy(() => import('./pages/FeaturesPage'));
const FAQPage = lazy(() => import('./pages/FAQPage'));
const ContactPage = lazy(() => import('./pages/ContactPage'));
const PrivacyPolicyPage = lazy(() => import('./pages/PrivacyPolicyPage'));
const TermsAndConditionsPage = lazy(() => import('./pages/TermsAndConditionsPage'));
const SupportPage = lazy(() => import('./pages/SupportPage'));
const PublicEmployeeInfo = lazy(() => import('./pages/PublicEmployeeInfo'));
const NotFoundPage = lazy(() => import('./pages/NotFoundPage'));
const OfflinePage = lazy(() => import('./pages/OfflinePage'));
const ServerDownPage = lazy(() => import('./pages/ServerDownPage'));
const InternalErrorPage = lazy(() => import('./pages/InternalErrorPage'));
const SessionExpiredPage = lazy(() => import('./pages/SessionExpiredPage'));
const AccessDeniedPage = lazy(() => import('./pages/AccessDeniedPage'));
const LocationUnavailablePage = lazy(() => import('./pages/LocationUnavailablePage'));
const MaintenanceModePage = lazy(() => import('./pages/MaintenanceModePage'));

// Auth Pages
const AdminLogin = lazy(() => import('./pages/AdminLogin'));
const EmployeeLogin = lazy(() => import('./pages/EmployeeLogin'));
const ForgotPassword = lazy(() => import('./pages/ForgotPassword'));

// Admin Pages
const AdminDashboard = lazy(() => import('./pages/AdminDashboard'));
const AdminEmployees = lazy(() => import('./pages/AdminEmployees'));
const AdminEmployeeProfile = lazy(() => import('./pages/AdminEmployeeProfile'));
const AdminDepartments = lazy(() => import('./pages/AdminDepartments'));
const AdminAttendance = lazy(() => import('./pages/AdminAttendance'));
const AdminSettings = lazy(() => import('./pages/AdminSettings'));
const AdminManage = lazy(() => import('./pages/AdminManage'));
const AdminManagement = lazy(() => import('./pages/AdminManagement'));
const AdminHolidays = lazy(() => import('./pages/AdminHolidays'));
const AdminManualAttendance = lazy(() => import('./pages/AdminManualAttendance'));
const AdminAbsentReasons = lazy(() => import('./pages/AdminAbsentReasons'));
const AdminPaidLeave = lazy(() => import('./pages/AdminPaidLeave'));
const AdminOTPSettings = lazy(() => import('./pages/AdminOTPSettings'));
const AdminSecurityLogs = lazy(() => import('./pages/AdminSecurityLogs'));
const AdminTrustedDevices = lazy(() => import('./pages/AdminTrustedDevices'));
const AdminActivityLogs = lazy(() => import('./pages/AdminActivityLogs'));
const AdminPayroll = lazy(() => import('./pages/AdminPayroll'));
const AdminExpenses = lazy(() => import('./pages/AdminExpenses'));
const AdminPermissions = lazy(() => import('./pages/AdminPermissions'));
const AdminReports = lazy(() => import('./pages/AdminReports'));
const AdminDatabaseMonitor = lazy(() => import('./pages/AdminDatabaseMonitor'));
const DeveloperTestingSandbox = lazy(() => import('./pages/DeveloperTestingSandbox'));
const AdminOfferLetters = lazy(() => import('./pages/AdminOfferLetters'));
const AdminEmployeeRequests = lazy(() => import('./pages/AdminEmployeeRequests'));
const AdminAnnouncements = lazy(() => import('./pages/AdminAnnouncements'));
const EmployeeProfileEditShare = lazy(() => import('./pages/EmployeeProfileEditShare'));
const SharedEmployeeProfile = lazy(() => import('./pages/SharedEmployeeProfile'));
const EmployeeOnboardingForm = lazy(() => import('./pages/EmployeeOnboardingForm'));
const AdminSmartAttendance = lazy(() => import('./pages/AdminSmartAttendance'));
// Smart Attendance: HR Scanner mobile app (PWA) & entrance kiosk
const HrScannerApp = lazy(() => import('./pages/scanner/HrScannerApp'));
const KioskPage = lazy(() => import('./pages/scanner/KioskPage'));
const MobileAppDownload = lazy(() => import('./pages/MobileAppDownload'));

// Employee Pages
const EmployeeDashboard = lazy(() => import('./pages/EmployeeDashboard'));
const EmployeeAttendance = lazy(() => import('./pages/EmployeeAttendance'));
const EmployeeProfile = lazy(() => import('./pages/EmployeeProfile'));
const ChangePassword = lazy(() => import('./pages/ChangePassword'));

// Protected Route Component with custom logout warning dialog
const ProtectedRoute = ({ children, requiredRole, requiredPageKey }) => {
  const { isAuthenticated, loading, logout, hasPageAccess, isAdmin, isHr, isEmployee } = useAuth();
  const navigate = useNavigate();
  const [showLogoutDialog, setShowLogoutDialog] = useState(false);

  useEffect(() => {
    if (isAuthenticated) {
      const handleBeforeUnload = (e) => {
        e.preventDefault();
        e.returnValue = 'Are you sure you want to leave? Please logout properly.';
        return 'Are you sure you want to leave? Please logout properly.';
      };

      window.addEventListener('beforeunload', handleBeforeUnload);

      return () => {
        window.removeEventListener('beforeunload', handleBeforeUnload);
      };
    }
  }, [isAuthenticated]);

  useEffect(() => {
    if (isAuthenticated) {
      const handleKeyDown = (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key === 'w') {
          e.preventDefault();
          setShowLogoutDialog(true);
        }
      };

      window.addEventListener('keydown', handleKeyDown);

      return () => {
        window.removeEventListener('keydown', handleKeyDown);
      };
    }
  }, [isAuthenticated]);

  const handleLogout = async () => {
    try {
      await logout();
      setShowLogoutDialog(false);
      navigate('/admin/login');
    } catch (error) {
      console.error('Logout error:', error);
    }
  };

  if (loading) {
    return <Loader />;
  }

  if (!isAuthenticated) {
    return <Navigate to="/admin/login" replace />;
  }

  if (requiredRole === 'admin' && !isAdmin && !(['profile_update_requests', 'announcements'].includes(requiredPageKey) && isHr)) {
    return <AccessDeniedPage message="You need administrator privileges to access this portal." />;
  }

  if (requiredRole === 'employee' && !isEmployee) {
    return <AccessDeniedPage message="You need employee credentials to access this portal." />;
  }

  if (requiredRole === 'admin' && requiredPageKey && !hasPageAccess(requiredPageKey) && !(['profile_update_requests', 'announcements'].includes(requiredPageKey) && (isAdmin || isHr))) {
    return <AccessDeniedPage pageKey={requiredPageKey} />;
  }

  return (
    <>
      {children}
      <LogoutWarningDialog
        isOpen={showLogoutDialog}
        onClose={() => setShowLogoutDialog(false)}
        onConfirm={handleLogout}
      />
    </>
  );
};

// Public Route Component (redirect if already logged in)
const PublicRoute = ({ children }) => {
  const { isAuthenticated, loading, isAdmin, isEmployee, getDefaultAdminRoute } = useAuth();

  if (loading) {
    return <Loader />;
  }

  if (isAuthenticated) {
    if (isAdmin) {
      return <Navigate to={getDefaultAdminRoute ? getDefaultAdminRoute() : "/admin/dashboard"} replace />;
    } else if (isEmployee) {
      return <Navigate to="/employee/dashboard" replace />;
    }
  }

  return children;
};

// ScrollToTop Component
const ScrollToTop = () => {
  const { pathname, hash } = useLocation();
  useEffect(() => {
    if (!hash) {
      window.scrollTo(0, 0);
    }
  }, [pathname, hash]);
  return null;
};

function App() {
  return (
    <AuthProvider>
      <AdminThemeProvider>
        <Router future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
          <AdminSidebarProvider>
            <ScrollToTop />
            <NetworkAndServerStatus>
            <Suspense fallback={<Loader />}>
              <AdminAssistantBot />
            <GlobalErrorDialog />
            <Routes>
              {/* Public Pages */}
              <Route path="/" element={<LandingPage />} />
              <Route path="/about" element={<AboutPage />} />
              <Route path="/features" element={<FeaturesPage />} />
              <Route path="/faq" element={<FAQPage />} />
              <Route path="/contact" element={<ContactPage />} />
              <Route path="/privacy-policy" element={<PrivacyPolicyPage />} />
              <Route path="/terms-and-conditions" element={<TermsAndConditionsPage />} />
              <Route path="/support" element={<SupportPage />} />
              <Route path="/public/employee-info" element={<PublicEmployeeInfo />} />
              <Route path="/public/employee" element={<PublicEmployeeInfo />} />
              <Route path="/public/employee/:employeeId" element={<PublicEmployeeInfo />} />
              <Route path="/mobile/app" element={<MobileAppDownload />} />
              
              {/* System Error & Status Pages */}
              <Route path="/404" element={<NotFoundPage />} />
              <Route path="/offline" element={<OfflinePage />} />
              <Route path="/server-down" element={<ServerDownPage />} />
              <Route path="/server-error" element={<ServerDownPage />} />
              <Route path="/500" element={<InternalErrorPage />} />
              <Route path="/internal-error" element={<InternalErrorPage />} />
              <Route path="/session-expired" element={<SessionExpiredPage />} />
              <Route path="/access-denied" element={<AccessDeniedPage />} />
              <Route path="/403" element={<AccessDeniedPage />} />
              <Route path="/location-unavailable" element={<LocationUnavailablePage />} />
              <Route path="/gps-unavailable" element={<LocationUnavailablePage />} />
              <Route path="/maintenance" element={<MaintenanceModePage />} />
              <Route path="/maintenance-mode" element={<MaintenanceModePage />} />

              {/* Auth Pages */}
              <Route
                path="/admin"
                element={
                  <PublicRoute>
                    <AdminLogin />
                  </PublicRoute>
                }
              />
              <Route
                path="/admin/login"
                element={
                  <PublicRoute>
                    <AdminLogin />
                  </PublicRoute>
                }
              />
              <Route
                path="/employee/login"
                element={
                  <PublicRoute>
                    <EmployeeLogin />
                  </PublicRoute>
                }
              />
              <Route
                path="/forgot-password"
                element={
                  <PublicRoute>
                    <ForgotPassword />
                  </PublicRoute>
                }
              />

              {/* Smart Attendance – HR Scanner app (HR role only) & kiosk */}
              <Route path="/scanner" element={<HrScannerApp />} />
              <Route path="/scanner/*" element={<HrScannerApp />} />
              <Route path="/kiosk" element={<KioskPage />} />

              {/* Admin Protected Routes */}
              <Route
                path="/admin/access-denied"
                element={
                  <ProtectedRoute requiredRole="admin">
                    <AccessDeniedPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/dashboard"
                element={<ProtectedRoute requiredRole="admin" requiredPageKey="dashboard"><AdminDashboard /></ProtectedRoute>}
              />
              <Route
                path="/admin/employees"
                element={<ProtectedRoute requiredRole="admin" requiredPageKey="employees"><AdminEmployees /></ProtectedRoute>}
              />
              <Route
                path="/admin/employees/:id"
                element={<ProtectedRoute requiredRole="admin" requiredPageKey="employees"><AdminEmployeeProfile /></ProtectedRoute>}
              />
              <Route
                path="/admin/smart-attendance"
                element={<ProtectedRoute requiredRole="admin" requiredPageKey="attendance_scanner"><AdminSmartAttendance /></ProtectedRoute>}
              />
              <Route
                path="/admin/offer-letters"
                element={<ProtectedRoute requiredRole="admin" requiredPageKey="offer_letters"><AdminOfferLetters /></ProtectedRoute>}
              />
              <Route
                path="/admin/employee-requests"
                element={<ProtectedRoute requiredRole="admin" requiredPageKey="profile_update_requests"><AdminEmployeeRequests /></ProtectedRoute>}
              />
              <Route
                path="/admin/announcements"
                element={<ProtectedRoute requiredRole="admin" requiredPageKey="announcements"><AdminAnnouncements /></ProtectedRoute>}
              />
              <Route
                path="/employee/profile-edit/:token"
                element={<EmployeeProfileEditShare />}
              />
              <Route
                path="/shared/employee-profile/:token"
                element={<SharedEmployeeProfile />}
              />
              <Route
                path="/onboarding/:token"
                element={<EmployeeOnboardingForm />}
              />
              <Route
                path="/admin/departments"
                element={<ProtectedRoute requiredRole="admin" requiredPageKey="departments"><AdminDepartments /></ProtectedRoute>}
              />
              <Route
                path="/admin/attendance"
                element={<ProtectedRoute requiredRole="admin" requiredPageKey="attendance"><AdminAttendance /></ProtectedRoute>}
              />
              <Route
                path="/admin/settings"
                element={<ProtectedRoute requiredRole="admin" requiredPageKey="settings"><AdminSettings /></ProtectedRoute>}
              />
              <Route
                path="/admin/manage"
                element={<ProtectedRoute requiredRole="admin" requiredPageKey="manage"><AdminManage /></ProtectedRoute>}
              />
              <Route
                path="/admin/management"
                element={<ProtectedRoute requiredRole="admin" requiredPageKey="admin_management"><AdminManagement /></ProtectedRoute>}
              />
              <Route
                path="/admin/holidays"
                element={<ProtectedRoute requiredRole="admin" requiredPageKey="holidays"><AdminHolidays /></ProtectedRoute>}
              />
              <Route
                path="/admin/manual-attendance"
                element={<ProtectedRoute requiredRole="admin" requiredPageKey="manual_attendance"><AdminManualAttendance /></ProtectedRoute>}
              />
              <Route
                path="/admin/absent-reasons"
                element={<ProtectedRoute requiredRole="admin" requiredPageKey="absent_reasons"><AdminAbsentReasons /></ProtectedRoute>}
              />
              <Route
                path="/admin/paid-leaves"
                element={<ProtectedRoute requiredRole="admin" requiredPageKey="absent_reasons"><AdminPaidLeave /></ProtectedRoute>}
              />
              <Route
                path="/admin/otp-settings"
                element={<ProtectedRoute requiredRole="admin" requiredPageKey="otp_settings"><AdminOTPSettings /></ProtectedRoute>}
              />
              <Route
                path="/admin/security-logs"
                element={<ProtectedRoute requiredRole="admin" requiredPageKey="security_logs"><AdminSecurityLogs /></ProtectedRoute>}
              />
              <Route
                path="/admin/database-monitor"
                element={<ProtectedRoute requiredRole="admin" requiredPageKey="database_monitor"><AdminDatabaseMonitor /></ProtectedRoute>}
              />
              <Route
                path="/admin/trusted-devices"
                element={<ProtectedRoute requiredRole="admin" requiredPageKey="trusted_devices"><AdminTrustedDevices /></ProtectedRoute>}
              />
              <Route
                path="/admin/activity-logs"
                element={<ProtectedRoute requiredRole="admin" requiredPageKey="activity_logs"><AdminActivityLogs /></ProtectedRoute>}
              />
              <Route
                path="/admin/payroll"
                element={<ProtectedRoute requiredRole="admin" requiredPageKey="payroll"><AdminPayroll /></ProtectedRoute>}
              />
              <Route
                path="/admin/expenses"
                element={<ProtectedRoute requiredRole="admin" requiredPageKey="expenses"><AdminExpenses /></ProtectedRoute>}
              />
              <Route
                path="/admin/permissions"
                element={<ProtectedRoute requiredRole="admin" requiredPageKey="permissions"><AdminPermissions /></ProtectedRoute>}
              />
              <Route
                path="/admin/reports"
                element={<ProtectedRoute requiredRole="admin" requiredPageKey="reports"><AdminReports /></ProtectedRoute>}
              />
              <Route
                path="/admin/developer-testing"
                element={<DeveloperTestingSandbox />}
              />

              {/* Employee Protected Routes */}
              <Route
                path="/employee/dashboard"
                element={
                  <ProtectedRoute requiredRole="employee">
                    <EmployeeDashboard />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/employee/attendance"
                element={
                  <ProtectedRoute requiredRole="employee">
                    <EmployeeAttendance />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/employee/profile"
                element={
                  <ProtectedRoute requiredRole="employee">
                    <EmployeeProfile />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/employee/change-password"
                element={
                  <ProtectedRoute requiredRole="employee">
                    <ChangePassword />
                  </ProtectedRoute>
                }
              />

              {/* 404 Route */}
              <Route path="*" element={<NotFoundPage />} />
            </Routes>
          </Suspense>
          </NetworkAndServerStatus>
          </AdminSidebarProvider>
        </Router>
      </AdminThemeProvider>
    </AuthProvider>
  );
}

export default App;
