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
