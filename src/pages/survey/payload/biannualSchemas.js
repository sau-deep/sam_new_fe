import * as Yup from 'yup';
import { lengthError } from '../../../utils/textLimits';
import {
  BIANNUAL_FIELD_ALIASES, BIANNUAL_GENERAL_FIELDS, BIANNUAL_REQUIRED_FIELDS,
  biannualAnswer, isBiannualFieldApplicable, normalizeBiannualAnswers,
} from './biannualRules';
import { biannualValidationErrors } from './biannualValidation';

export function biannualFormField(key) {
  return Object.keys(BIANNUAL_FIELD_ALIASES).find(field => BIANNUAL_FIELD_ALIASES[field] === key) || key;
}

function schemaFor(stage) {
  const general = new Set(BIANNUAL_GENERAL_FIELDS);
  const fields = BIANNUAL_REQUIRED_FIELDS.filter(field => stage === 'general' ? general.has(field) : !general.has(field));
  return Yup.object(Object.fromEntries(fields.map(field => [biannualFormField(field), Yup.mixed().nullable()])))
    .test('concurrent-question-rules', 'Check the required questions', function validate(values = {}) {
      // Parent edits can hide answers before React's cleanup effect has run.
      // Validate the same normalized path the final request builder will send.
      const effective = normalizeBiannualAnswers(values);
      const errors = biannualValidationErrors(effective, { stage });
      const textLimits = stage === 'general'
        ? { hhHeadReligionOther: 100, primaryCaregiverOtherText: 200 }
        : { caregiverName: 80, childName: 80, ...Object.fromEntries(Object.values(BIANNUAL_FIELD_ALIASES).filter(key => key.endsWith('OtherText')).map(key => [key, 200])) };
      Object.entries(textLimits).forEach(([field, limit]) => {
        if (!isBiannualFieldApplicable(field, effective)) return;
        const value = biannualAnswer(effective, field);
        if (field === 'childName' && typeof value === 'string' && value.length && !value.trim()) errors[field] = 'This cannot be only spaces';
        const message = lengthError(value, limit, 'This answer');
        if (message && !errors[field]) errors[field] = message;
      });
      const entries = Object.entries(errors);
      return entries.length ? new Yup.ValidationError(entries.map(([key, message]) =>
        new Yup.ValidationError(message, values[biannualFormField(key)], biannualFormField(key)))) : true;
    });
}

export const step0ValidationSchema = schemaFor('general');
export const step1ValidationSchema = schemaFor('interview');
