import {
  ageMonthsAtVisit, biannualAnswer, biannualNutritionState, BIANNUAL_FOOD_FIELDS,
  BIANNUAL_GENERAL_FIELDS, BIANNUAL_REQUIRED_FIELDS, isBiannualAnswerBlank,
  isBiannualFieldApplicable,
} from './biannualRules';

const str = value => String(value ?? '').trim();
const general = new Set(BIANNUAL_GENERAL_FIELDS);
const yesNo = ['Yes', 'No'];
const measurementReasons = ['Not present at the time of measuring', 'Sick', 'Not willing to be measured', 'Other'];
const enums = {
  placeOfResidence: ['Rural', 'Urban'], hhHeadReligion: ['Hindu', 'Muslim', 'Christian', 'Others'],
  hhHeadCaste: ['SC', 'ST', 'OBC', 'Others'], primaryCaregiver: ['Mother', 'Father', 'N/A', 'Other'],
  careGiverInterview: yesNo, caregiversex: ['Male', 'Female', 'N/A', 'Other'], childSex: ['Male', 'Female', 'Other'],
  caregiverEducation: ['No formal education', 'Primary (1-5 class)', 'Upper Primary (6-8 class)', 'Secondary (9-12 class)', 'Higher Education (Graduate and above)', 'N/A'],
  childAgeAppropriateImmunization: ['Yes', 'No', 'Record not available'],
  childBreastfeedFirstTime: ['On the day of birth', 'On second day after birth or later'],
  receivedThr: ['Yes', 'No', 'Child is under 6 months', 'Child is above 3 years'],
  weightNotMeasuredReason: measurementReasons, heightNotMeasuredReason: measurementReasons,
  reasonWtNotMeasuring: measurementReasons, reasonHtNotMeasuring: measurementReasons,
  childUndernourishedType: ['SAM', 'MAM', 'SUW', 'MUW', 'Severely Stunted', 'Moderately Stunted', 'Other'],
  presentBilateralOedema: ['Yes', 'No', 'Not assessed'],
  positionHtMeasured: ['Standing up', 'Lying down'],
  reasonNotAssessing: ['Not present at the time of assessment', 'Sick', 'Not willing to be assessed', 'Other'],
  ...Object.fromEntries(['vitA6Months', 'medicineWorm', 'iron6Months'].map(field => [field, ['Yes', 'No', "Don't Know"]])),
  ...Object.fromEntries(BIANNUAL_FOOD_FIELDS.map(field => [field, ['0', '1', '2', '3', 'More then 3']])),
  ...Object.fromEntries([
    'childRegisteredPoshanTracker', 'childIllnessPast2Weeks', 'childBreastfeed', 'firstMilk',
    'otherThanMilk', 'otherThanMilkGivenPreviousDay', 'stillBreastfeeding', 'givingFluids',
    'likeConsumeThr', 'hhProvidedThr', 'weightLastMonthAww', 'heightLastMonthAww',
    'childUndernourished', 'adviceChildHealthFacility', 'childVisitHealthFacility', 'receivedTreatment',
    'samIdentifiedByAww', 'mamIdentifiedByAww', 'childEnrollCmam',
  ].map(field => [field, yesNo])),
};

const integerRanges = {
  childBirthOrder: [1, 20], caregiverAge: [0, 999], noOfDays: [0, 99], noOfHours: [0, 24],
  noOfMins: [0, 59], homeVisitAww: [0, 99], homeVisitAsha: [0, 99], receivedThrDays: [0, 30],
  consumeThrDays: [0, 30], breastFeedMonth: [0, 99], ironDoses: [0, 999], householdNumber: [0, 300],
};

const feedingReasons = ['Mother sick / weak', 'Child sick / weak', 'Problems with breast', 'Not enough milk',
  'Child refused to breastfeed', 'Child reached complementary feeding age', 'Work priority for mother',
  'Mother currently pregnant', 'Advised by someone', 'Cultural practice', 'Other'];
const topics = ['section5igcv_colostrum', 'section5igcv_exclusive_breastfeeding', 'section5igcv_breastfeeding_frequency',
  'section5igcv_breastfeeding_position', 'section5igcv_complementary_start', 'section5igcv_complementary_frequency',
  'section5igcv_complementary_consistency', 'section5igcv_complementary_quantity', 'section5igcv_complementary_diversity',
  'section5igcv_complementary_illness', 'section5igcv_complementary_responsive', 'section5igcv_stimulation',
  'section5igcv_thr_tips', 'section5igcv_growth_monitoring', 'section5igcv_nutrition_status', 'section5igcv_undernutrition',
  'section5igcv_undernutrition_consequences', 'section5igcv_handwash', 'section5igcv_ifa', 'section5igcv_vitamin_a',
  'section5igcv_deworming', 'section5igcv_vaccination', 'section5igcv_sick_child', 'section5igcv_demonstration', 'nothing', 'other'];
const aids = ['mcp_card', 'flipbook_flipchart', 'posters', 'video_on_mobile_device', 'counselling_card', 'nothing', 'other'];
export const BIANNUAL_MULTIPLE_OPTIONS = Object.freeze({
  childIllnessType: ['ARI', 'Diarrhoea', 'Dysentery', 'Fever'],
  otherThanMilkGiven: ['Animal Milk', 'Plain water', 'Sugar / glucose water', 'Jaggery', 'Honey', 'Fruit Juice',
    'Infant formula milk', 'Tea', 'Gripe water', 'Janam ghutti', 'Other'],
  otherThanMilkGivenReason: feedingReasons, reasonStoppedFeedingw: feedingReasons,
  medicineConsumed: ['Amoxycillin tablet/syrup', 'Folic acid tablet', 'Albendazole tablet', 'Vitamin A Syrup',
    'IFA syrup', 'Multivitamin syrup', 'Zinc', 'ORS', 'Paracetamol', 'Other'],
  awwDiscussion: topics, ashaInform: topics, awwCounsel: aids, ashaUsedtoInform: aids,
});

function multipleTokens(value) {
  if (Array.isArray(value)) return value;
  if (typeof value !== 'string') return [];
  // The serializer places Other last; its free text may itself contain commas.
  const other = /(?:^|,)\s*other\s*-\s*/i.exec(value);
  if (!other) return value.split(',');
  const prefix = value.slice(0, other.index).split(',').filter(token => str(token));
  return [...prefix, `Other - ${value.slice(other.index + other[0].length)}`];
}

/** Match the server's existing visit-date policy, including its IST day boundary. */
export function biannualVisitDateBounds(now = new Date()) {
  const localDay = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const ist = new Date(now.getTime() + 330 * 60 * 1000);
  const istDay = Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate());
  const tomorrow = new Date(Math.max(localDay, istDay) + 24 * 60 * 60 * 1000);
  return { min: '2020-01-01', max: tomorrow.toISOString().slice(0, 10) };
}

/**
 * Validate only questions asked on this path, independently of Yup and transport.
 * `general` and `interview` let the stepper share the exact final-submit rules.
 * Returns API field names; the Formik adapter maps them to their input names.
 */
export function biannualValidationErrors(values = {}, { stage = 'all', requireChildId = false, now = new Date() } = {}) {
  const errors = {};
  const inStage = field => stage === 'all' || (stage === 'general' ? general.has(field) : !general.has(field));
  const asked = field => inStage(field) && isBiannualFieldApplicable(field, values);
  const fail = (field, message) => { if (!errors[field]) errors[field] = message; };

  BIANNUAL_REQUIRED_FIELDS.forEach(field => {
    if (asked(field) && isBiannualAnswerBlank(biannualAnswer(values, field))) {
      fail(field, field.endsWith('OtherText') || field.endsWith('_other') ? 'Please specify the other answer' : 'This is a required field');
    }
  });

  Object.entries(enums).forEach(([field, choices]) => {
    const value = biannualAnswer(values, field);
    if (asked(field) && !isBiannualAnswerBlank(value) && !choices.includes(str(value))) fail(field, 'Select one of the available answers');
  });
  Object.entries(integerRanges).forEach(([field, [min, max]]) => {
    const value = str(biannualAnswer(values, field));
    if (asked(field) && value && (!/^\d+$/.test(value) || Number(value) < min || Number(value) > max)) {
      fail(field, `Enter a whole number between ${min} and ${max}`);
    }
  });
  Object.entries(BIANNUAL_MULTIPLE_OPTIONS).forEach(([field, choices]) => {
    const answer = biannualAnswer(values, field);
    if (!asked(field) || isBiannualAnswerBlank(answer)) return;
    const tokens = multipleTokens(answer);
    if (!tokens.length) fail(field, 'Select valid, non-empty options from this question');
    const selected = new Set();
    tokens.forEach(token => {
      const value = str(token);
      const isOther = /^other(?:\s*-|$)/i.test(value);
      const option = choices.find(choice => choice.toLowerCase() === (isOther ? 'other' : value.toLowerCase()));
      if (!option) fail(field, 'Select valid, non-empty options from this question');
      else {
        selected.add(option.toLowerCase());
        if (isOther && isBiannualAnswerBlank(biannualAnswer(values, `${field}_other`))) {
          fail(`${field}_other`, 'Please specify the other answer');
        }
      }
    });
    if (selected.has('nothing') && selected.size > 1) fail(field, 'Nothing cannot be combined with other options');
  });
  ['clusterCode', 'structureCode'].forEach(field => {
    const value = str(values[field]);
    if (asked(field) && value && !/^\d{1,2}$/.test(value)) fail(field, 'Enter at most 2 digits');
  });
  ['ageGivingFluids', 'ageGivingSemisolid', 'ageGivingSolid'].forEach(field => {
    const value = str(values[field]);
    if (asked(field) && value && (!/^\d{1,2}$/.test(value) || (Number(value) > 24 && Number(value) !== 99))) {
      fail(field, "Enter 0–24 months, or 99 when unknown");
    }
  });
  if (asked('consumeThrDays') && !isBiannualAnswerBlank(values.consumeThrDays) &&
      !isBiannualAnswerBlank(values.receivedThrDays) && Number(values.consumeThrDays) > Number(values.receivedThrDays)) {
    fail('consumeThrDays', 'THR3 cannot be greater than THR2');
  }
  Object.entries({ current_wt: 1, currentHt: 40 }).forEach(([field, min]) => {
    const value = str(values[field]);
    if (asked(field) && value && value !== '999' &&
        (!/^\d+(\.\d{1,2})?$/.test(value) || Number(value) < min || Number(value) >= 999)) {
      fail(field, `Enter a measurement from ${min} to below 999 with at most 2 decimals, or 999 if not measured`);
    }
  });
  if (asked('visitDate')) {
    const { min, max } = biannualVisitDateBounds(now);
    if (ageMonthsAtVisit(values.visitDate, values.visitDate) == null) fail('visitDate', 'Select a valid date of visit');
    else if (str(values.visitDate) < min || str(values.visitDate) > max) fail('visitDate', `Select a date of visit between ${min} and ${max}`);
  }
  if (asked('childDob') && ageMonthsAtVisit(values.childDob, values.visitDate) == null) {
    fail('childDob', 'Enter a valid date of birth on or before the date of visit');
  }
  if (stage !== 'general' && values.careGiverInterview === 'Yes' && biannualNutritionState(values).outOfRange) {
    fail('current_wt', 'WHZ is out of valid range (−6 to +6). Check the weight and height measurements.');
  }
  if (requireChildId && stage !== 'interview' && isBiannualAnswerBlank(values.childId)) {
    fail('childId', 'A valid Child ID could not be created. Check the location and household codes.');
  }
  return errors;
}
