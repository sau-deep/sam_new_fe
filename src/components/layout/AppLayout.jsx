import { useTranslation } from "react-i18next";
import { surveyText } from "utils/surveyText";
import { useState, useEffect } from "react";
import { Layout } from "antd";
import { Outlet, useNavigate } from "react-router-dom";
import Sidebar from "./Sidebar";
import AppHeader from "./Header";
import Footer from "../../layouts/footer/Footer";
import OfflineDrawer from "../offline/OfflineDrawer";
import UpdateBanner from "../update/UpdateBanner";
import { useAuth } from "../../context/AuthContext";
import { useEffectiveNetworkStatus } from "../../utils/networkState";
import api from "../../services/axiosInstance";
import { ROLES } from "../../config";
import { captureSurveyLocation } from "../../utils/locationUtils";
import { DisconnectOutlined, EyeOutlined } from "@ant-design/icons";

const { Content } = Layout;

function ReadOnlyOfflineBanner() {
  useTranslation();
  return (
    <div style={{
      background: "#1C1917",
      color: "white",
      padding: "8px 20px",
      display: "flex",
      alignItems: "center",
      gap: 10,
      fontSize: 13,
      fontWeight: 500,
      borderBottom: "2px solid #44403C",
    }}>
      <DisconnectOutlined style={{ fontSize: 15, color: "#A8A29E", flexShrink: 0 }} />
      <EyeOutlined style={{ fontSize: 13, color: "#A8A29E" }} />
      <span>
        <strong>{surveyText("Read-only mode")}</strong> — {surveyText("you are offline. Data cannot be submitted or modified until connection is restored.")}
      </span>
    </div>
  );
}

export default function AppLayout() {
  const [collapsed, setCollapsed] = useState(false);
  const [notifCount, setNotifCount] = useState(0);
  const { isAdmin, isIEG, getPrimaryRole } = useAuth();
  const { isOnline } = useEffectiveNetworkStatus();
  const navigate = useNavigate();

  const isSurveyor = getPrimaryRole?.() === ROLES.SURVEYOR;

  // Record a location as soon as a surveyor opens the app (usually while still
  // in network range), so a survey saved later without a GPS fix can fall back to
  // the last recorded location. Once per app session; failures are ignored.
  useEffect(() => {
    if (!isSurveyor) return;
    try {
      if (sessionStorage.getItem("samLocationPrimed")) return;
      sessionStorage.setItem("samLocationPrimed", "1");
    } catch { /* storage unavailable: still try once */ }
    captureSurveyLocation().catch(() => {});
  }, [isSurveyor]);

  // Fetch pending notification count
  useEffect(() => {
    if (!isAdmin() && !isIEG()) return;
    const fetchCount = async () => {
      try {
        const { data } = await api.get("/form/routine-monitoring/edit-notifications/pending/count");
        const count = typeof data === "number" ? data : (data?.count ?? data?.data ?? 0);
        setNotifCount(count);
      } catch { /* ignore */ }
    };
    fetchCount();
    const interval = setInterval(fetchCount, 30000);
    return () => clearInterval(interval);
  }, [isAdmin, isIEG]);

  const sidebarWidth = collapsed ? 70 : 280;

  if (isSurveyor) {
    // Surveyor: no sidebar, mobile-centered layout
    return (
      <Layout style={{ minHeight: "100vh", background: "#F5F7FA" }}>
        <Layout>
          <AppHeader
            collapsed={true}
            onToggle={() => {}}
            notifCount={0}
            hideSidebarToggle
          />
          <UpdateBanner />
          <Content style={{
            minHeight: "calc(100vh - 56px)",
            background: "#F5F7FA",
            overflow: "auto",
            display: "flex",
            flexDirection: "column",
          }}>
            <div className="surveyor-mobile-view" style={{ flex: 1 }}>
              <Outlet />
            </div>
            <Footer />
          </Content>
        </Layout>
        <OfflineDrawer />
      </Layout>
    );
  }

  return (
    <Layout style={{ minHeight: "100vh", background: "#F5F7FA" }}>
      <Sidebar collapsed={collapsed} notifCount={notifCount} />
      <Layout style={{ marginLeft: sidebarWidth, transition: "margin 0.2s" }}>
        <AppHeader
          collapsed={collapsed}
          onToggle={() => setCollapsed((c) => !c)}
          notifCount={notifCount}
        />
        {!isOnline && <ReadOnlyOfflineBanner />}
        <UpdateBanner />
        <Content style={{
          minHeight: "calc(100vh - 64px)",
          background: "#F5F7FA",
          overflow: "auto",
          display: "flex",
          flexDirection: "column",
        }}>
          <div style={{ flex: 1 }}>
            <Outlet />
          </div>
          <Footer />
        </Content>
      </Layout>
      <OfflineDrawer />
    </Layout>
  );
}
