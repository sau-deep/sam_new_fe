import { lazy } from "react";
import { Route } from "react-router-dom";
import { ROLES } from "./config";
import BELSurveyPage from './bel/pages/BELSurveyPage';
import BELAdminPage from './bel/pages/BELAdminPage';
import BELScanQRPage from './bel/pages/BELScanQRPage';
import BELWalkInAdminPage from './bel/pages/BELWalkInAdminPage';
import BELRankPage from './bel/pages/BELRankPage';
import BELPasswordProtection from './bel/components/BELPasswordProtection';
const AdminDashboard = lazy(() => import("./pages/dashboards/AdminDashboard"));
const UnicefDashboard = lazy(() => import("./pages/dashboards/UnicefDashboard"));
const StateDashboard = lazy(() => import("./pages/dashboards/StateDashboard"));
const UserManagement = lazy(() => import("./pages/users/UserManagement"));
const RMCAnalytics = lazy(() => import("./pages/analytics/RMCAnalytics"));
const Notifications = lazy(() => import("./pages/notifications/Notifications"));
const ReportIssue = lazy(() => import("./pages/notifications/ReportIssue"));
const DataExport = lazy(() => import("./pages/data/DataExport"));
const KeyIndicatorDashboard = lazy(() => import("./pages/dashboards/KeyIndicatorDashboard"));
const AuditLogs = lazy(() => import("./pages/audit/AuditLogs"));
const StateWiseSummary = lazy(() => import("./pages/data/StateWiseSummary"));
const ResponseSummary = lazy(() => import("./pages/data/ResponseSummary"));
const CompleteResponse = lazy(() => import("./pages/data/CompleteResponse"));
const Settings = lazy(() => import("./pages/settings/Settings"));
const VillageManagement = lazy(() => import("./pages/locations/VillageManagement"));
const FormLocationManagement = lazy(() => import("./pages/forms/FormLocationManagement"));
const HouseholdChildList = lazy(() => import("./pages/data/HouseholdChildList"));
const ADMIN_ROLES = [ROLES.ADMIN];
const VIEWER_ROLES = [ROLES.ADMIN, ROLES.UNICEF, ROLES.IEG, ROLES.STATE];
const MANAGE_ROLES = [ROLES.ADMIN, ROLES.STATE];

export function publicRoutes() {
  return (<>
        {/* BEL Survey Routes */}
        <Route path="/bel/survey" element={<BELSurveyPage />} />
        <Route path="/bel/admin" element={
          <BELPasswordProtection>
            <BELAdminPage />
          </BELPasswordProtection>
        } />
        <Route path="/bel/scanqr" element={<BELScanQRPage />} />
        <Route path="/bel/walkin-admin" element={<BELWalkInAdminPage />} />
        <Route path="/bel/scanrank" element={<BELRankPage />} />

  </>);
}

export function protectedRoutes(ProtectedRoute) {
  return (<>
          {/* Dashboards */}
          <Route path="/dashboard/admin" element={
            <ProtectedRoute roles={[ROLES.ADMIN, ROLES.IEG]}>
              <AdminDashboard />
            </ProtectedRoute>
          } />
          <Route path="/dashboard/unicef" element={
            <ProtectedRoute roles={[ROLES.UNICEF, ROLES.ADMIN, ROLES.IEG]}>
              <UnicefDashboard />
            </ProtectedRoute>
          } />
          <Route path="/dashboard/state" element={
            <ProtectedRoute roles={[ROLES.STATE, ROLES.ADMIN]}>
              <StateDashboard />
            </ProtectedRoute>
          } />

          {/* Analytics */}
          <Route path="/analytics/rmc" element={
            <ProtectedRoute roles={[ROLES.ADMIN, ROLES.UNICEF, ROLES.IEG]}><RMCAnalytics /></ProtectedRoute>
          } />
          <Route path="/analytics/key-indicators" element={
            <ProtectedRoute roles={VIEWER_ROLES}><KeyIndicatorDashboard /></ProtectedRoute>
          } />
          {/* /analytics/state-wise removed — state filtering is built into RMC Analytics */}

          {/* Users */}
          <Route path="/users/surveyors" element={
            <ProtectedRoute roles={MANAGE_ROLES}><UserManagement /></ProtectedRoute>
          } />
          <Route path="/users/state-admins" element={
            <ProtectedRoute roles={ADMIN_ROLES}><UserManagement /></ProtectedRoute>
          } />

          {/* Notifications */}
          <Route path="/notifications" element={
            <ProtectedRoute roles={[ROLES.ADMIN, ROLES.IEG]}><Notifications /></ProtectedRoute>
          } />
          <Route path="/notifications/report-issue" element={
            <ProtectedRoute roles={[ROLES.ADMIN, ROLES.IEG]}><ReportIssue /></ProtectedRoute>
          } />
          {/* Data Export — form-specific sub routes */}
          <Route path="/data/export" element={
            <ProtectedRoute roles={VIEWER_ROLES}><DataExport /></ProtectedRoute>
          } />
          <Route path="/data/export/rmc" element={
            <ProtectedRoute roles={VIEWER_ROLES}><DataExport defaultForm="rmc" /></ProtectedRoute>
          } />
          <Route path="/data/export/household" element={
            <ProtectedRoute roles={VIEWER_ROLES}><DataExport defaultForm="household" /></ProtectedRoute>
          } />
          <Route path="/data/export/followup" element={
            <ProtectedRoute roles={VIEWER_ROLES}><DataExport defaultForm="followup" /></ProtectedRoute>
          } />
          <Route path="/data/export/biannual" element={
            <ProtectedRoute roles={VIEWER_ROLES}><DataExport defaultForm="biannual" /></ProtectedRoute>
          } />
          {/* New data sub-pages */}
          <Route path="/data/state-wise-summary" element={
            <ProtectedRoute roles={VIEWER_ROLES}><StateWiseSummary /></ProtectedRoute>
          } />
          <Route path="/data/response-summary" element={
            <ProtectedRoute roles={MANAGE_ROLES}><ResponseSummary /></ProtectedRoute>
          } />
          <Route path="/data/complete-response" element={
            <ProtectedRoute roles={[ROLES.ADMIN, ROLES.UNICEF, ROLES.IEG]}><CompleteResponse /></ProtectedRoute>
          } />
          <Route path="/data/household-child-list" element={
            <ProtectedRoute roles={VIEWER_ROLES}><HouseholdChildList /></ProtectedRoute>
          } />
          <Route path="/dashboard/key-indicators" element={
            <ProtectedRoute roles={VIEWER_ROLES}><KeyIndicatorDashboard /></ProtectedRoute>
          } />

          {/* Audit */}
          <Route path="/audit" element={
            <ProtectedRoute roles={VIEWER_ROLES}><AuditLogs /></ProtectedRoute>
          } />

          {/* Settings — admin only */}
          <Route path="/settings" element={
            <ProtectedRoute roles={ADMIN_ROLES}><Settings /></ProtectedRoute>
          } />

          {/* Location Management */}
          <Route path="/locations/villages" element={
            <ProtectedRoute roles={ADMIN_ROLES}><VillageManagement /></ProtectedRoute>
          } />
          <Route path="/locations/form-locations" element={
            <ProtectedRoute roles={ADMIN_ROLES}><FormLocationManagement /></ProtectedRoute>
          } />

  </>);
}
