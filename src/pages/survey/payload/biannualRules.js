// Concurrent Assessment question applicability. Form rendering, validation,
// request cleanup and exports share these rules; saved records are never mutated.
import { calculateWHZ, classifyWHZ } from '../../../utils/whoZScore';

const text = value => String(value ?? '').trim();
const yes = value => text(value) === 'Yes';
const no = value => text(value) === 'No';
const interview = v => yes(v.careGiverInterview);
const notMeasured = value => text(value) === '999';
const present = value => value != null && text(value) !== '';

function dateParts(value) {
  if (value instanceof Date || (typeof value === 'number' && Number.isFinite(value))) {
    const d = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(d.getTime())) return null;
    return dateParts([d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()]);
  }
  if (Array.isArray(value) && value.length === 3) {
    return dateParts(`${String(value[0]).padStart(4, '0')}-${String(value[1]).padStart(2, '0')}-${String(value[2]).padStart(2, '0')}`);
  }
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:T.*)?$/.exec(text(value));
  if (!match) return null;
  const [, year, month, day] = match.map(Number);
  const d = new Date(Date.UTC(year, month - 1, day));
  return d.getUTCFullYear() === year && d.getUTCMonth() === month - 1 && d.getUTCDate() === day
    ? { year, month, day, time: d.getTime() } : null;
}

/** Completed months on the assessment date; null for missing/invalid/future DOB. */
export function ageMonthsAtVisit(dob, visitDate) {
  const birth = dateParts(dob);
  const visit = dateParts(visitDate);
  if (!birth || !visit || birth.time > visit.time) return null;
  return (visit.year - birth.year) * 12 + visit.month - birth.month - (visit.day < birth.day ? 1 : 0);
}

/** Prefer the record's dates. Retain age-only support for legacy saved records. */
export function biannualAgeMonths(v = {}) {
  if (present(v.childDob) && present(v.visitDate)) return ageMonthsAtVisit(v.childDob, v.visitDate);
  if (!present(v.childAgeMonths)) return null;
  const age = Number(v.childAgeMonths);
  return Number.isInteger(age) && age >= 0 ? age : null;
}

const under24 = v => {
  if (!interview(v)) return false;
  const age = biannualAgeMonths(v);
  return age != null && age < 24;
};
const ageAtLeast = (v, threshold) => {
  if (!interview(v)) return false;
  const age = biannualAgeMonths(v);
  return age != null && age >= threshold;
};
const breastfeeding = v => under24(v) && yes(v.childBreastfeed);
const complementary = v => under24(v) && yes(v.givingFluids);
const measuredByAww = v => interview(v) && (yes(v.weightLastMonthAww) || yes(v.heightLastMonthAww));
const undernourished = v => measuredByAww(v) && yes(v.childUndernourished);
const referred = v => undernourished(v) && yes(v.adviceChildHealthFacility);
const receivedThr = v => interview(v) && yes(v.receivedThr);
const awwVisited = v => interview(v) && Number(v.homeVisitAww) > 0;
const ashaVisited = v => interview(v) && Number(v.homeVisitAsha) > 0;
const booleanParents = new Set([
  'careGiverInterview', 'childIllnessPast2Weeks', 'childBreastfeed', 'otherThanMilk',
  'otherThanMilkGivenPreviousDay', 'stillBreastfeeding', 'givingFluids',
  'weightLastMonthAww', 'heightLastMonthAww', 'childUndernourished',
  'adviceChildHealthFacility', 'childVisitHealthFacility', 'receivedTreatment', 'samIdentifiedByAww',
]);
const historicalParentChoices = {
  hhHeadReligion: ['Hindu', 'Muslim', 'Christian', 'Others'],
  primaryCaregiver: ['Mother', 'Father', 'N/A', 'Other'],
  caregiversex: ['Male', 'Female', 'N/A', 'Other'], childSex: ['Male', 'Female', 'Other'],
  childBreastfeedFirstTime: ['On the day of birth', 'On second day after birth or later'],
  receivedThr: ['Yes', 'No', 'Child is under 6 months', 'Child is above 3 years'],
  childUndernourishedType: ['SAM', 'MAM', 'SUW', 'MUW', 'Severely Stunted', 'Moderately Stunted', 'Other'],
  presentBilateralOedema: ['Yes', 'No', 'Not assessed'], iron6Months: ['Yes', 'No', "Don't Know"],
  reasonNotAssessing: ['Not present at the time of assessment', 'Sick', 'Not willing to be assessed', 'Other'],
  ...Object.fromEntries(['weightNotMeasuredReason', 'heightNotMeasuredReason', 'reasonWtNotMeasuring', 'reasonHtNotMeasuring']
    .map(field => [field, ['Not present at the time of measuring', 'Sick', 'Not willing to be measured', 'Other']])),
};

/** The existing WHO calculation and oedema rule; no invented category for 999. */
export function biannualNutritionState(v = {}) {
  const empty = { category: '', whz: null, outOfRange: false, assessable: false };
  if (!interview(v)) return empty;
  if (yes(v.presentBilateralOedema)) return { ...empty, category: 'SAM', assessable: true };
  if (notMeasured(v.current_wt) || notMeasured(v.currentHt)) return empty;
  const age = biannualAgeMonths(v);
  // The Concurrent API's WHO age bands cover completed months 0–59. Older
  // children remain valid interviewees, with no measurement-derived category.
  if (age == null || age >= 60) return empty;
  const whz = calculateWHZ(v.current_wt, v.currentHt, age, v.childSex);
  if (whz == null) return empty;
  const outOfRange = whz < -6 || whz > 6;
  return { whz, outOfRange, assessable: !outOfRange, category: outOfRange ? '' : classifyWHZ(whz) || '' };
}

export const BIANNUAL_FOOD_FIELDS = Object.freeze([
  'foodYesterdayBreastmilk', 'foodYesterdayPorridge', 'foodYesterdayFortifiedFood',
  'foodYesterdayGrain', 'foodYesterdayYellow', 'foodYesterdayRoots', 'foodYesterdayLeafy',
  'foodYesterdayFruits', 'foodYesterdayOtherFruits', 'foodYesterdayDryFruits',
  'foodYesterdayOrganMeat', 'foodYesterdayChicken', 'foodYesterdayEggs', 'foodYesterdayFish',
  'foodYesterdayBeans', 'foodYesterdayNuts', 'foodYesterdayCheese', 'foodYesterdayOil',
  'foodYesterdaySugar', 'foodYesterdayOtherSweetened',
]);

export const BIANNUAL_MULTIPLE_FIELDS = Object.freeze([
  'otherThanMilkGiven', 'otherThanMilkGivenReason', 'reasonStoppedFeedingw',
  'medicineConsumed', 'awwDiscussion', 'awwCounsel', 'ashaInform', 'ashaUsedtoInform',
]);

export const BIANNUAL_GENERAL_FIELDS = Object.freeze([
  'visitDate', 'state', 'district', 'placeOfResidence', 'block', 'village', 'villageCode',
  'clusterCode', 'structureCode', 'householdNumber', 'hhHeadReligion', 'hhHeadReligionOther',
  'hhHeadCaste', 'primaryCaregiver', 'primaryCaregiverOtherText', 'careGiverInterview',
]);

export const BIANNUAL_SINGLE_OTHER_FIELDS = Object.freeze({
  primaryCaregiver: 'primaryCaregiverOtherText', caregiversex: 'caregiversexOtherText',
  childSex: 'childSexOtherText', weightNotMeasuredReason: 'weightNotMeasuredReasonOtherText',
  heightNotMeasuredReason: 'heightNotMeasuredReasonOtherText',
  childUndernourishedType: 'childUndernourishedTypeOtherText',
  reasonWtNotMeasuring: 'reasonWtNotMeasuringOtherText',
  reasonHtNotMeasuring: 'reasonHtNotMeasuringOtherText', reasonNotAssessing: 'reasonNotAssessingOtherText',
});

// Each predicate includes ALL ancestors, so its answer does not depend on the
// order in which hidden fields happen to be cleared.
const rules = {
  ...Object.fromEntries([
    'caregiverName', 'caregiversex', 'caregiverAge', 'caregiverEducation', 'childName',
    'childSex', 'childDob', 'childAgeMonths', 'childAgeDays', 'childBirthOrder',
    'childRegisteredPoshanTracker', 'childAgeAppropriateImmunization', 'childIllnessPast2Weeks',
    'receivedThr', 'weightLastMonthAww', 'heightLastMonthAww', 'homeVisitAww', 'homeVisitAsha',
    'current_wt', 'currentHt', 'presentBilateralOedema', 'relevantInfo',
  ].map(field => [field, interview])),
  hhHeadReligionOther: v => text(v.hhHeadReligion) === 'Others',
  childIllnessType: v => interview(v) && yes(v.childIllnessPast2Weeks),
  childBreastfeed: under24,
  childBreastfeedFirstTime: breastfeeding,
  noOfDays: v => breastfeeding(v) && v.childBreastfeedFirstTime === 'On second day after birth or later',
  noOfHours: v => breastfeeding(v) && ['On the day of birth', 'On second day after birth or later'].includes(v.childBreastfeedFirstTime),
  noOfMins: v => breastfeeding(v) && ['On the day of birth', 'On second day after birth or later'].includes(v.childBreastfeedFirstTime),
  firstMilk: breastfeeding,
  otherThanMilk: breastfeeding,
  otherThanMilkGiven: v => breastfeeding(v) && yes(v.otherThanMilk),
  otherThanMilkGivenPreviousDay: v => breastfeeding(v) && biannualAgeMonths(v) < 6,
  otherThanMilkGivenReason: v => breastfeeding(v) && biannualAgeMonths(v) < 6 && yes(v.otherThanMilkGivenPreviousDay),
  stillBreastfeeding: v => breastfeeding(v) && biannualAgeMonths(v) >= 6,
  breastFeedMonth: v => breastfeeding(v) && biannualAgeMonths(v) >= 6 && no(v.stillBreastfeeding),
  reasonStoppedFeedingw: v => under24(v) && (no(v.childBreastfeed) || (yes(v.childBreastfeed) && biannualAgeMonths(v) >= 6 && no(v.stillBreastfeeding))),
  givingFluids: under24,
  ...Object.fromEntries(['ageGivingFluids', 'ageGivingSemisolid', 'ageGivingSolid', ...BIANNUAL_FOOD_FIELDS].map(field => [field, complementary])),
  ...Object.fromEntries(['receivedThrDays', 'consumeThrDays', 'likeConsumeThr', 'hhProvidedThr'].map(field => [field, receivedThr])),
  weightNotMeasuredReason: v => interview(v) && no(v.weightLastMonthAww),
  heightNotMeasuredReason: v => interview(v) && no(v.heightLastMonthAww),
  childUndernourished: measuredByAww,
  childUndernourishedType: undernourished,
  adviceChildHealthFacility: undernourished,
  childVisitHealthFacility: referred,
  childVisitHealthFacilityReason: v => referred(v) && no(v.childVisitHealthFacility),
  receivedTreatment: undernourished,
  medicineConsumed: v => undernourished(v) && yes(v.receivedTreatment),
  vitA6Months: v => ageAtLeast(v, 9),
  medicineWorm: v => ageAtLeast(v, 12),
  iron6Months: v => ageAtLeast(v, 6),
  ironDoses: v => ageAtLeast(v, 6) && yes(v.iron6Months),
  awwDiscussion: awwVisited,
  awwCounsel: awwVisited,
  ashaInform: ashaVisited,
  ashaUsedtoInform: ashaVisited,
  reasonWtNotMeasuring: v => interview(v) && notMeasured(v.current_wt),
  reasonHtNotMeasuring: v => interview(v) && notMeasured(v.currentHt),
  positionHtMeasured: v => interview(v) && present(v.currentHt) && !notMeasured(v.currentHt),
  reasonNotAssessing: v => interview(v) && v.presentBilateralOedema === 'Not assessed',
  nutritionalCategory: v => biannualNutritionState(v).assessable,
  samIdentifiedByAww: v => biannualNutritionState(v).category === 'SAM',
  mamIdentifiedByAww: v => biannualNutritionState(v).category === 'MAM',
  childEnrollCmam: v => biannualNutritionState(v).category === 'SAM' && yes(v.samIdentifiedByAww),
};

/** Raw Formik names and API response/request names refer to the same question. */
export const BIANNUAL_FIELD_ALIASES = Object.freeze({
  childVisitHealthFacility_reason: 'childVisitHealthFacilityReason',
  ...Object.fromEntries(Object.entries(BIANNUAL_SINGLE_OTHER_FIELDS).map(([field, key]) => [`${field}_other`, key])),
});

function hasOther(value) {
  const choices = Array.isArray(value) ? value : text(value).split(',');
  return choices.some(choice => /^other(?:\s*-|$)/i.test(text(choice)));
}

Object.entries(BIANNUAL_SINGLE_OTHER_FIELDS).forEach(([field, key]) => {
  rules[key] = v => (!rules[field] || rules[field](v)) && text(v[field]) === 'Other';
});
BIANNUAL_MULTIPLE_FIELDS.forEach(field => {
  rules[`${field}_other`] = v => rules[field](v) && hasOther(v[field]);
});

export const BIANNUAL_RULE_FIELDS = Object.freeze(Object.keys(rules));
const optional = new Set(['childName', 'childAgeMonths', 'childAgeDays', 'relevantInfo']);
export const BIANNUAL_REQUIRED_FIELDS = Object.freeze([
  ...new Set([...BIANNUAL_GENERAL_FIELDS, ...BIANNUAL_RULE_FIELDS.filter(field => !optional.has(field))]),
]);

export function isBiannualFieldApplicable(field, values = {}) {
  const key = BIANNUAL_FIELD_ALIASES[field] || field;
  return rules[key] ? rules[key](values) : true;
}

/**
 * Historical exports may lack a parent that newer forms require. A missing
 * parent means unknown, never proof that the saved child answer was skipped.
 * Track only parents actually evaluated: an explicit earlier No short-circuits
 * the rest of a branch, even when its now-hidden descendants are blank.
 */
export function getBiannualFieldState(field, values = {}) {
  const key = BIANNUAL_FIELD_ALIASES[field] || field;
  if (!rules[key]) return 'applicable';
  // Reconstruct the path recorded by the submitting version. A corrected age or
  // category is useful audit information, but must not rewrite an older path.
  const recorded = { ...values };
  const savedAge = present(values.childAgeMonths) ? Number(values.childAgeMonths) : null;
  if (Number.isInteger(savedAge) && savedAge >= 0) {
    recorded.childAgeMonths = savedAge;
    delete recorded.childDob;
    delete recorded.visitDate;
  }
  const historicalNutrition = {
    nutritionalCategory: interview,
    samIdentifiedByAww: v => interview(v) && v.nutritionalCategory === 'SAM',
    mamIdentifiedByAww: v => interview(v) && v.nutritionalCategory === 'MAM',
    childEnrollCmam: v => interview(v) && v.nutritionalCategory === 'SAM' && yes(v.samIdentifiedByAww),
  };
  const recordedCategory = ['SAM', 'MAM', 'Normal'].includes(recorded.nutritionalCategory);
  const rule = recordedCategory && historicalNutrition[key] ? historicalNutrition[key] : rules[key];
  const read = new Set();
  const tracked = new Proxy(recorded, { get(target, name) { read.add(name); return target[name]; } });
  if (rule(tracked)) return 'applicable';
  const ageKnown = biannualAgeMonths(recorded) != null;
  const ageKeys = new Set(['childDob', 'visitDate', 'childAgeMonths']);
  const unknownParent = [...read].some(name => {
    if (ageKeys.has(name)) return !ageKnown;
    if (booleanParents.has(name)) return !['Yes', 'No'].includes(text(recorded[name]));
    if (historicalParentChoices[name]) return !historicalParentChoices[name].includes(text(recorded[name]));
    if (['homeVisitAww', 'homeVisitAsha'].includes(name) && present(recorded[name])) {
      return !/^\d+$/.test(text(recorded[name]));
    }
    return isBiannualAnswerBlank(recorded[name]);
  });
  return unknownParent ? 'unknown' : 'skipped';
}

/** Preserve zero and unanswered versus skipped; no hidden answer is encoded as No. */
export function normalizeBiannualAnswers(values = {}) {
  const out = { ...values };
  if (present(out.childDob) && present(out.visitDate)) out.childAgeMonths = ageMonthsAtVisit(out.childDob, out.visitDate) ?? '';
  const nutrition = biannualNutritionState(out);
  if ('nutritionalCategory' in out || interview(out)) out.nutritionalCategory = nutrition.category;
  if ('whzOutOfRange' in out) out.whzOutOfRange = nutrition.outOfRange;
  const applicability = { ...out };
  Object.keys(out).forEach(field => {
    if (!isBiannualFieldApplicable(field, applicability)) out[field] = Array.isArray(out[field]) ? [] : '';
  });
  return out;
}

/** Read a typed form answer or the equivalent serialized API answer. */
export function biannualAnswer(values, field) {
  const key = BIANNUAL_FIELD_ALIASES[field] || field;
  if (Object.prototype.hasOwnProperty.call(values, key)) return values[key];
  const alias = Object.keys(BIANNUAL_FIELD_ALIASES).find(name => BIANNUAL_FIELD_ALIASES[name] === key);
  if (alias && Object.prototype.hasOwnProperty.call(values, alias)) return values[alias];
  if (field.endsWith('_other')) {
    const main = field.slice(0, -6);
    const match = /(?:^|,)\s*Other\s*-\s*(.+)$/i.exec(text(values[main]));
    return match ? match[1].trim() : '';
  }
  return values[key];
}

export function isBiannualAnswerBlank(value) {
  return Array.isArray(value) ? value.length === 0 || value.every(item => text(item) === '') : !present(value);
}
