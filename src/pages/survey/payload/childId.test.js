import { buildChildId, padCode } from './childId';

const codes = { districtCode: '7', blockCode: '1234', villageCode: '5',
  clusterCode: '1', structureCode: '02', householdNumber: '9' };

test('pads short components and preserves full-width block codes', () => {
  expect(buildChildId(codes)).toBe('007001234050102009');
  expect(buildChildId({ ...codes, blockCode: '001234' })).toBe('007001234050102009');
  expect(buildChildId({ ...codes, blockCode: '123456' })).toBe('007123456050102009');
  expect(buildChildId({ ...codes, blockCode: 'B1' })).toBe('0070000B1050102009');
});

test.each([['districtCode','1234'], ['blockCode','1234567'], ['villageCode','345'],
  ['clusterCode','123'], ['structureCode','123'], ['householdNumber','1234'], ['blockCode','']])
('does not generate an ID for invalid %s', (key, value) => {
  expect(buildChildId({ ...codes, [key]: value })).toBeNull();
});

test('preserves the supplied code for field validation', () => {
  expect(padCode('007', 2)).toBe('007');
  expect(padCode(null, 2)).toBe('');
});
