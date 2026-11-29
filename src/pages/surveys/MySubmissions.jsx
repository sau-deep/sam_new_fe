import { useTranslation } from "react-i18next";
import { surveyText, surveyDate, surveyLocale } from "utils/surveyText";
/**
 * MySubmissions — Surveyor view of their submitted forms.
 * Shows form counts by date (local + server), sync status.
 * Mobile-first layout (surveyor uses mobile view).
 * No form editing allowed — edit only via notification flow.
 */
import { useState, useEffect, useCallback, useRef } from "react";
import {
  Card, Row, Col, Typography, Tag, Button, DatePicker, Select,
  Table, Spin, Empty, Space, message,
} from "antd";
import {
  CheckCircleOutlined, CloudUploadOutlined, CalendarOutlined,
  ReloadOutlined, FileTextOutlined, ClockCircleOutlined,
} from "@ant-design/icons";
import dayjs from "dayjs";
import calendarEnglish from "antd/lib/date-picker/locale/en_US";
import calendarBengali from "antd/lib/date-picker/locale/bn_BD";
import calendarHindi from "antd/lib/date-picker/locale/hi_IN";
import "dayjs/locale/bn";
import "dayjs/locale/hi";
import axiosInstance from "../../services/axiosInstance";
import { useAuth } from "../../context/AuthContext";
import { getCurrentOwnerId } from "../../utils/currentOwner";
import { getOfflineForms, offlineFormOwnership } from "../../utils/indexDB";

const { Title, Text } = Typography;
const { RangePicker } = DatePicker;
const { Option } = Select;

const FORM_KEYS = {
  "Routine Monitoring Common Checklist": { label: "Routine Monitoring", color: "#16a085", short: "RMC" },
  "Household Checklist": { label: "Household", color: "#8e44ad", short: "HH" },
  "Concurrent Assessment": { label: "Bi-Annual", color: "#3498db", short: "BA" },
  "Followup Assessment": { label: "Follow-Up", color: "#e74c3c", short: "FU" },
};

function surveyPickerLocale() {
  const locale = surveyLocale();
  const baseLocale = { "bn-IN": calendarBengali, "hi-IN": calendarHindi }[locale] || calendarEnglish;
  const months = new Intl.DateTimeFormat(locale, { month: "short" });
  const weekdays = new Intl.DateTimeFormat(locale, { weekday: "short" });
  return {
    ...baseLocale,
    lang: {
      ...baseLocale.lang,
      shortMonths: Array.from({ length: 12 }, (_, month) => months.format(new Date(2023, month, 1))),
      shortWeekDays: Array.from({ length: 7 }, (_, day) => weekdays.format(new Date(2023, 0, day + 1))),
      previousMonth: surveyText("Previous month"),
      nextMonth: surveyText("Next month"),
      previousYear: surveyText("Previous year"),
      nextYear: surveyText("Next year"),
      monthSelect: surveyText("Choose a month"),
      yearSelect: surveyText("Choose a year"),
    },
  };
}

export default function MySubmissions() {
  useTranslation();
  const { user } = useAuth();
  // The account whose data this screen shows: the LOGIN ID, re-read on every render
  // so a sign-in as another account (here or in another tab) is picked up.
  const ownerId = getCurrentOwnerId() || user?.username || null;
  const ownerRef = useRef(ownerId);
  ownerRef.current = ownerId;
  const [todayData, setTodayData] = useState(null);
  const [rangeData, setRangeData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [rangeLoading, setRangeLoading] = useState(false);
  const [dateRange, setDateRange] = useState(null);
  const [selectedForm, setSelectedForm] = useState("Routine Monitoring Common Checklist");
  const [pendingUploads, setPendingUploads] = useState(0);

  // Surveys still queued on this device for THIS account.
  const refreshPending = useCallback(async () => {
    try {
      const queued = await getOfflineForms();
      setPendingUploads(queued.filter((r) => offlineFormOwnership(r, ownerId) === "mine").length);
    } catch {
      setPendingUploads(0);
    }
  }, [ownerId]);

  const fetchToday = useCallback(async () => {
    const requestedFor = ownerId;
    setLoading(true);
    try {
      // Private, fast-changing counts: always read fresh, never from the shared GET cache.
      const res = await axiosInstance.get("/survey/daily-submissions-count", { noCache: true });
      if (ownerRef.current !== requestedFor) return; // account changed meanwhile
      setTodayData(res.data?.data || null);
    } catch (e) {
      if (ownerRef.current === requestedFor) message.error(surveyText("Failed to load today's submissions."));
    } finally {
      if (ownerRef.current === requestedFor) setLoading(false);
    }
  }, [ownerId]);

  // On mount and whenever the signed-in account changes: drop the previous
  // account's numbers and load this account's.
  useEffect(() => {
    setTodayData(null);
    setRangeData(null);
    fetchToday();
    refreshPending();
  }, [fetchToday, refreshPending]);

  const fetchByRange = async () => {
    if (!dateRange?.[0] || !dateRange?.[1]) {
      message.warning(surveyText("Please select a date range."));
      return;
    }
    const requestedFor = ownerId;
    setRangeLoading(true);
    try {
      const start = dateRange[0].format("YYYY-MM-DD");
      const end = dateRange[1].format("YYYY-MM-DD");
      const res = await axiosInstance.get("/survey/daily-submissions-count-by-range", {
        params: { startDate: start, endDate: end, formType: selectedForm },
        noCache: true,
      });
      if (ownerRef.current !== requestedFor) return;
      setRangeData(res.data?.data || null);
    } catch (e) {
      if (ownerRef.current === requestedFor) message.error(surveyText("Failed to load submissions for the selected range."));
    } finally {
      setRangeLoading(false);
    }
  };

  // Build range table rows
  const rangeTableData = rangeData?.dailyCounts
    ? Object.entries(rangeData.dailyCounts).map(([date, count]) => ({
        key: date,
        date,
        count: Number(count),
        status: "Synced",
      })).sort((a, b) => b.date.localeCompare(a.date))
    : [];

  const totalInRange = rangeTableData.reduce((s, r) => s + r.count, 0);

  const rangeColumns = [
    {
      title: surveyText("Date"),
      dataIndex: "date",
      render: (v) => surveyDate(dayjs(v).toDate()),
    },
    {
      title: surveyText("Submissions"),
      dataIndex: "count",
      align: "center",
      render: (v) => <Tag color={v > 0 ? "green" : "default"}>{v}</Tag>,
    },
    {
      title: surveyText("Status"),
      dataIndex: "status",
      align: "center",
      render: () => <Tag icon={<CheckCircleOutlined />} color="success">{surveyText("Synced")}</Tag>,
    },
  ];

  const todayCounts = todayData?.formCounts || {};
  const todayTotal = todayData?.totalCount ?? 0;

  return (
    <div style={{ padding: "16px", maxWidth: 600, margin: "0 auto" }}>
      {/* Header */}
      <div style={{ marginBottom: 20 }}>
        <Title level={4} style={{ margin: 0, color: "#002147" }}>
          <FileTextOutlined style={{ marginRight: 8 }} />{surveyText("My Submissions")}
        </Title>
        <Text type="secondary">{surveyText("All submissions are synced to server in real time")}</Text>
      </div>

      {/* Today's Summary */}
      <Card
        style={{ borderRadius: 16, marginBottom: 16, background: "linear-gradient(135deg, #002147 0%, #1CABE2 100%)" }}
        bodyStyle={{ padding: 20 }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
          <Text style={{ color: "rgba(255,255,255,0.8)", fontSize: 13 }}>
            <CalendarOutlined style={{ marginRight: 6 }} />
            {surveyText("Today —")} {surveyDate(new Date())}
          </Text>
          <Button
            size="small" icon={<ReloadOutlined />}
            onClick={() => { fetchToday(); refreshPending(); }} loading={loading}
            style={{ background: "rgba(255,255,255,0.15)", border: "none", color: "white" }}
          >
            {surveyText("Refresh")}
          </Button>
        </div>
        <Spin spinning={loading}>
          <div style={{ textAlign: "center", marginBottom: 16 }}>
            <div style={{ color: "white", fontSize: 48, fontWeight: 800, lineHeight: 1 }}>
              {todayTotal}
            </div>
            <div style={{ color: "rgba(255,255,255,0.7)", fontSize: 13 }}>{surveyText("Total Submissions Today")}</div>
          </div>
          <Row gutter={[8, 8]}>
            {Object.entries(FORM_KEYS).map(([key, meta]) => (
              <Col span={12} key={key}>
                <div style={{
                  background: "rgba(255,255,255,0.12)", borderRadius: 10, padding: "10px 12px",
                }}>
                  <div style={{ color: "rgba(255,255,255,0.65)", fontSize: 11, marginBottom: 2 }}>{meta.short}</div>
                  <div style={{ color: "white", fontWeight: 700, fontSize: 20 }}>
                    {todayCounts[key] ?? 0}
                  </div>
                  <div style={{ color: "rgba(255,255,255,0.55)", fontSize: 10 }}>{surveyText(meta.label)}</div>
                </div>
              </Col>
            ))}
          </Row>
        </Spin>
      </Card>

      {/* Sync Status Banner — reflects this account's queue on this device */}
      <Card style={{ borderRadius: 12, marginBottom: 16, borderColor: pendingUploads > 0 ? "#FFD591" : "#B7EB8F" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          {pendingUploads > 0 ? (
            <CloudUploadOutlined style={{ color: "#FA8C16", fontSize: 20 }} />
          ) : (
            <CheckCircleOutlined style={{ color: "#52C41A", fontSize: 20 }} />
          )}
          <div>
            <Text strong style={{ color: pendingUploads > 0 ? "#AD4E00" : "#135200" }}>
              {pendingUploads > 0
                ? surveyText("Surveys waiting to upload from this device: {{part1}}", { part1: pendingUploads })
                : surveyText("No surveys waiting on this device")}
            </Text>
            <br />
            <Text type="secondary" style={{ fontSize: 12 }}>
              {pendingUploads > 0
                ? surveyText("They upload automatically when connected, or from Offline Saved Forms. Counts below include only uploaded surveys.")
                : surveyText("Submissions upload automatically when connected.")}
            </Text>
          </div>
        </div>
      </Card>

      {/* Date Range Lookup */}
      <Card
        title={<Text strong><ClockCircleOutlined style={{ marginRight: 6 }} />{surveyText("Submission History")}</Text>}
        style={{ borderRadius: 16 }}
      >
        <Space direction="vertical" style={{ width: "100%" }}>
          <Select
            value={selectedForm}
            onChange={setSelectedForm}
            style={{ width: "100%" }}
            placeholder={surveyText("Select form type")}
          >
            {Object.entries(FORM_KEYS).map(([key, meta]) => (
              <Option key={key} value={key}>{surveyText(meta.label)}</Option>
            ))}
          </Select>

          <RangePicker
            locale={surveyPickerLocale()}
            placeholder={[surveyText("Start date"), surveyText("End date")]}
            style={{ width: "100%" }}
            onChange={setDateRange}
            disabledDate={(d) => d && d.isAfter(dayjs())}
            format="DD MMM YYYY"
            presets={[
              { label: surveyText("Last 7 days"), value: [dayjs().subtract(6, "day"), dayjs()] },
              { label: surveyText("Last 30 days"), value: [dayjs().subtract(29, "day"), dayjs()] },
              { label: surveyText("This month"), value: [dayjs().startOf("month"), dayjs()] },
            ]}
          />

          <Button type="primary" onClick={fetchByRange} loading={rangeLoading} block>
            {surveyText("View History")}
          </Button>

          {rangeData && (
            <>
              <div style={{
                background: "#F6FFED", border: "1px solid #B7EB8F", borderRadius: 8,
                padding: "8px 14px", display: "flex", justifyContent: "space-between",
              }}>
                <Text strong>{surveyText("Total in range:")}</Text>
                <Text strong style={{ color: "#52C41A" }}>{totalInRange} {surveyText("submissions")}</Text>
              </div>
              <Table
                dataSource={rangeTableData}
                columns={rangeColumns}
                pagination={{ pageSize: 10, size: "small" }}
                size="small"
                loading={rangeLoading}
                locale={{ emptyText: <Empty description={surveyText("No submissions in this range")} /> }}
              />
            </>
          )}
        </Space>
      </Card>
    </div>
  );
}
