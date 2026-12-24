import { Capacitor } from '@capacitor/core';
import { Geolocation } from '@capacitor/geolocation';
jest.mock('@capacitor/geolocation', () => ({
  Geolocation: { watchPosition: jest.fn(), clearWatch: jest.fn() }
}));

import {
  captureSurveyLocation, isValidSurveyFix, surveyLocationMetadata, getLastLocation, refreshLastRecordedLocation,
  startLocationRefreshOnOpen, _resetLocationRefresh, resolveSubmissionLocation,
} from './locationUtils';

describe('survey location capture', () => {
  let onPosition;
  let onError;
  let geolocation;
  let existingGeolocation;

  beforeEach(() => {
    localStorage.clear();
    _resetLocationRefresh();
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
      // On Android `timeout` delays delivery of the fixes: it must stay well inside the 20 s window.
      expect(Geolocation.watchPosition.mock.calls[0][0]).toEqual({ enableHighAccuracy: true, timeout: 5000 });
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

    localStorage.clear(); // the fix above is now the last recorded location
    const none = captureSurveyLocation();
    onError({ code: 2 });
    jest.advanceTimersByTime(20000);
    expect(await none).toMatchObject({ lat: 0, lng: 0, fallback: true, reason: 'unavailable' });
  });

  it('stores a fresh fix as the last recorded location', async () => {
    const capture = captureSurveyLocation();
    const capturedAt = Date.now();
    onPosition(reading(12, capturedAt));
    await capture;
    expect(getLastLocation()).toMatchObject({
      latitude: 21.1458,
      longitude: 79.0882,
      accuracy: 12,
      timestamp: new Date(capturedAt).toISOString()
    });
  });

  it('uses the last recorded location when no fresh fix arrives (offline)', async () => {
    localStorage.setItem('app_location', JSON.stringify({
      latitude: 20.2961, longitude: 85.8245, accuracy: 15, timestamp: '2026-12-09T08:00:00.000Z'
    }));
    const capture = captureSurveyLocation();
    jest.advanceTimersByTime(20000);
    const location = await capture;
    expect(location).toMatchObject({ lat: 20.2961, lng: 85.8245, cached: true, source: 'last_recorded' });
    expect(location.fallback).toBeUndefined();
    expect(surveyLocationMetadata(location)).toEqual({
      locationAccuracyMeters: 15,
      locationCapturedAt: '2026-12-09T08:00:00.000Z'
    });
  });

  it('reports no location when there is neither a fix nor a recorded location', async () => {
    const capture = captureSurveyLocation();
    jest.advanceTimersByTime(20000);
    expect((await capture).fallback).toBe(true);
  });

  it('uses the recorded location when permission is refused (e.g. after "Allow once")', async () => {
    localStorage.setItem('app_location', JSON.stringify({ latitude: 20.2961, longitude: 85.8245 }));
    const capture = captureSurveyLocation();
    onError({ code: 1 });
    const location = await capture;
    expect(location).toMatchObject({ lat: 20.2961, lng: 85.8245, source: 'last_recorded' });
    expect(isValidSurveyFix(location)).toBe(true); // so the CA form can be saved with it
  });

  it('resolveSubmissionLocation keeps a real reading and otherwise uses the recorded location', () => {
    const real = { lat: 20.5, lng: 85.5, accuracy: 4 };
    expect(resolveSubmissionLocation(real)).toBe(real);
    const none = { lat: 0, lng: 0, fallback: true };
    expect(resolveSubmissionLocation(none)).toBe(none);
    expect(resolveSubmissionLocation(null)).toBeNull();
    localStorage.setItem('app_location', JSON.stringify({ latitude: 20.2961, longitude: 85.8245, timestamp: '2026-12-10T05:00:00.000Z' }));
    expect(resolveSubmissionLocation(none)).toMatchObject({ lat: 20.2961, lng: 85.8245, timestamp: '2026-12-10T05:00:00.000Z' });
    expect(resolveSubmissionLocation(null)).toMatchObject({ lat: 20.2961 });
  });

  it('keeps waiting on Android after a native timeout instead of giving up', async () => {
    jest.spyOn(Capacitor, 'getPlatform').mockReturnValue('android');
    jest.spyOn(Capacitor, 'isPluginAvailable').mockReturnValue(true);
    Geolocation.watchPosition.mockResolvedValue('native-watch');
    Geolocation.clearWatch.mockResolvedValue();
    try {
      const capture = captureSurveyLocation();
      const callback = Geolocation.watchPosition.mock.calls[Geolocation.watchPosition.mock.calls.length - 1][1];
      callback(null, { message: 'Timeout expired' });
      jest.advanceTimersByTime(5000);
      const capturedAt = Date.now();
      callback(reading(9, capturedAt));
      expect(await capture).toMatchObject({ accuracy: 9, timestamp: new Date(capturedAt).toISOString() });

      // A refused permission ends the capture early, with the reason when nothing is recorded.
      localStorage.clear();
      const denied = captureSurveyLocation();
      const deniedCallback = Geolocation.watchPosition.mock.calls[Geolocation.watchPosition.mock.calls.length - 1][1];
      deniedCallback(null, { message: 'Location permission was denied' });
      expect(await denied).toMatchObject({ fallback: true, reason: 'denied' });
    } finally {
      jest.restoreAllMocks();
    }
  });

  it('never stores or returns a 0,0 location', async () => {
    localStorage.setItem('app_location', JSON.stringify({ latitude: 0, longitude: 0 }));
    expect(getLastLocation()).toBeNull();
    expect(localStorage.getItem('app_location')).toBeNull();
    const capture = captureSurveyLocation();
    onPosition({ coords: { latitude: 0, longitude: 0, accuracy: 5 }, timestamp: Date.now() });
    jest.advanceTimersByTime(20000);
    expect((await capture).fallback).toBe(true);
    expect(localStorage.getItem('app_location')).toBeNull();
  });

  it('a later form open replaces the stored location with the new fix', async () => {
    const first = captureSurveyLocation();
    onPosition({ coords: { latitude: 20.1, longitude: 85.1, accuracy: 5 }, timestamp: Date.now() });
    await first;
    jest.advanceTimersByTime(60000);
    const second = captureSurveyLocation();
    onPosition({ coords: { latitude: 20.9, longitude: 85.9, accuracy: 5 }, timestamp: Date.now() });
    await second;
    expect(getLastLocation()).toMatchObject({ latitude: 20.9, longitude: 85.9 });
  });

  it('refreshes the stored location on app open and again when the app returns to the foreground', async () => {
    const stop = startLocationRefreshOnOpen();
    expect(geolocation.watchPosition).toHaveBeenCalledTimes(1);
    onPosition({ coords: { latitude: 20.1, longitude: 85.1, accuracy: 5 }, timestamp: Date.now() });
    await Promise.resolve();
    await Promise.resolve();
    expect(getLastLocation()).toMatchObject({ latitude: 20.1 });

    // Back to the foreground soon after: no second capture (throttled).
    document.dispatchEvent(new Event('visibilitychange'));
    expect(geolocation.watchPosition).toHaveBeenCalledTimes(1);

    // Reopened later: a new capture replaces the stored location.
    jest.advanceTimersByTime(61000);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(geolocation.watchPosition).toHaveBeenCalledTimes(2);
    onPosition({ coords: { latitude: 20.7, longitude: 85.7, accuracy: 5 }, timestamp: Date.now() });
    await Promise.resolve();
    await Promise.resolve();
    expect(getLastLocation()).toMatchObject({ latitude: 20.7, longitude: 85.7 });
    stop();
  });

  it('runs one refresh at a time', () => {
    refreshLastRecordedLocation({ force: true });
    refreshLastRecordedLocation({ force: true });
    expect(geolocation.watchPosition).toHaveBeenCalledTimes(1);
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
