import * as XLSX from 'xlsx';
import { buildChildListWorkbook, SAMPLE_NOTE, toNameOptions } from './HouseholdChildList';
import { getFormLocationHelpers, clearFormLocationsCache } from '../../utils/formLocations';

jest.mock('../../services/axiosInstance', () => ({ __esModule: true, default: { post: jest.fn(), get: jest.fn() } }));
jest.mock('../../hooks/useFormLocations', () => ({ __esModule: true, default: () => ({}) }));
jest.mock('../../context/AuthContext', () => ({ useAuth: () => ({ isStateAdmin: () => false, user: null }) }));

it('labels the Child List workbook as a sample and adds the captured address', () => {
  const wb = buildChildListWorkbook(
    [{ childId: '0050123450102003', locationHousehold: 'Ward 4, Patna', villageCode: '05', fillDurationSeconds: 75 }, { childId: null }],
    { state: 'Bihar', district: 'Patna', block: 'Danapur' },
  );
  expect(wb.SheetNames).toEqual(['Household Child List', 'About this sample']);
  const rows = XLSX.utils.sheet_to_json(wb.Sheets['Household Child List'], { header: 1 });
  expect(rows[0][0]).toBe('Child ID');
  expect(rows[0][rows[0].length - 2]).toBe('Address');
  expect(rows[1][rows[0].length - 2]).toBe('Ward 4, Patna');
  expect(rows[1][0]).toBe('0050123450102003');
  expect(rows[2][0]).toBe('—'); // blank Child ID is shown as missing, never generated
  expect(rows[1][rows[0].length - 1]).toBe('1:15');
  const about = XLSX.utils.sheet_to_json(wb.Sheets['About this sample'], { header: 1 });
  expect(about[0][0]).toMatch(/SAMPLE/);
  expect(about[1][0]).toBe(SAMPLE_NOTE);
  expect(SAMPLE_NOTE).toMatch(/at most 25 records/);
});

it('gives one dropdown option per location name, even when the name has several codes', () => {
  const opts = toNameOptions([
    { text: 'Bodhan', block_code: '5425' },
    { text: 'Bodhan (M)', block_code: '248092' },
    { text: 'Bodhan (M)', block_code: '248192' },
    { text: '' },
    null,
  ]);
  expect(opts).toEqual([
    { value: 'Bodhan', label: 'Bodhan' },
    { value: 'Bodhan (M)', label: 'Bodhan (M)' },
  ]);
});

it('lists villages from every block code that shares the selected block name', () => {
  const row = (blockCode, village, villageCode) => ({
    state: 'Telangana', stateCode: '36', district: 'Nizamabad', districtCode: '516',
    block: 'Bodhan (M)', blockCode, village, villageCode, entryType: 'VILLAGE', isActive: true,
  });
  localStorage.setItem('sam_v2_formloc_TEST_HH', JSON.stringify({ data: [
    row('248092', 'Ward 11', '18'),
    row('248192', 'Ward 12', '31'),
    { ...row('5425', 'Ootpalle', '21'), block: 'Bodhan' },
  ] }));
  clearFormLocationsCache('TEST_HH');
  const h = getFormLocationHelpers('TEST_HH');
  expect(h.getBlockOptionsByDistrictName('Telangana', 'Nizamabad').map((b) => b.text))
    .toEqual(['Bodhan', 'Bodhan (M)', 'Bodhan (M)']);
  expect(h.getVillageOptionsByBlockName('Telangana', 'Nizamabad', 'Bodhan (M)').map((v) => v.text))
    .toEqual(['Ward 11', 'Ward 12']);
  localStorage.removeItem('sam_v2_formloc_TEST_HH');
});
