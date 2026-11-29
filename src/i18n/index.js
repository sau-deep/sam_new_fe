import surveyUITEL from "assets/i18n/surveyUI/tel.json";
import surveyUIODI from "assets/i18n/surveyUI/odi.json";
import surveyUIHI from "assets/i18n/surveyUI/hi.json";
import surveyUIBN from "assets/i18n/surveyUI/bn.json";
import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import LanguageDetector from "i18next-browser-languagedetector";
import { translationBN, translationEN, translationHI, translationODI, translationTEL } from "assets/i18n";

i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources: {
      bn: { surveyUI: surveyUIBN, translation: translationBN },
      en: { translation: translationEN },
      hi: { surveyUI: surveyUIHI, translation: translationHI },
      odi: { surveyUI: surveyUIODI, translation: translationODI },
      tel: { surveyUI: surveyUITEL, translation: translationTEL },
    },
    fallbackLng: "en",
    interpolation: { escapeValue: false },
    detection: {
      order: ["localStorage", "navigator"],
      caches: ["localStorage"],
    },
  });

export default i18n;
