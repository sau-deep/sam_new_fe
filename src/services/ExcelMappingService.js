import { durationTitle, formatDuration } from '../utils/surveyDuration';
import caEnglishLabels from '../assets/i18n/biannual/en.json';
import {
  BIANNUAL_RULE_FIELDS, BIANNUAL_REQUIRED_FIELDS, BIANNUAL_FIELD_ALIASES,
  ageMonthsAtVisit, biannualAnswer, getBiannualFieldState, isBiannualAnswerBlank,
} from '../pages/survey/payload/biannualRules';

// Export a copy of the stored response. Explicitly skipped answers belong in the
// review sheet, not under questions the interview never asked. A missing parent
// on a historical record is unknown: retain that answer rather than guessing.
const biannualExportContext = raw => ({
  ...raw,
  currentHt: !isBiannualAnswerBlank(raw.currentHt) ? raw.currentHt : raw.current_ht,
  childVisitHealthFacilityReason: raw.childVisitHealthFacilityReason ?? raw.childVisitHealthFacility_reason,
});
const biannualExportAnswers = raw => {
  const source = biannualExportContext(raw);
  const out = { ...source };
  Object.keys(out).forEach(field => {
    if (getBiannualFieldState(field, source) === 'skipped') out[field] = '';
  });
  if (getBiannualFieldState('currentHt', source) === 'skipped') out.current_ht = '';
  return out;
};

const biannualReviewLabel = field => field
  .replace(/OtherText$/, ' Other Detail')
  .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
  .replace(/_/g, ' ')
  .replace(/^./, first => first.toUpperCase());
/**
 * Excel Mapping Service - Frontend-only solution for routine monitoring data export
 * Handles complex multiple-choice fields and "Others" options without backend changes
 */

// ── Saved-field definitions for the Complete Response downloads (audit E01/E05) ──
// Headers come from these definitions, not from whichever values happen to be
// non-null in the selected rows, so a field that is blank in every row still gets
// its column. Existing columns keep the headers and order earlier downloads had
// (the backend's JSON order as of the previous release); fields added since are
// appended. Keys the API returns that are not listed here come after the listed
// ones, so new backend fields still reach the workbook.

// Household Checklist. The leading part is the exact column order every earlier
// Complete Response download used (entity order as of the previous release); new
// fields are APPENDED so existing columns keep their positions.
const HOUSEHOLD_FIELDS = Object.freeze([
  'id', 'nameParticipant', 'verbalConsent', 'date', 'time', 'state', 'stateCode', 'district',
  'districtCode', 'block', 'blockCode', 'village', 'villageCode', 'clusterNumber', 'structureCode',
  'householdNumber', 'mobileNumber', 'headOfHousehold', 'numberOfChildren', 'childrenStayingHh',
  'locationHousehold', 'latitude', 'longitude', 'locationAccuracyMeters', 'locationCapturedAt',
  'childId', 'responseMode', 'createdOn', 'createdBy',
  // Appended:
  'reverseGeocodedAddress',
]);

// Follow-Up Assessment: previous order, then appended fields (THR11 / THR13 Other details).
const FOLLOWUP_FIELDS = Object.freeze([
  'id', 'visitDate', 'state', 'stateCode', 'district', 'districtCode', 'block', 'blockCode',
  'village', 'villageCode', 'icdsProject', 'childCode', 'latitude', 'longitude',
  'locationAccuracyMeters', 'locationCapturedAt', 'childId', 'nameOfRespondent', 'sexOfRespondent',
  'ageRespondent', 'educationRespondent', 'childName', 'childSex', 'childDob', 'birthWeight',
  'childAgeMonths', 'chronicMedicalCondition', 'chronicMedicalConditionSpecify',
  'childWeightLast1Month', 'weightMeasuredTimes', 'childHeightLast1Month', 'heightMeasuredTimes',
  'receivedThr', 'receivedThrMonthsCount', 'infoRecordsVerification', 'reasonNotReceivedThr',
  'receivedThrSam', 'quantityThrReceived', 'thrConsumed', 'reasonNotConsumed', 'whoConsumedThr',
  'daysThrConsumed1Month', 'quantityThrEveryDay', 'thrMostLiked', 'storeThrPacket',
  'receivedOtherThr', 'receivedOtherFoodAwc', 'fedSolidOrSemisolidFood',
  'timesFedSolidOrSemisolidFood', 'yesterdayFoodItemsConsumed', 'howToEnrichHomemadeFood',
  'toldAboutUndernutritionTreatment', 'referredToHealthFacility', 'takenToHealthFacility',
  'reasonNotTakenToHealthFacility', 'admittedToHealthFacility', 'receivedMedicinesFromAnmOrMo',
  'consumedAntibiotics', 'consumedDewormingMedicine', 'consumedIronSyrup',
  'timesIronSyrupConsumed', 'reasonLessIronSyrupConsumed', 'consumedMultivitamin',
  'timesMultivitaminConsumed', 'reasonLessMultivitaminConsumed', 'awwHomeVisitsCount',
  'familyPresentDuringAwwVisit', 'familyMembersPresentDuringAwwVisit', 'awwInformationDiscussed',
  'awwCounselingToolsUsed', 'ashaHomeVisitsCount', 'familyPresentDuringAshaVisit',
  'familyMembersPresentDuringAshaVisit', 'ashaInformationDiscussed', 'ashaCounselingToolsUsed',
  'recordedWeightAtAdmission', 'recordedHeightLengthAtAdmission', 'admissionMeasurementDate',
  'lastRecordedWeight', 'lastRecordedHeightLength', 'lastMeasurementDate', 'currentWeight',
  'currentHeightLength', 'measurementMethod', 'bilateralPittingOedema', 'reasonNotMeasured',
  'relevantInfo', 'responseMode', 'createdOn', 'createdBy',
  // Appended:
  'quantityThrEveryDayOtherText', 'storeThrPacketOtherText',
]);

const RMC_AWC_FIELDS = Object.freeze([
  'samChildrenTotal', 'samChildren06', 'samChildren65', 'cmamChildrenTotal', 'cmamChildren06',
  'cmamChildren65', 'variationReason', 'weighingScale', 'salterScale', 'infantometer',
  'stadiometer', 'supplementaryNutrition', 'registerAvailability', 'poshanTrackerUpdated',
  'reasonPoshanTrackerNotUpdated', 'amoxycillinSyrup', 'folicAcidTablet', 'albendazole', 'vitA',
  'ifaSyrup', 'multivitaminSyrup', 'zinc', 'ors', 'pcm', 'cmamTraining', 'cmamTrainingMonth',
  'cmamTrainingDiscussed', 'dateChildMeasured', 'childSex', 'childAge', 'childWeight',
  'childHeight', 'instrumentAww', 'measurementFollowedStep', 'childWeightAww',
  'childWeightFieldMonitor', 'childHeightInstrument', 'childHeightSteps', 'childHeightAww',
  'childHeightFieldMonitor', 'classifyWastingAww', 'nutritionalStatusXScorecard',
  'screeningSamChildren', 'appetiteTestFood', 'nutritionalOedema', 'childNrcMtc',
  'childFollowupCmam', 'activitiesFollowupCmam',
]);

const RMC_CBE_FIELDS = Object.freeze([
  'themeOfCbe', 'typeOfBeneficiaryAttendedCbe', 'serviceProvidersPresentCbe',
  'groupCounsellingConducted', 'counsellingTopicsCbe', 'counsellingAidsUsed',
  'otherImportantObservation',
]);

const RMC_VHSND_FIELDS = Object.freeze([
  'vhsndVisitDay', 'physicalExamSam', 'testConductedSam', 'vhsndMedicalComplication',
  'vhsndAppetiteTestConducted', 'childReferralNrc', 'motherAgreeNrc', 'motherNotAgreeReason',
  'childEnrolledCmam', 'vhsndAmoxycillin', 'vhsndFolicAcidTablet', 'vhsndAlbendazole',
  'vhsndIfaSyrup', 'vhsndVitA', 'vhsndMultivitaminSyrup', 'vhsndZinc', 'vhsndOrs', 'vhsndPcm',
  'firstDoseAmoxicillin', 'motherAmoxicillin', 'motherAmoxicillinCounselled', 'childFolic',
  'albendazoleGuidelines', 'vitAEnrolement', 'firstDoseMultivit', 'motherMultivitamin',
  'motherCounsel', 'motherThr', 'motherGivenMessage', 'childDischargedCmam', 'counsellingAids',
  'cmamTraining', 'cmamTrainingMonth', 'confirmChildSam', 'assessingMedicalComplication',
  'childSamReferredNrc', 'medicinesGivenCommunityLevel',
]);

const RMC_HOUSEHOLD_FIELDS = Object.freeze([
  'nameOfChild', 'currentAgeMonths', 'sexOfChild', 'currentFollowupOrRecovered',
  'childCardRecordAvailability', 'typeOfRecordAvailable', 'lastWeighedDate',
  'lastMeasuredHeightDate', 'whoMeasuredChild', 'awwVisitsPastMonth', 'awwActionsDuringVisit',
  'frequencyOfWeightMeasurement', 'anmMedicineAtEnrollment', 'medicinesConsumedDuringTreatment',
  'childConsumeAntibioticFiveDays', 'thrReceivedFromAwc', 'thrNotReceivedReasonChild',
  'recordForVerification', 'qtyThrReceivedPastMonth', 'childConsumeThr', 'childNotConsumeThr',
  'whoConsumeThr', 'daysThrConsumeChild', 'thrQtyPrepareChild', 'storeThr',
  'counsellingOnHomeFood', 'counsellingAdviceReceive', 'nameOfChild06', 'sexOfChild06',
  'currentAgeMonths06', 'breastfedInLast24Hours', 'breastfedPerDay', 'breastfedPerNight',
  'foodsOrDrinksReceived', 'reasonsNotExclusivelyBreastfed', 'bottleUsedToFeedMilk',
  'awwHomeVisitsLast4Weeks', 'ashaHomeVisitsLast4Weeks', 'anmHomeVisitsLast4Weeks',
  'receieveAdviceFeeding', 'adviceReceive', 'childWeighedAwc', 'childWeighedAware',
  'childWeighedLastAwc', 'childGrowingWell', 'nameOfChild68', 'sexOfChild68', 'currentAgeMonths68',
  'startedTakingFoodOtherThanBreastmilk', 'annaprashanConductedAtAwc', 'familyAttendedAnnaprashan',
  'timesBreastfedInLast24Hours', 'timesFedFoodInLast24Hours', 'porridgeFrequency',
  'fortifiedBabyFoodFrequency', 'grainsFoodFrequency', 'yellowOrangeVegetables',
  'rootsFoodFrequency', 'darkGreenLeafyVegetables', 'ripeFruitsFrequency',
  'otherFruitsVegetablesFrequency', 'dryFruitsFrequency', 'organMeatsFrequency',
  'meatFoodFrequency', 'eggsFrequency', 'fishFrequency', 'beansLentilsFrequency', 'nutsFrequency',
  'milkProductsFrequency', 'oilGheeFrequency', 'sugaryFoodsFrequency', 'beveragesFrequency',
  'sweetenedBeveragesFrequency', 'foodConsistencyCorrect', 'thrReceivedPastMonth',
  'thrNotReceivedReason', 'thrReceivedDays', 'thrQtyReceived', 'thrConsumed',
  'reasonNotConsumedThr', 'thrConsumedBy', 'thrConsumedDays', 'qtyPrepareFood', 'thrStore',
  'awwVisitsLast4Weeks', 'ashaVisitsLast4Weeks', 'anmVisitsLast4Weeks', 'receivedFeedingAdvice',
  'adviceReceived', 'ifaSyrupReceivedLastWeek', 'childWeighedAtAwc', 'awareWeightChild',
  'weightChild', 'isChildGrowingWell', 'childFullName', 'childGender', 'childAgeInMonths',
  'breastfedTimesIn24Hrs', 'fedFoodTimesIn24Hrs', 'porridgeGruelFrequency', 'babyFoodFrequency',
  'grainsBasedFoodFrequency', 'yellowOrangeVeggies', 'rootsBasedFoodFrequency',
  'darkGreenVeggiesFrequency', 'ripeFruitsFrequencys', 'otherFruitsVeggiesFrequency',
  'driedFruitsFrequency', 'organMeatsFrequencys', 'chickenMeatFrequency',
  'eggsConsumptionFrequency', 'fishConsumptionFrequency', 'legumesFoodFrequency',
  'nutsConsumptionFrequency', 'dairyProductsFrequency', 'oilsFatsFrequency', 'sugaryFoodFrequency',
  'beveragesConsumptionFrequency', 'sweetenedBeveragesFrequencys', 'otherRegularFoodItem',
  'otherRegularFood', 'rightFoodConsistency', 'thrReceivedLast3Month',
  'thrNotReceivedReasonLast3Month', 'monthsThrReceivedLast3Month', 'qtyThrReceived',
  'thrConsumedByChild', 'thrNotConsumedReason', 'thrConsumer', 'daysThrConsumed', 'qtyThrFood',
  'storeOpenedThr', 'albendazoleReceived', 'vitaminAReceived', 'ifaSyrupGiven',
  'awwVisitsLast4Week', 'ashaVisitsLast4Week', 'anmVisitsLast4Week', 'feedingAdviceReceived',
  'typeOfFeedingAdvice', 'childLastWeighed', 'childAwareLastWeighed', 'childWeighed',
  'childGrowWell',
]);

// RoutineMonitoringDTO top-level fields (GET /form/routines), in the order every
// earlier Complete Response download used — including the section statistics,
// which earlier downloads always carried. The flattened sections follow them.
const RMC_TOP_FIELDS = Object.freeze([
  'state', 'stateCode', 'district', 'districtCode', 'block', 'blockCode', 'village', 'villageCode',
  'icdsProject', 'sector', 'awc', 'fieldMonitorName', 'dateVisit', 'latitude', 'longitude',
  'locationAccuracyMeters', 'locationCapturedAt', 'location', 'selectionCriteriaAwc',
  'activityToObserve', 'createdOn', 'createdBy', 'responseMode', 'isTestData',
  'filledSectionsCount', 'totalSectionsCount', 'hasAganwadiData', 'hasVhsndData', 'hasCbeData',
  'hasHouseholdData',
]);

// The four nested RMC sections, flattened explicitly with section-prefixed headers
// ("AWC - samChildrenTotal", "HH - otherRegularFood", ...). Values are written
// exactly as stored — no splitting on commas — so free text is never cut.
const RMC_SECTIONS = Object.freeze([
  { key: 'aganwadiData', label: 'AWC', fields: RMC_AWC_FIELDS },
  { key: 'cbeData', label: 'CBE', fields: RMC_CBE_FIELDS },
  { key: 'vhsndData', label: 'VHSND', fields: RMC_VHSND_FIELDS },
  // thrNotReceivedReasonChild is the JSON name of the DTO field thrNotReceivedReason_child.
  { key: 'householdData', label: 'HH', fields: RMC_HOUSEHOLD_FIELDS, aliases: { thrNotReceivedReasonChild: ['thrNotReceivedReason_child'] } },
]);

// The nested section objects themselves are replaced by their flattened columns.
const RMC_EXCLUDED_TOP_KEYS = new Set(['aganwadiData', 'cbeData', 'vhsndData', 'householdData']);

// Header titles the Complete Response download has always used for these API keys
// (any other key is its own header). Shared with the page's preview table.
const COMPLETE_RESPONSE_TITLES = Object.freeze({
  // Location
  state: 'State',
  district: 'District',
  block: 'Block',
  village: 'Village',
  villageName: 'Village',
  villageCode: 'Village Code',
  // Surveyor
  surveyorName: 'Surveyor Name',
  surveyorUserName: 'Surveyor Username',
  userName: 'Surveyor Username',
  surveyedBy: 'Surveyor',
  // Date fields — entity uses 'date' for survey date
  date: 'Survey Date',
  submittedAt: 'Submitted At',
  createdAt: 'Created At',
  submissionDate: 'Submitted At',
  submittedDate: 'Submitted At',
  updatedAt: 'Updated At',
  // Identity
  id: 'ID',
  nameParticipant: 'Participant Name',
  childName: 'Child Name',
  childId: 'Child ID',
  headOfHousehold: 'Head of HH',
  // Misc
  formType: 'Form Type',
  mobileNumber: 'Mobile',
  gender: 'Gender',
  ageMonths: 'Age (months)',
  verbalConsent: 'Consent',
  numberOfChildren: 'No. of Children',
});

const COMPLETE_RESPONSE_FIELDS = Object.freeze({
  household: HOUSEHOLD_FIELDS,
  followup: FOLLOWUP_FIELDS,
  routine: RMC_TOP_FIELDS,
});

// Identifiers and location codes are written as text so leading zeros survive.
const TEXT_VALUE_KEY = /^(id|childId|childCode|householdNumber|clusterNumber|mobileNumber)$|Code$/;

// LocalDate / LocalDateTime serialized as arrays ([2026, 11, 27] or [..., h, m, s]).
const isDateArray = (v) => Array.isArray(v) && v.length >= 3 && v.length <= 7
  && v.every((n) => Number.isInteger(n)) && v[0] >= 1900 && v[0] <= 2999;
const pad2 = (n) => String(n).padStart(2, '0');

/** One Excel cell value for a saved field: blanks stay blank, codes stay text, nothing is dropped. */
function exportCell(key, value) {
  if (value === null || value === undefined) return '';
  if (isDateArray(value)) {
    const [y, m, d, h, mi, sec] = value;
    const date = `${y}-${pad2(m)}-${pad2(d)}`;
    return h === undefined ? date : `${date} ${pad2(h)}:${pad2(mi || 0)}:${pad2(sec || 0)}`;
  }
  if (Array.isArray(value)) {
    return value.map((x) => (x && typeof x === 'object' ? JSON.stringify(x) : String(x))).join(', ');
  }
  if (typeof value === 'object') return JSON.stringify(value);
  if (TEXT_VALUE_KEY.test(key)) return String(value);
  return value;
}

// Who submitted the record (email, looked up by the backend from createdBy) and the app
// version it was filled with ("1.0.16 (Android)"; blank for apps that did not report it).
// The email column follows the form's General Information questions; the app version is last.
export const SUBMITTER_EMAIL_TITLE = 'Submitted By (Email)';
export const APP_VERSION_TITLE = 'App Version';
// Last General Information column of each Complete Response download.
const LAST_GENERAL_KEY = Object.freeze({ household: 'childId', followup: 'educationRespondent', routine: 'activityToObserve' });
const TRAILING_KEYS = new Set(['fillDurationSeconds', 'submittedByEmail', 'appVersion']);

// Keys, in first-seen order, that records carry beyond the known list.
function extraKeys(objects, known, excluded = new Set()) {
  const knownSet = new Set(known);
  const extras = [];
  const seen = new Set();
  objects.forEach((obj) => {
    if (!obj || typeof obj !== 'object') return;
    Object.keys(obj).forEach((k) => {
      if (knownSet.has(k) || excluded.has(k) || seen.has(k)) return;
      seen.add(k);
      extras.push(k);
    });
  });
  return extras;
}

class ExcelMappingService {

  /** Saved-field definitions used by the Complete Response downloads (read-only). */
  static COMPLETE_RESPONSE_FIELDS = COMPLETE_RESPONSE_FIELDS;
  static COMPLETE_RESPONSE_TITLES = COMPLETE_RESPONSE_TITLES;
  static RMC_SECTIONS = RMC_SECTIONS;

  /**
   * Column plan for a Complete Response download: [{ header, get(record) }].
   * Derived from the saved-field definitions plus any extra keys in the data, so
   * headers do not depend on which fields are null in the selected rows.
   * titles: { apiKey: 'Header' } for top-level fields (defaults to the titles the
   * download has always used).
   */
  static completeResponseColumns(records, formType, { titles = COMPLETE_RESPONSE_TITLES } = {}) {
    const rows = Array.isArray(records) ? records : [];
    const known = COMPLETE_RESPONSE_FIELDS[formType] || [];
    const excluded = formType === 'routine' ? RMC_EXCLUDED_TOP_KEYS : new Set();
    const usedHeaders = new Set();
    const headerFor = (preferred, fallback) => {
      const h = preferred && !usedHeaders.has(preferred) ? preferred : fallback;
      usedHeaders.add(h);
      return h;
    };

    const columns = [...known, ...extraKeys(rows, known, excluded).filter((k) => !TRAILING_KEYS.has(k))].map((key) => ({
      key,
      header: headerFor(titles[key], key),
      get: (record) => exportCell(key, record?.[key]),
    }));
    const emailColumn = { key: 'submittedByEmail', header: SUBMITTER_EMAIL_TITLE, get: (record) => record?.submittedByEmail || '' };
    const lastGeneral = columns.findIndex((c) => c.key === LAST_GENERAL_KEY[formType]);
    columns.splice(lastGeneral >= 0 ? lastGeneral + 1 : columns.length, 0, emailColumn);

    if (formType === 'routine') {
      RMC_SECTIONS.forEach((section) => {
        const sectionObjects = rows.map((r) => r?.[section.key]).filter((o) => o && typeof o === 'object');
        const aliasKeys = new Set(Object.values(section.aliases || {}).flat());
        const keys = [...section.fields, ...extraKeys(sectionObjects, section.fields, aliasKeys)];
        keys.forEach((field) => {
          const aliases = section.aliases?.[field] || [];
          columns.push({
            key: `${section.key}.${field}`,
            header: headerFor(`${section.label} - ${field}`, `${section.key}.${field}`),
            get: (record) => {
              const data = record?.[section.key];
              if (!data || typeof data !== 'object') return '';
              let value = data[field];
              for (const alias of aliases) {
                if (value === null || value === undefined) value = data[alias];
              }
              return exportCell(field, value);
            },
          });
        });
      });
    }
    columns.push({ key: 'fillDurationSeconds', header: durationTitle, get: (record) => formatDuration(record?.fillDurationSeconds) });
    columns.push({ key: 'appVersion', header: APP_VERSION_TITLE, get: (record) => record?.appVersion || '' });
    return columns;
  }

  /**
   * Excel rows for Complete Response → Household / Follow-Up / Routine Monitoring.
   * Every row has every column (blank when the record has no value), in the same order.
   */
  static generateCompleteResponseData(records, formType, options = {}) {
    if (!Array.isArray(records)) return [];
    const columns = this.completeResponseColumns(records, formType, options);
    return records.map((record) => {
      const row = {};
      columns.forEach((c) => { row[c.header] = c.get(record); });
      return row;
    });
  }

  /**
   * Generate Excel-ready data from routine monitoring records
   */
  static generateExcelData(routineMonitoringData) {
    if (!Array.isArray(routineMonitoringData)) return [];

    return routineMonitoringData.map((record, index) => {
      const excelRow = this.mapGeneralFields(record, index);

      // Handle each section
      if (record.aganwadiData) {
        Object.assign(excelRow, this.mapAwcFields(record.aganwadiData));
      }

      if (record.cbeData) {
        Object.assign(excelRow, this.mapCbeFields(record.cbeData));
      }

      if (record.vhsndData) {
        Object.assign(excelRow, this.mapVhsndFields(record.vhsndData));
      }

      if (record.householdData) {
        Object.assign(excelRow, this.mapHouseholdFields(record.householdData));
      }

      return excelRow;
    });
  }

  /**
   * Generate Excel-ready data for concurrent (bi-annual) assessment export.
   * Output column order + headers must match the provided template.
   */
  static generateBiAnnualAnswerReviewData(rows) {
    if (!Array.isArray(rows)) return [];
    const required = new Set(BIANNUAL_REQUIRED_FIELDS);
    const fields = [...new Set([...required, ...BIANNUAL_RULE_FIELDS])];
    return rows.flatMap(raw => {
      const source = biannualExportContext(raw);
      const review = fields.flatMap(field => {
        const state = getBiannualFieldState(field, source);
        const answer = biannualAnswer(source, field);
        const blank = isBiannualAnswerBlank(answer);
        let status = '';
        if (state === 'applicable' && required.has(field) && blank) status = 'Missing required answer';
        else if (state === 'skipped' && !blank) status = 'Skipped question: saved answer excluded from main sheet';
        else if (state === 'unknown' && !blank) status = 'Applicability unknown: saved answer retained';
        if (!status) return [];
        return [{
          'Record ID': raw.id == null ? '' : String(raw.id),
          'Child ID': raw.childId == null ? '' : String(raw.childId),
          'Question': biannualReviewLabel(field),
          'Field': BIANNUAL_FIELD_ALIASES[field] || field,
          'Status': status,
          'Saved answer': Array.isArray(answer) ? answer.join(', ') : (answer ?? ''),
        }];
      });
      const expectedAge = ageMonthsAtVisit(source.childDob, source.visitDate);
      if (source.careGiverInterview === 'Yes' && expectedAge != null &&
          !isBiannualAnswerBlank(source.childAgeMonths) && Number(source.childAgeMonths) !== expectedAge) {
        review.push({
          'Record ID': raw.id == null ? '' : String(raw.id),
          'Child ID': raw.childId == null ? '' : String(raw.childId),
          'Question': 'Child age in completed months',
          'Field': 'childAgeMonths',
          'Status': `Saved age differs from completed age on visit date (${expectedAge}); saved questionnaire path retained`,
          'Saved answer': source.childAgeMonths,
        });
      }
      return review;
    });
  }

  static generateBiAnnualExcelData(rows) {
    if (!Array.isArray(rows)) return [];

    // Canonical concurrent-export header row: column order and spellings must match the official template exactly.
    // 2026-12: each typed "Other" detail sits right after its question; GMT1.1/GMT2.1 hold only the AWW
    // reasons and the survey's own ANTH1.1/ANTH2.1 reasons have their own columns (anth1_1, anth2_1_reason;
    // the legacy anth2_1 header holds the ANTH2 height); GMT6 reason added. Share the new layout with the client.
    const BI_ANNUAL_COLUMNS = [
      'id',
      'visitDate',
      'submittedBy',
      'submissionTime',
      'state',
      'stateCode',
      'district',
      'districtCode',
      'gi3a',
      'block',
      'blockCode',
      'village',
      'villageCode',
      'clusterCode',
      'structureCode',
      'householdNumber',
      'gi8a',
      'gi8a_other_text',
      'gi8b',
      'childId',
      'primaryCaregiver',
      'primaryCaregiverOtherText',
      'careGiverInterview',
      'caregiverName',
      'caregiversex',
      'caregiversexOtherText',
      'caregiverAge',
      'caregiverEducation',
      'childName',
      'childSex',
      'childSexOtherText',
      'childDob',
      'childAgeDays',
      'childAgeMonths',
      'cq3a',
      'cq4',
      'cq5',
      'cq6',
      'cq6_1_ari',
      'cq6_1_diarrhoea',
      'cq6_1_dysentery',
      'cq6_1_fever',
      'bf1',
      'bf2',
      'bf2_days',
      'bf2_hour',
      'bf2_minutes',
      'bf3',
      'bf4',
      'bf5',
      'bf5_animal_milk',
      'bf5_plan_water',
      'bf5_sugar_glucose_water',
      'bf5_honey',
      'bf5_fruit_juice',
      'bf5_gripe_water',
      'bf5_infant_formula',
      'bf5_tea',
      'bf5_janam_ghutti',
      'bf5_jaggery',
      'bf5_other',
      'bf5_other_text',
      'bf6',
      'bf7',
      'bf7_mother_sick',
      'bf7_child_sick',
      'bf7_problems_breast',
      'bf7_not_enough_milk',
      'bf7_child_ref_bf',
      'bf7_child_comp_feed_age',
      'bf7_work_priority',
      'bf7_mother_pregnant',
      'bf7_advised_someone',
      'bf7_cultural_practice',
      'bf7_other',
      'bf7_other_text',
      'bf8',
      'bf9',
      'bf10',
      'bf10_mother_sick',
      'bf10_child_sick',
      'bf10_problems_breast',
      'bf10_not_enough_milk',
      'bf10_child_ref_bf',
      'bf10_child_comp_feeding',
      'bf10_work_priority',
      'bf10_mother_curr_pregnant',
      'bf10_advised_someone',
      'bf10_cultural_practice',
      'bf10_other',
      'bf10_other_text',
      'cf1',
      'cf1_1',
      'cf1_2',
      'cf1_3',
      'cf2_breast_milk',
      'cf2_porridge',
      'cf2_fortifiedfood',
      'cf2_grain',
      'cf2_yellow',
      'cf2_roots',
      'cf2_leafy',
      'cf2_fruits',
      'cf2_other_fruits',
      'cf2_dry_fruits',
      'cf2_organ_meat',
      'cf2_chicken',
      'cf2_eggs',
      'cf2_fish',
      'cf2_beans',
      'cf2_nuts',
      'cf2_cheese',
      'cf2_oil',
      'cf2_sugar',
      'cf2_other_sweetened',
      'thr1',
      'thr2',
      'thr3',
      'thr4',
      'thr5',
      'gmt1',
      'gmt1_1',
      'weightNotMeasuredReasonOtherText',
      'gmt2',
      'gmt2_1',
      'heightNotMeasuredReasonOtherText',
      'gmt3',
      'gmt4',
      'childUndernourishedTypeOtherText',
      'gmt5',
      'gmt6',
      'gmt6_reason',
      'gmt7',
      'gmt8',
      'ors',
      'Albendazole',
      'folic_acid',
      'ifa_syrup',
      'vitaminA',
      'Multivitamin',
      'zinc',
      'Amoxycillin',
      'Paracetamol',
      'gmt8_other',
      'gmt8_other_text',
      'mn1',
      'mn2',
      'mn3',
      'mn4',
      'hv1',
      'hv2',
      'hv2_giv_col_new',
      'hv2__exc_bre_imp',
      'hv2__bf_fre',
      'hv2_cor_pos_and_attach',
      'hv2_com_feed_wh_start',
      'hv2_com_fre',
      'hv2_com_consistency',
      'hv2_com_feed_age_app_qua',
      'hv2_com_feed_diet_div',
      'hv2_com_feed_fee_du_illness',
      'hv2_com_feed_res_feeding',
      'hv2_sim_act_rol_pla_therapy',
      'hv2_use_of_thr',
      'hv2_regular_growth_imp',
      'hv2_nut_status_chil',
      'hv2_what_undernutrition',
      'hv2_con_undernutrition_child',
      'hv2_imp_handwash_hyg',
      'hv2_IFA_supli_chil',
      'hv2_vitaminA_sup_chil',
      'hv2_deworming_chil',
      'hv2_vaccination_chil',
      'hv2_care_sick_child',
      'hv2_feeding_demonstration',
      'hv2_nothing',
      'hv2_other',
      'hv2_other_text',
      'hv3',
      'hv3_mcp_card',
      'hv3_flipbook_flipchart',
      'hv3_posters',
      'hv3_vedio_mobile',
      'hv3_counselling_card',
      'hv3_nothing',
      'hv3_other',
      'hv3_other_text',
      'hv4_home_visit_by_Asha',
      'hv5',
      'hv5_imp_giv_col_new',
      'hv5_exc_bre_imp',
      'hv5_bf_fre',
      'hv5_corr_pos_and_attach',
      'hv5_comp_feed_when_start',
      'hv5_comp_feed_fre',
      'hv5_comp_feed_consistency',
      'hv5_comp_feed_age_app_quant',
      'hv5_comp_feed_diet_diver',
      'hv5_comp_feed_during_illness',
      'hv5_comp_respons_feeding',
      'hv5_stimu_act_rol_pla_therapy',
      'hv5_use_thr_pre_tips',
      'hv5_regular_growth_imp',
      'hv5_nut_status',
      'hv5_what_undernutrition',
      'hv5_cons_undernutrition_child',
      'hv5_imp_handwash_sanitaion',
      'hv5_ifa_supli',
      'hv5_vitaminA_supp_chil',
      'hv5_deworming_chil',
      'hv5_vaccination_chil',
      'hv5_care_sick_child',
      'hv5_feeding_demonstration',
      'hv5_nothing',
      'hv5_other',
      'hv5_other_text',
      'hv6',
      'hv6_mcp_card',
      'hv6_flipbook_flipchart',
      'hv6_posters',
      'hv6_video_on_mobile_device',
      'hv6_counselling_card',
      'hv6_nothing',
      'hv6_other',
      'hv6_other_text',
      'anth1',
      'anth1_1',
      'reasonWtNotMeasuringOtherText',
      'anth2_1',
      'anth2_1_reason',
      'reasonHtNotMeasuringOtherText',
      'anth2_2',
      'anthr3',
      'anth3_1',
      'reasonNotAssessingOtherText',
      'anth4',
      'anth4_1',
      'anth4_2',
      'anth5',
      'haz06',
      'waz06',
      'whz06',
      'latitude',
      'longitude',
      'location'
    ];

    const safe = (val) => (val === null || val === undefined ? '' : val);
    const formatMaybeDate = (val) => {
      if (val === null || val === undefined) return '';
      if (val instanceof Date) {
        return val.toISOString();
      }
      if (typeof val === 'string') {
        // Only truncate strict LocalDate strings (YYYY-MM-DD). ISO datetime should keep full precision.
        if (/^\d{4}-\d{2}-\d{2}$/.test(val)) return val;
        return val;
      }
      return String(val);
    };

    // createdOn arrives as an instant (ISO string or epoch millis); show it in IST
    // as "yyyy-MM-dd HH:mm:ss", independent of the browser's own timezone.
    const IST_OFFSET_MS = 330 * 60 * 1000;
    const formatIstDateTime = (val) => {
      if (val === null || val === undefined || val === '') return '';
      const d = new Date(val);
      if (isNaN(d.getTime())) return String(val);
      const ist = new Date(d.getTime() + IST_OFFSET_MS);
      const pad = (n) => String(n).padStart(2, '0');
      return `${ist.getUTCFullYear()}-${pad(ist.getUTCMonth() + 1)}-${pad(ist.getUTCDate())} `
        + `${pad(ist.getUTCHours())}:${pad(ist.getUTCMinutes())}:${pad(ist.getUTCSeconds())}`;
    };

    /**
     * A calendar date as YYYY-MM-DD. The DOB arrives as an instant: midnight UTC (records saved by the
     * production server) or local midnight (a server in IST), so use the UTC date when the time is
     * exactly midnight UTC and the browser's local date otherwise.
     */
    const caDateOnly = (val) => {
      if (val === null || val === undefined || val === '') return '';
      const pad = (n) => String(n).padStart(2, '0');
      if (Array.isArray(val)) return `${val[0]}-${pad(val[1])}-${pad(val[2])}`;
      if (typeof val === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val)) return val;
      const d = new Date(val);
      if (isNaN(d.getTime())) return String(val);
      const utcMidnight = d.getUTCHours() === 0 && d.getUTCMinutes() === 0 && d.getUTCSeconds() === 0;
      return utcMidnight
        ? `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`
        : `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    };

    // HV2/HV3/HV5/HV6 store option keys (section5igcv_colostrum, mcp_card, nothing, …): show the English
    // labels, joined with "; " because some labels contain commas. "Other - text" is kept as typed.
    const caOptionLabels = (csvValue) => csvToList(csvValue)
      .map((v) => (/^other - /i.test(v) ? v : (caEnglishLabels[v] || v)))
      .join('; ');

    const csvToList = (value) => {
      if (!value) return [];
      if (Array.isArray(value)) return value.map(String).map((s) => s.trim()).filter(Boolean);
      if (typeof value === 'string') {
        // The request builder appends Other last. Keep its complete free text,
        // including commas; a comma inside the detail is not another selection.
        const other = /(?:^|,)\s*Other\s*-\s*/i.exec(value);
        if (other) {
          const before = value.slice(0, other.index).split(',').map(s => s.trim()).filter(Boolean);
          const detail = value.slice(other.index + other[0].length).trim();
          return [...before, `Other - ${detail}`];
        }
        return value.split(',').map(s => s.trim()).filter(Boolean);
      }
      return [String(value).trim()].filter(Boolean);
    };

    const containsOtherLike = (csvValue) => {
      const list = csvToList(csvValue);
      return list.some(v => /^other(?:\s*-|$)/i.test(v));
    };


    const getOtherText = (csvValue) => {
      const list = csvToList(csvValue);
      const otherItem = list.find(v => /^other\s*-/i.test(v));
      return otherItem ? otherItem.replace(/^other\s*-\s*/i, '').trim() : '';
    };

    return rows.map((storedRecord) => {
      const source = biannualExportContext(storedRecord);
      const record = biannualExportAnswers(storedRecord);
      const indicatorYesNo = (condition, field) => {
        if (getBiannualFieldState(field, source) === 'skipped' || isBiannualAnswerBlank(record[field])) return '';
        return condition ? 'Yes' : 'No';
      };
      const bf5List = csvToList(record.otherThanMilkGiven);
      const bf7List = csvToList(record.otherThanMilkGivenReason);
      const bf10List = csvToList(record.reasonStoppedFeedingw);
      const hv2List = csvToList(record.awwDiscussion);
      const hv3List = csvToList(record.awwCounsel);
      const hv5List = csvToList(record.ashaInform);
      const hv6List = csvToList(record.ashaUsedtoInform);
      const medList = csvToList(record.medicineConsumed);

      const excelRow = {};

      // General / identification
      excelRow.id = safe(record.id);
      excelRow.visitDate = formatMaybeDate(record.visitDate);
      // Surveyor login (email) and server-side submission time (stored UTC → IST)
      excelRow.submittedBy = safe(record.createdBy);
      excelRow.submissionTime = formatIstDateTime(record.createdOn);
      excelRow.state = safe(record.state);
      excelRow.stateCode = safe(record.stateCode);
      excelRow.district = safe(record.district);
      excelRow.districtCode = safe(record.districtCode);
      excelRow.gi3a = safe(record.placeOfResidence);
      excelRow.block = safe(record.block);
      excelRow.blockCode = safe(record.blockCode);
      excelRow.village = safe(record.village);
      excelRow.villageCode = safe(record.villageCode);
      excelRow.clusterCode = safe(record.clusterCode);
      excelRow.structureCode = safe(record.structureCode);
      excelRow.householdNumber = safe(record.householdNumber);
      excelRow.gi8a = safe(record.hhHeadReligion);
      excelRow.gi8a_other_text = safe(record.hhHeadReligionOther);
      excelRow.gi8b = safe(record.hhHeadCaste);
      // The STORED Child ID only (audit F03): a blank stored ID stays blank. Never
      // synthesize one here — that hid missing IDs and the old fallback kept only the
      // last two village-code characters, so village 345 and 45 collided.
      excelRow.childId = record.childId == null ? '' : String(record.childId);
      excelRow.primaryCaregiver = safe(record.primaryCaregiver);
      excelRow.careGiverInterview = safe(record.careGiverInterview);
      excelRow.caregiverName = safe(record.caregiverName);
      excelRow.caregiversex = safe(record.caregiversex);
      excelRow.caregiverAge = safe(record.caregiverAge);
      excelRow.caregiverEducation = safe(record.caregiverEducation);
      excelRow.childName = safe(record.childName);
      excelRow.childSex = safe(record.childSex);
      excelRow.childDob = caDateOnly(record.childDob);
      // Calendar dates (DOB, visit date) as local dates, so age arithmetic is not shifted by the timezone.
      const parseAnyDate = (val) => {
        const ymd = caDateOnly(val);
        if (!ymd) return null;
        const [y, m, d] = ymd.split('-').map(Number);
        return new Date(y, m - 1, d);
      };
      const computeAgeDays = (dob, visit) => {
        const d1 = parseAnyDate(dob);
        if (!d1) return '';
        const d2 = parseAnyDate(visit) || new Date();
        const diff = d2 - d1;
        return diff >= 0 ? Math.floor(diff / 86400000) : '';
      };
      excelRow.childAgeDays = record.childAgeDays
        ? safe(record.childAgeDays)
        : computeAgeDays(record.childDob, record.visitDate);
      // Completed months from DOB to the visit date (older app versions stored a calendar-month count).
      const completedMonths = (dob, visit) => {
        const a = parseAnyDate(dob);
        const b = parseAnyDate(visit);
        if (!a || !b) return null;
        let months = (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth());
        if (b.getDate() < a.getDate()) months -= 1;
        return months >= 0 ? months : null;
      };
      const ageAtVisit = completedMonths(record.childDob, record.visitDate);
      // No DOB → age unknown: a stored 0 (caregiver not interviewed, older app versions) is shown blank.
      const ageUnknown = !record.childDob && String(record.childAgeMonths ?? '').trim() === '0';
      excelRow.childAgeMonths = ageAtVisit != null ? ageAtVisit : (ageUnknown ? '' : safe(record.childAgeMonths));

      // CQ3a–CQ6.1
      excelRow.cq3a = safe(record.childBirthOrder);
      excelRow.cq4 = safe(record.childRegisteredPoshanTracker);
      excelRow.cq5 = safe(record.childAgeAppropriateImmunization);
      excelRow.cq6 = safe(record.childIllnessPast2Weeks);
      // CQ6.1 is multi-select: one Yes/No column per illness, blank when CQ6.1 was not asked
      const cq61List = csvToList(record.childIllnessType);
      const cq61 = illness => indicatorYesNo(cq61List.includes(illness), 'childIllnessType');
      excelRow.cq6_1_ari = cq61('ARI');
      excelRow.cq6_1_diarrhoea = cq61('Diarrhoea');
      excelRow.cq6_1_dysentery = cq61('Dysentery');
      excelRow.cq6_1_fever = cq61('Fever');

      // BF (breastfeeding)
      excelRow.bf1 = safe(record.childBreastfeed);
      excelRow.bf2 = safe(record.childBreastfeedFirstTime);
      excelRow.bf2_days = safe(record.noOfDays);
      excelRow.bf2_hour = safe(record.noOfHours);
      excelRow.bf2_minutes = safe(record.noOfMins);
      excelRow.bf3 = safe(record.firstMilk);
      excelRow.bf4 = safe(record.otherThanMilk);
      excelRow.bf5 = safe(record.otherThanMilkGiven);
      excelRow.bf5_animal_milk         = indicatorYesNo(bf5List.includes('Animal Milk'), 'otherThanMilkGiven');
      excelRow.bf5_plan_water          = indicatorYesNo(bf5List.includes('Plain water'), 'otherThanMilkGiven');
      excelRow.bf5_sugar_glucose_water = indicatorYesNo(bf5List.includes('Sugar / glucose water'), 'otherThanMilkGiven');
      excelRow.bf5_honey               = indicatorYesNo(bf5List.includes('Honey'), 'otherThanMilkGiven');
      excelRow.bf5_fruit_juice         = indicatorYesNo(bf5List.includes('Fruit Juice'), 'otherThanMilkGiven');
      excelRow.bf5_gripe_water         = indicatorYesNo(bf5List.includes('Gripe water'), 'otherThanMilkGiven');
      excelRow.bf5_infant_formula      = indicatorYesNo(bf5List.includes('Infant formula milk'), 'otherThanMilkGiven');
      excelRow.bf5_tea                 = indicatorYesNo(bf5List.includes('Tea'), 'otherThanMilkGiven');
      excelRow.bf5_janam_ghutti        = indicatorYesNo(bf5List.includes('Janam ghutti'), 'otherThanMilkGiven');
      excelRow.bf5_jaggery             = indicatorYesNo(bf5List.includes('Jaggery'), 'otherThanMilkGiven');
      excelRow.bf5_other               = indicatorYesNo(containsOtherLike(record.otherThanMilkGiven), 'otherThanMilkGiven');
      excelRow.bf5_other_text          = getOtherText(record.otherThanMilkGiven);
      excelRow.bf6 = safe(record.otherThanMilkGivenPreviousDay);

      excelRow.bf7                     = safe(record.otherThanMilkGivenReason);
      excelRow.bf7_mother_sick         = indicatorYesNo(bf7List.includes('Mother sick / weak'), 'otherThanMilkGivenReason');
      excelRow.bf7_child_sick          = indicatorYesNo(bf7List.includes('Child sick / weak'), 'otherThanMilkGivenReason');
      excelRow.bf7_problems_breast     = indicatorYesNo(bf7List.includes('Problems with breast'), 'otherThanMilkGivenReason');
      excelRow.bf7_not_enough_milk     = indicatorYesNo(bf7List.includes('Not enough milk'), 'otherThanMilkGivenReason');
      excelRow.bf7_child_ref_bf        = indicatorYesNo(bf7List.includes('Child refused to breastfeed'), 'otherThanMilkGivenReason');
      excelRow.bf7_child_comp_feed_age = indicatorYesNo(bf7List.includes('Child reached complementary feeding age'), 'otherThanMilkGivenReason');
      excelRow.bf7_work_priority       = indicatorYesNo(bf7List.includes('Work priority for mother'), 'otherThanMilkGivenReason');
      excelRow.bf7_mother_pregnant     = indicatorYesNo(bf7List.includes('Mother currently pregnant'), 'otherThanMilkGivenReason');
      excelRow.bf7_advised_someone     = indicatorYesNo(bf7List.includes('Advised by someone'), 'otherThanMilkGivenReason');
      excelRow.bf7_cultural_practice   = indicatorYesNo(bf7List.includes('Cultural practice'), 'otherThanMilkGivenReason');
      excelRow.bf7_other               = indicatorYesNo(containsOtherLike(record.otherThanMilkGivenReason), 'otherThanMilkGivenReason');
      excelRow.bf7_other_text          = getOtherText(record.otherThanMilkGivenReason);

      excelRow.bf8 = safe(record.stillBreastfeeding);
      excelRow.bf9 = safe(record.breastFeedMonth);
      excelRow.bf10 = safe(record.reasonStoppedFeedingw);
      excelRow.bf10_mother_sick          = indicatorYesNo(bf10List.includes('Mother sick / weak'), 'reasonStoppedFeedingw');
      excelRow.bf10_child_sick           = indicatorYesNo(bf10List.includes('Child sick / weak'), 'reasonStoppedFeedingw');
      excelRow.bf10_problems_breast      = indicatorYesNo(bf10List.includes('Problems with breast'), 'reasonStoppedFeedingw');
      excelRow.bf10_not_enough_milk      = indicatorYesNo(bf10List.includes('Not enough milk'), 'reasonStoppedFeedingw');
      excelRow.bf10_child_ref_bf         = indicatorYesNo(bf10List.includes('Child refused to breastfeed'), 'reasonStoppedFeedingw');
      excelRow.bf10_child_comp_feeding   = indicatorYesNo(bf10List.includes('Child reached complementary feeding age'), 'reasonStoppedFeedingw');
      excelRow.bf10_work_priority        = indicatorYesNo(bf10List.includes('Work priority for mother'), 'reasonStoppedFeedingw');
      excelRow.bf10_mother_curr_pregnant = indicatorYesNo(bf10List.includes('Mother currently pregnant'), 'reasonStoppedFeedingw');
      excelRow.bf10_advised_someone      = indicatorYesNo(bf10List.includes('Advised by someone'), 'reasonStoppedFeedingw');
      excelRow.bf10_cultural_practice    = indicatorYesNo(bf10List.includes('Cultural practice'), 'reasonStoppedFeedingw');
      excelRow.bf10_other                = indicatorYesNo(containsOtherLike(record.reasonStoppedFeedingw), 'reasonStoppedFeedingw');
      excelRow.bf10_other_text           = getOtherText(record.reasonStoppedFeedingw);

      // CF (fluids / complementary feeding)
      excelRow.cf1 = safe(record.givingFluids);
      excelRow.cf1_1 = safe(record.ageGivingFluids);
      excelRow.cf1_2 = safe(record.ageGivingSemisolid);
      excelRow.cf1_3 = safe(record.ageGivingSolid);
      excelRow.cf2_breast_milk = safe(record.foodYesterdayBreastmilk);
      excelRow.cf2_porridge = safe(record.foodYesterdayPorridge);
      excelRow.cf2_fortifiedfood = safe(record.foodYesterdayFortifiedFood);
      excelRow.cf2_grain = safe(record.foodYesterdayGrain);
      excelRow.cf2_yellow = safe(record.foodYesterdayYellow);
      excelRow.cf2_roots = safe(record.foodYesterdayRoots);
      excelRow.cf2_leafy = safe(record.foodYesterdayLeafy);
      excelRow.cf2_fruits = safe(record.foodYesterdayFruits);
      excelRow.cf2_other_fruits = safe(record.foodYesterdayOtherFruits);
      excelRow.cf2_dry_fruits = safe(record.foodYesterdayDryFruits);
      excelRow.cf2_organ_meat = safe(record.foodYesterdayOrganMeat);
      excelRow.cf2_chicken = safe(record.foodYesterdayChicken);
      excelRow.cf2_eggs = safe(record.foodYesterdayEggs);
      excelRow.cf2_fish = safe(record.foodYesterdayFish);
      excelRow.cf2_beans = safe(record.foodYesterdayBeans);
      excelRow.cf2_nuts = safe(record.foodYesterdayNuts);
      excelRow.cf2_cheese = safe(record.foodYesterdayCheese);
      excelRow.cf2_oil = safe(record.foodYesterdayOil);
      excelRow.cf2_sugar = safe(record.foodYesterdaySugar);
      excelRow.cf2_other_sweetened = safe(record.foodYesterdayOtherSweetened);

      // THR (take-home ration)
      excelRow.thr1 = safe(record.receivedThr);
      excelRow.thr2 = safe(record.receivedThrDays);
      excelRow.thr3 = safe(record.consumeThrDays);
      excelRow.thr4 = safe(record.likeConsumeThr);
      excelRow.thr5 = safe(record.hhProvidedThr);

      // GMT (growth monitoring and treatment)
      excelRow.gmt1 = safe(record.weightLastMonthAww);
      excelRow.gmt1_1 = safe(record.weightNotMeasuredReason);
      excelRow.gmt2 = safe(record.heightLastMonthAww);
      excelRow.gmt2_1 = safe(record.heightNotMeasuredReason);
      excelRow.gmt3 = safe(record.childUndernourished);
      excelRow.gmt4 = safe(record.childUndernourishedType);
      excelRow.gmt5 = safe(record.adviceChildHealthFacility);
      excelRow.gmt6 = safe(record.childVisitHealthFacility);
      excelRow.gmt6_reason = safe(record.childVisitHealthFacilityReason);
      excelRow.gmt7 = safe(record.receivedTreatment);
      excelRow.gmt8 = safe(record.medicineConsumed);

      // Medicine indicators from `medicineConsumed`
      excelRow.ors         = indicatorYesNo(medList.includes('ORS'), 'medicineConsumed');
      excelRow.Albendazole = indicatorYesNo(medList.includes('Albendazole tablet'), 'medicineConsumed');
      excelRow.folic_acid  = indicatorYesNo(medList.includes('Folic acid tablet'), 'medicineConsumed');
      excelRow.ifa_syrup   = indicatorYesNo(medList.includes('IFA syrup'), 'medicineConsumed');
      excelRow.vitaminA    = indicatorYesNo(medList.includes('Vitamin A Syrup'), 'medicineConsumed');
      excelRow.Multivitamin= indicatorYesNo(medList.includes('Multivitamin syrup'), 'medicineConsumed');
      excelRow.zinc        = indicatorYesNo(medList.includes('Zinc'), 'medicineConsumed');
      excelRow.Amoxycillin = indicatorYesNo(medList.includes('Amoxycillin tablet/syrup'), 'medicineConsumed');
      excelRow.Paracetamol = indicatorYesNo(medList.includes('Paracetamol'), 'medicineConsumed');
      excelRow.gmt8_other      = indicatorYesNo(containsOtherLike(record.medicineConsumed), 'medicineConsumed');
      excelRow.gmt8_other_text = getOtherText(record.medicineConsumed);

      // Home visits
      excelRow.hv1 = safe(record.homeVisitAww);
      excelRow.hv2 = caOptionLabels(record.awwDiscussion);
      excelRow.hv2__bf_fre = indicatorYesNo(hv2List.includes('section5igcv_breastfeeding_frequency'), 'awwDiscussion');
      excelRow.hv2_cor_pos_and_attach = indicatorYesNo(hv2List.includes('section5igcv_breastfeeding_position'), 'awwDiscussion');
      excelRow.hv2_com_feed_wh_start = indicatorYesNo(hv2List.includes('section5igcv_complementary_start'), 'awwDiscussion');
      excelRow.hv2_com_fre = indicatorYesNo(hv2List.includes('section5igcv_complementary_frequency'), 'awwDiscussion');
      excelRow.hv2_com_consistency = indicatorYesNo(hv2List.includes('section5igcv_complementary_consistency'), 'awwDiscussion');
      excelRow.hv2_com_feed_age_app_qua = indicatorYesNo(hv2List.includes('section5igcv_complementary_quantity'), 'awwDiscussion');
      excelRow.hv2_com_feed_diet_div = indicatorYesNo(hv2List.includes('section5igcv_complementary_diversity'), 'awwDiscussion');
      excelRow.hv2_com_feed_fee_du_illness = indicatorYesNo(hv2List.includes('section5igcv_complementary_illness'), 'awwDiscussion');
      excelRow.hv2_com_feed_res_feeding = indicatorYesNo(hv2List.includes('section5igcv_complementary_responsive'), 'awwDiscussion');
      excelRow.hv2_con_undernutrition_child = indicatorYesNo(hv2List.includes('section5igcv_undernutrition_consequences'), 'awwDiscussion');
      excelRow.hv2__exc_bre_imp = indicatorYesNo(hv2List.includes('section5igcv_exclusive_breastfeeding'), 'awwDiscussion');
      excelRow.hv2_feeding_demonstration = indicatorYesNo(hv2List.includes('section5igcv_demonstration'), 'awwDiscussion');
      excelRow.hv2_IFA_supli_chil = indicatorYesNo(hv2List.includes('section5igcv_ifa'), 'awwDiscussion');
      excelRow.hv2_giv_col_new = indicatorYesNo(hv2List.includes('section5igcv_colostrum'), 'awwDiscussion');
      excelRow.hv2_imp_handwash_hyg = indicatorYesNo(hv2List.includes('section5igcv_handwash'), 'awwDiscussion');
      excelRow.hv2_nothing = indicatorYesNo(hv2List.includes('nothing'), 'awwDiscussion');
      excelRow.hv2_nut_status_chil = indicatorYesNo(hv2List.includes('section5igcv_nutrition_status'), 'awwDiscussion');
      excelRow.hv2_regular_growth_imp = indicatorYesNo(hv2List.includes('section5igcv_growth_monitoring'), 'awwDiscussion');
      excelRow.hv2_sim_act_rol_pla_therapy = indicatorYesNo(hv2List.includes('section5igcv_stimulation'), 'awwDiscussion');
      excelRow.hv2_use_of_thr = indicatorYesNo(hv2List.includes('section5igcv_thr_tips'), 'awwDiscussion');
      excelRow.hv2_vitaminA_sup_chil = indicatorYesNo(hv2List.includes('section5igcv_vitamin_a'), 'awwDiscussion');
      excelRow.hv2_what_undernutrition = indicatorYesNo(hv2List.includes('section5igcv_undernutrition'), 'awwDiscussion');
      excelRow.hv2_deworming_chil = indicatorYesNo(hv2List.includes('section5igcv_deworming'), 'awwDiscussion');
      excelRow.hv2_vaccination_chil = indicatorYesNo(hv2List.includes('section5igcv_vaccination'), 'awwDiscussion');
      excelRow.hv2_care_sick_child = indicatorYesNo(hv2List.includes('section5igcv_sick_child'), 'awwDiscussion');
      excelRow.hv2_other      = indicatorYesNo(hv2List.some((v) => v.toLowerCase() === 'other' || v.toLowerCase().startsWith('other - ')), 'awwDiscussion');
      excelRow.hv2_other_text = getOtherText(record.awwDiscussion);

      excelRow.hv3 = caOptionLabels(record.awwCounsel);
      excelRow.hv3_counselling_card = indicatorYesNo(hv3List.includes('counselling_card'), 'awwCounsel');
      excelRow.hv3_flipbook_flipchart = indicatorYesNo(hv3List.includes('flipbook_flipchart'), 'awwCounsel');
      excelRow.hv3_mcp_card = indicatorYesNo(hv3List.includes('mcp_card'), 'awwCounsel');
      excelRow.hv3_vedio_mobile = indicatorYesNo(hv3List.includes('video_on_mobile_device'), 'awwCounsel');
      excelRow.hv3_posters = indicatorYesNo(hv3List.includes('posters'), 'awwCounsel');
      excelRow.hv3_nothing = indicatorYesNo(hv3List.includes('nothing'), 'awwCounsel');
      excelRow.hv3_other      = indicatorYesNo(hv3List.some((v) => v.toLowerCase() === 'other' || v.toLowerCase().startsWith('other - ')), 'awwCounsel');
      excelRow.hv3_other_text = getOtherText(record.awwCounsel);

      excelRow.hv4_home_visit_by_Asha = safe(record.homeVisitAsha);

      excelRow.hv5 = caOptionLabels(record.ashaInform);
      excelRow.hv5_bf_fre = indicatorYesNo(hv5List.includes('section5igcv_breastfeeding_frequency'), 'ashaInform');
      excelRow.hv5_corr_pos_and_attach = indicatorYesNo(hv5List.includes('section5igcv_breastfeeding_position'), 'ashaInform');
      excelRow.hv5_comp_feed_when_start = indicatorYesNo(hv5List.includes('section5igcv_complementary_start'), 'ashaInform');
      excelRow.hv5_comp_feed_fre = indicatorYesNo(hv5List.includes('section5igcv_complementary_frequency'), 'ashaInform');
      excelRow.hv5_comp_feed_consistency = indicatorYesNo(hv5List.includes('section5igcv_complementary_consistency'), 'ashaInform');
      excelRow.hv5_comp_feed_age_app_quant = indicatorYesNo(hv5List.includes('section5igcv_complementary_quantity'), 'ashaInform');
      excelRow.hv5_comp_feed_diet_diver = indicatorYesNo(hv5List.includes('section5igcv_complementary_diversity'), 'ashaInform');
      excelRow.hv5_comp_feed_during_illness = indicatorYesNo(hv5List.includes('section5igcv_complementary_illness'), 'ashaInform');
      excelRow.hv5_comp_respons_feeding = indicatorYesNo(hv5List.includes('section5igcv_complementary_responsive'), 'ashaInform');
      excelRow.hv5_cons_undernutrition_child = indicatorYesNo(hv5List.includes('section5igcv_undernutrition_consequences'), 'ashaInform');
      excelRow.hv5_exc_bre_imp = indicatorYesNo(hv5List.includes('section5igcv_exclusive_breastfeeding'), 'ashaInform');
      excelRow.hv5_feeding_demonstration = indicatorYesNo(hv5List.includes('section5igcv_demonstration'), 'ashaInform');
      excelRow.hv5_ifa_supli = indicatorYesNo(hv5List.includes('section5igcv_ifa'), 'ashaInform');
      excelRow.hv5_imp_giv_col_new = indicatorYesNo(hv5List.includes('section5igcv_colostrum'), 'ashaInform');
      excelRow.hv5_imp_handwash_sanitaion = indicatorYesNo(hv5List.includes('section5igcv_handwash'), 'ashaInform');
      excelRow.hv5_nothing = indicatorYesNo(hv5List.includes('nothing'), 'ashaInform');
      excelRow.hv5_nut_status = indicatorYesNo(hv5List.includes('section5igcv_nutrition_status'), 'ashaInform');
      excelRow.hv5_regular_growth_imp = indicatorYesNo(hv5List.includes('section5igcv_growth_monitoring'), 'ashaInform');
      excelRow.hv5_stimu_act_rol_pla_therapy = indicatorYesNo(hv5List.includes('section5igcv_stimulation'), 'ashaInform');
      excelRow.hv5_imp_excl_bf = indicatorYesNo(hv5List.includes('section5igcv_exclusive_breastfeeding'), 'ashaInform');
      excelRow.hv5_use_thr_pre_tips = indicatorYesNo(hv5List.includes('section5igcv_thr_tips'), 'ashaInform');
      excelRow.hv5_use_of_thr = indicatorYesNo(hv5List.includes('section5igcv_thr_tips'), 'ashaInform');
      excelRow.hv5_vitaminA_supp_chil = indicatorYesNo(hv5List.includes('section5igcv_vitamin_a'), 'ashaInform');
      excelRow.hv5_vitaminA = indicatorYesNo(hv5List.includes('section5igcv_vitamin_a'), 'ashaInform');
      excelRow.hv5_what_undernutrition = indicatorYesNo(hv5List.includes('section5igcv_undernutrition'), 'ashaInform');
      excelRow.hv5_deworming_chil = indicatorYesNo(hv5List.includes('section5igcv_deworming'), 'ashaInform');
      excelRow.hv5_vaccination_chil = indicatorYesNo(hv5List.includes('section5igcv_vaccination'), 'ashaInform');
      excelRow.hv5_care_sick_child = indicatorYesNo(hv5List.includes('section5igcv_sick_child'), 'ashaInform');
      excelRow.hv5_other      = indicatorYesNo(hv5List.some((v) => v.toLowerCase() === 'other' || v.toLowerCase().startsWith('other - ')), 'ashaInform');
      excelRow.hv5_other_text = getOtherText(record.ashaInform);

      excelRow.hv6 = caOptionLabels(record.ashaUsedtoInform);
      excelRow.hv6_mcp_card               = indicatorYesNo(hv6List.includes('mcp_card'), 'ashaUsedtoInform');
      excelRow.hv6_flipbook_flipchart     = indicatorYesNo(hv6List.includes('flipbook_flipchart'), 'ashaUsedtoInform');
      excelRow.hv6_posters                = indicatorYesNo(hv6List.includes('posters'), 'ashaUsedtoInform');
      excelRow.hv6_video_on_mobile_device = indicatorYesNo(hv6List.includes('video_on_mobile_device'), 'ashaUsedtoInform');
      excelRow.hv6_counselling_card       = indicatorYesNo(hv6List.includes('counselling_card'), 'ashaUsedtoInform');
      excelRow.hv6_nothing                = indicatorYesNo(hv6List.includes('nothing'), 'ashaUsedtoInform');
      excelRow.hv6_other                  = indicatorYesNo(hv6List.some((v) => v === 'other' || v.startsWith('Other -')), 'ashaUsedtoInform');
      excelRow.hv6_other_text             = getOtherText(record.ashaUsedtoInform);

      // Micronutrients
      excelRow.mn1 = safe(record.vitA6Months);
      excelRow.mn2 = safe(record.medicineWorm);
      excelRow.mn3 = safe(record.iron6Months);
      excelRow.mn4 = safe(record.ironDoses);

      // Anthropometry (anth2_1 = current height cm; template column aligns with concurrent form currentHt)
      excelRow.anth1 = safe(record.current_wt);
      excelRow.anth1_1 = safe(record.reasonWtNotMeasuring);
      excelRow.anth2_1_reason = safe(record.reasonHtNotMeasuring);
      const currentHtRaw = [record.currentHt, record.current_ht].find(
        (v) => v != null && String(v).trim() !== ''
      );
      excelRow.anth2_1 = safe(currentHtRaw);
      excelRow.anth2_2 = safe(record.positionHtMeasured);
      excelRow.anthr3 = safe(record.presentBilateralOedema);
      excelRow.anth3_1 = safe(record.reasonNotAssessing);
      excelRow.anth4 = safe(record.nutritionalCategory);
      excelRow.anth4_1 = safe(record.samIdentifiedByAww);
      excelRow.anth4_2 = safe(record.mamIdentifiedByAww);
      excelRow.anth5 = safe(record.childEnrollCmam);
      excelRow.haz06 = safe(record.haz06);
      excelRow.waz06 = safe(record.waz06);
      excelRow.whz06 = safe(record.whz06);

      // Geolocation captured at submission time
      excelRow.latitude = safe(record.latitude);
      excelRow.longitude = safe(record.longitude);

      // Persisted address and the nine typed "Other" details (placed next to their questions above).
      excelRow.location = safe(record.location);
      excelRow.primaryCaregiverOtherText = safe(record.primaryCaregiverOtherText);
      excelRow.caregiversexOtherText = safe(record.caregiversexOtherText);
      excelRow.childSexOtherText = safe(record.childSexOtherText);
      excelRow.weightNotMeasuredReasonOtherText = safe(record.weightNotMeasuredReasonOtherText);
      excelRow.heightNotMeasuredReasonOtherText = safe(record.heightNotMeasuredReasonOtherText);
      excelRow.childUndernourishedTypeOtherText = safe(record.childUndernourishedTypeOtherText);
      excelRow.reasonWtNotMeasuringOtherText = safe(record.reasonWtNotMeasuringOtherText);
      excelRow.reasonHtNotMeasuringOtherText = safe(record.reasonHtNotMeasuringOtherText);
      excelRow.reasonNotAssessingOtherText = safe(record.reasonNotAssessingOtherText);

      // Ensure every template column exists (and in the correct insertion order).
      const orderedRow = {};
      BI_ANNUAL_COLUMNS.forEach((col) => {
        orderedRow[col] = safe(excelRow[col]);
        // After the General Information questions (GI1–GI8b, Child ID, primary caregiver).
        if (col === 'careGiverInterview') orderedRow[SUBMITTER_EMAIL_TITLE] = safe(record.submittedByEmail);
      });

      orderedRow[durationTitle] = formatDuration(record.fillDurationSeconds);
      // ANTH1.1 / ANTH2.1 / GMT6 reasons are inline (anth1_1, anth2_1_reason, gmt6_reason), not repeated here.
      orderedRow[APP_VERSION_TITLE] = safe(record.appVersion);
      return orderedRow;
    });
  }

  /**
   * Generate Excel-ready data for the BEL employee-survey export.
   *
   * Mirrors the bi-annual export style: every option of every choice question
   * becomes its own column with a 'Yes'/'No' indicator based on what the
   * respondent selected. Free-text answers print the typed value as-is.
   *
   * Reads each record's raw `responses` blob. Values there are canonical
   * English stored as strings: booleans as 'true'/'false', single-selects as
   * their option key (e.g. 'always'), rankings as '1'|'2'|'3', and text/numeric
   * answers as the typed value.
   */
  static generateBELSurveyExcelData(records, mode = 'wide') {
    if (!Array.isArray(records)) return [];

    const safe = (v) => (v === null || v === undefined ? '' : v);
    const asStr = (v) => (v === null || v === undefined ? '' : String(v));
    const yn = (cond) => (cond ? 'Yes' : 'No');
    const isTrue = (v) => v === true || asStr(v) === 'true';
    const col = (label, optLabel) => `${label} - ${optLabel}`;

    const formatDateTime = (val) => {
      if (val === null || val === undefined || val === '') return '';
      if (Array.isArray(val)) {
        const [y, m, d, h = 0, mi = 0, s = 0] = val;
        const pad = (n) => String(n).padStart(2, '0');
        return `${y}-${pad(m)}-${pad(d)} ${pad(h)}:${pad(mi)}:${pad(s)}`;
      }
      if (typeof val === 'string') return val.replace('T', ' ');
      return String(val);
    };

    // Reusable option sets as [responseValue, readableLabel] pairs (display order).
    const AGREEMENT = [['strongly_agree', 'Strongly Agree'], ['agree', 'Agree'], ['neutral', 'Neutral'], ['disagree', 'Disagree'], ['strongly_disagree', 'Strongly Disagree']];
    const RATING_1_5 = [['1', '1 - Poor'], ['2', '2 - Below Average'], ['3', '3 - Average'], ['4', '4 - Good'], ['5', '5 - Excellent']];
    const GRADE = [['a_plus', 'A+'], ['a', 'A'], ['b', 'B'], ['c', 'C'], ['d', 'D']];
    const EGFP = [['excellent', 'Excellent'], ['good', 'Good'], ['fair', 'Fair'], ['poor', 'Poor']];
    const COMPENSATION = [['much_above', 'Much above'], ['above', 'Above'], ['fair', 'Fair'], ['below', 'Below'], ['much_below', 'Much below']];
    const CAPABILITY = [['leading', 'Leading'], ['following', 'Following'], ['lagging', 'Lagging'], ['struggling', 'Struggling']];

    // Leading identification / personal-info columns (read from the record itself,
    // not from the `responses` blob). [columnHeader, recordField]
    const META = [
      ['ID', 'id'],
      ['Submitted At', 'submissionTimestamp'],
      ['SBU Name', 'sbuName'],
      ['Age', 'age'],
      ['Service in BEL', 'serviceInBel'],
      ['Gender', 'gender'],
      ['Department', 'department'],
      ['Grade/Wage Group', 'gradeWageGroup'],
      ['Language', 'language'],
      ['Version', 'version'],
      ['Status', 'status'],
    ];

    // Survey questions in display order. `label` is the human-readable column
    // header (or prefix); multi-select options contribute a `"<label> - <optionLabel>"`
    // column each. `t` = how to expand the question:
    //   single      radio: ONE column (header = `label`), value = the selected option's label
    //   singleFlag  single-select on the form but stored as `<k>_<code>` booleans (q26/q29):
    //               ONE column, value = the label of whichever flag is true
    //   multi       checkbox: one Yes/No column per option (boolean keys `<k>_<opt>`)
    //   singleOther radio whose options already include 'other': one answer column
    //               plus a separate free-text column
    //   multiOther  checkbox + a separate 'other' toggle (`selectedKey`) and free-text (`textKey`)
    //   ranking     one column per rank position (1..`max`, default = option count);
    //               value = the label of whichever option was given that rank
    //   value/text  print the raw typed value in a single column (header = `label`)
    // `o` holds [responseValue, readableLabel] pairs.
    const SCHEMA = [
      // 1. Overall job satisfaction & engagement
      { t: 'single', k: 'q1', label: 'Q1 Motivation frequency', o: [['always', 'Always'], ['very_often', 'Very Often'], ['often', 'Often'], ['sometimes', 'Sometimes'], ['rarely', 'Rarely'], ['never', 'Never']] },
      { t: 'value', k: 'q2', label: 'Q2 NPS - recommend BEL (1-10)' },
      { t: 'text', k: 'q2a', label: 'Q2a NPS - what would move to 10' },
      { t: 'single', k: 'q3', label: 'Q3 Job satisfaction', o: [['love_job', 'I love my job and look forward to coming to work'], ['generally_satisfied', "I'm generally satisfied with my work"], ['meets_needs', 'My job meets my basic needs'], ['somewhat_dissatisfied', "I'm somewhat dissatisfied with my work"], ['looking_opportunities', "I'm actively looking for other opportunities"]] },
      { t: 'text', k: 'q3a', label: 'Q3a Dissatisfaction reasons' },
      // 2. Work environment & culture
      { t: 'single', k: 'q4_psychological', label: 'Q4 Culture - Psychological safety', o: RATING_1_5 },
      { t: 'single', k: 'q4_innovation', label: 'Q4 Culture - Innovation encouragement', o: RATING_1_5 },
      { t: 'single', k: 'q4_diversity', label: 'Q4 Culture - Diversity & inclusion', o: RATING_1_5 },
      { t: 'single', k: 'q4_communication', label: 'Q4 Culture - Open communication', o: RATING_1_5 },
      { t: 'single', k: 'q4_trust', label: 'Q4 Culture - Trust among colleagues', o: RATING_1_5 },
      { t: 'single', k: 'q5', label: 'Q5 Sense of belonging', o: [['truly_belong', 'I feel like I truly belong and can be my authentic self'], ['generally_included', 'I generally feel included but sometimes feel like an outsider'], ['dont_fit', "I often feel like I don't quite fit in"], ['excluded', 'I feel excluded or isolated']] },
      { t: 'multi', k: 'q6', label: 'Q6 Culture descriptors', o: [['collaborative', 'Collaborative'], ['competitive', 'Competitive'], ['innovative', 'Innovative'], ['hierarchical', 'Hierarchical'], ['flexible', 'Flexible'], ['fast_paced', 'Fast-paced'], ['supportive', 'Supportive'], ['inclusive', 'Inclusive'], ['transparent', 'Transparent'], ['bureaucratic', 'Bureaucratic']] },
      // 3. Leadership & management excellence
      { t: 'multi', k: 'q8', label: 'Q8 Manager behaviors', o: [['clear_direction', 'Provides clear direction and priorities'], ['recognizes', 'Recognizes and appreciates my contributions'], ['supports_development', 'Supports my professional development'], ['gives_feedback', 'Gives constructive feedback regularly'], ['trusts_decisions', 'Trusts me to make decisions in my role'], ['available', 'Is available when I need guidance'], ['demonstrates_values', 'Demonstrates company values consistently'], ['none', 'None of the above']] },
      { t: 'single', k: 'q9', label: 'Q9 Role clarity & contribution', o: AGREEMENT },
      { t: 'single', k: 'q10_vision', label: 'Q10 Leadership - Vision & strategy', o: GRADE },
      { t: 'single', k: 'q10_transparency', label: 'Q10 Leadership - Transparency', o: GRADE },
      { t: 'single', k: 'q10_feedback', label: 'Q10 Leadership - Acting on feedback', o: GRADE },
      { t: 'single', k: 'q10_change', label: 'Q10 Leadership - Leading through change', o: GRADE },
      // 4. Career growth & development
      { t: 'single', k: 'q11', label: 'Q11 Career path clarity', o: [['very_clear', 'Yes, very clear'], ['somewhat_clear', 'Somewhat clear'], ['unclear', 'Unclear'], ['no_path', 'No path exists']] },
      { t: 'text', k: 'q11a', label: 'Q11a Career support needed' },
      { t: 'single', k: 'q12', label: 'Q12 Professional development hours', o: [['0', '0 hours'], ['1_10', '1-10 hours'], ['11_25', '11-25 hours'], ['26_50', '26-50 hours'], ['50_plus', '50+ hours']] },
      { t: 'ranking', k: 'q13', max: 2, label: 'Q13 Development priorities (rank 1-2)', o: [['technical', 'Technical/functional skills'], ['leadership', 'Leadership and management training'], ['digital', 'Digital/technology skills'], ['communication', 'Communication and presentation skills'], ['project_management', 'Project management'], ['cross_functional', 'Cross-functional experience'], ['mentoring', 'Mentoring/coaching'], ['certifications', 'Industry certifications']] },
      { t: 'single', k: 'q14', label: 'Q14 Development opportunity quality', o: [['world_class', 'World-class'], ['above_average', 'Above average'], ['average', 'Average'], ['below_average', 'Below average'], ['poor', 'Poor']] },
      // 5. Compensation & total rewards
      { t: 'single', k: 'q15_market', label: 'Q15 Fair pay - vs market', o: COMPENSATION },
      { t: 'single', k: 'q15_contributions', label: 'Q15 Fair pay - vs contributions', o: COMPENSATION },
      { t: 'single', k: 'q15_colleagues', label: 'Q15 Fair pay - vs colleagues', o: COMPENSATION },
      { t: 'ranking', k: 'q16', max: 3, label: 'Q16 Benefits (rank 1-3)', o: [['medical', 'Medical policy'], ['pension', 'Pension scheme'], ['retired_health', 'Retired employee health scheme'], ['besafe', 'BESAFE Scheme'], ['leaves', 'Number of leaves granted'], ['prp_ppi', 'PRP/PPI'], ['creche', 'Creche facility'], ['quarters', 'Company quarters'], ['iut', 'Inter Unit Transfer Benefits'], ['club', 'Club facility'], ['canteen', 'Canteen']] },
      { t: 'text', k: 'q17', label: 'Q17 New benefit suggestion' },
      // 6. Technology & digital enablement
      { t: 'single', k: 'q18', label: 'Q18 Technology tools', o: [['cutting_edge', 'Cutting-edge'], ['modern', 'Modern & meets needs'], ['adequate', 'Adequate but could be better'], ['outdated', 'Outdated & slow'], ['hindering', 'Seriously hindering']] },
      { t: 'single', k: 'q19_efficiency', label: 'Q19 Tech enables - Work efficiently', o: EGFP },
      { t: 'single', k: 'q19_customers', label: 'Q19 Tech enables - Serve customers', o: EGFP },
      { t: 'single', k: 'q19_information', label: 'Q19 Tech enables - Access information', o: EGFP },
      // 7. Work-life integration & wellbeing
      { t: 'single', k: 'q20', label: 'Q20 Work-life balance', o: [['excellent', 'Excellent'], ['good', 'Good'], ['fair', 'Fair'], ['poor', 'Poor'], ['terrible', 'Terrible']] },
      { t: 'single', k: 'q21', label: 'Q21 Disconnect outside work hours', o: AGREEMENT },
      { t: 'single', k: 'q22', label: 'Q22 Mental health / wellbeing support', o: [['outstanding', 'Outstanding support'], ['good', 'Good support'], ['some', 'Some support'], ['limited', 'Limited support'], ['no_support', 'No support']] },
      { t: 'text', k: 'q22a', label: 'Q22a Wellbeing support ideas' },
      { t: 'single', k: 'q42', label: 'Q42 Extra-curricular opportunities', o: [['yes', 'Yes'], ['yes_work_pressure', 'Yes but due to work pressure I could not participate'], ['yes_manager_discourages', 'Yes but reporting manager do not encourage to participate'], ['no_rare_activities', 'No, very rare activities are organized']] },
      // 8. Innovation & future focus
      { t: 'single', k: 'q23', label: 'Q23 Encouraged to share ideas', o: [['highly_encouraged', 'Highly encouraged'], ['somewhat_encouraged', 'Somewhat encouraged'], ['discouraged', 'Discouraged'], ['strongly_discouraged', 'Strongly discouraged']] },
      { t: 'single', k: 'q24_market', label: 'Q24 Capability - Market changes', o: CAPABILITY },
      { t: 'single', k: 'q24_technology', label: 'Q24 Capability - Technology adoption', o: CAPABILITY },
      { t: 'single', k: 'q24_innovation', label: 'Q24 Capability - Innovation culture', o: CAPABILITY },
      { t: 'single', k: 'q24_digital', label: 'Q24 Capability - Digital transformation', o: CAPABILITY },
      { t: 'singleOther', k: 'q25', label: 'Q25 Biggest innovation barrier', o: [['time_resources', 'Lack of time/resources'], ['risk_averse', 'Risk-averse culture'], ['unclear_processes', 'Unclear processes'], ['insufficient_funding', 'Insufficient funding'], ['lack_support', 'Lack of leadership support'], ['skills_gaps', 'Skills/capability gaps'], ['other', 'Other']], textKey: 'q25_other' },
      // 9. Communication & information flow
      // Q26 & Q29 are single-select on the form (handleSingleSelectChip) but stored as `<k>_<code>` booleans;
      // 'singleFlag' exports them as one answer column, like 'single', by finding whichever flag is true.
      { t: 'singleFlag', k: 'q26', label: 'Q26 Most effective communication channel (BEL-GAD)', o: [['email', 'Email/Email newsletters'], ['meetings', 'Team meetings'], ['notice_board', 'Notice board'], ['digital_platforms', 'Digital workplace platforms'], ['video_messages', 'Video messages from leadership'], ['presentations', 'Department presentations'], ['one_on_one', 'Individual discussion with Manager'], ['anything_else', 'Any other']] },
      { t: 'single', k: 'q27_strategy', label: 'Q27 Comms effectiveness - Strategy & goals', o: EGFP },
      { t: 'single', k: 'q27_changes', label: 'Q27 Comms effectiveness - Role changes', o: EGFP },
      { t: 'single', k: 'q27_performance', label: 'Q27 Comms effectiveness - Performance expectations', o: EGFP },
      { t: 'single', k: 'q27_recognition', label: 'Q27 Comms effectiveness - Recognition', o: EGFP },
      // 10. Recognition & performance
      { t: 'single', k: 'q28', label: 'Q28 Recognition frequency', o: [['daily', 'Daily'], ['weekly', 'Weekly'], ['monthly', 'Monthly'], ['quarterly', 'Quarterly'], ['annually', 'Annually'], ['rarely', 'Rarely/Never']] },
      { t: 'singleFlag', k: 'q29', label: 'Q29 Most meaningful recognition form', o: [['public_praise', 'Public praise from manager/leadership'], ['thank_you_notes', 'Written thank you notes'], ['monetary', 'Monetary rewards/bonuses'], ['development', 'Professional development opportunities'], ['responsibilities', 'Increased responsibilities/stretch assignments'], ['peer_awards', 'Peer nominations/awards'], ['advancement', 'Career advancement']] },
      { t: 'single', k: 'q30', label: 'Q30 Performance evaluated fairly', o: [['completely_fair', 'Yes, completely fair'], ['mostly_fair', 'Mostly fair'], ['somewhat_fair', 'Somewhat fair'], ['unfair', 'Unfair'], ['very_unfair', 'Very unfair']] },
      { t: 'text', k: 'q30a', label: 'Q30a Review process improvements' },
      // 11. Onboarding experience
      { t: 'single', k: 'q31', label: 'Q31 Onboarding experience', o: [['exceptional', 'Exceptional'], ['good', 'Good'], ['average', 'Average'], ['poor', 'Poor'], ['terrible', 'Terrible']] },
      { t: 'single', k: 'q32', label: 'Q32 Onboarding resources & training', o: [['had_everything', 'Yes, I had everything I needed'], ['had_most', 'I had most of what I needed'], ['missing_few', 'I was missing a few key things'], ['did_not_have', 'I did not have the resources and training I needed']] },
      // 12. Future outlook
      { t: 'single', k: 'q34', label: 'Q34 At BEL in 5 years', o: [['yes_definitely', 'Yes, definitely'], ['probably', 'Probably'], ['unsure', 'Unsure'], ['probably_not', 'Probably not'], ['definitely_not', 'Definitely not']] },
      { t: 'multiOther', k: 'q35', label: 'Q35 Reasons for staying', o: [['meaningful_work', 'My work is meaningful and enjoyable'], ['great_relationships', 'I have a great relationship with my manager and team'], ['satisfied_compensation', 'I am satisfied with my compensation and benefits'], ['growth_opportunities', 'I see strong opportunities for career growth'], ['believe_mission', "I believe in the company's mission and leadership"], ['culture_fit', 'The company culture is a great fit for me']], selectedKey: 'q35_other_selected', textKey: 'q35_other' },
      { t: 'multiOther', k: 'q36', label: 'Q36 Factors for leaving', o: [['compensation_concerns', 'Concerns about compensation or benefits'], ['lack_growth', 'Lack of career growth opportunities'], ['management_issues', 'Dissatisfaction with management or leadership'], ['work_not_engaging', 'The work is not engaging or meaningful'], ['culture_issues', 'Issues with company culture or work environment'], ['better_opportunities', 'Better opportunities elsewhere'], ['work_life_balance', 'Poor work-life balance']], selectedKey: 'q36_other_selected', textKey: 'q36_other' },
      // 13. Open-ended insights
      { t: 'text', k: 'q37', label: 'Q37 If CMD for a day - first change' },
      { t: 'text', k: 'q38', label: 'Q38 What would make you more effective' },
      { t: 'text', k: 'q39_1', label: 'Q39 Good in BEL-GAD unit #1' },
      { t: 'text', k: 'q39_2', label: 'Q39 Good in BEL-GAD unit #2' },
      { t: 'text', k: 'q40_1', label: 'Q40 Change in BEL-GAD unit #1' },
      { t: 'text', k: 'q40_2', label: 'Q40 Change in BEL-GAD unit #2' },
      { t: 'text', k: 'q41', label: 'Q41 Other feedback / suggestions' },
    ];

    // Re-label every question as "Q<section>.<position> <heading>" to match the
    // section layout of the survey form (BELSurvey2024.js), instead of the flat
    // Q1..Q42 numbering. Each entry lists the base question keys for that section,
    // in the order they appear on the form; keys sharing a base (e.g. q4_trust,
    // q22a) are sub-parts of the same logical question and share one position.
    const QUESTION_SECTIONS = [
      { n: 1, keys: ['q1', 'q2', 'q3'] },
      { n: 2, keys: ['q4', 'q5', 'q6'] },
      { n: 3, keys: ['q8', 'q9', 'q10'] },
      { n: 4, keys: ['q11', 'q12', 'q13', 'q14'] },
      { n: 5, keys: ['q15', 'q16', 'q17'] },
      { n: 6, keys: ['q18', 'q19'] },
      { n: 7, keys: ['q20', 'q21', 'q22', 'q42'] },
      { n: 8, keys: ['q23', 'q24', 'q25'] },
      { n: 9, keys: ['q26', 'q27'] },
      { n: 10, keys: ['q28', 'q29', 'q30'] },
      { n: 11, keys: ['q31', 'q32'] },
      { n: 12, keys: ['q34', 'q35', 'q36'] },
      { n: 13, keys: ['q37', 'q38', 'q39', 'q40', 'q41'] },
    ];
    const baseKeyOf = (k) => {
      const m = String(k).match(/^q\d+/);
      return m ? m[0] : k;
    };
    const questionPosition = {};
    QUESTION_SECTIONS.forEach(({ n, keys }) => {
      keys.forEach((base, idx) => { questionPosition[base] = `${n}.${idx + 1}`; });
    });
    SCHEMA.forEach((e) => {
      const pos = questionPosition[baseKeyOf(e.k)];
      if (pos) e.label = e.label.replace(/^Q\d+[a-z]?\s+/, `Q${pos} `);
    });

    // Ranking questions get one column PER RANK POSITION (not per option): the
    // value is whichever option the respondent placed at that rank. `e.max`
    // (default: option count) caps how many rank columns are produced.
    const rankColumns = (e) => Array.from({ length: e.max || e.o.length }, (_, i) => col(e.label, `Rank ${i + 1}`));
    const rankValues = (e, r) => {
      const max = e.max || e.o.length;
      const out = {};
      for (let rank = 1; rank <= max; rank++) {
        const hit = e.o.find(([code]) => asStr(r[`${e.k}_${code}`]) === String(rank));
        out[col(e.label, `Rank ${rank}`)] = hit ? hit[1] : '';
      }
      return out;
    };

    // ---- Readable / compact layout ----------------------------------------
    // One column PER QUESTION (no per-option split, except ranking which is
    // one column per rank position); each cell holds the actual answer(s):
    // single-select → the chosen option label; multi-select → comma-joined
    // labels; text/numeric → the raw entry.
    if (mode === 'readable') {
      const READABLE_COLUMNS = [
        ...META.map(([header]) => header),
        ...SCHEMA.reduce((acc, e) => acc.concat(e.t === 'ranking' ? rankColumns(e) : [e.label]), []),
      ];

      const answerFor = (e, r) => {
        switch (e.t) {
          case 'value':
          case 'text':
            return safe(r[e.k]);
          case 'single': {
            const hit = e.o.find(([code]) => String(code) === asStr(r[e.k]));
            return hit ? hit[1] : '';
          }
          case 'singleFlag': {
            const hit = e.o.find(([code]) => isTrue(r[`${e.k}_${code}`]));
            return hit ? hit[1] : '';
          }
          case 'multi':
            return e.o.filter(([code]) => isTrue(r[`${e.k}_${code}`])).map(([, l]) => l).join(', ');
          case 'singleOther': {
            const hit = e.o.find(([code]) => String(code) === asStr(r[e.k]));
            let val = hit ? hit[1] : '';
            const txt = safe(r[e.textKey]);
            if (txt) val = val ? `${val}: ${txt}` : txt;
            return val;
          }
          case 'multiOther': {
            const parts = e.o.filter(([code]) => isTrue(r[`${e.k}_${code}`])).map(([, l]) => l);
            if (isTrue(r[e.selectedKey])) {
              const txt = safe(r[e.textKey]);
              parts.push(txt ? `Other: ${txt}` : 'Other');
            }
            return parts.join(', ');
          }
          default:
            return '';
        }
      };

      return records.map((record) => {
        let r = {};
        const raw = record && record.responses;
        if (raw && typeof raw === 'object') {
          r = raw;
        } else if (typeof raw === 'string' && raw.trim()) {
          try { r = JSON.parse(raw); } catch (err) { r = {}; }
        }

        const row = {};
        META.forEach(([header, field]) => {
          row[header] = field === 'submissionTimestamp'
            ? formatDateTime(record[field])
            : safe(record[field]);
        });
        SCHEMA.forEach((e) => {
          if (e.t === 'ranking') Object.assign(row, rankValues(e, r));
          else row[e.label] = safe(answerFor(e, r));
        });

        const orderedRow = {};
        READABLE_COLUMNS.forEach((c) => { orderedRow[c] = safe(row[c]); });
        return orderedRow;
      });
    }

    // Column headers produced by a single schema entry, in order.
    // Single-select questions (single/singleFlag/singleOther) get ONE answer column
    // each — per-option columns are only needed for genuine multi-select (checkbox)
    // questions; ranking gets one column per rank position (see rankColumns above).
    const headersFor = (e) => {
      switch (e.t) {
        case 'value':
        case 'text':
        case 'single':
        case 'singleFlag':
          return [e.label];
        case 'multi':
          return e.o.map(([, optLabel]) => col(e.label, optLabel));
        case 'ranking':
          return rankColumns(e);
        case 'singleOther':
          return [e.label, col(e.label, 'Other (text)')];
        case 'multiOther':
          return [...e.o.map(([, optLabel]) => col(e.label, optLabel)), col(e.label, 'Other'), col(e.label, 'Other (text)')];
        default:
          return [];
      }
    };

    // Canonical, stable column order (metadata first, then questions in order).
    const COLUMNS = [
      ...META.map(([header]) => header),
      ...SCHEMA.reduce((acc, e) => acc.concat(headersFor(e)), []),
    ];

    return records.map((record) => {
      // `responses` arrives as a JSON string (Map<String,String>); parse defensively.
      let r = {};
      const raw = record && record.responses;
      if (raw && typeof raw === 'object') {
        r = raw;
      } else if (typeof raw === 'string' && raw.trim()) {
        try { r = JSON.parse(raw); } catch (err) { r = {}; }
      }

      const row = {};

      META.forEach(([header, field]) => {
        row[header] = field === 'submissionTimestamp'
          ? formatDateTime(record[field])
          : safe(record[field]);
      });

      SCHEMA.forEach((e) => {
        switch (e.t) {
          case 'value':
          case 'text':
            row[e.label] = safe(r[e.k]);
            break;
          case 'single': {
            const hit = e.o.find(([code]) => String(code) === asStr(r[e.k]));
            row[e.label] = hit ? hit[1] : '';
            break;
          }
          case 'singleFlag': {
            const hit = e.o.find(([code]) => isTrue(r[`${e.k}_${code}`]));
            row[e.label] = hit ? hit[1] : '';
            break;
          }
          case 'multi':
            e.o.forEach(([code, optLabel]) => { row[col(e.label, optLabel)] = yn(isTrue(r[`${e.k}_${code}`])); });
            break;
          case 'ranking':
            Object.assign(row, rankValues(e, r));
            break;
          case 'singleOther': {
            const hit = e.o.find(([code]) => String(code) === asStr(r[e.k]));
            row[e.label] = hit ? hit[1] : '';
            row[col(e.label, 'Other (text)')] = safe(r[e.textKey]);
            break;
          }
          case 'multiOther':
            e.o.forEach(([code, optLabel]) => { row[col(e.label, optLabel)] = yn(isTrue(r[`${e.k}_${code}`])); });
            row[col(e.label, 'Other')] = yn(isTrue(r[e.selectedKey]));
            row[col(e.label, 'Other (text)')] = safe(r[e.textKey]);
            break;
          default:
            break;
        }
      });

      // Emit columns in the canonical order, filling any gaps with ''.
      const orderedRow = {};
      COLUMNS.forEach((c) => { orderedRow[c] = safe(row[c]); });
      return orderedRow;
    });
  }

  /**
   * Map general information fields
   */
  static mapGeneralFields(record, index) {
    return {
      'Record ID': index + 1,
      '1.1 State': record.state || '',
      '1.2 District': record.district || '',
      '1.3 Block': record.block || '',
      '1.4 ICDS Project': record.icdsProject || '',
      '1.5 Sector': record.sector || '',
      '1.6 Village': record.village || '',
      '1.7 AWC': record.awc || '',
      '1.8 Field Monitor Name': record.fieldMonitorName || '',
      '1.9 Date of Visit': record.dateVisit ? new Date(record.dateVisit).toLocaleDateString('en-IN') : '',
      '1.10 Location': record.location || '',
      '1.11 Activity to Observe': record.activityToObserve || '',
      'Created On': record.createdOn ? new Date(record.createdOn).toLocaleDateString('en-IN') : '',
      'Created By': record.createdBy || '',
      [durationTitle]: formatDuration(record.fillDurationSeconds),
      'Response Mode': record.responseMode || '',
      'Latitude': record.latitude || '',
      'Longitude': record.longitude || ''
    };
  }

  /**
   * Map AWC (Aanganwadi) section fields
   */
  static mapAwcFields(awcData) {
    const mapped = {};

    // Regular fields first
    mapped['2.1 AWC - Sam Children Total'] = awcData.samChildrenTotal || '';
    mapped['2.1.1 AWC - Sam Children 06'] = awcData.samChildren06 || '';
    mapped['2.1.2 AWC - Sam Children 65'] = awcData.samChildren65 || '';
    mapped['2.2 AWC - Cmam Children Total'] = awcData.cmamChildrenTotal || '';
    mapped['2.2.1 AWC - Cmam Children 06'] = awcData.cmamChildren06 || '';
    mapped['2.2.2 AWC - Cmam Children 65'] = awcData.cmamChildren65 || '';

    // 2.3 Variation Reason (Multiple choice with Others)
    this.mapMultipleChoiceField(mapped, '2.3 AWC - Variation Reason', awcData.variationReason, {
      'vhndVisitDidNotHappen': 'VHND / ANM visit did not happen after identification',
      'childNotAvailableDuringVisit': 'Child was not available during VHND / ANM visit',
      'familyNotWillingToEnroll': 'Family is not willing to get the child checked and enrolled',
      'childReferredToNRCMTC': 'Child referred to NRC/MTC',
      'childBetween0to6Months': 'Child between 0-6 Month',
      'notApplicable': 'Not applicable',
      'other': 'Others'
    }, true);

    // Equipment availability fields
    mapped['3.1 AWC - Weighing Scale'] = awcData.weighingScale || '';
    mapped['3.2 AWC - Salter Scale'] = awcData.salterScale || '';
    mapped['3.3 AWC - Infantometer'] = awcData.infantometer || '';
    mapped['3.4 AWC - Stadiometer'] = awcData.stadiometer || '';
    mapped['3.5 AWC - Supplementary Nutrition'] = awcData.supplementaryNutrition || '';
    mapped['3.6 AWC - Register Availability'] = awcData.registerAvailability || '';
    mapped['3.7 AWC - Poshan Tracker Updated'] = awcData.poshanTrackerUpdated || '';

    // 3.8 Reason Poshan Tracker Not Updated (Multiple choice with Others)
    this.mapMultipleChoiceField(mapped, '3.8 AWC - Reason Poshan Tracker Not Updated', awcData.reasonPoshanTrackerNotUpdated, {
      'growthMonitoringNotCompleted': 'Growth monitoring could not be completed for all children',
      'mobileDeviceNotFunctional': 'Mobile device not functional',
      'unableToOperateDevice': 'Unable to operate the mobile device / application',
      'connectivityIssues': 'Connectivity issues',
      'other': 'Others'
    }, true);

    // Medicine availability fields
    mapped['3.9.1 AWC - Amoxycillin Syrup'] = awcData.amoxycillinSyrup || '';
    mapped['3.9.2 AWC - Folic Acid Tablet'] = awcData.folicAcidTablet || '';
    mapped['3.9.3 AWC - Albendazole'] = awcData.albendazole || '';
    mapped['3.9.4 AWC - Vit A'] = awcData.vitA || '';
    mapped['3.9.5 AWC - Ifa Syrup'] = awcData.ifaSyrup || '';
    mapped['3.9.6 AWC - Multivitamin Syrup'] = awcData.multivitaminSyrup || '';
    mapped['3.9.7 AWC - Zinc'] = awcData.zinc || '';
    mapped['3.9.8 AWC - Ors'] = awcData.ors || '';
    mapped['3.9.9 AWC - Pcm'] = awcData.pcm || '';

    // Training fields
    mapped['4.1 AWC - Cmam Training'] = awcData.cmamTraining || '';
    mapped['4.2 AWC - Cmam Training Month'] = awcData.cmamTrainingMonth || '';
    mapped['4.3 AWC - Cmam Training Discussed'] = awcData.cmamTrainingDiscussed || '';

    // Child measurement fields
    mapped['4.4 AWC - Date Child Measured'] = awcData.dateChildMeasured || '';
    mapped['4.5 AWC - Child Sex'] = awcData.childSex || '';
    mapped['4.6 AWC - Child Age'] = awcData.childAge || '';
    mapped['4.7 AWC - Child Weight'] = awcData.childWeight || '';
    mapped['4.8 AWC - Child Height'] = awcData.childHeight || '';

    mapped['4.9 AWC - Instrument Aww'] = awcData.instrumentAww || '';

    // 4.10.1 Digital Weighing Scale Steps
    this.mapMultipleChoiceField(mapped, '4.10.1 AWC - Digital Weighing Steps',
      awcData.instrumentAww && awcData.instrumentAww.toLowerCase() === 'digital weighing scale' ? awcData.measurementFollowedStep : '', {
      'scaleKeptFlatSurface': 'Scale kept at flat surface',
      'zeroErrorChecked': 'Zero error of the machine was checked',
      'childWeighedMinimumClothes': 'Child weighed with minimum clothes',
      'awwReadMeasurementsCorrectly': 'AWW was able to read the measurements, correctly',
      'notFollowedAnySteps': 'Not followed any of the above steps'
    }, false);

    // 4.10.2 Mechanical Weighing Scale Steps
    this.mapMultipleChoiceField(mapped, '4.10.2 AWC - Mechanical Weighing Steps',
      awcData.instrumentAww && awcData.instrumentAww.toLowerCase() === 'mechanical weighing scale' ? awcData.measurementFollowedStep : '', {
      'scaleKeptFlatSurface': 'Scale kept at flat surface',
      'zeroErrorChecked': 'Zero error of the machine was checked',
      'childWeighedMinimumClothes': 'Child weighed with minimum clothes',
      'awwReadMeasurementsCorrectly': 'AWW was able to read the measurements, correctly',
      'notFollowedAnySteps': 'Not followed any of the above steps'
    }, false);

    // 4.10.3 Salter Weighing Scale Steps
    this.mapMultipleChoiceField(mapped, '4.10.3 AWC - Salter Weighing Steps',
      awcData.instrumentAww && awcData.instrumentAww.toLowerCase().includes('salter') ? awcData.measurementFollowedStep : '', {
      'scaleHangingCorrectly': 'Scale was hanging correctly',
      'zeroErrorChecked': 'Zero error of the machine was checked',
      'childWeighedMinimumClothes': 'Child weighed with minimum clothes',
      'awwReadMeasurementsCorrectly': 'AWW was able to read the measurements, correctly',
      'notFollowedAnySteps': 'Not followed any of the above steps'
    }, false);

    // Weight measurement fields
    mapped['4.11 AWC - Child Weight Aww'] = awcData.childWeightAww || '';
    mapped['4.12 AWC - Child Weight Field Monitor'] = awcData.childWeightFieldMonitor || '';

    // 4.13 Child Height Instrument (Single choice with Others)
    this.mapSingleChoiceWithOthers(mapped, '4.13 AWC - Child Height Instrument', awcData.childHeightInstrument);

    // 4.14.1 Infantometer Steps
    this.mapMultipleChoiceField(mapped, '4.14.1 AWC - Infantometer Steps',
      awcData.childHeightInstrument && awcData.childHeightInstrument.toLowerCase() === 'infantometer' ? awcData.childHeightSteps : '', {
      'scaleKeptFlatSurfaceHeight': 'Scale was kept on flat surface',
      'headFootTouchingPieces': 'Head and foot of the child was touching the head piece and foot piece, respectively',
      'childKneeStraight': 'Child\'s knee was straight',
      'awwTookHelpMother': 'AWW took the help of mother/AWH to hold the child in correct position',
      'awwReadMeasurementsCorrectly': 'AWW was able to read the measurements, correctly',
      'notFollowedAnySteps': 'Not followed any of the above steps'
    }, false);

    // 4.14.2 Stadiometer Steps
    this.mapMultipleChoiceField(mapped, '4.14.2 AWC - Stadiometer Steps',
      awcData.childHeightInstrument && awcData.childHeightInstrument.toLowerCase() === 'stadiometer' ? awcData.childHeightSteps : '', {
      'scaleKeptFlatSurface': 'Scale kept at flat surface',
      'childShoesSocksRemoved': 'Child\'s shoes and socks were removed for accurate measurement',
      'backButtockBackOfKneeTouchingBoard': 'Child\'s back, buttock and back of knee were touching the board',
      'headTouchingHeadPiece': 'Head of the child was touching the head piece',
      'childKneeStraight': 'Child\'s knee was straight',
      'awwTookHelpMother': 'AWW took the help of mother/AWH to hold the child in correct position',
      'awwReadMeasurementsCorrectly': 'AWW was able to read the measurements, correctly',
      'notFollowedAnySteps': 'Not followed any of the above steps'
    }, false);

    // Height measurement fields
    mapped['4.15 AWC - Child Height Aww'] = awcData.childHeightAww || '';
    mapped['4.16 AWC - Child Height Field Monitor'] = awcData.childHeightFieldMonitor || '';

    mapped['4.17 AWC - Classify Wasting Aww'] = awcData.classifyWastingAww || '';
    mapped['4.18 AWC - Nutritional Status X Scorecard'] = awcData.nutritionalStatusXScorecard || '';
    mapped['4.19 AWC - Screening Sam Children'] = awcData.screeningSamChildren || '';

    // 4.20 Appetite Test Food (Multiple choice with Others)
    this.mapMultipleChoiceField(mapped, '4.20 AWC - Appetite Test Food', awcData.appetiteTestFood, {
      'takeRationRoutine': 'Take Home Ration – routine',
      'takeHomeRationEnhanced': 'Take Home Ration – enhanced for SAM child',
      'hotCookedMeal': 'Hot cooked meal prepared by the mother',
      'hotCookedMealAWW': 'Hot cooked meal prepared by AWW / SHG',
      'basedOnDietHistory': 'Based on diet history',
      'dontKnow': 'Don\'t know',
      'other': 'Others'
    }, true);

    // 4.21 Nutritional Oedema (Multiple choice, no Others)
    this.mapMultipleChoiceField(mapped, '4.21 AWC - Nutritional Oedema', awcData.nutritionalOedema, {
      'assessmentDoneRemovingSocksShoes': 'Assessment done by removing socks and shoes',
      'assessmentOedemaBothFeet': 'Assessment of oedema done by pressing both the feet simultaneously',
      'pressedBothFeetThreeSeconds': 'Pressed both the feet for at least 3 seconds',
      'lookedFeltPits': 'Looked and felt for pits on both the feet',
      'dontKnow': 'Don\'t know'
    }, false);

    // 4.22 Child NRC MTC (Multiple choice, no Others)
    this.mapMultipleChoiceField(mapped, '4.22 AWC - Child Nrc Mtc', awcData.childNrcMtc, {
      'identifiedWithMedicalComplications': 'Identified with medical complications',
      'identifiedWithoutComplicationsFailedAppetite': 'Identified without medical complications but the child failed in the appetite test',
      'passedAppetiteTestNoComplications': 'Child has passed the appetite test and has no medical complications',
      'identifiedBilateralPittingEdema': 'Identified with bilateral pitting edema',
      'developsMedicalComplicationDuringCMAM': 'Child develops any medical complication during the CMAM treatment in community',
      'failsAppetiteTestDuringFollowUp': 'Child fails in the appetite test/reports poor feeding during community level follow up in any CMAM session/clinic',
      'noWeightGainTwoConsecutiveFollowUps': 'Child does not gain weight or loses weight in two consecutive follow-ups during the CMAM treatment in community',
      'complicationsTwoConsecutiveFollowUps': 'Child develops any complication during two consecutive follow-ups during the CMAM treatment in community',
      'dontKnow': 'Don\'t know'
    }, false);

    // 4.23 Child Followup CMAM (Single choice with Others)
    this.mapSingleChoiceWithOthers(mapped, '4.23 AWC - Child Followup Cmam', awcData.childFollowupCmam);

    // 4.24 Activities Followup CMAM (Multiple choice with Others)
    this.mapMultipleChoiceField(mapped, '4.24 AWC - Activities Followup Cmam', awcData.activitiesFollowupCmam, {
      'anthropometricAssessment': 'Anthropometric assessment',
      'assessmentOfOedema': 'Assessment of oedema',
      'askingMedicalComplicationSymptoms': 'Asking for any symptoms / signs of medical complications',
      'entriesTreatmentCardRegister': 'Entries in the treatment card / register',
      'checkingWeightChangePrevious': 'Checking for change in weight compared to previous week / month',
      'providingMedicinesIfAny': 'Providing medicines if any',
      'providingTHRATHR': 'Providing THR/A-THR',
      'stateSpecificFoodSupplement': 'Any other state specific food supplement for SAM child (eg: Egg, Milk etc.)',
      'individualCounsellingMothers': 'Individual counselling of mothers on child\'s progress and action required',
      'linkagePDSGovernmentSchemes': 'Linkage with PDS and other government schemes for children and mothers',
      'assessmentCounselingFood': 'Assessment and counseling about food',
      'other': 'Others'
    }, true);

    return mapped;
  }

  /**
   * Map CBE section fields
   */
  static mapCbeFields(cbeData) {
    const mapped = {};

    this.mapSingleChoiceWithOthers(mapped, '5.1 CBE - Theme Of Cbe', cbeData.themeOfCbe);

    this.mapMultipleChoiceField(mapped, '5.2 CBE - Type Of Beneficiary Attended', cbeData.typeOfBeneficiaryAttendedCbe, {
      'pregnantWomen': 'Pregnant women',
      'lactatingWomen': 'Lactating women',
      'infants6To8MonthsAndMothers': 'Infants 6-8 months and mothers',
      'infants9To12MonthsAndMothers': 'Infants 9-12 months and mothers',
      'mothersOfChildren1To3Years': 'Mothers of children 1-3 years',
      'mothersOfChildren3To6Years': 'Mothers of children 3-6 years',
      'elderWomenInLaws': 'Elder women / in-laws',
      'husbandsOfChildren': 'Husbands of children',
      'otherMaleMembers': 'Other male members',
      'other': 'Others'
    }, true);

    this.mapMultipleChoiceField(mapped, '5.3 CBE - Service Providers Present', cbeData.serviceProvidersPresentCbe, {
      'asha': 'ASHA',
      'anm': 'ANM',
      'other': 'Others'
    }, true);

    mapped['5.4 CBE - Group Counselling Conducted'] = cbeData.groupCounsellingConducted || '';

    if (cbeData.groupCounsellingConducted === 'Yes') {
      this.mapMultipleChoiceField(mapped, '5.5 CBE - Counselling Topics', cbeData.counsellingTopicsCbe, {
        'breastfeedingImportance': 'Breastfeeding importance',
        'breastfeedingFrequency': 'Breastfeeding frequency',
        'breastfeedingPositionAttachment': 'Breastfeeding position attachment',
        'breastfeedingSignsAdequateFeeding': 'Breastfeeding signs adequate feeding',
        'importanceExclusiveBreastfeeding': 'Importance exclusive breastfeeding',
        'complementaryFeedingWhenToStart': 'Complementary feeding when to start',
        'complementaryFeedingFrequency': 'Complementary feeding frequency',
        'complementaryFeedingConsistency': 'Complementary feeding consistency',
        'complementaryFeedingAgeAppropriateQuantity': 'Complementary feeding age appropriate quantity',
        'complementaryFeedingDietaryDiversity': 'Complementary feeding dietary diversity',
        'complementaryFeedingDuringAfterIllness': 'Complementary feeding during after illness',
        'complementaryFeedingResponsiveFeeding': 'Complementary feeding responsive feeding',
        'stimulationActivitiesPlayTherapy': 'Stimulation activities play therapy',
        'useTakeHomeRationPreparationTips': 'Use take home ration preparation tips',
        'feedingDemonstrationTHR': 'Feeding demonstration THR',
        'regularGrowthMonitoringImportance': 'Regular growth monitoring importance',
        'nutritionStatusOfChildren': 'Nutrition status of children',
        'whatIsUndernutritionSevereSAM': 'What is undernutrition severe SAM',
        'consequencesUndernutritionForChild': 'Consequences undernutrition for child',
        'gettingReadyPreschoolAWC': 'Getting ready preschool AWC',
        'healthyDietChildrenGeneral': 'Healthy diet children general',
        'importanceHandWashSanitation': 'Importance hand wash sanitation',
        'ifaSupplementationChildren': 'IFA supplementation children',
        'vitaminASupplementationChildren': 'Vitamin A supplementation children',
        'dewormingForChildren': 'Deworming for children',
        'careDuringPregnancyPreparedness': 'Care during pregnancy preparedness',
        'nutritionCarePregnancyLactation': 'Nutrition care pregnancy lactation',
        'ifaSupplementationPregnancyLactation': 'IFA supplementation pregnancy lactation',
        'calciumSupplementationPregnancyLactation': 'Calcium supplementation pregnancy lactation',
        'anemiaPreventionAdolescentsIFA': 'Anemia prevention adolescents IFA',
        'lowBirthWeightChildrenFollowUp': 'Low birth weight children follow up',
        'vaccinationOfChild': 'Vaccination of child',
        'vaccinationOfMother': 'Vaccination of mother',
        'careOfSickChildDiarrheaFever': 'Care of sick child diarrhea fever',
        'other': 'Others'
      }, true);

      this.mapMultipleChoiceField(mapped, '5.6 CBE - Counselling Aids Used', cbeData.counsellingAidsUsed, {
        'mcpCard': 'MCP card',
        'poshanTrackerAppResources': 'Poshan Tracker app resources',
        'individualGrowthChart': 'Individual growth chart',
        'communityGrowthChart': 'Community growth chart',
        'ilaModuleTakeAway': 'ILA module take away',
        'cmamBookResources': 'CMAM book resources',
        'otherTechEnabledResource': 'Other tech enabled resource',
        'nothing': 'Nothing',
        'other': 'Others'
      }, true);
    }

    mapped['5.7 CBE - Other Important Observation'] = cbeData.otherImportantObservation || '';

    return mapped;
  }

  /**
   * Map VHSND section fields
   */
  static mapVhsndFields(vhsndData) {
    const mapped = {};

    mapped['6.1 VHSND - Visit Day'] = vhsndData.vhsndVisitDay || '';
    mapped['6.2 VHSND - Physical Exam Sam'] = vhsndData.physicalExamSam || '';

    this.mapMultipleChoiceField(mapped, '6.3 VHSND - Test Conducted Sam', vhsndData.testConductedSam, {
      'askedHistoryIllnessSymptoms': 'Asked history illness symptoms',
      'askedChildEatingFood': 'Asked child eating food',
      'other': 'Others'
    }, true);

    mapped['6.4 VHSND - Medical Complication'] = vhsndData.vhsndMedicalComplication || '';
    mapped['6.5 VHSND - Appetite Test Conducted'] = vhsndData.vhsndAppetiteTestConducted || '';
    mapped['6.6 VHSND - Child Referral Nrc'] = vhsndData.childReferralNrc || '';
    mapped['6.7 VHSND - Mother Agree Nrc'] = vhsndData.motherAgreeNrc || '';

    this.mapMultipleChoiceField(mapped, '6.8 VHSND - Mother Not Agree Reason', vhsndData.motherNotAgreeReason, {
      'careOfSiblings': 'Care of siblings',
      'lossOfLivelihood': 'Loss of livelihood',
      'notAllowedByFamily': 'Not allowed by family',
      'other': 'Others'
    }, true);

    mapped['6.9 VHSND - Child Enrolled Cmam'] = vhsndData.childEnrolledCmam || '';
    mapped['6.10 VHSND - Amoxycillin'] = vhsndData.vhsndAmoxycillin || '';
    mapped['6.11 VHSND - Folic Acid Tablet'] = vhsndData.vhsndFolicAcidTablet || '';
    mapped['6.12 VHSND - Albendazole'] = vhsndData.vhsndAlbendazole || '';
    mapped['6.13 VHSND - Ifa Syrup'] = vhsndData.vhsndIfaSyrup || '';
    mapped['6.14 VHSND - Vit A'] = vhsndData.vhsndVitA || '';
    mapped['6.15 VHSND - Multivitamin Syrup'] = vhsndData.vhsndMultivitaminSyrup || '';
    mapped['6.16 VHSND - Zinc'] = vhsndData.vhsndZinc || '';
    mapped['6.17 VHSND - Ors'] = vhsndData.vhsndOrs || '';
    mapped['6.18 VHSND - Pcm'] = vhsndData.vhsndPcm || '';
    mapped['6.19 VHSND - First Dose Amoxicillin'] = vhsndData.firstDoseAmoxicillin || '';
    mapped['6.20 VHSND - Mother Amoxicillin'] = vhsndData.motherAmoxicillin || '';
    mapped['6.21 VHSND - Mother Amoxicillin Counselled'] = vhsndData.motherAmoxicillinCounselled || '';
    mapped['6.22 VHSND - Child Folic'] = vhsndData.childFolic || '';
    mapped['6.23 VHSND - Albendazole Guidelines'] = vhsndData.albendazoleGuidelines || '';
    mapped['6.24 VHSND - Vit A Enrolement'] = vhsndData.vitAEnrolement || '';
    mapped['6.25 VHSND - First Dose Multivit'] = vhsndData.firstDoseMultivit || '';
    mapped['6.26 VHSND - Mother Multivitamin'] = vhsndData.motherMultivitamin || '';
    mapped['6.27 VHSND - Mother Counsel'] = vhsndData.motherCounsel || '';
    mapped['6.28 VHSND - Mother Thr'] = vhsndData.motherThr || '';

    this.mapMultipleChoiceField(mapped, '6.29 VHSND - Mother Given Message', vhsndData.motherGivenMessage, {
      'breastfeeding': 'Breastfeeding',
      'continuingBreastfeedingBelowTwoYears': 'Continuing breastfeeding below two years',
      'other': 'Others'
    }, true);

    mapped['6.30 VHSND - Child Discharged Cmam'] = vhsndData.childDischargedCmam || '';

    this.mapMultipleChoiceField(mapped, '6.31 VHSND - Counselling Aids', vhsndData.counsellingAids, {
      'mcpCard': 'MCP Card',
      'poshanTrackerAppResources': 'Poshan Tracker app resources',
      'individualGrowthChart': 'Individual growth chart',
      'communityGrowthChart': 'Community growth chart',
      'ilaModuleTakeAway': 'ILA module take away',
      'cmamBookResources': 'CMAM book resources',
      'otherTechEnabledResource': 'Other tech enabled resource',
      'nothing': 'Nothing',
      'other': 'Others'
    }, true);

    mapped['7.1 VHSND - Cmam Training'] = vhsndData.cmamTraining || '';
    mapped['7.2 VHSND - Cmam Training Month'] = vhsndData.cmamTrainingMonth || '';
    mapped['7.3 VHSND - Confirm Child Sam'] = vhsndData.confirmChildSam || '';

    this.mapMultipleChoiceField(mapped, '7.4 VHSND - Assessing Medical Complication', vhsndData.assessingMedicalComplication, {
      'symptomsCough': 'Symptoms – cough',
      'symptomsFever': 'Symptoms – fever',
      'symptomsDiarrhea': 'Symptoms – diarrhea',
      'symptomsVomiting': 'Symptoms – vomiting',
      'skinInfection': 'Skin infection',
      'respiratoryDistress': 'Respiratory distress',
      'other': 'Others'
    }, true);

    this.mapMultipleChoiceField(mapped, '7.5 VHSND - Child Sam Referred Nrc', vhsndData.childSamReferredNrc, {
      'respiratoryRate50': 'Respiratory rate ≥50 /minute for children aged 6 month to 1 year',
      'respiratoryRate60': 'Respiratory rate ≥60 /minute for children aged 1-5 years',
      'other': 'Others'
    }, true);

    this.mapMultipleChoiceField(mapped, '7.6 VHSND - Medicines Given Community Level', vhsndData.medicinesGivenCommunityLevel, {
      'amoxycillin': 'Amoxycillin',
      'folicAcidTablet': 'Folic acid tablet',
      'other': 'Others'
    }, true);

    return mapped;
  }

  /**
   * Map Household section fields
   */
  static mapHouseholdFields(householdData) {
    const mapped = {};

    if (householdData.nameOfChild !== undefined) {
      mapped['8.1 HH - Name Of Child'] = householdData.nameOfChild || '';
      mapped['8.2 HH - Current Age Months'] = householdData.currentAgeMonths || '';
      mapped['8.3 HH - Sex Of Child'] = householdData.sexOfChild || '';
      mapped['8.4 HH - Current Followup Or Recovered'] = householdData.currentFollowupOrRecovered || '';
      mapped['8.5 HH - Child Card Record Availability'] = householdData.childCardRecordAvailability || '';

      this.mapSingleChoiceWithOthers(mapped, '8.6 HH - Type Of Record Available', householdData.typeOfRecordAvailable);

      mapped['8.7 HH - Last Weighed Date'] = householdData.lastWeighedDate || '';
      mapped['8.8 HH - Last Measured Height Date'] = householdData.lastMeasuredHeightDate || '';

      this.mapMultipleChoiceField(mapped, '8.9 HH - Who Measured Child', householdData.whoMeasuredChild, {
        'AWW': 'AWW',
        'ASHA': 'ASHA',
        'ANM': 'ANM'
      }, false);

      mapped['8.10 HH - Aww Visits Past Month'] = householdData.awwVisitsPastMonth || '';

      this.mapMultipleChoiceField(mapped, '8.11 HH - Aww Actions During Visit', householdData.awwActionsDuringVisit, {
        'enquiredAboutAnyHealthIssuesInTheChildSymptomsSigns': 'Enquired about any health issues in the child',
        'weighedTheChild': 'Weighed the child',
        'enquiredAboutConsumptionOfMedicineAndSupplementByTheChild': 'Enquired about consumption of medicine and supplement by the child',
        'checkedForThePacketsOfTHR': 'Checked for the packets of THR',
        'counselledOnUseOfTHR': 'Counselled on use of THR',
        'counselledOnEnrichingHomeFoodForTheChild': 'Counselled on enriching home food for the child',
        'counselledOtherFamilyMembersIncludingInLawsHusbandAndOthers': 'Counselled other family members',
        'nothing': 'Nothing',
        'counselledOnAnyOtherTopic': 'Counselled on any other topic'
      }, true);

      mapped['8.12 HH - Frequency Of Weight Measurement'] = householdData.frequencyOfWeightMeasurement || '';
      mapped['8.13 HH - Anm Medicine At Enrollment'] = householdData.anmMedicineAtEnrollment || '';

      this.mapMultipleChoiceField(mapped, '8.14 HH - Medicines Consumed During Treatment', householdData.medicinesConsumedDuringTreatment, {
        'Amoxycillin': 'Amoxycillin',
        'IFA Syrup': 'IFA Syrup',
        'Multivitamin syrup': 'Multivitamin syrup',
        'Folic Acid': 'Folic Acid',
        'Albendazole': 'Albendazole',
        'Vitamin-A': 'Vitamin-A',
        'Zinc': 'Zinc'
      }, false);

      mapped['8.15 HH - Child Consume Antibiotic Five Days'] = householdData.childConsumeAntibioticFiveDays || '';
      mapped['8.16 HH - Thr Received From Awc'] = householdData.thrReceivedFromAwc || '';

      this.mapSingleChoiceWithOthers(mapped, '8.17 HH - Thr Not Received Reason', householdData.thrNotReceivedReason);

      mapped['8.18 HH - Record For Verification'] = householdData.recordForVerification || '';
      mapped['8.19 HH - Qty Thr Received Past Month'] = householdData.qtyThrReceivedPastMonth || '';
      mapped['8.20 HH - Child Consume Thr'] = householdData.childConsumeThr || '';

      this.mapMultipleChoiceField(mapped, '8.21 HH - Child Not Consume Thr', householdData.childNotConsumeThr, {
        'didNotLikeTheContentPacket': 'Did not like the content packet',
        'didNotLikeTheTaste': 'Did not like the taste',
        'qualityIsPoor': 'Quality is poor',
        'howToUse': 'How to use',
        'notPossibleToSeparatelyCookForTheChild': 'Not possible to separately cook for the child',
        'other': 'Other'
      }, true);

      mapped['8.22 HH - Who Consume Thr'] = householdData.whoConsumeThr || '';
      mapped['8.23 HH - Days Thr Consume Child'] = householdData.daysThrConsumeChild || '';

      this.mapSingleChoiceWithOthers(mapped, '8.24 HH - Thr Qty Prepare Child', householdData.thrQtyPrepareChild);
      this.mapSingleChoiceWithOthers(mapped, '8.25 HH - Store Thr', householdData.storeThr);

      mapped['8.26 HH - Counselling On Home Food'] = householdData.counsellingOnHomeFood || '';

      this.mapMultipleChoiceField(mapped, '8.27 HH - Counselling Advice Receive', householdData.counsellingAdviceReceive, {
        'feedGreenLeafyVegetables': 'Feed green leafy vegetables',
        'feedFruitsToTheChild': 'Feed fruits to the child',
        'addGheeOilToTheFood': 'Add ghee oil to the food',
        'addGudhSugarToTheFood': 'Add gudh sugar to the food',
        'prepareRecipesUsingTHR': 'Prepare recipes using THR',
        'giveRecipeMadeFromTHROnlyToTheChild': 'Give recipe made from THR only to the child',
        'demonstrationOfRecipe': 'Demonstration of recipe',
        'addSehjanSurjanaMoringoriferaLeavesDriedPowderToTheFood': 'Add sehjan leaves dried powder to the food',
        'setUpKitchenGarden': 'Set up kitchen garden',
        'continueHomeFoodDuringFeverDiarrhoea': 'Continue home food during fever diarrhoea',
        'continueBreastfeeding': 'Continue breastfeeding',
        'breastfeedingDuringIllness': 'Breastfeeding during illness',
        'correctPositionAndAttachmentBreastfeedingSupport': 'Correct position and attachment breastfeeding support',
        'others': 'Others'
      }, true);
    }

    if (householdData.childFullName !== undefined) {
      mapped['9.1 HH - Child Full Name'] = householdData.childFullName || '';
      mapped['9.2 HH - Child Gender'] = householdData.childGender || '';
      mapped['9.3 HH - Child Age In Months'] = householdData.childAgeInMonths || '';
      mapped['9.4 HH - Breastfed Times In 24 Hrs'] = householdData.breastfedTimesIn24Hrs || '';
      mapped['9.5 HH - Fed Food Times In 24 Hrs'] = householdData.fedFoodTimesIn24Hrs || '';
    }

    return mapped;
  }

  /**
   * Helper: Map multiple choice fields with Yes/No columns
   */
  static mapMultipleChoiceField(mapped, fieldPrefix, value, optionMap, hasOthers) {
    if (!value) {
      Object.values(optionMap).forEach(displayName => {
        mapped[`${fieldPrefix} - ${displayName}`] = 'No';
      });
      if (hasOthers) {
        mapped[`${fieldPrefix} - Other (Custom Text)`] = '';
      }
      return;
    }

    const selectedOptions = value.split(',').map(opt => opt.trim());
    let otherText = '';

    Object.entries(optionMap).forEach(([key, displayName]) => {
      if (key === 'other') {
        const otherOption = selectedOptions.find(opt =>
          opt.toLowerCase().startsWith('others - ') ||
          opt.toLowerCase().startsWith('other - ')
        );
        mapped[`${fieldPrefix} - ${displayName}`] = otherOption ? 'Yes' : 'No';
        if (otherOption) {
          otherText = otherOption.split(' - ').slice(1).join(' - ');
        }
      } else {
        const isSelected = selectedOptions.some(selectedOpt => {
          if (selectedOpt === key) return true;
          if (selectedOpt === displayName) return true;
          return false;
        });
        mapped[`${fieldPrefix} - ${displayName}`] = isSelected ? 'Yes' : 'No';
      }
    });

    if (hasOthers) {
      mapped[`${fieldPrefix} - Other (Custom Text)`] = otherText;
    }
  }

  /**
   * Helper: Map single choice fields with Others option
   */
  static mapSingleChoiceWithOthers(mapped, fieldName, value) {
    if (!value) {
      mapped[fieldName] = '';
      mapped[`${fieldName} - Other (Custom Text)`] = '';
      return;
    }

    if (value.toLowerCase().includes('others - ') || value.toLowerCase().includes('other - ')) {
      const parts = value.split(' - ');
      mapped[fieldName] = parts[0].trim();
      mapped[`${fieldName} - Other (Custom Text)`] = parts.slice(1).join(' - ').trim();
    } else {
      mapped[fieldName] = value;
      mapped[`${fieldName} - Other (Custom Text)`] = '';
    }
  }
}

export default ExcelMappingService;
