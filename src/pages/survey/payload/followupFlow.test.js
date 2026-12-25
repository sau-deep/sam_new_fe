// Flow test for the Follow-Up page: Next with missing answers marks them and scrolls to the
// top-most one, and opens the next page at the top; a double tap on Retry or on the error dialog's Save Offline acts once.
/* eslint-disable testing-library/no-render-in-setup, testing-library/no-unnecessary-act, testing-library/no-node-access --
   this file drives the page with react-dom and act() directly; Testing Library is not used. */
import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import { MemoryRouter } from 'react-router-dom';

import Followup from '../Followup';
import apiService from '../../../services/api';
import { saveOfflineForm } from 'utils/indexDB';

// The Retry tests need a sendable form, not a complete one: the answer rules have their own tests.
let mockSkipAnswerRules = false;
jest.mock('./followupPayload', () => {
  const actual = jest.requireActual('./followupPayload');
  return {
    ...actual,
    followupMissingAnswers: v => (mockSkipAnswerRules ? {} : actual.followupMissingAnswers(v)),
    validateFollowupRequest: r => (mockSkipAnswerRules ? {} : actual.validateFollowupRequest(r)),
  };
});
jest.mock('react-router-dom', () => ({ ...jest.requireActual('react-router-dom'), useNavigate: () => () => {} }));
jest.mock('../../../services/api', () => ({ __esModule: true, default: { post: jest.fn(), get: jest.fn() } }));
jest.mock('axios', () => {
  const axios = { interceptors: { request: { use() {} }, response: { use() {} } }, defaults: { headers: { common: {} } } };
  axios.create = () => axios;
  return { __esModule: true, default: axios };
});
jest.mock('utils/indexDB', () => ({ saveOfflineForm: jest.fn(), newClientId: () => 'cid-1' }));
jest.mock('utils/networkState', () => ({ __esModule: true, default: () => true }));
jest.mock('hooks/useFormLocations', () => ({ __esModule: true, default: () => ({ loading: false }) }));
jest.mock('../../../utils/dailySurveyCount', () => ({
  isSurveyorUser: () => false, incrementDailyCount: () => {}, syncAfterSubmission: () => Promise.resolve(),
}));
jest.mock('utils/locationUtils', () => ({
  isValidSurveyFix: jest.requireActual('utils/locationUtils').isValidSurveyFix,
  resolveSubmissionLocation: c => c,
  captureSurveyLocation: () => Promise.resolve({ lat: 25.6, lng: 85.1, accuracy: 5, timestamp: '2026-12-25T10:00:00Z' }),
  surveyLocationMetadata: () => ({}),
}));

global.IS_REACT_ACT_ENVIRONMENT = true;

const RESPONDENT = {
  state: 'Bihar', district: 'Patna', block: 'Danapur', village: 'Village 45', icdsProject: 'Project', childCode: '1',
  visitDate: '2026-12-01', nameOfRespondent: 'Test', sexOfRespondent: 'Female', ageRespondent: '30', educationRespondent: 'Primary (1-5 class)',
};
// Medicines, counselling and referral store 1 = Yes, 2 = No; the other questions store Yes / No.
const CHILD = {
  childName: 'Test', childSex: 'Male', childDob: '2025-01-01', birthWeight: '2.5', chronicMedicalCondition: 'No',
  childWeightLast1Month: 'No', childHeightLast1Month: 'No', fedSolidOrSemisolidFood: 'No', recordedWeightAtAdmission: '7',
  admissionMeasurementDate: '2026-11-01', lastRecordedWeight: '7', lastMeasurementDate: '2026-11-20', measurementMethod: 'StandingUp',
  currentWeight: 8, lastRecordedHeightLength: 70, recordedHeightLengthAtAdmission: 70, currentHeightLength: 71,
  bilateralPittingOedema: 'No', receivedMedicinesFromAnmOrMo: '2', consumedAntibiotics: '2', consumedDewormingMedicine: '2',
  consumedIronSyrup: '2', consumedMultivitamin: '2', awwHomeVisitsCount: '0', toldAboutUndernutritionTreatment: '2',
  referredToHealthFacility: '2', receivedThr: 'No', ashaHomeVisitsCount: '0',
};

const sleep = ms => new Promise(r => setTimeout(r, ms));
let container;
let root;
let scrolledTo;

const step = async (fn, ms = 60) => act(async () => { fn(); await sleep(ms); });
const buttonWithText = re => [...document.body.querySelectorAll('button')].filter(b => re.test(b.textContent)).pop();
const field = name => container.querySelector(`[name="${name}"]`) || document.getElementById(name);

/** The page's Formik handle, so a long form can be filled in one go. */
function formik() {
  const form = container.querySelector('form');
  let fiber = form[Object.keys(form).find(k => k.startsWith('__reactFiber'))];
  while (fiber && !fiber.memoizedProps?.innerRef?.current?.setValues) fiber = fiber.return;
  if (!fiber) throw new Error('Formik handle not found on the page');
  return fiber.memoizedProps.innerRef.current;
}
const fill = values => step(() => { formik().setValues({ ...formik().values, ...values }); }, 150);
const next = (ms = 200) => step(() => buttonWithText(/next/i).click(), ms);

/** Submit once with the server answering 503, so the error dialog is open. */
async function failToSubmit() {
  mockSkipAnswerRules = true;
  await fill(RESPONDENT);
  await next();
  await fill(CHILD);
  await next();
  apiService.post.mockImplementation(async () => {
    await sleep(50);
    throw Object.assign(new Error('unavailable'), { response: { status: 503, data: {} } });
  });
  await step(() => buttonWithText(/submit/i).click(), 400);
  expect(apiService.post).toHaveBeenCalledTimes(1);
}

beforeEach(async () => {
  mockSkipAnswerRules = false;
  scrolledTo = [];
  window.scrollTo = jest.fn();
  window.confirm = () => false;
  Element.prototype.scrollIntoView = function scrollIntoView() { scrolledTo.push(this); };
  ['log', 'warn', 'error'].forEach(k => jest.spyOn(console, k).mockImplementation(() => {}));
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => { root.render(<MemoryRouter><Followup /></MemoryRouter>); await sleep(60); });
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  jest.restoreAllMocks();
});

it('Next marks every missing answer and scrolls to the top-most one', async () => {
  await fill(RESPONDENT);
  await next();
  // The AWW and THR questions are conditional, so the schema lists them after the current
  // weight whatever their place on the page.
  await fill({ ...CHILD, currentWeight: '', receivedThr: 'Yes', awwHomeVisitsCount: '3' });
  await next(700);

  const errors = Object.keys(formik().errors);
  expect(errors).toEqual(expect.arrayContaining(['currentWeight', 'receivedThrSam', 'awwInformationDiscussed']));
  expect(field('childName')).toBeTruthy(); // still on the same step
  expect(scrolledTo).toHaveLength(1);
  const shown = errors.map(field).filter(Boolean);
  expect(shown.length).toBeGreaterThan(2);
  shown.filter(el => el !== scrolledTo[0]).forEach((el) => {
    // eslint-disable-next-line no-bitwise
    expect(scrolledTo[0].compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
}, 60000);

/** Failing fields on this page whose question shows no error text. */
const unexplainedErrors = () => Object.entries(formik().errors)
  .filter(([name, message]) => !field(name)?.closest('.MuiGrid-item')?.textContent.includes(message))
  .map(([name]) => name);

it('Next shows a message at every missed question on both pages', async () => {
  await next(700);
  expect(Object.keys(formik().errors)).toEqual(expect.arrayContaining(['state', 'sexOfRespondent', 'educationRespondent']));
  expect(unexplainedErrors()).toEqual([]);

  await fill(RESPONDENT);
  await next();
  expect(field('childName')).toBeTruthy();
  await next(700);
  expect(Object.keys(formik().errors)).toEqual(
    expect.arrayContaining(['childSex', 'chronicMedicalCondition', 'childWeightLast1Month', 'childHeightLast1Month']),
  );
  expect(unexplainedErrors()).toEqual([]);
}, 60000);

it('Next opens the following page at the top, and only when the page is complete', async () => {
  window.scrollTo.mockClear();
  await next(); // nothing answered yet
  expect(window.scrollTo).not.toHaveBeenCalled();
  await fill(RESPONDENT);
  await next();
  expect(field('childName')).toBeTruthy();
  expect(window.scrollTo).toHaveBeenCalledWith(0, 0);
}, 60000);

it('a double tap on Retry sends the form once, with the same submission id', async () => {
  await failToSubmit();
  const retry = buttonWithText(/^retry$/i);
  expect(retry).toBeTruthy();
  await step(() => { retry.click(); retry.click(); }, 300);
  expect(apiService.post).toHaveBeenCalledTimes(2); // the first attempt + one retry
  const ids = apiService.post.mock.calls.map(call => call[2].params.clientSubmissionId);
  expect(ids[1]).toBe(ids[0]);

  // The guard is released afterwards: Retry works again.
  await step(() => buttonWithText(/^retry$/i).click(), 300);
  expect(apiService.post).toHaveBeenCalledTimes(3);
}, 60000);

it('a double tap on Save Offline in the error dialog saves the form once', async () => {
  await failToSubmit();
  saveOfflineForm.mockImplementation(() => sleep(50));
  const save = [...document.querySelectorAll('[role="dialog"] button')].find(b => /save offline/i.test(b.textContent));
  expect(save).toBeTruthy();
  await step(() => { save.click(); save.click(); }, 300);
  expect(saveOfflineForm).toHaveBeenCalledTimes(1);
  expect(saveOfflineForm.mock.calls[0][0].clientSubmissionId).toBe(apiService.post.mock.calls[0][2].params.clientSubmissionId);
}, 60000);
