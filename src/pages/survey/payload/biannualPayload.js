// Canonical request builder and final-payload validator for the Concurrent
// (Bi-Annual) assessment, POST /form/biannual (audit F02, F03, F07, F09, F10, W1).
//
// Normal Submit (online and offline), the direct Save Offline buttons and Retry
// all go through buildBiannualPayload + validateBiannualRequest. Retry and the
// post-failure Save Offline reuse the request built here; they never feed an
// already-encoded request back into the builder.
import { isBlank, lengthError, textLength } from 'utils/textLimits';
import { isValidSurveyFix } from 'utils/locationUtils';
import { buildChildId } from './childId';
import { BIANNUAL_COLUMNS, checkColumns } from './columnLimits';
import {
  BIANNUAL_FIELD_ALIASES, BIANNUAL_RULE_FIELDS, isBiannualFieldApplicable, normalizeBiannualAnswers,
} from './biannualRules';
import { biannualValidationErrors } from './biannualValidation';
import {
  ONLY_SPACES_MESSAGE, OTHER_DETAIL_MAX, REQUIRED_MESSAGE, detailOrNull, isIsoDate, isOnlySpaces, otherDetailRule, trimText,
} from './common';

export const BIANNUAL_URL = '/form/biannual';

/** Column widths (C4). */
export const BIANNUAL_LIMITS = Object.freeze({
  caregiverName: 80,
  childName: 80,
  hhHeadReligionOther: 100,
  otherDetail: OTHER_DETAIL_MAX,
});

/**
 * The nine single-choice questions whose typed "Other" detail is stored in its
 * own column (C3). `field` keeps its choice value; `detail` is the Formik input;
 * `key` is the request JSON name; `isAsked(values)` says whether the question is
 * shown. A hidden question's answer and detail are not sent.
 */
export const BIANNUAL_OTHER_DETAILS = Object.freeze([
  ['primaryCaregiver', 'primaryCaregiverOtherText'], ['caregiversex', 'caregiversexOtherText'],
  ['childSex', 'childSexOtherText'], ['weightNotMeasuredReason', 'weightNotMeasuredReasonOtherText'],
  ['heightNotMeasuredReason', 'heightNotMeasuredReasonOtherText'], ['childUndernourishedType', 'childUndernourishedTypeOtherText'],
  ['reasonWtNotMeasuring', 'reasonWtNotMeasuringOtherText'], ['reasonHtNotMeasuring', 'reasonHtNotMeasuringOtherText'],
  ['reasonNotAssessing', 'reasonNotAssessingOtherText'],
].map(([field, key]) => ({ field, key, detail: `${field}_other`, isAsked: v => isBiannualFieldApplicable(field, v) })));

const OTHER_BY_DETAIL = Object.fromEntries(BIANNUAL_OTHER_DETAILS.map(d => [d.detail, d]));
const OTHER_BY_KEY = Object.fromEntries(BIANNUAL_OTHER_DETAILS.map(d => [d.key, d]));

/**
 * Yup rule for one of the nine `<field>_other` inputs: required (and limited to
 * 200 characters) only while its question is shown and Other is chosen.
 */
export function biannualOtherDetailRule(detailField) {
  const d = OTHER_BY_DETAIL[detailField];
  return otherDetailRule({ mainField: d.field, max: BIANNUAL_LIMITS.otherDetail, label: 'Other detail', isAsked: d.isAsked });
}

/**
 * Blank the answer and the Other detail of each of the nine questions that is no
 * longer shown (its parent condition changed), so a stale hidden "Other" is never
 * sent and never blocks the submission (same approach as Follow-Up).
 */
export function withoutHiddenOtherQuestions(v) {
  if (!v) return v;
  const out = { ...v };
  BIANNUAL_OTHER_DETAILS.forEach(({ field, detail, isAsked }) => {
    if (!isAsked(out)) {
      if (field in out) out[field] = '';
      if (detail in out) out[detail] = '';
    }
  });
  return out;
}

// ── Skip logic ────────────────────────────────────────────────────────────────

/** ANTH5 is asked only for a SAM child (ANTH4) whom the AWW also identified as SAM (ANTH4.1 = Yes). */
export const isAnth5Asked = v => isBiannualFieldApplicable('childEnrollCmam', v);

/** Kept as public aliases for existing callers; cleanup now covers every branch. */
export const CA_DEPENDENT_FIELDS = [...BIANNUAL_RULE_FIELDS, ...Object.keys(BIANNUAL_FIELD_ALIASES)];
export const withoutSkippedCaAnswers = normalizeBiannualAnswers;

// ── Child age ─────────────────────────────────────────────────────────────────

const toDate = (value) => {
  if (!value) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value));
  return m ? { y: Number(m[1]), m: Number(m[2]), d: Number(m[3]) } : null;
};

/**
 * Age in completed months from the date of birth to the visit date (WHO convention):
 * a month counts only once its day has been reached. Returns null when either date
 * is missing or the birth is after the visit.
 */
export function caChildAgeMonths(childDob, visitDate) {
  const dob = toDate(childDob);
  const visit = toDate(visitDate);
  if (!dob || !visit) return null;
  let months = (visit.y - dob.y) * 12 + (visit.m - dob.m);
  if (visit.d < dob.d) months -= 1;
  return months >= 0 ? months : null;
}

/** Age in days from the date of birth to the visit date; null when a date is missing or the birth is later. */
export function caChildAgeDays(childDob, visitDate) {
  const dob = toDate(childDob);
  const visit = toDate(visitDate);
  if (!dob || !visit) return null;
  const days = Math.round((Date.UTC(visit.y, visit.m - 1, visit.d) - Date.UTC(dob.y, dob.m - 1, dob.d)) / 86400000);
  return days >= 0 ? days : null;
}

/** Multi-select answer → "a,b,Other - <text>" (unchanged legacy encoding). */
export function processArrayWithOther(array, otherValue) {
  if (!Array.isArray(array)) return array || '';
  const values = [...array];
  const otherIndex = values.findIndex(v => String(v).toLowerCase() === 'other');
  if (otherValue && otherIndex !== -1) {
    values.splice(otherIndex, 1);
    values.push(`Other - ${otherValue}`);
  }
  return values.join(',');
}

const MULTI_SELECT_OTHER = [
  'reasonStoppedFeedingw', 'medicineConsumed', 'reasonAdmitted', 'otherThanMilkGiven',
  'otherThanMilkGivenReason', 'awwDiscussion', 'awwCounsel', 'ashaInform', 'ashaUsedtoInform',
];

/** Child ID preview for the form, using the same rule as the request (C5). */
export function biannualChildId(values) {
  if (!values) return null;
  return buildChildId({
    districtCode: values.districtCode,
    blockCode: values.blockCode,
    villageCode: values.villageCode,
    clusterCode: values.clusterCode,
    structureCode: values.structureCode,
    householdNumber: values.householdNumber,
  });
}

/**
 * Build the /form/biannual request from raw Formik values.
 * options.coordinates      – captured { lat, lng, accuracy, timestamp } (or null)
 * options.enrichLocationCodes – re-derives state/district/block/village codes from the selected names
 * options.locationMetadata – surveyLocationMetadata(coordinates)
 * The selected visitDate is sent unchanged (F09).
 */
export function buildBiannualPayload(values, { coordinates = null, enrichLocationCodes = v => v, locationMetadata = () => ({}) } = {}) {
  const cleaned = enrichLocationCodes(normalizeBiannualAnswers(values)) || {};
  const request = { ...cleaned };

  MULTI_SELECT_OTHER.forEach(field => {
    request[field] = processArrayWithOther(cleaned[field], cleaned[`${field}_other`]);
  });

  // F02: the typed detail goes in its own key; null when the choice is not Other.
  BIANNUAL_OTHER_DETAILS.forEach(({ field, detail, key }) => {
    request[key] = detailOrNull(cleaned[field], cleaned[detail]);
    delete request[detail];
  });

  // One canonical API name; retain the legacy input name only inside Formik.
  request.childVisitHealthFacilityReason = cleaned.childVisitHealthFacilityReason ?? cleaned.childVisitHealthFacility_reason ?? '';
  delete request.childVisitHealthFacility_reason;

  // F03: the Child ID the form shows is the one that is sent (null when a code is missing).
  request.childId = biannualChildId(cleaned);

  // F09: keep the visit date the surveyor selected.
  request.visitDate = values?.visitDate;

  // GPS: only a real fix is sent; "no fix" (0,0 or blank) is sent as null and blocked by
  // validateBiannualRequest, so 0,0 is never saved.
  const fix = isValidSurveyFix(coordinates) ? coordinates : { lat: cleaned.latitude, lng: cleaned.longitude };
  const hasFix = isValidSurveyFix(fix);
  request.latitude = hasFix ? String(fix.lat) : null;
  request.longitude = hasFix ? String(fix.lng) : null;
  Object.assign(request, locationMetadata(hasFix && fix === coordinates ? coordinates : null));
  return request;
}

const isNotMeasured = value => String(value ?? '').trim() === '999';

/**
 * Plausible ANTH1 weight (kg) and ANTH2 height/length (cm) for a child under five; 999 = not measured.
 * Outside these the value is a typing mistake (the WHO tables end at 120 cm), so it is not saved.
 */
export const CA_MEASUREMENT_LIMITS = Object.freeze({
  current_wt: Object.freeze({ min: 1, max: 35, label: 'Weight', unit: 'kg' }),
  currentHt: Object.freeze({ min: 40, max: 130, label: 'Height/length', unit: 'cm' }),
});

/** Message for an implausible ANTH1/ANTH2 value, or null (blank and 999 are not checked here). */
export function caMeasurementError(field, value) {
  const limits = CA_MEASUREMENT_LIMITS[field];
  const text = String(value ?? '').trim();
  if (!limits || text === '' || isNotMeasured(text)) return null;
  const n = Number(text);
  if (!Number.isFinite(n) || n < limits.min || n > limits.max) {
    return `${limits.label} must be between ${limits.min} and ${limits.max} ${limits.unit} (999 if not measured)`;
  }
  return null;
}

export const GPS_REQUIRED_MESSAGE = 'Location (GPS) was not captured. Turn on Location on the phone, '
  + 'go outside if needed, and tap "Try Again" before saving.';

/**
 * Final checks on the request exactly as it will be sent (online or queued).
 * Returns { requestKey: message }; empty when the request is acceptable.
 */
export function validateBiannualRequest(req) {
  if (!req) return { request: 'Nothing to submit' };
  const errors = biannualValidationErrors(req, { requireChildId: true });

  if (!isIsoDate(req.visitDate)) errors.visitDate = 'Select the date of visit';
  if (!isValidSurveyFix(req.latitude, req.longitude)) errors.latitude = GPS_REQUIRED_MESSAGE;

  if (req.careGiverInterview === 'Yes' && isBlank(req.caregiverName)) errors.caregiverName = REQUIRED_MESSAGE;
  else if (isOnlySpaces(req.caregiverName)) errors.caregiverName = ONLY_SPACES_MESSAGE;
  if (isOnlySpaces(req.childName)) errors.childName = ONLY_SPACES_MESSAGE;
  const caregiverNameError = lengthError(req.caregiverName, BIANNUAL_LIMITS.caregiverName, 'Caregiver name');
  if (caregiverNameError && !errors.caregiverName) errors.caregiverName = caregiverNameError;
  const childNameError = lengthError(req.childName, BIANNUAL_LIMITS.childName, 'Child name');
  if (childNameError && !errors.childName) errors.childName = childNameError;

  if (req.careGiverInterview === 'Yes') {
    Object.keys(CA_MEASUREMENT_LIMITS).forEach((field) => {
      const e = caMeasurementError(field, req[field]);
      if (e) errors[field] = e;
    });
  }

  if (req.hhHeadReligion === 'Others') {
    if (isBlank(req.hhHeadReligionOther)) errors.hhHeadReligionOther = REQUIRED_MESSAGE;
    else {
      const e = lengthError(req.hhHeadReligionOther, BIANNUAL_LIMITS.hhHeadReligionOther, 'Religion detail');
      if (e) errors.hhHeadReligionOther = e;
    }
  }

  BIANNUAL_OTHER_DETAILS.forEach(({ field, key }) => {
    const detail = req[key];
    if (req[field] === 'Other') {
      if (isBlank(detail)) errors[key] = 'Please specify the other answer';
      else if (textLength(trimText(detail)) > BIANNUAL_LIMITS.otherDetail) {
        errors[key] = lengthError(trimText(detail), BIANNUAL_LIMITS.otherDetail, 'Other detail');
      }
    } else if (detail != null) {
      errors[key] = 'Other detail is only allowed when Other is selected';
    }
  });

  // Every other value must fit its column exactly as the backend checks it (F10).
  Object.entries(checkColumns(req, BIANNUAL_COLUMNS)).forEach(([key, message]) => {
    if (!errors[key]) errors[key] = message;
  });
  return errors;
}

const CODE_FIELDS = { stateCode: 'state', districtCode: 'district', blockCode: 'block', villageCode: 'village' };

/** Formik field that shows the error for a request key (server fieldErrors or the final check). */
export function biannualFieldForKey(key) {
  if (OTHER_BY_KEY[key]) return OTHER_BY_KEY[key].detail;
  if (key === 'childVisitHealthFacilityReason') return 'childVisitHealthFacility_reason';
  // Location codes are not typed: report them on the dropdown they come from.
  if (CODE_FIELDS[key]) return CODE_FIELDS[key];
  return key;
}
