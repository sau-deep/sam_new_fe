import {
  FD3_FOOD_ITEMS, FOLLOWUP_DETAIL_LIMITS, buildFollowupPayload as buildRequest, followupFieldForKey, followupMissingAnswers,
  THR12_OPTIONS_BY_STATE, hasHomeVisits, isThrUsageAsked, thr12OptionsFor, validateFollowupRequest,
} from './followupPayload';
import { GPS_REQUIRED_MESSAGE } from './common';

describe('CQ5 age', () => {
  const ageOf = (childDob, visitDate) => buildFollowupPayload(values({ childDob, visitDate, childAgeMonths: 99 })).childAgeMonths;

  it('is completed months on the visit date, whatever age the form or draft held', () => {
    expect(ageOf('2026-06-25', '2026-12-05')).toBe(5);
    expect(ageOf('2026-06-25', '2026-12-24')).toBe(5);
    expect(ageOf('2026-06-25', '2026-12-25')).toBe(6);
    expect(ageOf('2026-01-31', '2026-02-28')).toBe(0);
  });

  it('decides whether the feeding answers are sent', () => {
    const six = buildFollowupPayload(values({ childDob: '2026-05-20', visitDate: '2026-12-05', childAgeMonths: 7 }));
    expect(six.childAgeMonths).toBe(6);
    expect(six.fedSolidOrSemisolidFood).toBe('');
    expect(validateFollowupRequest(six)).toEqual({});
    const seven = buildFollowupPayload(values({ childDob: '2026-05-05', visitDate: '2026-12-05' }));
    expect(seven.childAgeMonths).toBe(7);
    expect(seven.fedSolidOrSemisolidFood).toBe('Yes');
  });

  it('rejects a birth date after the visit', () => {
    const req = buildFollowupPayload(values({ childDob: '2026-12-06', visitDate: '2026-12-05' }));
    expect(Object.keys(validateFollowupRequest(req))).toEqual(['childDob']);
    expect(validateFollowupRequest(buildFollowupPayload(values({ childDob: '2026-12-05', visitDate: '2026-12-05' })))).toEqual({});
  });
});

/** The request of a form that has a real location, unless the test gives its own coordinates. */
const GOOD_FIX = { lat: 20.1, lng: 85.8 };
const buildFollowupPayload = (v, options) => buildRequest(v, { coordinates: GOOD_FIX, ...options });

const values = (over = {}) => ({
  responseMode: 'online',
  visitDate: '2026-11-18',
  state: 'Odisha', district: 'Puri', block: 'B1', village: 'V', icdsProject: 'P', childCode: '12',
  nameOfRespondent: 'GITA', sexOfRespondent: 'Female', sexOfRespondent_other: '',
  childName: 'RAJU', childSex: 'Male', childSex_other: '',
  childAgeMonths: 10,
  chronicMedicalCondition: 'No', chronicMedicalConditionSpecify: '', chronicMedicalConditionSpecify_other: '',
  // A fully answered form: every conditional question the answers below open is answered.
  receivedThr: 'Yes', receivedThrMonthsCount: '1', infoRecordsVerification: '1',
  receivedThrSam: 'Yes', quantityThrReceived: '1', thrConsumed: 'Yes', whoConsumedThr: 'Child only',
  daysThrConsumed1Month: '20', thrMostLiked: 'Bardhita Chhatua',
  quantityThrEveryDay: 'One Katori', quantityThrEveryDay_other: '',
  storeThrPacket: 'Closed container', storeThrPacket_other: '',
  fedSolidOrSemisolidFood: 'Yes', timesFedSolidOrSemisolidFood: '3',
  yesterdayFoodItemsConsumed: Object.fromEntries(FD3_FOOD_ITEMS.map(({ id }) => [id, '0'])),
  howToEnrichHomemadeFood: 'extraOilFat',
  referredToHealthFacility: '2', consumedIronSyrup: '2', consumedMultivitamin: '2',
  awwHomeVisitsCount: '1', familyPresentDuringAwwVisit: 'no', awwInformationDiscussed: ['Nothing'], awwCounselingToolsUsed: 'nothing',
  ashaHomeVisitsCount: '0', ashaInformationDiscussed: [], ashaCounselingToolsUsed: '',
  receivedOtherFoodAwc: '',
  recordedWeightAtAdmission: '8.2', admissionMeasurementDate: '2026-10-01',
  currentWeight: 9.1, currentHeightLength: 75.2, measurementMethod: 'LyingDown',
  relevantInfo: '',
  ...over,
});

describe('buildFollowupPayload — THR Other details (F04)', () => {
  it('sends the details in their own keys and keeps the plain choice', () => {
    const req = buildFollowupPayload(values({
      quantityThrEveryDay: 'Other', quantityThrEveryDay_other: ' 3 spoons ',
      storeThrPacket: 'Other', storeThrPacket_other: 'steel dabba',
    }));
    expect(req).toMatchObject({
      quantityThrEveryDay: 'Other', quantityThrEveryDayOtherText: '3 spoons',
      storeThrPacket: 'Other', storeThrPacketOtherText: 'steel dabba',
    });
    expect(req).not.toHaveProperty('quantityThrEveryDay_other');
    expect(req).not.toHaveProperty('storeThrPacket_other');
    expect(validateFollowupRequest(req)).toEqual({});
  });

  it('sends null details when the choice is not Other', () => {
    const req = buildFollowupPayload(values({ quantityThrEveryDay_other: 'stale', storeThrPacket_other: 'stale' }));
    expect(req.quantityThrEveryDayOtherText).toBeNull();
    expect(req.storeThrPacketOtherText).toBeNull();
  });

  it('requires the detail when Other is chosen and limits it to 200', () => {
    expect(validateFollowupRequest(buildFollowupPayload(values({ quantityThrEveryDay: 'Other' }))))
      .toEqual({ quantityThrEveryDayOtherText: 'Please specify the other answer' });
    expect(validateFollowupRequest(buildFollowupPayload(values({ storeThrPacket: 'Other', storeThrPacket_other: 'x'.repeat(200) })))).toEqual({});
    expect(validateFollowupRequest(buildFollowupPayload(values({ storeThrPacket: 'Other', storeThrPacket_other: 'x'.repeat(201) }))))
      .toEqual({ storeThrPacketOtherText: 'Other detail can be at most 200 characters (currently 201).' });
  });

  it('clears THR11/THR13 when those questions are no longer shown', () => {
    const v = values({ thrConsumed: 'No', reasonNotConsumed: 'Did not like the taste', quantityThrEveryDay: 'Other', quantityThrEveryDay_other: '', storeThrPacket: 'Other' });
    expect(isThrUsageAsked(v)).toBe(false);
    const req = buildFollowupPayload(v);
    expect(req).toMatchObject({ quantityThrEveryDay: '', storeThrPacket: '', quantityThrEveryDayOtherText: null, storeThrPacketOtherText: null });
    expect(validateFollowupRequest(req)).toEqual({});
  });
});

describe('buildFollowupPayload — sex and chronic condition encoding (F06)', () => {
  it('encodes "Other - <detail>" and validates the encoded value against the column', () => {
    const exact = buildFollowupPayload(values({
      sexOfRespondent: 'Other', sexOfRespondent_other: 'a'.repeat(FOLLOWUP_DETAIL_LIMITS.sexOfRespondent),
      childSex: 'Other', childSex_other: 'ब'.repeat(FOLLOWUP_DETAIL_LIMITS.childSex),
    }));
    expect(exact.sexOfRespondent).toBe(`Other - ${'a'.repeat(12)}`);
    expect(exact.sexOfRespondent).toHaveLength(20);
    expect(Array.from(exact.childSex)).toHaveLength(30);
    expect(validateFollowupRequest(exact)).toEqual({});

    const over = validateFollowupRequest(buildFollowupPayload(values({
      sexOfRespondent: 'Other', sexOfRespondent_other: 'a'.repeat(13),
      childSex: 'Other', childSex_other: 'b'.repeat(23),
    })));
    expect(over.sexOfRespondent).toBe('Other detail can be at most 12 characters (currently 13).');
    expect(over.childSex).toBe('Other detail can be at most 22 characters (currently 23).');
  });

  it('requires child sex and chronic condition details when Other is chosen', () => {
    const errs = validateFollowupRequest(buildFollowupPayload(values({
      childSex: 'Other', childSex_other: '  ',
      chronicMedicalCondition: 'Yes', chronicMedicalConditionSpecify: 'Other', chronicMedicalConditionSpecify_other: '',
    })));
    expect(errs).toEqual({
      childSex: 'Please specify the other answer',
      chronicMedicalConditionSpecify: 'Please specify the other answer',
    });
  });

  it('limits the encoded chronic condition to 255 characters', () => {
    const ok = buildFollowupPayload(values({
      chronicMedicalCondition: 'Yes', chronicMedicalConditionSpecify: 'Other', chronicMedicalConditionSpecify_other: 'c'.repeat(247),
    }));
    expect(validateFollowupRequest(ok)).toEqual({});
    const over = buildFollowupPayload(values({
      chronicMedicalCondition: 'Yes', chronicMedicalConditionSpecify: 'Other', chronicMedicalConditionSpecify_other: 'c'.repeat(248),
    }));
    expect(validateFollowupRequest(over).chronicMedicalConditionSpecify).toBe('Other detail can be at most 247 characters (currently 248).');
  });

  it('drops a chronic condition answer when CQ6 is No', () => {
    const req = buildFollowupPayload(values({ chronicMedicalCondition: 'No', chronicMedicalConditionSpecify: 'Other', chronicMedicalConditionSpecify_other: 'x' }));
    expect(req.chronicMedicalConditionSpecify).toBe('');
  });
});

describe('names, notes, date (F06 / F09 / C4)', () => {
  it('limits respondent 50 / child 80 and rejects whitespace-only respondent', () => {
    expect(validateFollowupRequest(buildFollowupPayload(values({ nameOfRespondent: 'A'.repeat(50), childName: 'B'.repeat(80) })))).toEqual({});
    const over = validateFollowupRequest(buildFollowupPayload(values({ nameOfRespondent: 'A'.repeat(51), childName: 'B'.repeat(81) })));
    expect(over.nameOfRespondent).toBe('Respondent name can be at most 50 characters (currently 51).');
    expect(over.childName).toBe('Child name can be at most 80 characters (currently 81).');
    expect(validateFollowupRequest(buildFollowupPayload(values({ nameOfRespondent: '  ' })))).toHaveProperty('nameOfRespondent');
  });

  it('limits Any Other Information to 5000', () => {
    expect(validateFollowupRequest(buildFollowupPayload(values({ relevantInfo: 'x'.repeat(5000) })))).toEqual({});
    expect(validateFollowupRequest(buildFollowupPayload(values({ relevantInfo: 'x'.repeat(5001) })))).toHaveProperty('relevantInfo');
  });

  it('passes the selected visit date through unchanged', () => {
    expect(buildFollowupPayload(values({ visitDate: '2026-09-30' })).visitDate).toBe('2026-09-30');
  });

  it('keeps the existing multi-select and feeding encodings', () => {
    const req = buildFollowupPayload(values({
      awwInformationDiscussed: ['Feeding', 'Other'], awwInformationDiscussed_other: ' play ',
      yesterdayFoodItemsConsumed: { Rice: 2 }, yesterdayFoodItemsConsumed_other: 'Ragi',
    }));
    expect(req.awwInformationDiscussed).toBe('Feeding, Other - play');
    expect(req.yesterdayFoodItemsConsumed).toBe('Rice - 2,Specify any other food item given - Ragi');
    expect(buildFollowupPayload(values({ childAgeMonths: 5, yesterdayFoodItemsConsumed: { Rice: 2 } })).yesterdayFoodItemsConsumed).toBe('');
  });

  it('adds coordinates, and null (never 0,0) when there is no location', () => {
    expect(buildRequest(values(), { coordinates: { lat: 20.1, lng: 85.8 } })).toMatchObject({ latitude: 20.1, longitude: 85.8 });
    [undefined, null, { lat: 0, lng: 0, fallback: true }].forEach((coordinates) => {
      const req = buildRequest(values(), { coordinates });
      expect(req).toMatchObject({ latitude: null, longitude: null });
      expect(validateFollowupRequest(req)).toEqual({ latitude: GPS_REQUIRED_MESSAGE });
    });
    expect(validateFollowupRequest({ ...buildFollowupPayload(values()), latitude: 0, longitude: 0 }))
      .toEqual({ latitude: GPS_REQUIRED_MESSAGE });
  });
});

describe('followupFieldForKey', () => {
  it('reports encoded answers on the detail input while Other is selected', () => {
    expect(followupFieldForKey('childSex', { childSex: 'Other' })).toBe('childSex_other');
    expect(followupFieldForKey('childSex', { childSex: 'Male' })).toBe('childSex');
    expect(followupFieldForKey('storeThrPacketOtherText', {})).toBe('storeThrPacket_other');
    expect(followupFieldForKey('nameOfRespondent', {})).toBe('nameOfRespondent');
  });
});

describe('column widths (F10, same as the backend)', () => {
  it('checks the whole multi-select value, Other text included, and reports it on the Other box', () => {
    const v = values({ awwCounselingToolsUsed: 'Posters, other', awwCounselingToolsUsed_other: 'x'.repeat(240) });
    const req = buildFollowupPayload(v);
    expect(req.awwCounselingToolsUsed).toBe(`Posters, Other - ${'x'.repeat(240)}`);
    const errs = validateFollowupRequest(req);
    expect(errs.awwCounselingToolsUsed).toBe('Aww counseling tools used can be at most 255 characters (currently 257).');
    expect(followupFieldForKey('awwCounselingToolsUsed', v)).toBe('awwCounselingToolsUsed_other');
    expect(followupFieldForKey('awwCounselingToolsUsed', values())).toBe('awwCounselingToolsUsed');
  });

  it('checks numbers as the text the backend stores and maps codes to their dropdown', () => {
    const errs = validateFollowupRequest(buildFollowupPayload(values({ currentHeightLength: 100.55, stateCode: '123' })));
    expect(errs.currentHeightLength).toBe('Current height length can be at most 5 characters (currently 6).');
    expect(errs.stateCode).toBe('State code can be at most 2 characters (currently 3).');
    expect(followupFieldForKey('stateCode', {})).toBe('state');
    expect(validateFollowupRequest(buildFollowupPayload(values({ currentHeightLength: 100.5, stateCode: '21' })))).toEqual({});
  });

  it('rejects a child name made only of spaces', () => {
    expect(validateFollowupRequest(buildFollowupPayload(values({ childName: '  ' })))).toEqual({ childName: 'This cannot be only spaces' });
  });
});

describe('required conditional answers and hidden answers (2026-12 data-quality fixes)', () => {
  it('accepts the fully answered fixture on the form values and on the request', () => {
    expect(followupMissingAnswers(values())).toEqual({});
    expect(validateFollowupRequest(buildFollowupPayload(values()))).toEqual({});
  });

  it('requires a shown question marked * (B2) and reports it on both checks', () => {
    const v = values({ whoConsumedThr: '', timesFedSolidOrSemisolidFood: '', admissionMeasurementDate: '' });
    expect(followupMissingAnswers(v)).toEqual({
      whoConsumedThr: 'This is a required field',
      timesFedSolidOrSemisolidFood: 'This is a required field',
      admissionMeasurementDate: 'This is a required field',
    });
    expect(validateFollowupRequest(buildFollowupPayload(v))).toMatchObject({ whoConsumedThr: 'This is a required field' });
  });

  it('does not require ANTH3 when the child was not enrolled (ANTH1 = 99)', () => {
    expect(followupMissingAnswers(values({ recordedWeightAtAdmission: '99', admissionMeasurementDate: '' }))).toEqual({});
  });

  it('requires every FD3 food item', () => {
    const food = { ...values().yesterdayFoodItemsConsumed };
    delete food.foodYesterdayEggs;
    expect(followupMissingAnswers(values({ yesterdayFoodItemsConsumed: food })))
      .toEqual({ yesterdayFoodItemsConsumed: 'Select a count for every food item' });
    expect(validateFollowupRequest(buildFollowupPayload(values({ yesterdayFoodItemsConsumed: food }))))
      .toMatchObject({ yesterdayFoodItemsConsumed: 'Select a count for every food item' });
  });

  it('treats a home-visit count of "0" as no visit (C1): MN11-MN14 hidden and cleared', () => {
    const v = values({ awwHomeVisitsCount: '0', familyPresentDuringAwwVisit: 'yes', familyMembersPresentDuringAwwVisit: 'husband' });
    expect(followupMissingAnswers(v)).toEqual({});
    const req = buildFollowupPayload(v);
    expect(req).toMatchObject({
      familyPresentDuringAwwVisit: '', familyMembersPresentDuringAwwVisit: '', awwInformationDiscussed: '', awwCounselingToolsUsed: '',
    });
    expect(followupMissingAnswers(values({ awwHomeVisitsCount: '2', familyPresentDuringAwwVisit: '' })))
      .toEqual({ familyPresentDuringAwwVisit: 'This is a required field' });
  });

  it('treats a home-visit count of "99" (caregiver does not know) like 0: MN11-MN14 / MN16-MN19 hidden and cleared', () => {
    expect(hasHomeVisits('99')).toBe(false);
    expect(hasHomeVisits('0')).toBe(false);
    expect(hasHomeVisits('')).toBe(false);
    expect(hasHomeVisits('1')).toBe(true);
    expect(hasHomeVisits('98')).toBe(true);
    const v = values({
      awwHomeVisitsCount: '99', familyPresentDuringAwwVisit: 'yes', familyMembersPresentDuringAwwVisit: 'husband',
      awwInformationDiscussed: ['Nothing'], awwCounselingToolsUsed: 'nothing',
      ashaHomeVisitsCount: '99', familyPresentDuringAshaVisit: '1', ashaInformationDiscussed: ['Nothing'],
    });
    expect(followupMissingAnswers(v)).toEqual({});
    expect(buildFollowupPayload(v)).toMatchObject({
      familyPresentDuringAwwVisit: '', familyMembersPresentDuringAwwVisit: '', awwInformationDiscussed: '', awwCounselingToolsUsed: '',
      familyPresentDuringAshaVisit: '', ashaInformationDiscussed: '',
    });
  });

  it('clears answers to questions that are no longer shown (C2)', () => {
    const req = buildFollowupPayload(values({
      receivedThr: 'No', reasonNotReceivedThr: 'Not interested',
      referredToHealthFacility: '2', takenToHealthFacility: '1', admittedToHealthFacility: '1',
      consumedIronSyrup: '2', timesIronSyrupConsumed: 'During last one month', timesIronSyrupConsumedTimes: '4',
    }));
    expect(req).toMatchObject({
      receivedThrMonthsCount: '', infoRecordsVerification: '',
      takenToHealthFacility: '', admittedToHealthFacility: '',
      timesIronSyrupConsumed: '', timesIronSyrupConsumedTimes: '',
    });
    expect(req.reasonNotReceivedThr).toBe('Not interested');
  });

  it('clears all of THR2-THR15 for a child under six months', () => {
    const req = buildFollowupPayload(values({ receivedThr: 'ChildIsUnderSixMonths' }));
    expect(req).toMatchObject({
      receivedThrSam: '', quantityThrReceived: '', thrConsumed: '', whoConsumedThr: '', thrMostLiked: '', quantityThrEveryDay: '',
    });
    expect(validateFollowupRequest(req)).toEqual({});
  });

  it('does not keep a THR12 answer of another state after the state is changed', () => {
    const v = values({ state: 'Rajasthan', thrMostLiked: 'Samvardhit THR' });
    expect(followupMissingAnswers(v)).toEqual({ thrMostLiked: 'This is a required field' });
    const req = buildFollowupPayload(v);
    expect(req.thrMostLiked).toBe('');
    expect(validateFollowupRequest(req)).toEqual({ thrMostLiked: 'This is a required field' });
  });

  it('accepts every THR12 choice of each state, and only those', () => {
    const states = Object.keys(THR12_OPTIONS_BY_STATE);
    expect(states).toEqual(['Chhattisgarh', 'Jharkhand', 'Madhya Pradesh', 'Odisha', 'Rajasthan', 'Telangana']);
    states.forEach(state => states.forEach(from => THR12_OPTIONS_BY_STATE[from].forEach(({ value }) => {
      const own = THR12_OPTIONS_BY_STATE[state].some(option => option.value === value);
      expect(buildFollowupPayload(values({ state, thrMostLiked: value })).thrMostLiked).toBe(own ? value : '');
    })));
  });

  it('keeps THR12 answerable in a state without its own packet list', () => {
    expect(thr12OptionsFor('QA State').map(({ value }) => value)).toEqual(['None of the above']);
    const none = values({ state: 'QA State', thrMostLiked: 'None of the above' });
    expect(followupMissingAnswers(none)).toEqual({});
    expect(validateFollowupRequest(buildFollowupPayload(none))).toEqual({});
    // A packet picked before changing to that state is not kept.
    expect(buildFollowupPayload(values({ state: 'QA State', thrMostLiked: 'Balamrutham' })).thrMostLiked).toBe('');
  });

  it('asks MN6 only when MN5 is last month / last week, like MN9 (C3)', () => {
    expect(followupMissingAnswers(values({ consumedIronSyrup: '1', timesIronSyrupConsumed: 'Dont know' }))).toEqual({});
    expect(followupMissingAnswers(values({ consumedIronSyrup: '1', timesIronSyrupConsumed: 'During last one week' })))
      .toEqual({ reasonLessIronSyrupConsumed: 'This is a required field' });
  });

  it('keeps the MN5 / MN8 counts and requires the MN9 Other text (A+1 / A+2)', () => {
    const v = values({
      consumedMultivitamin: '1', timesMultivitaminConsumed: 'During last one month', timesMultiVitConsumedTimes: '6',
      reasonLessMultivitaminConsumed: 'Other', reasonLessMultivitaminConsumedSpecify: '',
    });
    expect(followupMissingAnswers(v)).toEqual({ reasonLessMultivitaminConsumedSpecify: 'This is a required field' });
    const req = buildFollowupPayload({ ...v, reasonLessMultivitaminConsumedSpecify: 'Child refused' });
    expect(req).toMatchObject({ timesMultiVitConsumedTimes: '6', reasonLessMultivitaminConsumedSpecify: 'Child refused' });
  });

  it('requires the text of a ticked Other in the multi-selects (B3)', () => {
    const v = values({ awwInformationDiscussed: ['Other'], awwInformationDiscussed_other: '' });
    expect(followupMissingAnswers(v)).toEqual({ awwInformationDiscussed_other: 'Please specify the other answer' });
    expect(validateFollowupRequest(buildFollowupPayload(v))).toEqual({ awwInformationDiscussed_other: 'Please specify the other answer' });
  });

  it('asks ANTH11 only when a measurement was not taken (C7)', () => {
    expect(followupMissingAnswers(values({ reasonNotMeasured: '' }))).toEqual({});
    expect(buildFollowupPayload(values({ reasonNotMeasured: 'Sick' })).reasonNotMeasured).toBe('');
    expect(followupMissingAnswers(values({ measurementMethod: 'NotMeasured', currentWeight: 99, currentHeightLength: 999 })))
      .toEqual({ reasonNotMeasured: 'This is a required field' });
    expect(followupMissingAnswers(values({ currentHeightLength: 999 }))).toEqual({ reasonNotMeasured: 'This is a required field' });
  });
});
