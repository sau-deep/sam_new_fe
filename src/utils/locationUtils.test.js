import { Capacitor } from '@capacitor/core';
import { Geolocation } from '@capacitor/geolocation';
jest.mock('@capacitor/geolocation', () => ({
  Geolocation: { watchPosition: jest.fn(), clearWatch: jest.fn() }
}));

import { captureSurveyLocation, isValidSurveyFix, surveyLocationMetadata } from './locationUtils';

describe('survey location capture', () => {
  let onPosition;
  let onError;
  let geolocation;
  let existingGeolocation;

  beforeEach(() => {
    jest.useFakeTimers();
    existingGeolocation = Object.getOwnPropertyDescriptor(navigator, 'geolocation');
    geolocation = {
      watchPosition: jest.fn((success, failure) => {
        onPosition = success;
        onError = failure;
        return 0;
      }),
      clearWatch: jest.fn()
    };
    Object.defineProperty(navigator, 'geolocation', { configurable: true, value: geolocation });
  });

  afterEach(() => {
    if (existingGeolocation) Object.defineProperty(navigator, 'geolocation', existingGeolocation);
    else delete navigator.geolocation;
    jest.useRealTimers();
  });

  const reading = (accuracy, timestamp) => ({
    coords: { latitude: 21.1458, longitude: 79.0882, accuracy },
    timestamp
  });

  it('uses the Android native provider and releases the native watch', async () => {
    jest.spyOn(Capacitor, 'getPlatform').mockReturnValue('android');
    jest.spyOn(Capacitor, 'isPluginAvailable').mockReturnValue(true);
    Geolocation.watchPosition.mockResolvedValue('native-watch');
    Geolocation.clearWatch.mockResolvedValue();
    try {
      const capture = captureSurveyLocation();
      const timestamp = Date.now();
      Geolocation.watchPosition.mock.calls[0][1](reading(8, timestamp));
      expect(surveyLocationMetadata(await capture)).toEqual({
        locationAccuracyMeters: 8,
        locationCapturedAt: new Date(timestamp).toISOString()
      });
      expect(Geolocation.clearWatch).toHaveBeenCalledWith({ id: 'native-watch' });
      expect(geolocation.watchPosition).not.toHaveBeenCalled();
    } finally {
      jest.restoreAllMocks();
    }
  });

  it('ignores a previous fix and preserves the timestamp of the fresh fix', async () => {
    const startedAt = Date.now();
    const capture = captureSurveyLocation();
    expect(geolocation.watchPosition).toHaveBeenCalledWith(expect.any(Function), expect.any(Function),
      { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 });
    onPosition(reading(5, startedAt - 60000));
    expect(geolocation.clearWatch).not.toHaveBeenCalled();
    jest.advanceTimersByTime(2000);
    const capturedAt = Date.now();
    onPosition(reading(24, capturedAt));
    expect(surveyLocationMetadata(await capture)).toEqual({
      locationAccuracyMeters: 24,
      locationCapturedAt: new Date(capturedAt).toISOString()
    });
    expect(geolocation.clearWatch).toHaveBeenCalledWith(0);
  });

  it('keeps the most accurate available fix when the capture window ends', async () => {
    const capture = captureSurveyLocation();
    onPosition(reading(60, Date.now()));
    jest.advanceTimersByTime(1000);
    onPosition(reading(90, Date.now()));
    jest.advanceTimersByTime(19000);
    expect(await capture).toMatchObject({ accuracy: 60 });
    expect(geolocation.clearWatch).toHaveBeenCalledTimes(1);
  });

  it('clears the watch and leaves the capture metadata empty on permission denial', async () => {
    const capture = captureSurveyLocation();
    onError({ code: 1 });
    const location = await capture;
    expect(location.fallback).toBe(true);
    expect(location.reason).toBe('denied');
    expect(isValidSurveyFix(location)).toBe(false);
    expect(surveyLocationMetadata(location)).toEqual({
      locationAccuracyMeters: null,
      locationCapturedAt: null
    });
    expect(geolocation.clearWatch).toHaveBeenCalledWith(0);
  });

  it('keeps waiting through a timeout error and reports "unavailable" when no fix arrives', async () => {
    const capture = captureSurveyLocation();
    onError({ code: 3 });
    expect(geolocation.clearWatch).not.toHaveBeenCalled();
    jest.advanceTimersByTime(5000);
    onPosition(reading(12, Date.now()));
    expect(await capture).toMatchObject({ accuracy: 12 });

    const none = captureSurveyLocation();
    onError({ code: 2 });
    jest.advanceTimersByTime(20000);
    expect(await none).toMatchObject({ lat: 0, lng: 0, fallback: true, reason: 'unavailable' });
  });

  it('keeps the Android capture alive after a native timeout error', async () => {
    jest.spyOn(Capacitor, 'getPlatform').mockReturnValue('android');
    jest.spyOn(Capacitor, 'isPluginAvailable').mockReturnValue(true);
    Geolocation.watchPosition.mockResolvedValue('w');
    Geolocation.clearWatch.mockResolvedValue();
    try {
      const capture = captureSurveyLocation();
      const callback = Geolocation.watchPosition.mock.calls[Geolocation.watchPosition.mock.calls.length - 1][1];
      callback(null, { message: 'Timeout expired' });
      callback(reading(10, Date.now()));
      expect(await capture).toMatchObject({ accuracy: 10 });

      const denied = captureSurveyLocation();
      const cb2 = Geolocation.watchPosition.mock.calls[Geolocation.watchPosition.mock.calls.length - 1][1];
      cb2(null, { message: 'Location permission was denied' });
      expect(await denied).toMatchObject({ fallback: true, reason: 'denied' });
    } finally {
      jest.restoreAllMocks();
    }
  });
});

describe('isValidSurveyFix', () => {
  it('accepts real coordinates and rejects 0,0, blanks and out-of-range values', () => {
    expect(isValidSurveyFix({ lat: 23.25, lng: 77.41 })).toBe(true);
    expect(isValidSurveyFix('23.25', '77.41')).toBe(true);
    expect(isValidSurveyFix(0, 0)).toBe(false);
    expect(isValidSurveyFix('0', '0')).toBe(false);
    expect(isValidSurveyFix({ lat: 0, lng: 0, fallback: true })).toBe(false);
    expect(isValidSurveyFix(null)).toBe(false);
    expect(isValidSurveyFix('', '')).toBe(false);
    expect(isValidSurveyFix('abc', '77')).toBe(false);
    expect(isValidSurveyFix(95, 77)).toBe(false);
    expect(isValidSurveyFix(23, 181)).toBe(false);
    expect(isValidSurveyFix(0, 77.41)).toBe(true);
  });
});
