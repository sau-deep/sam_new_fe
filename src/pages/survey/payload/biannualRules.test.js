import {
  ageMonthsAtVisit, biannualAgeMonths, biannualNutritionState, getBiannualFieldState,
  isBiannualFieldApplicable, normalizeBiannualAnswers,
} from './biannualRules';
import { biannualValidationErrors, biannualVisitDateBounds } from './biannualValidation';
import { completeBiannualValues } from './biannualFixture.testutil';
import { buildBiannualPayload, validateBiannualRequest } from './biannualPayload';
import { step0ValidationSchema, step1ValidationSchema } from './biannualSchemas';

describe('Concurrent question rules', () => {
  test.each([
    ['2024-12-20', '2026-12-02', 23], ['2026-06-20', '2026-12-02', 5],
    ['2024-12-20', '2026-12-20', 24], ['2024-12-20', '2026-11-20', 23],
    ['2026-12-03', '2026-12-02', null], ['2026-02-30', '2026-12-02', null],
    ['2024-02-29', '2025-02-28', 11], ['', '2026-12-02', null],
  ])('age %s on %s is %s completed months', (dob, visit, expected) => {
    expect(ageMonthsAtVisit(dob, visit)).toBe(expected);
  });

  test('saved API dates and legacy age-only rows remain interpretable', () => {
    expect(ageMonthsAtVisit([2024, 12, 20], [2026, 12, 2])).toBe(23);
    expect(ageMonthsAtVisit(Date.UTC(2024, 11, 20), Date.UTC(2026, 11, 2))).toBe(23);
    expect(biannualAgeMonths({ childAgeMonths: '0' })).toBe(0);
    expect(biannualAgeMonths({ childAgeMonths: '' })).toBeNull();
  });

  test.each([
    [{ receivedThr: 'No', receivedThrDays: '20' }, 'receivedThrDays'],
    [{ homeVisitAww: '0', awwDiscussion: ['feeding'] }, 'awwDiscussion'],
    [{ homeVisitAsha: '0', ashaInform: ['feeding'] }, 'ashaInform'],
    [{ weightLastMonthAww: 'No', heightLastMonthAww: 'No', childUndernourished: 'Yes', adviceChildHealthFacility: 'Yes', childVisitHealthFacility: 'No', childVisitHealthFacility_reason: 'travel' }, 'childVisitHealthFacility_reason'],
    [{ childDob: '2023-11-20', childAgeMonths: 36, stillBreastfeeding: 'No', breastFeedMonth: '8' }, 'breastFeedMonth'],
    [{ childBreastfeed: 'No', otherThanMilk: 'Yes', otherThanMilkGiven: ['Other'], otherThanMilkGiven_other: 'water' }, 'otherThanMilkGiven'],
    [{ givingFluids: 'No', foodYesterdayBreastmilk: '2' }, 'foodYesterdayBreastmilk'],
  ])('clears a hidden descendant %s / %s without altering the source', (overrides, field) => {
    const values = completeBiannualValues(overrides);
    const saved = JSON.stringify(values);
    expect(isBiannualFieldApplicable(field, values)).toBe(false);
    const cleaned = normalizeBiannualAnswers(values);
    expect(cleaned[field]).toEqual(Array.isArray(values[field]) ? [] : '');
    expect(JSON.stringify(values)).toBe(saved);
    expect(normalizeBiannualAnswers(cleaned)).toEqual(cleaned);
  });

  test('caregiver unavailable clears all interview answers, including a prior category', () => {
    const values = completeBiannualValues({ careGiverInterview: 'No', presentBilateralOedema: 'Yes', samIdentifiedByAww: 'Yes', childEnrollCmam: 'Yes' });
    const cleaned = normalizeBiannualAnswers(values);
    expect(cleaned).toMatchObject({ caregiverName: '', childDob: '', childAgeMonths: '', current_wt: '', nutritionalCategory: '', samIdentifiedByAww: '', childEnrollCmam: '' });
    expect(cleaned.state).toBe('Bihar');
    expect(validateBiannualRequest(buildBiannualPayload(values))).toEqual({});
  });

  test('999 requires its reason but cannot require an unavailable derived category', async () => {
    const values = completeBiannualValues({ current_wt: '999', reasonWtNotMeasuring: 'Sick' });
    expect(biannualNutritionState(values).assessable).toBe(false);
    expect(normalizeBiannualAnswers(values).nutritionalCategory).toBe('');
    expect(validateBiannualRequest(buildBiannualPayload(values))).toEqual({});
    await expect(step1ValidationSchema.validate(values)).resolves.toBeDefined();
    expect(biannualValidationErrors({ ...values, reasonWtNotMeasuring: '' })).toHaveProperty('reasonWtNotMeasuring');
  });

  test('oedema still derives SAM even with unavailable measurements', () => {
    const values = completeBiannualValues({ current_wt: '999', reasonWtNotMeasuring: 'Sick', presentBilateralOedema: 'Yes', samIdentifiedByAww: 'Yes', childEnrollCmam: '' });
    expect(biannualNutritionState(values).category).toBe('SAM');
    expect(biannualValidationErrors(values)).toHaveProperty('childEnrollCmam');
  });

  test('matches server WHO age bands without imposing an interview age limit', () => {
    const at59 = completeBiannualValues({ childDob: '2021-12-20' });
    const at60 = completeBiannualValues({ childDob: '2021-11-20' });
    expect(biannualAgeMonths(at59)).toBe(59);
    expect(biannualNutritionState(at59).assessable).toBe(true);
    expect(biannualAgeMonths(at60)).toBe(60);
    expect(biannualNutritionState(at60).category).toBe('');
    expect(validateBiannualRequest(buildBiannualPayload(at60))).toEqual({});
    expect(biannualNutritionState({ ...at60, presentBilateralOedema: 'Yes' }).category).toBe('SAM');
  });

  test('validation follows corrected age and outer parents rather than stale child answers', async () => {
    const values = completeBiannualValues({ childDob: '2023-11-20', stillBreastfeeding: 'No', breastFeedMonth: '', otherThanMilkGiven: ['Other'], otherThanMilkGiven_other: '' });
    await expect(step1ValidationSchema.validate(values)).resolves.toBeDefined();
    expect(validateBiannualRequest(buildBiannualPayload(values))).toEqual({});
  });

  test('all submission paths use final mandatory checks, while zero and optional child name are valid', async () => {
    const values = completeBiannualValues({ childName: '', homeVisitAww: 0, homeVisitAsha: 0 });
    expect(validateBiannualRequest(buildBiannualPayload(values))).toEqual({});
    const req = buildBiannualPayload({ ...values, childBirthOrder: '', currentHt: '' });
    expect(validateBiannualRequest(req)).toMatchObject({ childBirthOrder: expect.any(String), currentHt: expect.any(String) });
    await expect(step0ValidationSchema.validate({ ...values, careGiverInterview: 'Unknown' })).rejects.toThrow();
  });

  test('the typed facility reason uses the canonical API key and stays required', () => {
    const values = completeBiannualValues({ childUndernourished: 'Yes', childUndernourishedType: 'SAM', adviceChildHealthFacility: 'Yes', childVisitHealthFacility: 'No', childVisitHealthFacility_reason: 'Transport unavailable', receivedTreatment: 'No' });
    const request = buildBiannualPayload(values);
    expect(request.childVisitHealthFacilityReason).toBe('Transport unavailable');
    expect(request).not.toHaveProperty('childVisitHealthFacility_reason');
    expect(validateBiannualRequest(request)).toEqual({});
    expect(validateBiannualRequest({ ...request, childVisitHealthFacilityReason: '' })).toHaveProperty('childVisitHealthFacilityReason');
  });

  test('historical exports distinguish explicit skips from unknown parents', () => {
    expect(getBiannualFieldState('receivedThrDays', { careGiverInterview: 'Yes', receivedThr: 'No' })).toBe('skipped');
    expect(getBiannualFieldState('receivedThrDays', { careGiverInterview: 'Yes' })).toBe('unknown');
    expect(getBiannualFieldState('receivedThrDays', { careGiverInterview: 'Yes', receivedThr: 'Unknown' })).toBe('unknown');
    expect(getBiannualFieldState('childBreastfeed', { careGiverInterview: 'Unknown', childAgeMonths: 12 })).toBe('unknown');
    expect(getBiannualFieldState('childBreastfeed', { careGiverInterview: 'No' })).toBe('skipped');
    expect(getBiannualFieldState('childBreastfeed', { careGiverInterview: 'Yes', childAgeMonths: 24 })).toBe('skipped');
    expect(getBiannualFieldState('childBreastfeed', { careGiverInterview: 'Yes', childAgeMonths: '' })).toBe('unknown');
    expect(getBiannualFieldState('current_wt', { careGiverInterview: 'Yes' })).toBe('applicable');
  });

  test('historical applicability retains the recorded age and category without changing new submissions', () => {
    const values = completeBiannualValues({ childDob: '2024-11-25', childAgeMonths: 24, nutritionalCategory: 'SAM', samIdentifiedByAww: 'Yes', childEnrollCmam: 'Yes' });
    expect(biannualAgeMonths(values)).toBe(23);
    expect(isBiannualFieldApplicable('childBreastfeed', values)).toBe(true);
    expect(getBiannualFieldState('childBreastfeed', values)).toBe('skipped');
    expect(getBiannualFieldState('childEnrollCmam', values)).toBe('applicable');
    expect(getBiannualFieldState('mamIdentifiedByAww', values)).toBe('skipped');
    const cleaned = normalizeBiannualAnswers(values);
    expect(cleaned.childAgeMonths).toBe(23);
    expect(cleaned.nutritionalCategory).toBe('Normal');
    expect(cleaned.childEnrollCmam).toBe('');
    expect(values.nutritionalCategory).toBe('SAM');
  });

  test.each([
    ['unrecognised_option'], [''], ['nothing', 'section5igcv_colostrum'],
  ])('rejects invalid or conflicting active multiselect answers: %s', (...choices) => {
    const values = completeBiannualValues({ homeVisitAww: '1', awwDiscussion: choices, awwCounsel: ['nothing'] });
    expect(biannualValidationErrors(values)).toHaveProperty('awwDiscussion');
  });

  test('rejects a malformed multiselect object and requires typed Other text', () => {
    const values = completeBiannualValues({ homeVisitAww: '1', awwDiscussion: {}, awwCounsel: ['nothing'] });
    expect(biannualValidationErrors(values)).toHaveProperty('awwDiscussion');
    expect(biannualValidationErrors({ ...values, awwDiscussion: ['other'], awwDiscussion_other: ' ' })).toHaveProperty('awwDiscussion_other');
  });

  test('validates API-encoded Other details containing commas and illness CSV', () => {
    const values = completeBiannualValues({ homeVisitAww: '1', awwDiscussion: ['other'], awwDiscussion_other: 'Travel, fees and access', awwCounsel: ['nothing'], childIllnessPast2Weeks: 'Yes', childIllnessType: 'ARI, Fever' });
    const request = buildBiannualPayload(values);
    delete request.awwDiscussion_other;
    expect(request.awwDiscussion).toBe('Other - Travel, fees and access');
    expect(validateBiannualRequest(request)).toEqual({});
    expect(validateBiannualRequest({ ...request, childIllnessType: 'ARI, invalid' })).toHaveProperty('childIllnessType');
  });

  test('matches the existing date bounds at the IST day boundary', () => {
    const now = new Date('2026-12-02T20:00:00Z');
    expect(biannualVisitDateBounds(now)).toEqual({ min: '2020-01-01', max: '2026-12-04' });
    const errors = visitDate => biannualValidationErrors(completeBiannualValues({ visitDate, careGiverInterview: 'No' }), { now });
    expect(errors('2019-12-31')).toHaveProperty('visitDate');
    expect(errors('2026-12-05')).toHaveProperty('visitDate');
    expect(errors('2026-12-04')).not.toHaveProperty('visitDate');
    expect(errors('2020-01-01')).not.toHaveProperty('visitDate');
  });
});
