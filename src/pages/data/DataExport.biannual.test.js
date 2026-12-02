/* eslint-disable testing-library/no-render-in-setup, testing-library/no-unnecessary-act --
   These regressions render the page with react-dom; Testing Library is not used. */
import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import dayjs from 'dayjs';

import DataExport, { getExportToday } from './DataExport';
import api from '../../services/axiosInstance';

let mockRangePickerProps;
jest.mock('react-router-dom', () => ({ useNavigate: () => () => {} }));
jest.mock('../../context/AuthContext', () => ({
  useAuth: () => ({ isAdmin: () => true, isStateAdmin: () => false }),
}));
jest.mock('../../hooks/useFormLocations', () => ({
  __esModule: true,
  default: () => ({ version: 1, getStateOptions: () => [] }),
}));
jest.mock('../../services/axiosInstance', () => ({
  __esModule: true, default: { post: jest.fn(), get: jest.fn() },
}));
jest.mock('../../services/ExcelMappingService', () => ({
  __esModule: true,
  default: { generateBiAnnualExcelData: jest.fn(), generateBiAnnualAnswerReviewData: jest.fn() },
}));
jest.mock('xlsx', () => ({ utils: {}, writeFile: jest.fn() }));
jest.mock('antd', () => {
  const React = require('react');
  const Container = ({ children }) => <div>{children}</div>;
  const Select = Container;
  Select.Option = Container;
  return {
    Card: Container, Row: Container, Col: Container, Tag: Container, Select,
    Typography: { Title: Container, Text: Container },
    DatePicker: {
      RangePicker: (props) => {
        mockRangePickerProps = props;
        return <div data-testid="date-range" />;
      },
    },
    Button: ({ children, disabled, onClick }) => <button disabled={disabled} onClick={onClick}>{children}</button>,
    Alert: ({ message }) => <div role="status">{message}</div>,
    Tabs: ({ items, activeKey }) => items.find(item => item.key === activeKey)?.children || null,
    Table: () => null,
    Tooltip: Container,
    message: { warning: jest.fn(), success: jest.fn(), error: jest.fn() },
  };
});

global.IS_REACT_ACT_ENVIRONMENT = true;

let container;
let root;
const downloadButton = () => [...container.querySelectorAll('button')].find(button => button.textContent === 'Download Excel');

// Explicit local calendar values keep the boundary tests independent of the
// runner's timezone. getTime() still supplies the real UTC instant for IST.
function dateWithLocalDay(iso, year, month, day) {
  const now = new Date(iso);
  jest.spyOn(now, 'getFullYear').mockReturnValue(year);
  jest.spyOn(now, 'getMonth').mockReturnValue(month - 1);
  jest.spyOn(now, 'getDate').mockReturnValue(day);
  return now;
}

beforeEach(async () => {
  api.post.mockResolvedValue({ data: { data: [] } });
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => { root.render(<DataExport defaultForm="biannual" />); });
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  jest.restoreAllMocks();
});

it('advances the export day at Indian midnight while a UTC browser is still on the previous day', () => {
  const before = dateWithLocalDay('2026-12-02T18:29:59Z', 2026, 12, 2);
  const after = dateWithLocalDay('2026-12-02T18:30:00Z', 2026, 12, 2);
  expect(getExportToday(before).format('YYYY-MM-DD')).toBe('2026-12-02');
  expect(getExportToday(after).format('YYYY-MM-DD')).toBe('2026-12-03');
});

it('retains the browser calendar day when it is already ahead of the Indian day', () => {
  const now = dateWithLocalDay('2026-12-02T12:00:00Z', 2026, 12, 3);
  expect(getExportToday(now).format('YYYY-MM-DD')).toBe('2026-12-03');
});

it('uses the same programme day for defaults, presets and the selectable upper bound', () => {
  const today = getExportToday();
  const formattedRange = mockRangePickerProps.value.map(value => value.format('YYYY-MM-DD'));
  expect(formattedRange).toEqual([today.subtract(1, 'month').format('YYYY-MM-DD'), today.format('YYYY-MM-DD')]);
  expect(mockRangePickerProps.presets.map(preset => preset.value[1].format('YYYY-MM-DD')))
    .toEqual(Array(4).fill(today.format('YYYY-MM-DD')));
  expect(mockRangePickerProps.disabledDate(today.endOf('day'))).toBe(false);
  expect(mockRangePickerProps.disabledDate(today.add(1, 'day'))).toBe(true);
});

it.each([
  ['cleared', null],
  ['incomplete', [dayjs('2026-12-01'), null]],
])('keeps a %s date range visible and blocks an unbounded download', async (_label, range) => {
  await act(async () => { mockRangePickerProps.onChange(range); });
  expect(container.textContent).toContain('Select a date range to download · All States');
  expect(downloadButton().disabled).toBe(true);
  await act(async () => { downloadButton().click(); });
  expect(api.post).not.toHaveBeenCalled();
});

it('downloads the newly selected range after the date picker has been cleared', async () => {
  await act(async () => { mockRangePickerProps.onChange(null); });
  await act(async () => { mockRangePickerProps.onChange([dayjs('2026-12-01'), dayjs('2026-12-03')]); });
  expect(container.textContent).toContain('Exporting: 01 Dec 2026 → 03 Dec 2026 · All States');
  expect(downloadButton().disabled).toBe(false);
  await act(async () => { downloadButton().click(); });
  expect(api.post).toHaveBeenCalledTimes(1);
  expect(api.post).toHaveBeenCalledWith('/form/biannuals', {
    startDate: '2026-12-01', endDate: '2026-12-03', state: undefined,
  });
});
