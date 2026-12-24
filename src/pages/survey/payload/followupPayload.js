// Canonical request builder and final-payload validator for the Follow-Up
// assessment, POST /form/followup (audit F04, F06, F09, F10, W1).
//
// Submit (online and offline), the direct Save Offline button and Retry all use
// buildFollowupPayload + validateFollowupRequest; Retry and the post-failure
// Save Offline reuse the built request instead of re-encoding it.
import { OTHER_PREFIX, detailLimit, encodeOther, isBlank, lengthError, textLength } from 'utils/textLimits';
import { isValidSurveyFix } from 'utils/locationUtils';
import {
  GPS_REQUIRED_MESSAGE, LONG_NOTE_MAX, ONLY_SPACES_MESSAGE, OTHER_DETAIL_MAX, REQUIRED_MESSAGE, detailOrNull, isIsoDate,
  isOnlySpaces, trimText,
} from './common';
import { FOLLOWUP_COLUMNS, checkColumns } from './columnLimits';
import { ageMonthsAtVisit } from './biannualRules';

export const FOLLOWUP_URL = '/form/followup';

/** Column widths (C3 / C4). Sex and chronic condition keep the "Other - <text>" encoding. */
export const FOLLOWUP_LIMITS = Object.freeze({
  nameOfRespondent: 50,
  childName: 80,
  sexOfRespondent: 20,
  childSex: 30,
  chronicMedicalConditionSpecify: 255,
  otherDetail: OTHER_DETAIL_MAX,
  relevantInfo: LONG_NOTE_MAX,
});

/** Characters left for the typed detail once "Other - " is stored with it. */
export const FOLLOWUP_DETAIL_LIMITS = Object.freeze({
  sexOfRespondent: detailLimit(FOLLOWUP_LIMITS.sexOfRespondent, OTHER_PREFIX), // 12
  childSex: detailLimit(FOLLOWUP_LIMITS.childSex, OTHER_PREFIX), // 22
  chronicMedicalConditionSpecify: detailLimit(FOLLOWUP_LIMITS.chronicMedicalConditionSpecify, OTHER_PREFIX), // 247
});

/** FD3 "other food" text is saved inside the FD3 string under this key; the follow-up Excel export reads it. */
export const FD3_OTHER_FOOD_KEY = 'Specify any other food item given';

/** CQ5: completed months on the visit date (same rule as the CA form); '' until both dates are usable. */
export const followupAgeMonths = v => ageMonthsAtVisit(v?.childDob, v?.visitDate) ?? '';

export const DOB_AFTER_VISIT_MESSAGE = 'Enter a valid date of birth on or before the date of visit';

/** True when both dates are filled in but the child would be born after the visit. */
export const isDobAfterVisit = v => !isBlank(v?.childDob) && !isBlank(v?.visitDate) && followupAgeMonths(v) === '';

/** FD1 (and FD2–FD4, which depend on it) is asked only when CQ5 age in months is more than 6. */
export const isFeedingSectionAsked = childAgeMonths => Number(childAgeMonths) > 6;

/** Blank value of each multi-answer field (the form keeps these as arrays / objects). */
const BLANK_ANSWER = Object.freeze({ awwInformationDiscussed: [], ashaInformationDiscussed: [], yesterdayFoodItemsConsumed: [] });

/** Blank values for FD1–FD4, used when the child is 6 months or younger. */
export const FEEDING_SECTION_RESET = Object.freeze({
  fedSolidOrSemisolidFood: '',
  timesFedSolidOrSemisolidFood: '',
  yesterdayFoodItemsConsumed: [],
  yesterdayFoodItemsConsumed_other: '',
  howToEnrichHomemadeFood: '',
  howToEnrichHomemadeFood_other: '',
});

/** Drop FD1–FD4 answers that do not apply because the child is 6 months or younger. */
export function withoutSkippedFeedingAnswers(v) {
  if (!v || isFeedingSectionAsked(v.childAgeMonths)) return v;
  return { ...v, ...FEEDING_SECTION_RESET };
}

/** THR5 (and THR6–THR14 below it) is asked once THR1 is answered Yes or No. */
export const isThrSamAsked = v => !!v && !!v.receivedThr && v.receivedThr !== 'ChildIsUnderSixMonths';

/** THR9–THR13 are shown only when THR was received under the SAM programme and consumed. */
export const isThrUsageAsked = v => isThrSamAsked(v)
  && v.receivedThrSam === 'Yes'
  && v.thrConsumed === 'Yes';

const NONE_OF_THE_ABOVE = { value: 'None of the above', label: 'nota' };
/** THR12: each state has its own THR packets. State name -> choices (saved value + translation key). */
export const THR12_OPTIONS_BY_STATE = Object.freeze({
  Chhattisgarh: [
    { value: 'Mukhyamantri Shishu Shakti Aahar', label: 'thr12_c_o1' },
    { value: 'Samvardhit THR', label: 'thr12_c_o2' },
    NONE_OF_THE_ABOVE,
  ],
  Jharkhand: [
    { value: 'Shishu aahar', label: 'thr12_j_o1' },
    { value: 'Paushtik meetha dalia', label: 'thr12_j_o2' },
    NONE_OF_THE_ABOVE,
  ],
  'Madhya Pradesh': [
    { value: 'Bal aahar premix', label: 'thr12_mp_o1' },
    { value: 'Khichdi premix', label: 'thr12_mp_o2' },
    { value: 'Halwa premix', label: 'thr12_mp_o3' },
    NONE_OF_THE_ABOVE,
  ],
  Odisha: [
    { value: 'Bardhita Chhatua', label: 'thr12_o_o1' },
    NONE_OF_THE_ABOVE,
  ],
  Rajasthan: [
    { value: 'Fortified balahar premix', label: 'thr12_r_o1' },
    { value: 'Fortified moong daal chawal khichdi', label: 'thr12_r_o2' },
    { value: 'Fortified Saada genhu dalia', label: 'thr12_r_o3' },
    { value: 'Fortified nutri meetha dalia', label: 'thr12_r_o4' },
    NONE_OF_THE_ABOVE,
  ],
  Telangana: [
    { value: 'Balamrutham', label: 'thr12_t_o1' },
    NONE_OF_THE_ABOVE,
  ],
});

/**
 * THR12 choices for a state. A state added to the locations without its own packet list still gets
 * "None of the above": THR12 is required here and on the server, so it must always be answerable.
 */
export const thr12OptionsFor = state => THR12_OPTIONS_BY_STATE[state] || [NONE_OF_THE_ABOVE];

/** True when THR12 holds another state's packet (the state was changed after answering). */
export const isThr12FromOtherState = v => !!v && !!v.state && !!v.thrMostLiked
  && !thr12OptionsFor(v.state).some(({ value }) => value === v.thrMostLiked);

/** MN5/MN8 answers after which the count box and the "reason consumed less" question are asked. */
export const SUPPLEMENT_PERIODS = Object.freeze(['During last one month', 'During last one week']);
const isFedYes = v => isFeedingSectionAsked(v.childAgeMonths) && v.fedSolidOrSemisolidFood === 'Yes';
export const isIronPeriod = v => !!v && v.consumedIronSyrup === '1' && SUPPLEMENT_PERIODS.includes(v.timesIronSyrupConsumed);
export const isMultivitPeriod = v => !!v && v.consumedMultivitamin === '1' && SUPPLEMENT_PERIODS.includes(v.timesMultivitaminConsumed);

/** MN10/MN15 answer meaning "caregiver doesn't know" — treated like 0 visits. */
export const HOME_VISITS_UNKNOWN = 99;
/**
 * MN11–MN14 / MN16–MN19 are asked only after at least one known home visit (the count arrives as a string).
 * 0 (no visit) and 99 (caregiver doesn't know) both hide them.
 */
export const hasHomeVisits = count => {
  const n = Number(count);
  return n > 0 && n !== HOME_VISITS_UNKNOWN;
};

/** ANTH9 option meaning the child was not measured; ANTH7 / ANTH8 then hold the 99 / 999 codes. */
export const NOT_MEASURED_POSITION = 'NotMeasured';
export const WEIGHT_NOT_MEASURED = 99;
export const HEIGHT_NOT_MEASURED = 999;

/** ANTH11 (reason not measured) is asked only when a measurement was not taken. */
export const isReasonNotMeasuredAsked = v => !!v && (
  v.measurementMethod === NOT_MEASURED_POSITION
  || Number(v.currentWeight) === WEIGHT_NOT_MEASURED
  || Number(v.currentHeightLength) === HEIGHT_NOT_MEASURED);

/** ANTH3 (admission measurement date) is needed unless ANTH1 = 99 (child not enrolled in CMAM). */
export const isAdmissionDateRequired = v => !!v && Number(v.recordedWeightAtAdmission) !== WEIGHT_NOT_MEASURED;

/**
 * When each conditional question is shown: field -> predicate on the form values or on the
 * request (keys and single-choice values are the same in both). Answers to questions that are
 * not shown are cleared before sending; a shown question marked * must be answered.
 * Order matters for clearing: a parent comes before the questions that depend on it.
 */
export const FOLLOWUP_SHOWN_WHEN = Object.freeze({
  receivedThrMonthsCount: v => v.receivedThr === 'Yes',
  infoRecordsVerification: v => v.receivedThr === 'Yes',
  reasonNotReceivedThr: v => v.receivedThr === 'No',
  receivedThrSam: isThrSamAsked,
  quantityThrReceived: v => isThrSamAsked(v) && v.receivedThrSam === 'Yes',
  thrConsumed: v => isThrSamAsked(v) && v.receivedThrSam === 'Yes',
  reasonNotConsumed: v => isThrSamAsked(v) && v.receivedThrSam === 'Yes' && v.thrConsumed === 'No',
  whoConsumedThr: isThrUsageAsked,
  daysThrConsumed1Month: isThrUsageAsked,
  quantityThrEveryDay: isThrUsageAsked,
  thrMostLiked: isThrUsageAsked,
  storeThrPacket: isThrUsageAsked,
  receivedOtherThr: v => isThrSamAsked(v) && v.receivedThrSam === 'No',
  receivedOtherFoodAwc: v => isThrUsageAsked(v) && Number(v.childAgeMonths) > 36,
  fedSolidOrSemisolidFood: v => isFeedingSectionAsked(v.childAgeMonths),
  timesFedSolidOrSemisolidFood: isFedYes,
  yesterdayFoodItemsConsumed: isFedYes,
  howToEnrichHomemadeFood: isFedYes,
  takenToHealthFacility: v => v.referredToHealthFacility === '1',
  reasonNotTakenToHealthFacility: v => v.referredToHealthFacility === '1' && v.takenToHealthFacility === '2',
  admittedToHealthFacility: v => v.referredToHealthFacility === '1' && v.takenToHealthFacility === '1',
  timesIronSyrupConsumed: v => v.consumedIronSyrup === '1',
  timesIronSyrupConsumedTimes: isIronPeriod,
  reasonLessIronSyrupConsumed: isIronPeriod,
  timesMultivitaminConsumed: v => v.consumedMultivitamin === '1',
  timesMultiVitConsumedTimes: isMultivitPeriod,
  reasonLessMultivitaminConsumed: isMultivitPeriod,
  reasonLessMultivitaminConsumedSpecify: v => isMultivitPeriod(v) && v.reasonLessMultivitaminConsumed === 'Other',
  familyPresentDuringAwwVisit: v => hasHomeVisits(v.awwHomeVisitsCount),
  familyMembersPresentDuringAwwVisit: v => hasHomeVisits(v.awwHomeVisitsCount) && v.familyPresentDuringAwwVisit === 'yes',
  awwInformationDiscussed: v => hasHomeVisits(v.awwHomeVisitsCount),
  awwCounselingToolsUsed: v => hasHomeVisits(v.awwHomeVisitsCount),
  familyPresentDuringAshaVisit: v => hasHomeVisits(v.ashaHomeVisitsCount),
  familyMembersPresentDuringAshaVisit: v => hasHomeVisits(v.ashaHomeVisitsCount) && v.familyPresentDuringAshaVisit === '1',
  ashaInformationDiscussed: v => hasHomeVisits(v.ashaHomeVisitsCount),
  ashaCounselingToolsUsed: v => hasHomeVisits(v.ashaHomeVisitsCount),
  reasonNotMeasured: isReasonNotMeasuredAsked,
});

/** Shown questions that may stay blank: the count boxes next to MN5 / MN8 carry no *. */
const OPTIONAL_WHEN_SHOWN = new Set(['timesIronSyrupConsumedTimes', 'timesMultiVitConsumedTimes']);

/** Required whenever shown, plus ANTH3 (always shown) with its own rule. */
export const FOLLOWUP_REQUIRED_WHEN = Object.freeze({
  ...Object.fromEntries(Object.entries(FOLLOWUP_SHOWN_WHEN).filter(([field]) => !OPTIONAL_WHEN_SHOWN.has(field))),
  admissionMeasurementDate: isAdmissionDateRequired,
});

/** FD3 food items in form order; each needs a count (0 / 1 / 2 / 3 / More than 3). */
export const FD3_FOOD_ITEMS = Object.freeze([
  { id: 'foodYesterdayBreastmilk', label: "Breastmilk" },
  { id: 'foodYesterdayPlainWater', label: "Plain water" },
  { id: 'foodYesterdayMilkAnimals', label: "Milk from animals (fresh, tinned or powdered milk)" },
  { id: 'foodYesterdayYogurtDrink', label: "Yogurt drink" },
  { id: 'foodYesterdayTeaCoffee', label: "Any beverages – tea, coffee, etc." },
  { id: 'foodYesterdaySweetBeverages', label: "Any other sweetened beverages – soft drinks, commercial juices, etc." },
  { id: 'foodYesterdayClearBroth', label: "Clear broth or clear soup" },
  { id: 'foodYesterdayPorridgeGruel', label: "Any porridge or gruel (kheer, dal-rice, soft khichadi)" },
  { id: 'foodYesterdayFortifiedBabyFood', label: "Any commercially fortified baby food" },
  { id: 'foodYesterdayGrains', label: "Any bread, roti, chapati, rice, noodles, idli, upma, halwa or any other foods made from grains" },
  { id: 'foodYesterdayYellowVeg', label: "Any pumpkin, carrots, or sweet potatoes that are yellow or orange inside" },
  { id: 'foodYesterdayWhiteRoots', label: "Any white potatoes, or any other foods made from roots" },
  { id: 'foodYesterdayGreenLeafyVeg', label: "Any dark green leafy vegetables" },
  { id: 'foodYesterdayRipeFruits', label: "Any ripe mangoes, papayas, muskmelon, watermelon, or jackfruit" },
  { id: 'foodYesterdayUnripeFruits', label: "Any unripe mangoes, papayas, muskmelon, watermelon, or jackfruit" },
  { id: 'foodYesterdayOtherFruits', label: "Any other fruits" },
  { id: 'foodYesterdayOtherVeg', label: "Any other vegetables" },
  { id: 'foodYesterdayDryFruits', label: "Any dry fruits (raisins, sultanas, dried dates)" },
  { id: 'foodYesterdayOrganMeats', label: "Any liver or other organ meats (kidney, brain)" },
  { id: 'foodYesterdayMeat', label: "Any chicken, animal, or other bird meat" },
  { id: 'foodYesterdayEggs', label: "Any eggs" },
  { id: 'foodYesterdayFish', label: "Any fresh or dried fish, shellfish, oysters, crabs" },
  { id: 'foodYesterdayMushrooms', label: "Any mushrooms" },
  { id: 'foodYesterdayBeansPeasLentils', label: "Any foods made from beans, peas, or lentils" },
  { id: 'foodYesterdaySeeds', label: "Any seeds" },
  { id: 'foodYesterdayNuts', label: "Any nuts" },
  { id: 'foodYesterdayMilkProducts', label: "Any cheese, curd or other milk products" },
  { id: 'foodYesterdayOilsFats', label: "Any oil, hydrogenated fat, ghee or butter or food made with these" },
  { id: 'foodYesterdaySugaryFoods', label: "Any sugary foods – chocolates, sweets, candies, cakes, pastries, biscuits" },
  { id: 'foodYesterdayFriedSnacks', label: "Any chips, crisps, puffs, instant noodles, samosa, pakora, french fries, fried dough" },
  { id: 'foodYesterdayOtherFood', label: "Any other liquid, solid or semi-solid food" },
]);

/** "Other" text inputs of multi-selects: input -> main field. Required while Other is ticked. */
export const FOLLOWUP_OTHER_DETAIL_INPUTS = Object.freeze({
  receivedOtherFoodAwc_other: 'receivedOtherFoodAwc',
  howToEnrichHomemadeFood_other: 'howToEnrichHomemadeFood',
  awwInformationDiscussed_other: 'awwInformationDiscussed',
  ashaInformationDiscussed_other: 'ashaInformationDiscussed',
  awwCounselingToolsUsed_other: 'awwCounselingToolsUsed',
  ashaCounselingToolsUsed_other: 'ashaCounselingToolsUsed',
});

/** Bare "Other" / "other" option among the selections (array or ", "-joined string). */
export const hasOtherToken = (value) => {
  const parts = Array.isArray(value) ? value : String(value || '').split(',');
  return parts.some(p => String(p).trim().toLowerCase() === 'other');
};

export const isBlankAnswer = (value) => {
  if (value === undefined || value === null) return true;
  if (Array.isArray(value)) return value.length === 0;
  if (typeof value === 'object') return Object.keys(value).length === 0;
  return String(value).trim() === '';
};

/** FD3 items without a count, for the form object or the request's "key - count,..." string. */
export function fd3MissingItems(value) {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return FD3_FOOD_ITEMS.filter(({ id }) => isBlankAnswer(value[id])).map(({ id }) => id);
  }
  const text = typeof value === 'string' ? value : '';
  return FD3_FOOD_ITEMS
    .filter(({ id }) => !new RegExp(`(^|,)\\s*${id} - \\S`).test(text))
    .map(({ id }) => id);
}

export const FD3_INCOMPLETE_MESSAGE = 'Select a count for every food item';
export const OTHER_DETAIL_MESSAGE = 'Please specify the other answer';

/**
 * Missing required answers on the form values: { field: message }. Used by the step
 * validation; validateFollowupRequest applies the same rules to the built request.
 */
export function followupMissingAnswers(v) {
  const errors = {};
  if (!v) return errors;
  Object.entries(FOLLOWUP_REQUIRED_WHEN).forEach(([field, when]) => {
    if (!when(v)) return;
    if (field === 'yesterdayFoodItemsConsumed') {
      if (fd3MissingItems(v[field]).length > 0) errors[field] = FD3_INCOMPLETE_MESSAGE;
    } else if (isBlankAnswer(v[field]) || (field === 'thrMostLiked' && isThr12FromOtherState(v))) {
      errors[field] = REQUIRED_MESSAGE;
    }
  });
  Object.entries(FOLLOWUP_OTHER_DETAIL_INPUTS).forEach(([input, main]) => {
    if (FOLLOWUP_SHOWN_WHEN[main](v) && hasOtherToken(v[main]) && isBlankAnswer(v[input])) {
      errors[input] = OTHER_DETAIL_MESSAGE;
    }
  });
  return errors;
}

/** CQ7 (condition specify) is asked only when CQ6 = Yes. */
export const isChronicSpecifyAsked = v => !!v && v.chronicMedicalCondition === 'Yes';

/**
 * Blank answers to questions that are no longer shown, so a stale hidden "Other"
 * cannot be sent without its detail: THR11/THR13 (+ details) and CQ7 (+ detail).
 */
export function withoutSkippedFollowupAnswers(v) {
  if (!v) return v;
  // The age decides which questions apply, so take it from the dates (a draft may hold an old one).
  const age = followupAgeMonths(v);
  let out = withoutSkippedFeedingAnswers(age === '' ? v : { ...v, childAgeMonths: age });
  // Every conditional question that is not shown is sent blank (C2). FOLLOWUP_SHOWN_WHEN lists
  // parents before children, so a cleared parent also clears the questions below it.
  Object.entries(FOLLOWUP_SHOWN_WHEN).forEach(([field, shown]) => {
    if (!shown(out) && !isBlankAnswer(out[field])) {
      out = { ...out, [field]: BLANK_ANSWER[field] ?? '' };
    }
  });
  // THR12 choices differ by state: another state's packet is no answer.
  if (isThr12FromOtherState(out)) out = { ...out, thrMostLiked: '' };
  Object.entries(FOLLOWUP_OTHER_DETAIL_INPUTS).forEach(([input, main]) => {
    if (!hasOtherToken(out[main]) && !isBlankAnswer(out[input])) out = { ...out, [input]: '' };
  });
  if (!isThrUsageAsked(out)) {
    out = { ...out, quantityThrEveryDay: '', quantityThrEveryDay_other: '', storeThrPacket: '', storeThrPacket_other: '' };
  }
  if (!isChronicSpecifyAsked(out)) {
    out = { ...out, chronicMedicalConditionSpecify: '', chronicMedicalConditionSpecify_other: '' };
  }
  return out;
}

/**
 * Replace a selected "Other" option with "Other - <text>". Matches the option
 * case-insensitively: FD4 stores "Other" while MN14/MN19 store "other".
 */
export function processStringWithOther(value, otherValue) {
  if (value && otherValue && otherValue.trim()) {
    const selectedValues = value.split(', ').filter(Boolean);
    if (selectedValues.some(item => item.toLowerCase() === 'other')) {
      return selectedValues
        .map(item => (item.toLowerCase() === 'other' ? `Other - ${otherValue.trim()}` : item))
        .join(', ');
    }
  }
  return value || '';
}

/** Multi-select array → "a, b, Other - <text>" (legacy encoding). */
export function processArrayWithOther(array, otherValue) {
  if (!Array.isArray(array)) return array || '';
  const values = [...array];
  if (otherValue && otherValue.trim() && values.includes('Other')) {
    values.splice(values.indexOf('Other'), 1);
    values.push(`Other - ${otherValue.trim()}`);
  }
  return values.join(', ');
}

/** FD3 food counts object → "Item - n,..." with the other-food text appended. */
export function processObjectField(obj, otherValue) {
  if (obj && typeof obj !== 'object') return obj;
  // The field starts as [] until a food count is picked, so the other-food text is kept either way
  const entries = obj && !Array.isArray(obj) ? Object.entries(obj) : [];
  if (otherValue && otherValue.trim()) entries.push([FD3_OTHER_FOOD_KEY, otherValue.trim()]);
  if (entries.length === 0) return '';
  return entries.map(([key, value]) => `${key} - ${value}`).join(',');
}

/** "Other - <detail>" when Other has a detail, otherwise the plain choice. */
export function encodeOtherChoice(choice, detail) {
  if (choice === 'Other' && !isBlank(detail)) return encodeOther(OTHER_PREFIX, detail);
  return choice;
}

/** Formik-only keys that never go in the request. */
const UI_ONLY_KEYS = [
  'sexOfRespondent_other', 'childSex_other', 'chronicMedicalConditionSpecify_other',
  'awwInformationDiscussed_other', 'ashaInformationDiscussed_other', 'yesterdayFoodItemsConsumed_other',
  'receivedOtherFoodAwc_other', 'howToEnrichHomemadeFood_other', 'awwCounselingToolsUsed_other',
  'ashaCounselingToolsUsed_other', 'quantityThrEveryDay_other', 'storeThrPacket_other',
];

/**
 * Build the /form/followup request from raw Formik values.
 * options.coordinates, options.enrichLocationCodes, options.locationMetadata as for the other forms.
 * The selected visitDate is sent unchanged (F09).
 */
export function buildFollowupPayload(values, { coordinates = null, enrichLocationCodes = v => v, locationMetadata = () => ({}) } = {}) {
  const v = withoutSkippedFollowupAnswers(values) || {};
  const request = {
    ...enrichLocationCodes(v),
    awwInformationDiscussed: processArrayWithOther(v.awwInformationDiscussed, v.awwInformationDiscussed_other),
    ashaInformationDiscussed: processArrayWithOther(v.ashaInformationDiscussed, v.ashaInformationDiscussed_other),
    yesterdayFoodItemsConsumed: processObjectField(v.yesterdayFoodItemsConsumed, v.yesterdayFoodItemsConsumed_other),
    awwCounselingToolsUsed: processStringWithOther(v.awwCounselingToolsUsed, v.awwCounselingToolsUsed_other),
    ashaCounselingToolsUsed: processStringWithOther(v.ashaCounselingToolsUsed, v.ashaCounselingToolsUsed_other),
    receivedOtherFoodAwc: processStringWithOther(v.receivedOtherFoodAwc, v.receivedOtherFoodAwc_other),
    howToEnrichHomemadeFood: processStringWithOther(v.howToEnrichHomemadeFood, v.howToEnrichHomemadeFood_other),
    // F06: combined "Other - <text>" encoding kept for these three.
    sexOfRespondent: encodeOtherChoice(v.sexOfRespondent, v.sexOfRespondent_other),
    childSex: encodeOtherChoice(v.childSex, v.childSex_other),
    chronicMedicalConditionSpecify: encodeOtherChoice(v.chronicMedicalConditionSpecify, v.chronicMedicalConditionSpecify_other),
    // F04: main answer keeps the plain choice, detail goes in its own key.
    quantityThrEveryDay: v.quantityThrEveryDay,
    storeThrPacket: v.storeThrPacket,
    quantityThrEveryDayOtherText: detailOrNull(v.quantityThrEveryDay, v.quantityThrEveryDay_other),
    storeThrPacketOtherText: detailOrNull(v.storeThrPacket, v.storeThrPacket_other),
    // F09: the date the surveyor selected.
    visitDate: values?.visitDate,
  };
  UI_ONLY_KEYS.forEach(k => { delete request[k]; });

  // No location is null, never 0,0 (a real place in the sea).
  const fix = isValidSurveyFix(coordinates) ? coordinates : null;
  request.latitude = fix ? fix.lat : null;
  request.longitude = fix ? fix.lng : null;
  Object.assign(request, locationMetadata(fix));
  return request;
}

function checkEncodedOther(errors, req, key, column, required, label) {
  const value = req[key];
  if (value === 'Other' && required) {
    errors[key] = 'Please specify the other answer';
    return;
  }
  if (textLength(value) <= column) return;
  const text = String(value);
  // Report an encoded answer in terms of what the surveyor typed.
  errors[key] = text.startsWith(OTHER_PREFIX)
    ? lengthError(text.slice(OTHER_PREFIX.length), detailLimit(column, OTHER_PREFIX), 'Other detail')
    : lengthError(text, column, label);
}

/**
 * Final checks on the request exactly as it will be sent (online or queued).
 * Returns { requestKey: message }; empty when the request is acceptable.
 */
export function validateFollowupRequest(req) {
  const errors = {};
  if (!req) return { request: 'Nothing to submit' };

  if (!isIsoDate(req.visitDate)) errors.visitDate = 'Select the date of visit';
  else if (isDobAfterVisit(req)) errors.childDob = DOB_AFTER_VISIT_MESSAGE;
  if (!isValidSurveyFix(req.latitude, req.longitude)) errors.latitude = GPS_REQUIRED_MESSAGE;

  if (isBlank(req.nameOfRespondent)) errors.nameOfRespondent = REQUIRED_MESSAGE;
  else {
    const e = lengthError(req.nameOfRespondent, FOLLOWUP_LIMITS.nameOfRespondent, 'Respondent name');
    if (e) errors.nameOfRespondent = e;
  }
  const childNameError = isOnlySpaces(req.childName)
    ? ONLY_SPACES_MESSAGE
    : lengthError(req.childName, FOLLOWUP_LIMITS.childName, 'Child name');
  if (childNameError) errors.childName = childNameError;

  // Whole encoded value must fit the column ("Other - " included).
  checkEncodedOther(errors, req, 'sexOfRespondent', FOLLOWUP_LIMITS.sexOfRespondent, true, 'Sex of respondent');
  checkEncodedOther(errors, req, 'childSex', FOLLOWUP_LIMITS.childSex, true, 'Sex of child');
  checkEncodedOther(errors, req, 'chronicMedicalConditionSpecify', FOLLOWUP_LIMITS.chronicMedicalConditionSpecify,
    req.chronicMedicalCondition === 'Yes', 'Chronic condition');

  [['quantityThrEveryDay', 'quantityThrEveryDayOtherText'], ['storeThrPacket', 'storeThrPacketOtherText']].forEach(([field, key]) => {
    const detail = req[key];
    if (req[field] === 'Other') {
      if (isBlank(detail)) errors[key] = 'Please specify the other answer';
      else if (textLength(trimText(detail)) > FOLLOWUP_LIMITS.otherDetail) {
        errors[key] = lengthError(trimText(detail), FOLLOWUP_LIMITS.otherDetail, 'Other detail');
      }
    } else if (detail != null) {
      errors[key] = 'Other detail is only allowed when Other is selected';
    }
  });

  // Shown questions marked * must be answered (same rules as the step validation).
  Object.entries(FOLLOWUP_REQUIRED_WHEN).forEach(([field, when]) => {
    if (errors[field] || !when(req)) return;
    if (field === 'yesterdayFoodItemsConsumed') {
      if (fd3MissingItems(req[field]).length > 0) errors[field] = FD3_INCOMPLETE_MESSAGE;
    } else if (isBlankAnswer(req[field])) {
      errors[field] = REQUIRED_MESSAGE;
    }
  });
  // A ticked Other without its text stays a bare "Other" token in the request.
  Object.entries(FOLLOWUP_OTHER_DETAIL_INPUTS).forEach(([input, main]) => {
    if (FOLLOWUP_SHOWN_WHEN[main](req) && hasOtherToken(req[main])) errors[input] = OTHER_DETAIL_MESSAGE;
  });

  const notesError = lengthError(req.relevantInfo, FOLLOWUP_LIMITS.relevantInfo, 'Other relevant information');
  if (notesError) errors.relevantInfo = notesError;

  // Every other value must fit its column exactly as the backend checks it (F10),
  // "Other - <text>" encodings included.
  Object.entries(checkColumns(req, FOLLOWUP_COLUMNS)).forEach(([key, message]) => {
    if (!errors[key]) errors[key] = message;
  });
  return errors;
}

const ENCODED_OTHER_KEYS = ['sexOfRespondent', 'childSex', 'chronicMedicalConditionSpecify'];
const DETAIL_KEYS = {
  quantityThrEveryDayOtherText: 'quantityThrEveryDay_other',
  storeThrPacketOtherText: 'storeThrPacket_other',
};
/** Multi-select answers stored with "Other - <text>": a too-long value is fixed in the Other text box. */
const MULTI_SELECT_OTHER_INPUTS = {
  awwCounselingToolsUsed: 'awwCounselingToolsUsed_other',
  ashaCounselingToolsUsed: 'ashaCounselingToolsUsed_other',
  receivedOtherFoodAwc: 'receivedOtherFoodAwc_other',
};
const CODE_FIELDS = { stateCode: 'state', districtCode: 'district', blockCode: 'block' };

/**
 * Formik field that shows the error for a request key. An encoded "Other - …"
 * answer is reported on its detail input while Other is selected.
 */
export function followupFieldForKey(key, values) {
  if (DETAIL_KEYS[key]) return DETAIL_KEYS[key];
  if (ENCODED_OTHER_KEYS.includes(key) && values?.[key] === 'Other') return `${key}_other`;
  const otherInput = MULTI_SELECT_OTHER_INPUTS[key];
  if (otherInput && !isBlank(values?.[otherInput])) return otherInput;
  // Location codes are not typed: report them on the dropdown they come from.
  if (CODE_FIELDS[key]) return CODE_FIELDS[key];
  return key;
}
