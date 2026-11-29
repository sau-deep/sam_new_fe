import i18n from 'i18next';

// Keep stored answers and validation state independent of the display language.
export function surveyText(text, values) {
  if (typeof text !== 'string' || !text) return text;
  if (!i18n.isInitialized) {
    return values ? text.replace(/\{\{(\w+)\}\}/g, (match, key) => values[key] ?? match) : text;
  }
  return i18n.t(text, {
    ns: 'surveyUI',
    keySeparator: false,
    nsSeparator: false,
    defaultValue: text,
    ...values,
  });
}


// The stored Odia and Telugu language codes predate BCP 47.
export function surveyLocale() {
  const language = i18n.resolvedLanguage || "en";
  return { odi: "or-IN", tel: "te-IN", bn: "bn-IN", hi: "hi-IN", en: "en-IN" }[language] || "en-IN";
}

export function surveyDate(date, month = "short", withTime = false) {
  return new Intl.DateTimeFormat(surveyLocale(), {
    day: "2-digit", month, year: "numeric",
    ...(withTime ? { hour: "2-digit", minute: "2-digit", hour12: false } : {}),
  }).format(date);
}
