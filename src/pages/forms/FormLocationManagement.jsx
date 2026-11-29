import { useState, useEffect, useCallback } from "react";
import {
  Card, Select, Button, Table, Typography, message, Space, Tag, Form, Row, Col,
  Popconfirm, Segmented, Empty, Radio, Checkbox, Switch, Tooltip, Input, Divider, Tabs,
  Upload, Alert,
} from "antd";
import {
  PlusOutlined, EnvironmentOutlined, DeleteOutlined, AppstoreOutlined, EditOutlined,
  UploadOutlined, DownloadOutlined, CloudUploadOutlined,
} from "@ant-design/icons";
import * as XLSX from "xlsx";
import api, { clearApiCache } from "../../services/axiosInstance";
import { isApiSuccess, apiErrorMessage } from "../../utils/apiResult";
import { clearFormLocationCache } from "../../services/formLocationService";
import { clearFormLocationsCache } from "../../utils/formLocations";
import { StateList } from "../../constants/locations";

const CODE_LIMITS = Object.freeze({ district: 3, block: 6, village: 2 });

const { Title, Text } = Typography;
const { Option } = Select;

// Must match SURVEY_FORMS keys (backend FormLocationServiceImpl.VALID_FORM_KEYS).
const FORMS = [
  { key: "ROUTINE_MONITORING", label: "Routine Monitoring" },
  { key: "HOUSE_HOLD", label: "Household" },
  { key: "BI_ANNUAL", label: "Concurrent (Bi-Annual)" },
  { key: "FOLLOWUP", label: "Follow-Up" },
];

const ENTRY_TYPES = [
  { value: "DISTRICT", label: "New District" },
  { value: "BLOCK",    label: "New Block" },
  { value: "VILLAGE",  label: "New Village" },
];

const TYPE_COLOR = { DISTRICT: "orange", BLOCK: "blue", VILLAGE: "green" };

const STATUS_COLOR = { IMPORTED: "green", REACTIVATED: "cyan", SKIPPED: "default", FAILED: "red" };

const ALNUM = /^[a-zA-Z0-9]+$/;
const codeRules = (label, max) => [
  { required: true, message: `Enter ${label.toLowerCase()}` },
  { whitespace: true, message: `Enter ${label.toLowerCase()}` },
  { max, message: `${label}: at most ${max} characters` },
  { pattern: ALNUM, message: `${label}: letters and digits only (no spaces or symbols)` },
];

/** A code as the backend stores it: a trimmed string ("" for none), never "null". */
const codeStr = (v) => (v === null || v === undefined ? "" : String(v).trim());

// Turn an axios response whose BODY reports failure (HTTP 200 with success=false or
// statusCode 400/404/500) into a rejected promise, so it is never shown as success.
const requireApiSuccess = (res, fallback) => {
  if (isApiSuccess(res)) return res;
  const err = new Error(apiErrorMessage(res, fallback));
  err.apiResult = res?.data;
  throw err;
};

// Run async tasks with limited parallelism; resolves like Promise.allSettled.
async function settleWithLimit(items, limit, task) {
  const results = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      try {
        results[i] = { status: "fulfilled", value: await task(items[i]) };
      } catch (reason) {
        results[i] = { status: "rejected", reason };
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}


function locationOptions(rows, field) {
  const names = new Set();
  const repeated = new Set();
  rows.forEach(row => {
    if (names.has(row[field])) repeated.add(row[field]);
    names.add(row[field]);
  });
  return rows.map(row => {
    const code = row[field + "Code"];
    const key = JSON.stringify([row.stateCode, row.districtCode, row.blockCode, row.villageCode, row[field]]);
    const label = repeated.has(row[field]) ? `${row[field]} (${row.stateCode}/${code})` : row[field];
    return <Option key={key} value={key} data={row}>{label}</Option>;
  });
}

export default function FormLocationManagement() {
  const [form]       = Form.useForm();
  const [customForm] = Form.useForm();

  // Table view — which form tab is active
  const [formKey, setFormKey]       = useState(FORMS[0].key);
  const [locationSearch, setLocationSearch] = useState("");
  const [assigned, setAssigned]     = useState([]);
  const [loadingList, setLoadingList] = useState(false);
  const [submitting, setSubmitting]   = useState(false);

  // Add-form entry type
  const [entryType, setEntryType] = useState("BLOCK");

  // Location cascade
  const [selectedState,    setSelectedState]    = useState(null);
  const [stateCode,        setStateCode]        = useState(null);
  const [selectedDistrict, setSelectedDistrict] = useState(null);
  const [districtCode,     setDistrictCode]     = useState(null);
  const [selectedBlock,    setSelectedBlock]    = useState(null);
  const [blockCode,        setBlockCode]        = useState(null);
  const [selectedVillage,  setSelectedVillage]  = useState(null);
  const [villageCode,      setVillageCode]      = useState(null);

  // Which forms to activate — default all 4 checked
  const [selectedForms, setSelectedForms] = useState(FORMS.map(f => f.key));

  // Track which row id is currently being toggled to show per-row loading
  const [togglingId, setTogglingId] = useState(null);

  // Track bulk activate/deactivate loading
  const [bulkToggling, setBulkToggling] = useState(false);
  // Per-row outcome of the last bulk change: { action, total, ok, failures: [{ id, label, reason }] }
  const [bulkReport, setBulkReport] = useState(null);

  // ── Custom / new location add form ──────────────────────────────────────
  const [customEntryType,      setCustomEntryType]      = useState("DISTRICT");
  const [customStateCode,      setCustomStateCode]      = useState(null);
  const [customStateName,      setCustomStateName]      = useState(null);
  const [customForms,          setCustomForms]          = useState(FORMS.map(f => f.key));
  const [customSubmitting,     setCustomSubmitting]     = useState(false);

  // Which add-mode tab is visible: "existing" | "new" | "import"
  const [addMode, setAddMode] = useState("existing");

  // ── Bulk import (Excel) ─────────────────────────────────────────────────
  const [importForms,       setImportForms]       = useState(FORMS.map(f => f.key)); // allow-list
  const [importFile,        setImportFile]        = useState(null);
  const [downloadingTpl,    setDownloadingTpl]    = useState(false);
  const [importing,         setImporting]         = useState(false);
  const [importResult,      setImportResult]      = useState(null);

  // Districts and blocks fetched from form_location for the custom-card dropdowns
  const [locationData,         setLocationData]         = useState({ districts: [], blocks: [], villages: [] });
  const [customSelStateCode,   setCustomSelStateCode]   = useState(null); // state filter for BLOCK/VILLAGE
  const [customSelDistrict,    setCustomSelDistrict]    = useState(null); // full district object
  const [customSelBlock,       setCustomSelBlock]       = useState(null); // full block object

  const stateNames = [...new Set(locationData.districts.map(d => d.state?.trim()).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b));
  const districtOptions = locationData.districts.filter(d => d.state?.trim() === selectedState);
  const blockOptions = locationData.blocks.filter(b =>
    b.stateCode === stateCode && b.districtCode === districtCode && b.district === selectedDistrict
  );
  const villageOptions = (locationData.villages || []).filter(v =>
    v.stateCode === stateCode && v.districtCode === districtCode && v.district === selectedDistrict
    && v.blockCode === blockCode && v.block === selectedBlock
  );

  // ─── Cache invalidation ───────────────────────────────────────────────────
  // Clears both the localStorage entry and the module-level in-memory cache so
  // the next survey form mount fetches fresh data from the API.
  const invalidateFormCache = (fk) => {
    clearFormLocationCache(fk);
    clearFormLocationsCache(fk);
    // Also drop any in-memory GET responses for this form's locations
    // (matches both /form-location/{fk} and /admin/form-location/{fk}).
    clearApiCache(`/form-location/${fk}`);
  };

  // ─── Data fetching ────────────────────────────────────────────────────────

  const fetchAssigned = useCallback(async (key) => {
    setLoadingList(true);
    try {
      const res  = await api.get(`/admin/form-location/${key}`, { noCache: true });
      const data = res.data?.data ?? res.data;
      setAssigned(Array.isArray(data) ? data : []);
    } catch {
      message.error("Failed to load assigned locations.");
      setAssigned([]);
    } finally {
      setLoadingList(false);
    }
  }, []);

  useEffect(() => {
    fetchAssigned(formKey);
  }, [formKey, fetchAssigned]);

  useEffect(() => {
    api.get("/admin/form-location/location-data", { noCache: true })
      .then(res => {
        const d = res.data?.data ?? res.data;
        if (d && d.districts) setLocationData(d);
      })
      .catch(() => {});
  }, []);

  // ─── Cascade reset helpers ────────────────────────────────────────────────

  const clearBlock = () => {
    setSelectedBlock(null); setBlockCode(null);
    setSelectedVillage(null); setVillageCode(null);
    form.setFieldsValue({ block: undefined, village: undefined });
  };

  const clearDistrict = () => {
    setSelectedDistrict(null); setDistrictCode(null);
    clearBlock();
    form.setFieldsValue({ district: undefined });
  };

  // ─── Handlers ─────────────────────────────────────────────────────────────

  const handleEntryTypeChange = (val) => {
    setEntryType(val);
    clearBlock();
  };

  const handleStateChange = (value) => {
    setSelectedState(value);
    setStateCode(null);
    clearDistrict();
  };

  const handleDistrictChange = (_, option) => {
    const district = option.data;
    setSelectedDistrict(district.district);
    setStateCode(district.stateCode);
    setDistrictCode(district?.districtCode ?? null);
    clearBlock();
  };

  const handleBlockChange = (_, option) => {
    const b = option.data;
    setSelectedBlock(b.block);
    setBlockCode(b?.blockCode ?? null);
    setSelectedVillage(null); setVillageCode(null);
    form.setFieldsValue({ village: undefined });
  };

  const handleVillageChange = (_, option) => {
    const v = option.data;
    setSelectedVillage(v.village);
    setVillageCode(v?.villageCode ?? null);
  };

  // ─── Submit ───────────────────────────────────────────────────────────────

  const postEntry = async (fk, payload) => {
    for (const [field, max] of Object.entries(CODE_LIMITS)) {
      if (String(payload[field + "Code"] ?? "").trim().length > max) {
        throw new Error(`${field} code must be at most ${max} characters`);
      }
    }
    return api.post(`/admin/form-location/${fk}`, payload).then((res) => requireApiSuccess(res, "Request failed"));
  };

  const handleSubmit = async () => {
    try {
      await form.validateFields();
    } catch {
      return;
    }

    if (selectedForms.length === 0) {
      message.warning("Please select at least one form.");
      return;
    }

    setSubmitting(true);
    try {
      let calls = [];

      if (entryType === "DISTRICT") {
        // Expand to all blocks in the district — one POST per block per form
        if (blockOptions.length === 0) {
          message.info("No blocks found for the selected district.");
          return;
        }
        for (const fk of selectedForms) {
          for (const b of blockOptions) {
            calls.push(postEntry(fk, {
              state: selectedState, stateCode: codeStr(stateCode),
              district: selectedDistrict, districtCode: codeStr(districtCode),
              block: b.block, blockCode: codeStr(b.blockCode),
              village: null, villageCode: "",
              entryType: "BLOCK",
            }));
          }
        }
      } else if (entryType === "BLOCK") {
        calls = selectedForms.map(fk => postEntry(fk, {
          state: selectedState, stateCode: codeStr(stateCode),
          district: selectedDistrict, districtCode: codeStr(districtCode),
          block: selectedBlock, blockCode: codeStr(blockCode),
          village: null, villageCode: "",
          entryType: "BLOCK",
        }));
      } else {
        // VILLAGE
        calls = selectedForms.map(fk => postEntry(fk, {
          state: selectedState, stateCode: codeStr(stateCode),
          district: selectedDistrict, districtCode: codeStr(districtCode),
          block: selectedBlock, blockCode: codeStr(blockCode),
          village: selectedVillage, villageCode: codeStr(villageCode),
          entryType: "VILLAGE",
        }));
      }

      const results = await Promise.allSettled(calls);
      const ok     = results.filter(r => r.status === "fulfilled").length;
      const failed = results.length - ok;
      if (ok > 0)     message.success(`Added ${ok} entr${ok > 1 ? "ies" : "y"} successfully.`);
      if (failed > 0) {
        const reason = results
          .filter(r => r.status === "rejected")
          .map(r => apiErrorMessage(r.reason, ""))
          .find(Boolean);
        message.warning(reason || `${failed} entr${failed > 1 ? "ies" : "y"} skipped.`);
      }

      selectedForms.forEach(invalidateFormCache);
      form.resetFields();
      setSelectedState(null); setStateCode(null);
      setSelectedDistrict(null); setDistrictCode(null);
      setSelectedBlock(null); setBlockCode(null);
      setSelectedVillage(null); setVillageCode(null);
      fetchAssigned(formKey);
    } catch (err) {
      message.error(err?.response?.data?.message || "Failed to assign location(s).");
    } finally {
      setSubmitting(false);
    }
  };

  // ─── Toggle active / inactive ─────────────────────────────────────────────
  // Every mutation checks the response BODY (isApiSuccess): the controller answers
  // HTTP 200 with success=false / statusCode 400/404/500 on failure (audit A10).

  const patchActive = (row, value) =>
    api.patch(`/admin/form-location/${row.id}/active?value=${value}`)
      .then((res) => requireApiSuccess(res, "Failed to update status."));

  const rowLabel = (r) => r.village || r.block || `#${r.id}`;

  const handleToggleActive = async (record, checked) => {
    // Optimistic change for this row only.
    setAssigned(prev =>
      prev.map(r => r.id === record.id ? { ...r, isActive: checked } : r)
    );
    setTogglingId(record.id);
    try {
      const res = await patchActive(record, checked);
      invalidateFormCache(formKey);
      const updated = res.data?.data;
      if (updated && updated.id === record.id) {
        setAssigned(prev => prev.map(r => r.id === record.id ? { ...r, ...updated } : r));
      }
      message.success(`"${rowLabel(record)}" ${checked ? "activated" : "deactivated"}.`);
    } catch (err) {
      // Put this row back and re-read the authoritative list.
      setAssigned(prev => prev.map(r => r.id === record.id ? { ...r, isActive: record.isActive } : r));
      message.error(apiErrorMessage(err, "Failed to update status."));
      fetchAssigned(formKey);
    } finally {
      setTogglingId(null);
    }
  };

  // ─── Bulk activate / deactivate all ──────────────────────────────────────

  const handleToggleAll = async (activate) => {
    const toChange = assigned.filter(r => r.isActive !== activate);
    if (toChange.length === 0) {
      message.info(`All locations are already ${activate ? "active" : "inactive"}.`);
      return;
    }
    setBulkReport(null);
    setAssigned(prev => prev.map(r => (r.isActive !== activate ? { ...r, isActive: activate } : r)));
    setBulkToggling(true);
    try {
      const results = await settleWithLimit(toChange, 6, (row) => patchActive(row, activate));
      const failures = results
        .map((r, i) => (r.status === "rejected"
          ? { id: toChange[i].id, label: rowLabel(toChange[i]), reason: apiErrorMessage(r.reason, "Failed") }
          : null))
        .filter(Boolean);
      const ok = toChange.length - failures.length;
      if (ok > 0) invalidateFormCache(formKey);
      const verb = activate ? "activated" : "deactivated";
      if (failures.length === 0) {
        message.success(`All ${ok} location(s) ${verb}.`);
      } else {
        setBulkReport({ action: verb, total: toChange.length, ok, failures });
        if (ok > 0) message.warning(`${ok} of ${toChange.length} location(s) ${verb}; ${failures.length} failed — see the list above the table.`);
        else message.error(`No locations were ${verb}; ${failures.length} failed — see the list above the table.`);
      }
    } finally {
      // The backend's list is the truth: it keeps the successful changes and shows
      // the failed rows as they really are (no blanket rollback of the snapshot).
      await fetchAssigned(formKey);
      setBulkToggling(false);
    }
  };

  // ─── Remove ───────────────────────────────────────────────────────────────

  const handleRemove = async (record) => {
    try {
      const bc = encodeURIComponent(codeStr(record.blockCode));
      const vc = encodeURIComponent(codeStr(record.villageCode));
      const res = await api.delete(`/admin/form-location/${formKey}/${bc}?villageCode=${vc}`);
      requireApiSuccess(res, "Failed to remove entry.");
      invalidateFormCache(formKey);
      message.success(`Removed "${rowLabel(record)}" from ${formKey}.`);
    } catch (err) {
      message.error(apiErrorMessage(err, "Failed to remove entry."));
    } finally {
      fetchAssigned(formKey);
    }
  };

  // ─── Custom location submit ───────────────────────────────────────────────

  const handleCustomSubmit = async (values) => {
    if (customForms.length === 0) {
      message.warning("Please select at least one form.");
      return;
    }

    let basePayload;

    if (customEntryType === "DISTRICT") {
      const stc   = codeStr(customStateCode);
      const dist  = (values.customDistrict      || "").trim();
      const dCode = (values.customDistrictCode  || "").trim();
      const blk   = (values.customBlock         || "").trim();
      const bCode = (values.customBlockCode     || "").trim();
      const vlg   = (values.customVillage       || "").trim();
      const vCode = (values.customVillageCode   || "").trim();
      basePayload = {
        state: customStateName, stateCode: stc,
        district: dist, districtCode: dCode,
        block: blk, blockCode: bCode,
        village: vlg, villageCode: vCode,
        entryType: "VILLAGE",
      };

    } else if (customEntryType === "BLOCK") {
      const blk   = (values.customBlock        || "").trim();
      const bCode = (values.customBlockCode    || "").trim();
      const vlg   = (values.customVillage      || "").trim();
      const vCode = (values.customVillageCode  || "").trim();
      const d     = customSelDistrict;
      basePayload = {
        state: d.state, stateCode: codeStr(d.stateCode),
        district: d.district, districtCode: codeStr(d.districtCode),
        block: blk, blockCode: bCode,
        village: vlg, villageCode: vCode,
        entryType: "VILLAGE",
      };

    } else {
      const vlg   = (values.customVillage     || "").trim();
      const vCode = (values.customVillageCode || "").trim();
      const b     = customSelBlock;
      basePayload = {
        state: b.state, stateCode: codeStr(b.stateCode),
        district: b.district, districtCode: codeStr(b.districtCode),
        block: b.block, blockCode: codeStr(b.blockCode),
        village: vlg, villageCode: vCode,
        entryType: "VILLAGE",
      };
    }

    setCustomSubmitting(true);
    try {
      const calls   = customForms.map(fk => postEntry(fk, basePayload));
      const results = await Promise.allSettled(calls);
      const ok      = results.filter(r => r.status === "fulfilled").length;
      const failed  = results.length - ok;
      if (ok > 0)     message.success(`Custom location added to ${ok} form(s).`);
      if (failed > 0) {
        const reason = results
          .filter(r => r.status === "rejected")
          .map(r => apiErrorMessage(r.reason, ""))
          .find(Boolean);
        message.warning(reason || `${failed} form(s) skipped.`);
      }

      customForms.forEach(invalidateFormCache);
      customForm.resetFields();
      setCustomStateCode(null); setCustomStateName(null);
      setCustomSelDistrict(null); setCustomSelBlock(null);
      // Refresh the location-data so newly added entries appear in future dropdowns
      api.get("/admin/form-location/location-data", { noCache: true })
        .then(res => { const d = res.data?.data ?? res.data; if (d?.districts) setLocationData(d); })
        .catch(() => {});
      fetchAssigned(formKey);
    } catch (err) {
      message.error(err?.response?.data?.message || "Failed to add custom location.");
    } finally {
      setCustomSubmitting(false);
    }
  };

  // ─── Bulk import handlers ───────────────────────────────────────────────────

  const [exportingLocations, setExportingLocations] = useState(false);

  const downloadLocations = async () => {
    setExportingLocations(true);
    try {
      const sheets = await Promise.all(FORMS.map(async ({ key, label }) => {
        const res = await api.get(`/admin/form-location/${key}`, { noCache: true });
        const rows = res.data?.data ?? res.data;
        if (!Array.isArray(rows)) throw new Error("Invalid location list");

        const headers = ["State", "State Code", "District", "District Code", "Block", "Block Code",
          "Village", "Village Code", "Type", "Status"];
        const values = rows.map(row => [
          row.state, row.stateCode, row.district, row.districtCode, row.block, row.blockCode,
          row.village, row.villageCode, row.entryType, row.isActive === false ? "Inactive" : "Active",
        ].map(value => String(value ?? "")));
        const sheet = XLSX.utils.aoa_to_sheet([headers, ...values]);
        sheet["!cols"] = headers.map((_, index) => ({ wch: index < 8 && index % 2 === 0 ? 26 : 16 }));
        sheet["!autofilter"] = { ref: sheet["!ref"] };
        return { label, sheet };
      }));
      const workbook = XLSX.utils.book_new();
      sheets.forEach(({ label, sheet }) => XLSX.utils.book_append_sheet(workbook, sheet, label));
      XLSX.writeFile(workbook, `form_locations_${new Date().toISOString().slice(0, 10)}.xlsx`);
    } catch {
      message.error("Could not download all form locations. Please try again.");
    } finally {
      setExportingLocations(false);
    }
  };

  const handleDownloadTemplate = async () => {
    setDownloadingTpl(true);
    try {
      const res = await api.get("/admin/form-location/import/template", { responseType: "blob", noCache: true });
      const blob = new Blob([res.data], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `form_location_import_template_${new Date().toISOString().slice(0, 10)}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch {
      message.error("Failed to download the template.");
    } finally {
      setDownloadingTpl(false);
    }
  };

  const handleBulkImport = async () => {
    if (importForms.length === 0) { message.warning("Select at least one target form."); return; }
    if (!importFile) { message.warning("Choose an Excel file to import."); return; }

    setImporting(true);
    setImportResult(null);
    try {
      const fd = new FormData();
      fd.append("file", importFile);
      importForms.forEach(fk => fd.append("formKeys", fk));

      // Let axios set the multipart Content-Type (with boundary) from the FormData body.
      const res  = await api.post("/admin/form-location/import", fd);
      const body = res.data;
      if (!isApiSuccess(res)) {
        message.error(apiErrorMessage(res, "Import failed."));
        return;
      }
      const result = body?.data ?? body;
      setImportResult(result);
      message.success(body?.message || "Import complete.");

      // Refresh caches + lists so imported locations show up immediately.
      importForms.forEach(invalidateFormCache);
      api.get("/admin/form-location/location-data", { noCache: true })
        .then(r => { const d = r.data?.data ?? r.data; if (d?.districts) setLocationData(d); })
        .catch(() => {});
      fetchAssigned(formKey);
    } catch (err) {
      message.error(err?.response?.data?.message || "Failed to import locations.");
    } finally {
      setImporting(false);
    }
  };

  const handleDownloadReport = () => {
    const outcomes = importResult?.outcomes || [];
    if (outcomes.length === 0) { message.info("Nothing to export."); return; }

    const rows = outcomes.map(o => ({
      Row: o.rowNumber,
      Status: o.status,
      Reason: o.reason || "",
      "Form Key": o.formKey || "",
      "Entry Type": o.entryType || "",
      State: o.state || "",
      "State Code": o.stateCode || "",
      District: o.district || "",
      "District Code": o.districtCode || "",
      Block: o.block || "",
      "Block Code": o.blockCode || "",
      Village: o.village || "",
      "Village Code": o.villageCode || "",
    }));

    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Import Result");
    XLSX.writeFile(wb, `form_location_import_result_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  // ─── Table columns ────────────────────────────────────────────────────────

  const activeCount   = assigned.filter(r => r.isActive).length;
  const inactiveCount = assigned.length - activeCount;

  const query = locationSearch.trim().toLowerCase();
  const visibleLocations = assigned.filter(row =>
    [row.state, row.stateCode, row.district, row.districtCode, row.block, row.blockCode,
      row.village, row.villageCode].some(value => String(value ?? "").toLowerCase().includes(query))
  );

  const columns = [
    { title: "#", key: "index", width: 50, render: (_, __, i) => i + 1 },
    { title: "State",    dataIndex: "state",    key: "state" },
    { title: "District", dataIndex: "district", key: "district" },
    {
      title: "Block",
      dataIndex: "block",
      key: "block",
      render: (text, r) => text ? (
        <Space>
          <Text strong>{text}</Text>
          {r.blockCode ? <Tag color="blue">{r.blockCode}</Tag> : null}
        </Space>
      ) : <Text type="secondary">—</Text>,
    },
    {
      title: "Village",
      dataIndex: "village",
      key: "village",
      render: (text, r) => text ? (
        <Space>
          <Text>{text}</Text>
          {r.villageCode ? <Tag color="cyan">{r.villageCode}</Tag> : null}
        </Space>
      ) : <Text type="secondary">—</Text>,
    },
    {
      title: "Type",
      dataIndex: "entryType",
      key: "entryType",
      width: 90,
      render: (type) => {
        const t = type || "BLOCK";
        const label = t.charAt(0) + t.slice(1).toLowerCase();
        return <Tag color={TYPE_COLOR[t] || "default"}>{label}</Tag>;
      },
    },
    {
      title: "Active",
      dataIndex: "isActive",
      key: "isActive",
      width: 80,
      render: (val, record) => (
        <Tooltip title={val ? "Click to deactivate" : "Click to activate"}>
          <Switch
            size="small"
            checked={!!val}
            loading={togglingId === record.id}
            onChange={checked => handleToggleActive(record, checked)}
          />
        </Tooltip>
      ),
    },
    {
      title: "Action",
      key: "action",
      width: 110,
      render: (_, record) => (
        <Popconfirm
          title="Permanently remove this entry?"
          okText="Remove"
          okButtonProps={{ danger: true }}
          onConfirm={() => handleRemove(record)}
        >
          <Button size="small" danger icon={<DeleteOutlined />}>Remove</Button>
        </Popconfirm>
      ),
    },
  ];

  // ─── Render ───────────────────────────────────────────────────────────────

  return (
    <div style={{ padding: "24px", maxWidth: 1100, margin: "0 auto" }}>
      <div style={{ marginBottom: 20 }}>
        <Title level={4} style={{ margin: 0, color: "#002147" }}>
          <AppstoreOutlined style={{ marginRight: 8 }} />
          Form Location Management
        </Title>
        <Text type="secondary" style={{ fontSize: 13 }}>
          Add districts, blocks, or villages to survey forms and choose which forms each location should be active for.
        </Text>
      </div>

      {/* ── ADD LOCATION (tabbed) ── */}
      <Card
        style={{ borderRadius: 12, marginBottom: 24, border: "1px solid #E5E7EB" }}
        bodyStyle={{ padding: "0 24px 24px" }}
      >
        <Tabs
          activeKey={addMode}
          onChange={setAddMode}
          items={[
            {
              key: "existing",
              label: <Space><EnvironmentOutlined />From Existing</Space>,
              children: (
                <Form form={form} layout="vertical" onFinish={handleSubmit}>

                  {/* Entry type */}
                  <Form.Item label="Entry Type" style={{ marginBottom: 20 }}>
                    <Radio.Group
                      value={entryType}
                      onChange={e => handleEntryTypeChange(e.target.value)}
                      buttonStyle="solid"
                    >
                      {ENTRY_TYPES.map(et => (
                        <Radio.Button key={et.value} value={et.value}>{et.label}</Radio.Button>
                      ))}
                    </Radio.Group>
                  </Form.Item>

                  {/* Location cascade */}
                  <Row gutter={16}>
                    <Col xs={24} sm={12} md={entryType === "DISTRICT" ? 12 : 8}>
                      <Form.Item label="State" name="state" rules={[{ required: true, message: "Select a state" }]}>
                        <Select
                          placeholder="Select State"
                          onChange={handleStateChange}
                          showSearch
                          filterOption={(i, o) => o?.children?.toLowerCase().includes(i.toLowerCase())}
                        >
                          {stateNames.map(name => <Option key={name} value={name}>{name}</Option>)}
                        </Select>
                      </Form.Item>
                    </Col>

                    <Col xs={24} sm={12} md={entryType === "DISTRICT" ? 12 : 8}>
                      <Form.Item label="District" name="district" rules={[{ required: true, message: "Select a district" }]}>
                        <Select
                          placeholder="Select District"
                          onChange={handleDistrictChange}
                          disabled={!selectedState}
                          showSearch
                          filterOption={(i, o) => o?.children?.toLowerCase().includes(i.toLowerCase())}
                        >
                          {locationOptions(districtOptions, "district")}
                        </Select>
                      </Form.Item>
                    </Col>

                    {(entryType === "BLOCK" || entryType === "VILLAGE") && (
                      <Col xs={24} sm={12} md={8}>
                        <Form.Item label="Block" name="block" rules={[{ required: true, message: "Select a block" }]}>
                          <Select
                            placeholder="Select Block"
                            onChange={handleBlockChange}
                            disabled={!selectedDistrict}
                            showSearch
                            filterOption={(i, o) => o?.children?.toLowerCase().includes(i.toLowerCase())}
                          >
                            {locationOptions(blockOptions, "block")}
                          </Select>
                        </Form.Item>
                      </Col>
                    )}

                    {entryType === "VILLAGE" && (
                      <Col xs={24} sm={12} md={8}>
                        <Form.Item label="Village" name="village" rules={[{ required: true, message: "Select a village" }]}>
                          <Select
                            placeholder="Select Village"
                            onChange={handleVillageChange}
                            disabled={!selectedBlock}
                            showSearch
                            filterOption={(i, o) => o?.children?.toLowerCase().includes(i.toLowerCase())}
                          >
                            {locationOptions(villageOptions, "village")}
                          </Select>
                        </Form.Item>
                      </Col>
                    )}
                  </Row>

                  {/* Form selection */}
                  <Form.Item
                    label="Active for Forms"
                    style={{ marginBottom: 16 }}
                    extra="Select which survey forms this location should be active for"
                  >
                    <Checkbox.Group
                      options={FORMS.map(f => ({ label: f.label, value: f.key }))}
                      value={selectedForms}
                      onChange={setSelectedForms}
                    />
                  </Form.Item>

                  <Form.Item style={{ marginBottom: 0 }}>
                    <Button
                      type="primary"
                      htmlType="submit"
                      icon={<PlusOutlined />}
                      loading={submitting}
                      disabled={selectedForms.length === 0}
                      style={{ background: "#002147", borderColor: "#002147" }}
                    >
                      Add {entryType === "DISTRICT" ? "District (all blocks)" : entryType === "VILLAGE" ? "Village" : "Block"}
                    </Button>
                  </Form.Item>
                </Form>
              ),
            },
            {
              key: "new",
              label: <Space><EditOutlined />Add New Location</Space>,
              children: (
                <Form form={customForm} layout="vertical" onFinish={handleCustomSubmit}>

                  {/* Entry type */}
                  <Form.Item label="What are you adding?" style={{ marginBottom: 20 }}>
                    <Radio.Group
                      value={customEntryType}
                      onChange={e => {
                        setCustomEntryType(e.target.value);
                        setCustomStateCode(null); setCustomStateName(null);
                        setCustomSelStateCode(null);
                        setCustomSelDistrict(null);
                        setCustomSelBlock(null);
                        customForm.resetFields([
                          "customState","customDistrict","customDistrictCode",
                          "customBlock","customBlockCode","customVillage","customVillageCode",
                          "customStateSelB","customDistrictSel","customStateSelV",
                          "customDistrictSelV","customBlockSelV",
                        ]);
                      }}
                      buttonStyle="solid"
                    >
                      {ENTRY_TYPES.map(et => (
                        <Radio.Button key={et.value} value={et.value}>{et.label}</Radio.Button>
                      ))}
                    </Radio.Group>
                  </Form.Item>

                  {/* Location inputs: dropdowns for parent levels, name+code pairs for new items */}
                  <Row gutter={16}>

                    {/* ── New District ── */}
                    {customEntryType === "DISTRICT" && (<>
                      <Col xs={24} sm={12} md={6}>
                        <Form.Item label="State" name="customState" rules={[{ required: true, message: "Select a state" }]}>
                          <Select
                            placeholder="Select State"
                            onChange={value => {
                              const s = StateList.find(x => x.text === value);
                              setCustomStateCode(s?.state_code ?? null);
                              setCustomStateName(value);
                            }}
                            showSearch
                            filterOption={(i, o) => o?.children?.toLowerCase().includes(i.toLowerCase())}
                          >
                            {StateList.map(s => <Option key={s.state_code} value={s.text}>{s.text}</Option>)}
                          </Select>
                        </Form.Item>
                      </Col>
                      <Col xs={24} sm={12} md={6}>
                        <Form.Item label="New District Name" name="customDistrict"
                          rules={[{ required: true, message: "Enter district name" }, { min: 2 }]}>
                          <Input placeholder="District name" maxLength={100} disabled={!customStateName} />
                        </Form.Item>
                        <Form.Item label="District Code (max 3 characters)" name="customDistrictCode"
                          rules={codeRules("District code", CODE_LIMITS.district)}>
                          <Input placeholder="e.g. D01" maxLength={CODE_LIMITS.district} disabled={!customStateName} />
                        </Form.Item>
                      </Col>
                      <Col xs={24} sm={12} md={6}>
                        <Form.Item label="New Block Name" name="customBlock"
                          rules={[{ required: true, message: "Enter block name" }, { min: 2 }]}>
                          <Input placeholder="Block name" maxLength={100} disabled={!customStateName} />
                        </Form.Item>
                        <Form.Item label="Block Code (max 6 characters)" name="customBlockCode"
                          rules={codeRules("Block code", CODE_LIMITS.block)}>
                          <Input placeholder="e.g. B001" maxLength={CODE_LIMITS.block} disabled={!customStateName} />
                        </Form.Item>
                      </Col>
                      <Col xs={24} sm={12} md={6}>
                        <Form.Item label="New Village Name" name="customVillage"
                          rules={[{ required: true, message: "Enter village name" }, { min: 2 }]}>
                          <Input placeholder="Village name" maxLength={150} disabled={!customStateName} />
                        </Form.Item>
                        <Form.Item label="Village Code (max 2 characters)" name="customVillageCode"
                          extra="Kept exactly as typed, leading zeros included."
                          rules={codeRules("Village code", CODE_LIMITS.village)}>
                          <Input placeholder="e.g. 01" maxLength={CODE_LIMITS.village} disabled={!customStateName} />
                        </Form.Item>
                      </Col>
                    </>)}

                    {/* ── New Block ── */}
                    {customEntryType === "BLOCK" && (<>
                      <Col xs={24} sm={12} md={6}>
                        <Form.Item label="State" name="customStateSelB"
                          rules={[{ required: true, message: "Select a state" }]}>
                          <Select
                            placeholder="Select state"
                            showSearch
                            filterOption={(i, o) => o?.children?.toLowerCase().includes(i.toLowerCase())}
                            onChange={value => {
                              const s = StateList.find(x => x.text === value);
                              setCustomSelStateCode(s?.state_code ?? null);
                              setCustomSelDistrict(null);
                              customForm.setFieldsValue({
                                customDistrictSel: undefined,
                                customBlock: undefined, customBlockCode: undefined,
                                customVillage: undefined, customVillageCode: undefined,
                              });
                            }}
                          >
                            {StateList.map(s => <Option key={s.state_code} value={s.text}>{s.text}</Option>)}
                          </Select>
                        </Form.Item>
                        <Form.Item label="District" name="customDistrictSel"
                          rules={[{ required: true, message: "Select a district" }]}>
                          <Select
                            placeholder="Select district"
                            disabled={!customSelStateCode}
                            showSearch
                            filterOption={(i, o) => o?.children?.toLowerCase().includes(i.toLowerCase())}
                            onChange={(_, opt) => {
                              setCustomSelDistrict(opt.data);
                              customForm.setFieldsValue({
                                customBlock: undefined, customBlockCode: undefined,
                                customVillage: undefined, customVillageCode: undefined,
                              });
                            }}
                          >
                            {locationData.districts
                              .filter(d => String(d.stateCode) === String(customSelStateCode))
                              .map(d => (
                                <Option key={d.districtCode} value={d.districtCode} data={d}>{d.district}</Option>
                              ))}
                          </Select>
                        </Form.Item>
                      </Col>
                      <Col xs={24} sm={12} md={6}>
                        <Form.Item label="New Block Name" name="customBlock"
                          rules={[{ required: true, message: "Enter block name" }, { min: 2 }]}>
                          <Input placeholder="Block name" maxLength={100} disabled={!customSelDistrict} />
                        </Form.Item>
                        <Form.Item label="Block Code (max 6 characters)" name="customBlockCode"
                          rules={codeRules("Block code", CODE_LIMITS.block)}>
                          <Input placeholder="e.g. B001" maxLength={CODE_LIMITS.block} disabled={!customSelDistrict} />
                        </Form.Item>
                      </Col>
                      <Col xs={24} sm={12} md={6}>
                        <Form.Item label="New Village Name" name="customVillage"
                          rules={[{ required: true, message: "Enter village name" }, { min: 2 }]}>
                          <Input placeholder="Village name" maxLength={150} disabled={!customSelDistrict} />
                        </Form.Item>
                        <Form.Item label="Village Code (max 2 characters)" name="customVillageCode"
                          extra="Kept exactly as typed, leading zeros included."
                          rules={codeRules("Village code", CODE_LIMITS.village)}>
                          <Input placeholder="e.g. 01" maxLength={CODE_LIMITS.village} disabled={!customSelDistrict} />
                        </Form.Item>
                      </Col>
                    </>)}

                    {/* ── New Village ── */}
                    {customEntryType === "VILLAGE" && (<>
                      <Col xs={24} sm={12} md={6}>
                        <Form.Item label="State" name="customStateSelV"
                          rules={[{ required: true, message: "Select a state" }]}>
                          <Select
                            placeholder="Select state"
                            showSearch
                            filterOption={(i, o) => o?.children?.toLowerCase().includes(i.toLowerCase())}
                            onChange={value => {
                              const s = StateList.find(x => x.text === value);
                              setCustomSelStateCode(s?.state_code ?? null);
                              setCustomSelDistrict(null);
                              setCustomSelBlock(null);
                              customForm.setFieldsValue({
                                customDistrictSelV: undefined,
                                customBlockSelV: undefined,
                                customVillage: undefined, customVillageCode: undefined,
                              });
                            }}
                          >
                            {StateList.map(s => <Option key={s.state_code} value={s.text}>{s.text}</Option>)}
                          </Select>
                        </Form.Item>
                      </Col>
                      <Col xs={24} sm={12} md={6}>
                        <Form.Item label="District" name="customDistrictSelV"
                          rules={[{ required: true, message: "Select a district" }]}>
                          <Select
                            placeholder="Select district"
                            disabled={!customSelStateCode}
                            showSearch
                            filterOption={(i, o) => o?.children?.toLowerCase().includes(i.toLowerCase())}
                            onChange={(_, opt) => {
                              setCustomSelDistrict(opt.data);
                              setCustomSelBlock(null);
                              customForm.setFieldsValue({
                                customBlockSelV: undefined,
                                customVillage: undefined, customVillageCode: undefined,
                              });
                            }}
                          >
                            {locationData.districts
                              .filter(d => String(d.stateCode) === String(customSelStateCode))
                              .map(d => (
                                <Option key={d.districtCode} value={d.districtCode} data={d}>{d.district}</Option>
                              ))}
                          </Select>
                        </Form.Item>
                        <Form.Item label="Block" name="customBlockSelV"
                          rules={[{ required: true, message: "Select a block" }]}>
                          <Select
                            placeholder="Select block"
                            disabled={!customSelDistrict}
                            showSearch
                            filterOption={(i, o) => o?.children?.toLowerCase().includes(i.toLowerCase())}
                            onChange={(_, opt) => {
                              setCustomSelBlock(opt.data);
                              customForm.setFieldsValue({
                                customVillage: undefined, customVillageCode: undefined,
                              });
                            }}
                          >
                            {locationData.blocks
                              .filter(b => b.stateCode === customSelDistrict?.stateCode && b.districtCode === customSelDistrict?.districtCode)
                              .map(b => (
                                <Option key={b.blockCode} value={b.blockCode} data={b}>{b.block}</Option>
                              ))}
                          </Select>
                        </Form.Item>
                      </Col>
                      <Col xs={24} sm={12} md={6}>
                        <Form.Item label="New Village Name" name="customVillage"
                          rules={[{ required: true, message: "Enter village name" }, { min: 2 }]}>
                          <Input placeholder="Village name" maxLength={150} disabled={!customSelBlock} />
                        </Form.Item>
                        <Form.Item label="Village Code (max 2 characters)" name="customVillageCode"
                          extra="Kept exactly as typed, leading zeros included."
                          rules={codeRules("Village code", CODE_LIMITS.village)}>
                          <Input placeholder="e.g. 01" maxLength={CODE_LIMITS.village} disabled={!customSelBlock} />
                        </Form.Item>
                      </Col>
                    </>)}

                  </Row>

                  <Divider style={{ margin: "12px 0" }} />

                  {/* Form selection */}
                  <Form.Item
                    label="Active for Forms"
                    style={{ marginBottom: 16 }}
                    extra="Select which survey forms this new location should be active for"
                  >
                    <Checkbox.Group
                      options={FORMS.map(f => ({ label: f.label, value: f.key }))}
                      value={customForms}
                      onChange={setCustomForms}
                    />
                  </Form.Item>

                  <Form.Item style={{ marginBottom: 0 }}>
                    <Button
                      type="primary"
                      htmlType="submit"
                      icon={<PlusOutlined />}
                      loading={customSubmitting}
                      disabled={customForms.length === 0}
                      style={{ background: "#d4a017", borderColor: "#d4a017" }}
                    >
                      Add {customEntryType === "DISTRICT" ? "New District + Village" : customEntryType === "BLOCK" ? "New Block + Village" : "New Village"}
                    </Button>
                  </Form.Item>
                </Form>
              ),
            },
            {
              key: "import",
              label: <Space><CloudUploadOutlined />Bulk Import</Space>,
              children: (
                <div style={{ paddingTop: 8 }}>
                  <Alert
                    type="info"
                    showIcon
                    style={{ marginBottom: 20 }}
                    message="Import many locations from Excel"
                    description={
                      <span>
                        1. Download the template &nbsp;•&nbsp; 2. Fill one row per village — pick the
                        state, then the district and block dropdowns show only that parent's entries and
                        the <code>*_code</code> columns fill in automatically (type a new name to add one
                        that isn't in the list) &nbsp;•&nbsp; 3. Tick the forms you intend to import
                        &nbsp;•&nbsp; 4. Upload. Every row is imported as a village-level entry. Only valid
                        rows are saved; any row whose <code>form_key</code> is not ticked below is rejected,
                        and every row's outcome (added / re-activated / skipped / failed with reason) is
                        listed and downloadable as Excel.
                      </span>
                    }
                  />

                  <Space direction="vertical" size="large" style={{ width: "100%" }}>
                    <Button
                      icon={<DownloadOutlined />}
                      loading={downloadingTpl}
                      onClick={handleDownloadTemplate}
                    >
                      Download Excel Template
                    </Button>

                    <Form.Item
                      label="Import into Forms (allow-list)"
                      style={{ marginBottom: 0 }}
                      extra="A row is saved only if its form_key is one of these ticked forms."
                    >
                      <Checkbox.Group
                        options={FORMS.map(f => ({ label: f.label, value: f.key }))}
                        value={importForms}
                        onChange={setImportForms}
                      />
                    </Form.Item>

                    <Upload.Dragger
                      accept=".xlsx"
                      maxCount={1}
                      beforeUpload={(f) => { setImportFile(f); setImportResult(null); return false; }}
                      onRemove={() => { setImportFile(null); setImportResult(null); }}
                      fileList={importFile ? [importFile] : []}
                    >
                      <p className="ant-upload-drag-icon"><UploadOutlined /></p>
                      <p className="ant-upload-text">Click or drag the filled .xlsx here</p>
                      <p className="ant-upload-hint">Only .xlsx files exported from the template are supported.</p>
                    </Upload.Dragger>

                    <Button
                      type="primary"
                      icon={<CloudUploadOutlined />}
                      loading={importing}
                      disabled={!importFile || importForms.length === 0}
                      onClick={handleBulkImport}
                      style={{ background: "#002147", borderColor: "#002147" }}
                    >
                      Import Locations
                    </Button>

                    {importResult && (
                      <Card size="small" style={{ borderRadius: 10, border: "1px solid #E5E7EB" }}>
                        <Space wrap size="middle" style={{ marginBottom: 16, width: "100%", justifyContent: "space-between" }}>
                          <Space wrap size="middle">
                            <Tag color="blue">Total rows: {importResult.totalRows}</Tag>
                            <Tag color="green">Added: {importResult.importedCount}</Tag>
                            <Tag color="cyan">Re-activated: {importResult.reactivatedCount}</Tag>
                            <Tag color="default">Skipped (already present): {importResult.skippedDuplicateCount}</Tag>
                            <Tag color={importResult.failedCount ? "red" : "default"}>Failed: {importResult.failedCount}</Tag>
                          </Space>
                          {importResult.outcomes?.length > 0 && (
                            <Button size="small" icon={<DownloadOutlined />} onClick={handleDownloadReport}>
                              Download Result Report (Excel)
                            </Button>
                          )}
                        </Space>
                        {importResult.outcomes?.length > 0 && (
                          <Table
                            size="small"
                            dataSource={importResult.outcomes}
                            rowKey="rowNumber"
                            pagination={{ pageSize: 8, showSizeChanger: false }}
                            columns={[
                              { title: "Row", dataIndex: "rowNumber", key: "rowNumber", width: 60 },
                              {
                                title: "Status", dataIndex: "status", key: "status", width: 120,
                                filters: [
                                  { text: "Imported", value: "IMPORTED" },
                                  { text: "Re-activated", value: "REACTIVATED" },
                                  { text: "Skipped", value: "SKIPPED" },
                                  { text: "Failed", value: "FAILED" },
                                ],
                                onFilter: (v, r) => r.status === v,
                                render: (s) => <Tag color={STATUS_COLOR[s] || "default"}>{s}</Tag>,
                              },
                              { title: "Form", dataIndex: "formKey", key: "formKey", width: 130 },
                              { title: "District", dataIndex: "district", key: "district" },
                              { title: "Block", dataIndex: "block", key: "block" },
                              { title: "Reason", dataIndex: "reason", key: "reason" },
                            ]}
                          />
                        )}
                      </Card>
                    )}
                  </Space>
                </div>
              ),
            },
          ]}
        />
      </Card>

      {/* ── TABLE SECTION ── */}
      <Segmented
        block
        options={FORMS.map(f => ({ label: f.label, value: f.key }))}
        value={formKey}
        onChange={val => setFormKey(val)}
        style={{ marginBottom: 20 }}
      />

      <Card
        style={{ borderRadius: 12, border: "1px solid #E5E7EB" }}
        bodyStyle={{ padding: 0 }}
        title={
          <Space>
            <span>Locations for <strong>{formKey}</strong></span>
            <Tag color="geekblue">{activeCount} active</Tag>
            {inactiveCount > 0 && <Tag color="default">{inactiveCount} inactive</Tag>}
          </Space>
        }
        extra={
          assigned.length > 0 && (
            <Space>
              <Button
                size="small"
                type="primary"
                loading={bulkToggling}
                disabled={activeCount === assigned.length || loadingList}
                onClick={() => handleToggleAll(true)}
              >
                Activate All
              </Button>
              <Button
                size="small"
                danger
                ghost
                loading={bulkToggling}
                disabled={inactiveCount === assigned.length || loadingList}
                onClick={() => handleToggleAll(false)}
              >
                Deactivate All
              </Button>
            </Space>
          )
        }
      >
        {bulkReport && (
          <Alert
            type={bulkReport.ok > 0 ? "warning" : "error"}
            showIcon
            closable
            onClose={() => setBulkReport(null)}
            style={{ margin: 12 }}
            message={`${bulkReport.ok} of ${bulkReport.total} location(s) ${bulkReport.action}; ${bulkReport.failures.length} failed`}
            description={
              <ul style={{ margin: 0, paddingLeft: 18, maxHeight: 160, overflowY: "auto" }}>
                {bulkReport.failures.map(f => (
                  <li key={f.id}><Text strong>{f.label}</Text>: {f.reason}</li>
                ))}
              </ul>
            }
          />
        )}
        <Button icon={<DownloadOutlined />} loading={exportingLocations} onClick={downloadLocations}
          style={{ marginRight: 12, marginBottom: 12 }}>
          Download all form locations (Excel)
        </Button>
        <Input.Search
          aria-label="Search assigned locations"
          placeholder="Search by location name or code"
          allowClear
          value={locationSearch}
          onChange={event => setLocationSearch(event.target.value)}
          style={{ maxWidth: 360, marginBottom: 12 }}
        />
        {query && <Text type="secondary" role="status" style={{ marginLeft: 12 }}>
          {visibleLocations.length} matching {visibleLocations.length === 1 ? "location" : "locations"}
        </Text>}
        <Table
          dataSource={visibleLocations}
          columns={columns}
          rowKey={r => r.id ?? `${r.blockCode}__${r.villageCode ?? ""}`}
          loading={loadingList}
          pagination={query ? false : { pageSize: 10, showSizeChanger: false }}
          size="small"
          rowClassName={r => r.isActive === false ? "row-inactive" : ""}
          locale={{ emptyText: <Empty description={query ? "No matching locations" : "No locations assigned to this form yet."} /> }}
          style={{ borderRadius: "0 0 12px 12px" }}
        />
      </Card>
      <style>{`.row-inactive td { opacity: 0.45; }`}</style>
    </div>
  );
}
