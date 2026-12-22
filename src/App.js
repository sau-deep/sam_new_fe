import { profileAccess } from "./utils/profileAccess";
import { useEffectiveNetworkStatus } from "./utils/networkState";
import { isSurveyorAccount } from "./utils/surveyorAccount";
import { Suspense, lazy, useState, useEffect } from "react";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";

import { ConfigProvider, Spin } from "antd";
import { LocalizationProvider } from "@mui/x-date-pickers/LocalizationProvider";
import { AdapterDayjs } from "@mui/x-date-pickers/AdapterDayjs";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { FormConfigProvider } from "./context/FormConfigContext";
import { UpdateProvider } from "./context/UpdateContext";
import FormLocationPrefetch from "./components/FormLocationPrefetch";
import api from "./services/axiosInstance";
import { antdTheme } from "./theme/unicef";
import AppLayout from "./components/layout/AppLayout";
import { ROLES } from "./config";

const webRoutes = process.env.REACT_APP_SURVEYOR_ONLY === "true" ? null : require("./WebOnlyRoutes");

// Lazy load pages for code splitting
const Login = lazy(() => import("./pages/auth/Login"));
const SurveyHome = lazy(() => import("./pages/surveys/SurveyHome"));
const MyIssues = lazy(() => import("./pages/notifications/MyIssues"));
const RecordSearchEdit = lazy(() => import("./pages/survey/RecordSearchEdit"));
const ResourceMaterials = lazy(() => import("./pages/resources/ResourceMaterials"));
const Profile = lazy(() => import("./pages/profile/Profile"));
const RoutineMonitoring = lazy(() => import("./pages/survey/RoutineMonitoring"));
const HouseHold = lazy(() => import("./pages/survey/HouseHold"));
const BiAnnual = lazy(() => import("./pages/survey/BiAnnual"));
const Followup = lazy(() => import("./pages/survey/Followup"));
const MySubmissions = lazy(() => import("./pages/surveys/MySubmissions"));
const PrivacyPolicy = lazy(() => import("./pages/legal/PrivacyPolicy"));

function OnlineProfile() {
  const network = useEffectiveNetworkStatus();
  const { isOfflineMode } = useAuth();
  const access = profileAccess(network, isOfflineMode());
  if (access === "offline") return <Navigate to="/surveys" replace />;
  return access === "online" ? <Profile /> : null;
}

const PageLoader = () => (
  <div style={{ display: "flex", justifyContent: "center", alignItems: "center", height: "60vh" }}>
    <Spin size="large" tip="Loading..." />
  </div>
);

function ProtectedRoute({ children, roles = [] }) {
  const { user, loading, hasRole, logout } = useAuth();
  if (loading) return <PageLoader />;
  if (!user) return <Navigate to="/auth/login" replace />;
  if (!webRoutes && !isSurveyorAccount(user.roles)) {
    return <div><h2>Surveyor account required</h2><button onClick={logout}>Sign out</button></div>;
  }
  if (roles.length > 0 && !roles.some((r) => hasRole(r))) {
    return <Navigate to="/unauthorized" replace />;
  }
  return children;
}

// FormGuard makes its OWN direct API call on every visit rather than reading
// from the shared context.  This eliminates an entire class of bugs where:
//   • setFormConfig() and setChecking(false) land in different React render
//     batches, so FormGuard evaluates the old context value.
//   • The shared context hasn't finished its own fetch yet when the guard
//     first renders.
//   • The backend returns the config as an already-parsed Object that the
//     context's JSON.parse() would have thrown on.
function FormGuard({ formKey, children }) {
  // "checking" → waiting for backend  |  "allowed" → open  |  "blocked" → redirect
  const [status, setStatus] = useState("checking");

  useEffect(() => {
    let cancelled = false;

    api
      .get("/bel/config/form_config", {
        noCache: true,
        // Weak field signal must not hold the form behind a spinner: fall back to
        // the stored config quickly (the shared client waits up to an hour).
        timeout: 8000,
        headers: { "Cache-Control": "no-cache", Pragma: "no-cache" },
      })
      .then((res) => {
        if (cancelled) return;
        const raw = res.data?.data;

        // No config key in DB yet → all forms are enabled by default
        if (raw == null) { setStatus("allowed"); return; }

        // Handle both a JSON string and a pre-parsed object (defensive)
        let config;
        try {
          config = typeof raw === "string" ? JSON.parse(raw) : raw;
        } catch {
          config = {};
        }

        // Treat missing key (undefined / true) as enabled; only explicit
        // false blocks access.
        setStatus(config[formKey] === false ? "blocked" : "allowed");
      })
      .catch(() => {
        if (cancelled) return;
        // Backend unreachable — fall back to localStorage so a previously
        // confirmed disabled form is still blocked even when offline.
        try {
          const stored = JSON.parse(localStorage.getItem("formConfig") || "{}");
          setStatus(stored[formKey] === false ? "blocked" : "allowed");
        } catch {
          setStatus("allowed"); // safe default: show form, don't silently block
        }
      });

    return () => { cancelled = true; };
  }, [formKey]);

  if (status === "checking") return <PageLoader />;
  if (status === "blocked") return <Navigate to="/surveys" replace />;
  return children;
}

function RoleRedirect() {
  const { user, loading, isAdmin, isUnicef, isStateAdmin, isSurveyor } = useAuth();
  if (loading) return <PageLoader />;
  if (!user) return <Navigate to="/auth/login" replace />;
  if (isAdmin()) return <Navigate to="/dashboard/admin" replace />;
  if (isUnicef()) return <Navigate to="/dashboard/unicef" replace />;
  if (isStateAdmin()) return <Navigate to="/dashboard/state" replace />;
  if (isSurveyor()) return <Navigate to="/surveys" replace />;
  return <Navigate to="/surveys" replace />;
}

function Unauthorized() {
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", height: "60vh" }}>
      <div style={{ fontSize: 64, marginBottom: 16 }}>🚫</div>
      <h2 style={{ color: "#002147" }}>Access Denied</h2>
      <p style={{ color: "#6B7280" }}>You don't have permission to view this page.</p>
    </div>
  );
}

function AppRoutes() {
  const ALL_ROLES = [ROLES.ADMIN, ROLES.UNICEF, ROLES.IEG, ROLES.STATE, ROLES.SURVEYOR];

  return (
    <Suspense fallback={<PageLoader />}>
      <Routes>
        {/* Public */}
        <Route path="/auth/login" element={<Login />} />
        <Route path="/privacy-policy" element={<PrivacyPolicy />} />
        <Route path="/unauthorized" element={<Unauthorized />} />

        {webRoutes?.publicRoutes()}

        {/* Protected — with layout */}
        <Route element={<ProtectedRoute roles={ALL_ROLES}><AppLayout /></ProtectedRoute>}>
          {/* Root redirect */}
          <Route index element={<RoleRedirect />} />

          {webRoutes?.protectedRoutes(ProtectedRoute)}

          {/* Surveys */}
          <Route path="/surveys" element={<SurveyHome />} />
          {/* Legacy completion redirect used by older bundles/APKs (audit A12). */}
          <Route path="/survey/list" element={<Navigate to="/surveys" replace />} />
          <Route path="/surveys/record-edit" element={
            <ProtectedRoute roles={ALL_ROLES}><RecordSearchEdit /></ProtectedRoute>
          } />
          <Route path="/surveys/routine-monitoring" element={
            <ProtectedRoute roles={ALL_ROLES}>
              <FormGuard formKey="ROUTINE_MONITORING"><RoutineMonitoring /></FormGuard>
            </ProtectedRoute>
          } />
          <Route path="/surveys/household" element={
            <ProtectedRoute roles={ALL_ROLES}>
              <FormGuard formKey="HOUSE_HOLD"><HouseHold /></FormGuard>
            </ProtectedRoute>
          } />
          <Route path="/surveys/biannual" element={
            <ProtectedRoute roles={ALL_ROLES}>
              <FormGuard formKey="BI_ANNUAL"><BiAnnual /></FormGuard>
            </ProtectedRoute>
          } />
          <Route path="/surveys/followup" element={
            <ProtectedRoute roles={ALL_ROLES}>
              <FormGuard formKey="FOLLOWUP"><Followup /></FormGuard>
            </ProtectedRoute>
          } />

          <Route path="/notifications/my-issues" element={
            <ProtectedRoute roles={[ROLES.SURVEYOR]}><MyIssues /></ProtectedRoute>
          } />

          {/* Resources */}
          <Route path="/resources" element={<ResourceMaterials />} />

          {/* Surveyor submissions */}
          <Route path="/surveys/my-submissions" element={
            <ProtectedRoute roles={ALL_ROLES}><MySubmissions /></ProtectedRoute>
          } />

          {/* Profile */}
          <Route path="/profile" element={
            <ProtectedRoute roles={ALL_ROLES}><OnlineProfile /></ProtectedRoute>
          } />

          {/* Catch-all */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </Suspense>
  );
}

export default function App() {
  return (
    <BrowserRouter basename={process.env.PUBLIC_URL || ""}>
      <LocalizationProvider dateAdapter={AdapterDayjs}>
        <ConfigProvider theme={antdTheme}>
          <AuthProvider>
            <UpdateProvider>
            <FormConfigProvider>
              <FormLocationPrefetch />
              <AppRoutes />
            </FormConfigProvider>
            </UpdateProvider>
          </AuthProvider>
        </ConfigProvider>
      </LocalizationProvider>
    </BrowserRouter>
  );
}
