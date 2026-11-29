import React from "react";
import { useTranslation } from "react-i18next";
import { LANGUAGES } from "../../constants";

export default function FormLanguageSelect() {
  const { t, i18n } = useTranslation();
  return (
    <label style={{ display: "flex", alignItems: "center", gap: 8, margin: "12px 0" }}>
      {t("language")}
      <select
        value={i18n.resolvedLanguage || "en"}
        onChange={(event) => i18n.changeLanguage(event.target.value)}
        style={{ padding: "6px 8px", font: "inherit" }}
      >
        {LANGUAGES.map(({ code, label }) => (
          <option key={code} value={code}>{label}</option>
        ))}
      </select>
    </label>
  );
}
