import { useState, useEffect, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import {
  Card, Row, Col, Button, Select, DatePicker, Table, Tag,
  Typography, Alert, Tabs, Tooltip, message,
} from "antd";
import {
  DownloadOutlined, FileExcelOutlined, HistoryOutlined,
} from "@ant-design/icons";
import dayjs from "dayjs";
import * as XLSX from "xlsx";
import { useAuth } from "../../context/AuthContext";
import api from "../../services/axiosInstance";
import ExcelMappingService from "../../services/ExcelMappingService";
import useFormLocations from "../../hooks/useFormLocations";
import { UNICEF_COLORS } from "../../theme/unicef";

const { RangePicker } = DatePicker;
const { Title, Text } = Typography;
const { Option } = Select;

// Form keys whose active form_location entries feed the State Filter. The export
// page spans these forms, so the states offered are the union of the states
// actually configured for them — never the full list of Indian states.
const FORM_KEYS = ["ROUTINE_MONITORING", "HOUSE_HOLD", "FOLLOWUP", "BI_ANNUAL"];

// Export types grouped by form category
const FORM_CATEGORIES = [
  {
    key: "rmc",
    label: "Routine Monitoring",
    description: "Routine Monitoring Common Checklist exports",
    color: "#16a085",
    exports: [
      {
        key: "awc",
        label: "AWC Section",
        description: "Anganwadi Worker Centre data",
        endpoint: "/excel-export/awc",
        icon: "📋",
        color: UNICEF_COLORS.primary,
      },
      {
        key: "cbe",
        label: "CBE Session",
        description: "Community-Based Event / Session data",
        endpoint: "/excel-export/cbe",
        icon: "👥",
        color: "#00695c",
      },
      {
        key: "vhsnd",
        label: "VHSND Section",
        description: "Village Health, Sanitation & Nutrition Day data",
        endpoint: "/excel-export/vhsnd",
        icon: "🏥",
        color: UNICEF_COLORS.navy,
      },
      {
        key: "rmc-complete",
        label: "Complete RMC Export",
        description: "All RMC sections combined",
        endpoint: "/excel-export/complete",
        icon: "🗃️",
        color: UNICEF_COLORS.red,
        isFull: true,
      },
    ],
  },
  {
    // These four downloads are the Routine Monitoring "Household / caregiver
    // interaction" sections — NOT the separate Household Checklist form (audit E06).
    key: "household",
    label: "RMC Household Sections 8–11",
    description: "Routine Monitoring household / caregiver interaction sections. For Household Checklist survey responses use the Household Checklist tab.",
    color: "#8e44ad",
    exports: [
      {
        key: "household-sec8",
        label: "RMC Household Section 8",
        description: "Routine Monitoring — services received by a child enrolled under CMAM",
        endpoint: "/excel-export/household-section8",
        icon: "🏠",
        color: UNICEF_COLORS.green,
      },
      {
        key: "household-sec9",
        label: "RMC Household Section 9",
        description: "Routine Monitoring — infant 0–6 months",
        endpoint: "/excel-export/household-section9",
        icon: "📊",
        color: UNICEF_COLORS.orange,
      },
      {
        key: "household-sec10",
        label: "RMC Household Section 10",
        description: "Routine Monitoring — child 6–8 months",
        endpoint: "/excel-export/household-section10",
        icon: "📊",
        color: "#9B59B6",
      },
      {
        key: "household-sec11",
        label: "RMC Household Section 11",
        description: "Routine Monitoring — child 9–23 months",
        endpoint: "/excel-export/household-section11",
        icon: "📊",
        color: "#16A085",
      },
    ],
  },
  {
    // The separate Household Checklist form. Its full download lives on Complete
    // Response; the Child List is a sample. Both are linked from here.
    key: "household-checklist",
    label: "Household Checklist",
    description: "Household Checklist survey responses (the separate Household form)",
    color: "#6c3483",
    exports: [],
  },
  {
    key: "followup",
    label: "Follow-Up Data",
    description: "Follow-Up Assessment exports",
    color: "#e74c3c",
    exports: [
      {
        key: "followup",
        label: "Follow-Up Assessment",
        description: "All follow-up checklist records",
        endpoint: "/excel-export/followup-assessment",
        icon: "🔄",
        color: "#E67E22",
      },
    ],
  },
  {
    key: "biannual",
    label: "Concurrent Assessment",
    description: "Concurrent Assessment exports and summaries",
    color: "#3498db",
    exports: [
      {
        key: "biannual",
        label: "Concurrent Assessment",
        description: "All concurrent assessment records, with skipped questions blank and an Answer review sheet for missing or inconsistent saved answers",
        endpoint: "/form/biannuals",
        icon: "📅",
        color: "#3498db",
        clientSideExcel: true,
        // State Admins are not permitted to download the Concurrent Assessment export.
        disableForStateAdmin: true,
      },
    ],
  },
];

const AUDIT_COLUMNS = [
  { title: "Type", dataIndex: "downloadType", render: (v) => <Tag color="blue">{v || "—"}</Tag> },
  { title: "User", dataIndex: "userName", render: (v) => v || "—" },
  { title: "Records", dataIndex: "recordCount", render: (v) => v?.toLocaleString() || "—" },
  { title: "State Filter", dataIndex: "stateFilter", render: (v) => v || "All" },
  { title: "Downloaded", dataIndex: "downloadTimestamp", render: (v) => v ? dayjs(v).format("DD MMM HH:mm") : "—" },
  {
    title: "Status",
    dataIndex: "downloadStatus",
    render: (v) => {
      const map = { SUCCESS: "success", COMPLETED: "success", FAILED: "error", FAILURE: "error" };
      return <Tag color={map[v] || "warning"}>{v || "Unknown"}</Tag>;
    },
  },
];

// Household Checklist form downloads (audit E04/E06).
const HOUSEHOLD_CHECKLIST_NAV_ITEMS = [
  {
    key: "household-checklist-full",
    label: "Household Checklist — full responses",
    description: "Every Household Checklist response for a date range and state, with the captured address. Opens Complete Response with Household Checklist selected.",
    icon: "🗂️",
    path: "/data/complete-response?form=household",
    color: "#6c3483",
    // Complete Response is limited to Admin / UNICEF / IEG.
    disableForStateAdmin: true,
  },
  {
    key: "household-child-list",
    label: "Household Child List (sample)",
    description: "A random sample: at most 25 records, one per unique Child ID, spread across clusters. Not the full dataset.",
    icon: "🏠",
    path: "/data/household-child-list",
    color: "#16a085",
  },
];

const CA_NAV_ITEMS = [
  {
    key: "response-summary",
    label: "Response Summary",
    description: "Village-wise response counts for Household Checklist and Concurrent Assessment",
    icon: "📊",
    path: "/data/response-summary",
    color: "#8e44ad",
  },
  {
    key: "household-child-list",
    label: "Household Child List (sample)",
    description: "A random sample of at most 25 Household Checklist records (unique Child IDs) for a location — not the full dataset",
    icon: "🏠",
    path: "/data/household-child-list",
    color: "#16a085",
  },
];

// /data/export/household opens the Household Checklist tab (the RMC household
// sections are shown under Routine Monitoring).
const TAB_FOR_FORM = { household: "household-checklist" };

// The programme operates in India, while browsers may use an earlier local day.
// Compare calendar days (not instants) so today's IST records remain selectable
// without opening the date filter to later future dates.
export function getExportToday(now = new Date()) {
  const localDay = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const ist = new Date(now.getTime() + 330 * 60 * 1000);
  const istDay = Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate());
  return dayjs(new Date(Math.max(localDay, istDay)).toISOString().slice(0, 10));
}

export default function DataExport({ defaultForm }) {
  const navigate = useNavigate();
  const [loading, setLoading] = useState({});
  const [dateRange, setDateRange] = useState(() => {
    const today = getExportToday();
    return [today.subtract(1, "month"), today];
  });
  const [selectedState, setSelectedState] = useState("All States");
  const [auditLogs, setAuditLogs] = useState([]);
  const [auditLoading, setAuditLoading] = useState(false);
  const [activeTab, setActiveTab] = useState(TAB_FOR_FORM[defaultForm] || defaultForm || "rmc");
  const { isAdmin, isStateAdmin } = useAuth();
  const today = getExportToday();
  const hasDateRange = Boolean(dateRange?.[0]?.isValid() && dateRange?.[1]?.isValid());

  // States shown in the filter are derived from the active form_location entries
  // of the exportable forms (union, de-duplicated), so only states that actually
  // have configured locations appear — not the full list of Indian states.
  const rmcLocs = useFormLocations("ROUTINE_MONITORING");
  const householdLocs = useFormLocations("HOUSE_HOLD");
  const followupLocs = useFormLocations("FOLLOWUP");
  const biannualLocs = useFormLocations("BI_ANNUAL");
  const locHelpers = { ROUTINE_MONITORING: rmcLocs, HOUSE_HOLD: householdLocs, FOLLOWUP: followupLocs, BI_ANNUAL: biannualLocs };
  const locVersion = FORM_KEYS.map((k) => locHelpers[k].version).join("-");

  const availableStates = useMemo(() => {
    const names = new Set();
    FORM_KEYS.forEach((k) => {
      locHelpers[k].getStateOptions().forEach((s) => { if (s.text) names.add(s.text); });
    });
    return ["All States", ...Array.from(names).sort((a, b) => a.localeCompare(b))];
    // locVersion changes whenever any form's locations finish (re)loading.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [locVersion]);

  // If the previously selected state is no longer among the configured states
  // (e.g. locations changed), fall back to "All States".
  useEffect(() => {
    if (selectedState !== "All States" && !availableStates.includes(selectedState)) {
      setSelectedState("All States");
    }
  }, [availableStates, selectedState]);

  // When the route changes (e.g., navigating from /data/export/household → /data/export/rmc),
  // sync the active tab with the new defaultForm prop.
  useEffect(() => {
    if (defaultForm) setActiveTab(TAB_FOR_FORM[defaultForm] || defaultForm);
  }, [defaultForm]);

  const handleDownload = async (exportType) => {
    if (!hasDateRange) {
      message.warning("Please select a complete date range.");
      return;
    }
    setLoading((prev) => ({ ...prev, [exportType.key]: true }));
    try {
      const payload = {
        startDate: dateRange[0].format("YYYY-MM-DD"),
        endDate: dateRange[1].format("YYYY-MM-DD"),
        state: selectedState === "All States" ? undefined : selectedState,
      };

      if (exportType.clientSideExcel) {
        const { data: res } = await api.post(exportType.endpoint, payload);
        const arr = Array.isArray(res?.data) ? res.data : (Array.isArray(res) ? res : []);
        if (!arr.length) { message.warning("No records found for the selected criteria."); return; }
        const rows = ExcelMappingService.generateBiAnnualExcelData(arr);
        const ws = XLSX.utils.json_to_sheet(rows);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, exportType.label.slice(0, 31));
        const review = ExcelMappingService.generateBiAnnualAnswerReviewData(arr);
        const reviewSheet = XLSX.utils.json_to_sheet(review, {
          header: ['Record ID', 'Child ID', 'Question', 'Field', 'Status', 'Saved answer'],
        });
        XLSX.utils.book_append_sheet(wb, reviewSheet, 'Answer review');
        XLSX.writeFile(wb, `${exportType.key}_${dayjs().format("YYYYMMDD_HHmm")}.xlsx`);
        message.success(`${exportType.label} downloaded — ${arr.length.toLocaleString()} records`);
      } else {
        const { data } = await api.post(exportType.endpoint, payload, { responseType: "blob" });
        const url = URL.createObjectURL(new Blob([data]));
        const a = document.createElement("a");
        a.href = url;
        a.download = `${exportType.key}_${dayjs().format("YYYYMMDD_HHmm")}.xlsx`;
        a.click();
        URL.revokeObjectURL(url);
        message.success(`${exportType.label} downloaded successfully`);
      }
    } catch (err) {
      message.error(`Download failed: ${err.response?.data?.message || err.message}`);
    } finally {
      setLoading((prev) => ({ ...prev, [exportType.key]: false }));
    }
  };

  const fetchAuditLogs = async () => {
    setAuditLoading(true);
    try {
      const { data } = await api.get("/audit/downloads");
      const arr = Array.isArray(data) ? data : (data?.data || []);
      setAuditLogs(arr);
    } catch { /* ignore */ } finally {
      setAuditLoading(false);
    }
  };

  const ExportGrid = ({ exports }) => (
    <Row gutter={[16, 16]}>
      {exports.map((et) => {
        const blocked = et.disableForStateAdmin && isStateAdmin();
        const button = (
          <Button
            type={et.isFull ? "primary" : "default"}
            icon={<FileExcelOutlined />}
            loading={loading[et.key]}
            disabled={blocked || !hasDateRange}
            onClick={() => handleDownload(et)}
            block
            style={{
              borderRadius: 8, height: 38,
              ...(blocked
                ? {}
                : et.isFull
                ? { background: et.color, borderColor: et.color }
                : { borderColor: et.color, color: et.color }),
            }}
          >
            {loading[et.key] ? "Downloading..." : "Download Excel"}
          </Button>
        );
        return (
          <Col xs={24} sm={12} lg={8} key={et.key}>
            <Card
              style={{
                borderRadius: 14,
                border: `1px solid ${et.isFull ? et.color + "40" : "#F3F4F6"}`,
                background: et.isFull ? `${et.color}08` : "white",
                height: "100%",
              }}
              bodyStyle={{ padding: 20, display: "flex", flexDirection: "column", height: "100%" }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 12 }}>
                <div style={{ fontSize: 28 }}>{et.icon}</div>
                {et.isFull && <Tag color="red">Full Dataset</Tag>}
              </div>
              <div style={{ fontWeight: 700, fontSize: 14, color: "#111827", marginBottom: 4 }}>{et.label}</div>
              <div style={{ fontSize: 12, color: "#6B7280", marginBottom: 16, lineHeight: 1.5, flex: 1 }}>
                {et.description}
              </div>
              {blocked ? (
                <Tooltip title="Not available for State Admin">
                  <span style={{ display: "block", cursor: "not-allowed" }}>{button}</span>
                </Tooltip>
              ) : button}
            </Card>
          </Col>
        );
      })}
    </Row>
  );

  const NavGrid = ({ items }) => (
    <Row gutter={[16, 16]}>
      {items.map((item) => {
        const blocked = item.disableForStateAdmin && isStateAdmin();
        const button = (
          <Button
            icon={<DownloadOutlined />}
            onClick={() => navigate(item.path)}
            disabled={blocked}
            block
            style={{ borderRadius: 8, height: 38, ...(blocked ? {} : { borderColor: item.color, color: item.color }) }}
          >
            Open
          </Button>
        );
        return (
          <Col xs={24} sm={12} lg={8} key={item.key}>
            <Card
              style={{ borderRadius: 14, border: "1px solid #F3F4F6", background: "white", height: "100%" }}
              bodyStyle={{ padding: 20, display: "flex", flexDirection: "column", height: "100%" }}
            >
              <div style={{ fontSize: 28, marginBottom: 12 }}>{item.icon}</div>
              <div style={{ fontWeight: 700, fontSize: 14, color: "#111827", marginBottom: 4 }}>{item.label}</div>
              <div style={{ fontSize: 12, color: "#6B7280", marginBottom: 16, lineHeight: 1.5, flex: 1 }}>
                {item.description}
              </div>
              {blocked ? (
                <Tooltip title="Not available for State Admin">
                  <span style={{ display: "block", cursor: "not-allowed" }}>{button}</span>
                </Tooltip>
              ) : button}
            </Card>
          </Col>
        );
      })}
    </Row>
  );

  const householdCat = FORM_CATEGORIES.find((c) => c.key === "household");

  const tabItems = FORM_CATEGORIES.filter((cat) => cat.key !== "household").map((cat) => ({
    key: cat.key,
    label: (
      <span style={{ fontWeight: activeTab === cat.key ? 700 : 400 }}>
        {cat.label}
      </span>
    ),
    children: (
      <div>
        <div style={{ marginBottom: 16 }}>
          <Text type="secondary">{cat.description}</Text>
        </div>
        {cat.exports.length > 0 && <ExportGrid exports={cat.exports} />}

        {cat.key === "household-checklist" && (
          <>
            <Alert
              type="info"
              showIcon
              style={{ borderRadius: 8, marginBottom: 16 }}
              message="The “RMC Household Sections 8–11” downloads on the Routine Monitoring tab are Routine Monitoring data, not Household Checklist responses."
            />
            <NavGrid items={HOUSEHOLD_CHECKLIST_NAV_ITEMS} />
          </>
        )}

        {cat.key === "rmc" && householdCat && (
          <div style={{ marginTop: 36 }}>
            <div style={{
              display: "flex", alignItems: "center", gap: 10,
              marginBottom: 12, paddingBottom: 10,
              borderBottom: "1px solid #F3F4F6",
            }}>
              <div style={{ width: 4, height: 20, borderRadius: 2, background: householdCat.color }} />
              <div>
                <div style={{ fontWeight: 700, fontSize: 15, color: householdCat.color }}>
                  {householdCat.label}
                </div>
                <Text type="secondary" style={{ fontSize: 12 }}>{householdCat.description}</Text>
              </div>
            </div>
            <ExportGrid exports={householdCat.exports} />
          </div>
        )}

        {cat.key === "biannual" && (
          <div style={{ marginTop: 36 }}>
            <div style={{
              display: "flex", alignItems: "center", gap: 10,
              marginBottom: 12, paddingBottom: 10,
              borderBottom: "1px solid #F3F4F6",
            }}>
              <div style={{ width: 4, height: 20, borderRadius: 2, background: "#3498db" }} />
              <div>
                <div style={{ fontWeight: 700, fontSize: 15, color: "#3498db" }}>Summaries &amp; Lists</div>
                <Text type="secondary" style={{ fontSize: 12 }}>View detailed response summaries and child lists</Text>
              </div>
            </div>
            <NavGrid items={CA_NAV_ITEMS} />
          </div>
        )}
      </div>
    ),
  }));

  return (
    <div style={{ padding: 24, background: "#F5F7FA", minHeight: "100vh" }}>
      <div style={{ marginBottom: 24 }}>
        <Title level={3} style={{ margin: 0, color: "#002147" }}>Data Export</Title>
        <Text style={{ color: "#6B7280" }}>Download survey data as Excel files with date &amp; state filters</Text>
      </div>

      {/* Filter Panel */}
      <Card style={{ borderRadius: 16, marginBottom: 24 }} bodyStyle={{ padding: "20px 24px" }}>
        <div style={{ display: "flex", gap: 16, flexWrap: "wrap", alignItems: "flex-end" }}>
          <div>
            <div style={{ fontSize: 12, fontWeight: 500, color: "#374151", marginBottom: 6 }}>Date Range</div>
            <RangePicker
              value={dateRange}
              onChange={setDateRange}
              style={{ borderRadius: 8 }}
              disabledDate={(d) => Boolean(d && d.isAfter(getExportToday(), "day"))}
              format="DD MMM YYYY"
              presets={[
                { label: "Last 7 days", value: [today.subtract(6, "day"), today] },
                { label: "Last 30 days", value: [today.subtract(29, "day"), today] },
                { label: "This month", value: [today.startOf("month"), today] },
                { label: "Last 3 months", value: [today.subtract(3, "month"), today] },
              ]}
            />
          </div>
          <div>
            <div style={{ fontSize: 12, fontWeight: 500, color: "#374151", marginBottom: 6 }}>State Filter</div>
            <Select
              value={selectedState}
              onChange={setSelectedState}
              style={{ width: 200, borderRadius: 8 }}
              showSearch
              filterOption={(input, option) =>
                option?.children?.toLowerCase().includes(input.toLowerCase())
              }
            >
              {availableStates.map((s) => <Option key={s} value={s}>{s}</Option>)}
            </Select>
          </div>
          <Alert
            type="info"
            showIcon
            message={
              hasDateRange
                ? `Exporting: ${dateRange[0].format("DD MMM YYYY")} → ${dateRange[1].format("DD MMM YYYY")} · ${selectedState}`
                : `Select a date range to download · ${selectedState}`
            }
            style={{ borderRadius: 8, flex: 1, minWidth: 200 }}
          />
        </div>
      </Card>

      {/* Tabs by form type */}
      <Card style={{ borderRadius: 16, marginBottom: 24 }} bodyStyle={{ padding: "0 24px 24px" }}>
        <Tabs
          activeKey={activeTab}
          onChange={setActiveTab}
          items={tabItems}
          size="large"
          style={{ marginTop: 0 }}
        />
      </Card>

      {/* Audit Logs */}
      {(isAdmin() || isStateAdmin()) && (
        <Card
          style={{ borderRadius: 16 }}
          title={
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <HistoryOutlined />
              <span>Download Audit Logs</span>
            </div>
          }
          extra={
            <Button size="small" onClick={fetchAuditLogs} loading={auditLoading}>
              Load Logs
            </Button>
          }
        >
          <Table
            dataSource={auditLogs}
            columns={AUDIT_COLUMNS}
            rowKey="id"
            loading={auditLoading}
            size="small"
            pagination={{ pageSize: 10 }}
            locale={{ emptyText: "Click 'Load Logs' to fetch audit history" }}
          />
        </Card>
      )}
    </div>
  );
}
