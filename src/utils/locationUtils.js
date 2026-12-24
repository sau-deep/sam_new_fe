import { Capacitor } from '@capacitor/core';
import { Geolocation } from '@capacitor/geolocation';

/**
 * Location Utilities
 * Handles location capture and localStorage management for forms and app updates
 */

// Single location storage key for all app needs
const LOCATION_KEY = 'app_location';

// Legacy keys to clean up
const LEGACY_KEYS = [
  'lastKnownLocation',
  'app_last_location', 
  'app_update_location',
  'app_location_history'
];

/**
 * A real GPS position: finite, in range, and not the 0,0 "no location" placeholder.
 * Nothing that fails this check is ever written to (or read back from) storage.
 */
export function isUsableCoordinate(lat, lng) {
  const la = Number(lat);
  const lo = Number(lng);
  if (lat === '' || lng === '' || lat == null || lng == null) return false;
  if (!Number.isFinite(la) || !Number.isFinite(lo)) return false;
  if (la === 0 && lo === 0) return false;
  return Math.abs(la) <= 90 && Math.abs(lo) <= 180;
}

/**
 * Clean up old localStorage keys
 */
const cleanupLegacyKeys = () => {
  try {
    LEGACY_KEYS.forEach(key => {
      if (localStorage.getItem(key)) {
        localStorage.removeItem(key);
      }
    });
  } catch (error) {
    console.error('Error cleaning up legacy location keys:', error);
  }
};

// Clean up legacy keys when this module is imported
cleanupLegacyKeys();

/**
 * Capture current location and store in localStorage
 * @param {Object} options - Location capture options
 * @returns {Promise<Object>} - Promise resolving to location data
 */
export const captureAndStoreLocation = async (options = {}) => {
  const {
    enableHighAccuracy = true,
    timeout = 10000,
    maximumAge = 0,
    purpose = 'form_submission'
  } = options;

  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      const error = new Error('Geolocation not supported');
      reject(error);
      return;
    }

    const locationOptions = {
      enableHighAccuracy,
      timeout,
      maximumAge
    };

    navigator.geolocation.getCurrentPosition(
      (position) => {
        const locationData = {
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          accuracy: position.coords.accuracy,
          timestamp: new Date(position.timestamp).toISOString(),
          purpose,
          online: navigator.onLine
        };

        // Store in localStorage (never a 0,0 placeholder)
        try {
          if (isUsableCoordinate(locationData.latitude, locationData.longitude)) {
            localStorage.setItem(LOCATION_KEY, JSON.stringify(locationData));
          }
          resolve(locationData);
        } catch (error) {
          console.error('Error storing location in localStorage:', error);
          // Still resolve with location data even if storage fails
          resolve(locationData);
        }
      },
      (error) => {
        console.error('Error capturing location:', error);
        reject(error);
      },
      locationOptions
    );
  });
};

/**
 * Get last captured location from localStorage
 * @returns {Object|null} - Last location data or null
 */
export const getLastLocation = () => {
  try {
    const stored = localStorage.getItem(LOCATION_KEY);
    if (stored) {
      const locationData = JSON.parse(stored);
      // Ensure we have valid coordinates; a 0,0 left by an older build is dropped.
      if (isUsableCoordinate(locationData?.latitude, locationData?.longitude)) {
        return locationData;
      }
      localStorage.removeItem(LOCATION_KEY);
    }
    return null;
  } catch (error) {
    console.error('Error reading location from localStorage:', error);
    return null;
  }
};

/**
 * Clear location data from localStorage
 */
export const clearLocationData = () => {
  try {
    localStorage.removeItem(LOCATION_KEY);
  } catch (error) {
    console.error('Error clearing location data:', error);
  }
};

/**
 * Check if location data exists in localStorage
 * @returns {boolean} - True if location data exists
 */
export const hasLocationData = () => {
  return !!localStorage.getItem(LOCATION_KEY);
};

/**
 * Get location with fallback to cached location
 * @param {number} maxAge - Maximum age of cached location in milliseconds (default: 5 minutes)
 * @returns {Promise<Object>} - Promise resolving to location data with fallback
 */
export const getLocationWithFallback = async (maxAge = 300000) => {
  try {
    // Always try to get cached location first
    const cachedLocation = getLastLocation();
    if (cachedLocation && !cachedLocation.error) {
      const age = Date.now() - new Date(cachedLocation.timestamp).getTime();
      if (age < maxAge) {
        return {
          lat: cachedLocation.latitude,
          lng: cachedLocation.longitude,
          accuracy: cachedLocation.accuracy || 0,
          cached: true
        };
      }
    }

    // Try to capture fresh location
    const locationData = await captureAndStoreLocation({
      enableHighAccuracy: false,
      timeout: 8000,
      maximumAge: 60000
    });

    return {
      lat: locationData.latitude,
      lng: locationData.longitude,
      accuracy: locationData.accuracy || 0,
      cached: false
    };
  } catch (error) {
    
    // Try to get any cached location, even if old
    const cachedLocation = getLastLocation();
    if (cachedLocation && !cachedLocation.error && cachedLocation.latitude !== undefined && cachedLocation.longitude !== undefined) {
      return {
        lat: cachedLocation.latitude,
        lng: cachedLocation.longitude,
        accuracy: cachedLocation.accuracy || 0,
        cached: true,
        fallback: false
      };
    }
    
    // Final fallback to (0,0) coordinates
    return {
      lat: 0,
      lng: 0,
      accuracy: 0,
      cached: false,
      fallback: true,
      error: error.message
    };
  }
};

/**
 * A real GPS fix: finite numbers inside the world range and not the 0,0 placeholder that
 * means "no fix". Accepts { lat, lng } objects or two values.
 */
export function isValidSurveyFix(latOrFix, lng) {
  const lat = typeof latOrFix === 'object' && latOrFix !== null ? latOrFix.lat : latOrFix;
  const lon = typeof latOrFix === 'object' && latOrFix !== null ? latOrFix.lng : lng;
  if (lat === null || lat === undefined || lat === '' || lon === null || lon === undefined || lon === '') return false;
  const a = Number(lat);
  const b = Number(lon);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return false;
  if (a === 0 && b === 0) return false;
  return Math.abs(a) <= 90 && Math.abs(b) <= 180;
}

/** Is this error a refused location permission (web code 1, or the Android plugin's message)? */
function isPermissionError(error) {
  if (!error) return false;
  if (error.code === 1) return true;
  return /denied|permission|not authori[sz]ed|disabled/i.test(String(error.message || error));
}

/**
 * Remember a survey GPS reading as the device's last recorded location, so a
 * later survey can still be saved when no fresh fix is possible (offline, no
 * A-GPS, indoors). Best effort: storage failures never block a survey.
 */
export function saveLastSurveyLocation(reading) {
  if (!reading || !isUsableCoordinate(reading.lat, reading.lng)) return false;
  try {
    localStorage.setItem(LOCATION_KEY, JSON.stringify({
      latitude: reading.lat,
      longitude: reading.lng,
      accuracy: reading.accuracy ?? null,
      timestamp: reading.timestamp || new Date().toISOString(),
      purpose: 'survey',
      online: typeof navigator !== 'undefined' ? navigator.onLine : null,
    }));
    return true;
  } catch (error) {
    console.error('Error storing last survey location:', error);
    return false;
  }
}

/**
 * The last recorded location as a survey reading, or null. Its timestamp is
 * when it was really captured, so locationCapturedAt stays truthful.
 */
export function lastRecordedSurveyLocation() {
  const stored = getLastLocation();
  if (!stored) return null;
  const lat = Number(stored.latitude);
  const lng = Number(stored.longitude);
  if (!isUsableCoordinate(lat, lng)) return null;
  const accuracy = Number(stored.accuracy);
  return {
    lat,
    lng,
    accuracy: Number.isFinite(accuracy) && accuracy >= 0 ? accuracy : null,
    timestamp: stored.timestamp || null,
    cached: true,
    source: 'last_recorded',
  };
}

const NATIVE_MAX_FIX_DELAY_MS = 5000;

// Survey readings are scoped to the current visit. A fresh fix is stored as the
// last recorded location; when no fresh fix arrives in the capture window (no
// network for A-GPS, cold GPS), the last recorded location is used instead, so
// a survey can still be saved offline. Only when neither exists is the result
// { fallback: true }.
export function captureSurveyLocation() {
  return new Promise((resolve) => {
    const native = Capacitor.getPlatform() === 'android' && Capacitor.isPluginAvailable('Geolocation');
    const geolocation = navigator.geolocation;
    let reason = 'unavailable';
    const withoutFix = () => lastRecordedSurveyLocation() || { lat: 0, lng: 0, fallback: true, reason };
    if (!native && !geolocation) {
      resolve(withoutFix());
      return;
    }

    const startedAt = Date.now();
    const captureWindowMs = 20000;
    const targetAccuracyMeters = 30;
    let best;
    let watchId;
    let finished = false;

    const finish = () => {
      if (finished) return;
      finished = true;
      clearTimeout(deadline);
      if (watchId !== undefined) {
        if (native) Geolocation.clearWatch({ id: watchId }).catch(console.error);
        else geolocation.clearWatch(watchId);
      }
      if (best) {
        saveLastSurveyLocation(best);
        resolve(best);
      } else {
        // No fresh fix for any reason (offline, cold GPS, permission refused or
        // revoked after "Allow once"): use the last recorded location so the
        // survey is never blocked on location.
        resolve(withoutFix());
      }
    };

    const deadline = setTimeout(finish, captureWindowMs);
    const receive = ({ coords, timestamp }) => {
      if (finished || !Number.isFinite(timestamp) || timestamp < startedAt ||
          !Number.isFinite(coords.latitude) || !Number.isFinite(coords.longitude) ||
          !Number.isFinite(coords.accuracy) || coords.accuracy < 0 ||
          !isUsableCoordinate(coords.latitude, coords.longitude)) return;
      if (!best || coords.accuracy <= best.accuracy) {
        best = {
          lat: coords.latitude,
          lng: coords.longitude,
          accuracy: coords.accuracy,
          timestamp: new Date(timestamp).toISOString()
        };
      }
      if (best.accuracy <= targetAccuracyMeters) finish();
    };
    if (native) {
      // For a watch, the Android plugin uses `timeout` as the longest time it may hold fixes back to
      // deliver them in a batch. 20 s delivered the first fix after ~25 s, past the capture window.
      Geolocation.watchPosition({ enableHighAccuracy: true, timeout: NATIVE_MAX_FIX_DELAY_MS }, (position, error) => {
        if (position) receive(position);
        // A timeout or a missing fix can still recover within the capture window (a cold GPS
        // often needs more than 10 s); only a refused permission ends the capture early.
        else if (isPermissionError(error)) {
          reason = 'denied';
          finish();
        }
      }).then(id => {
        watchId = id;
        if (finished) Geolocation.clearWatch({ id }).catch(console.error);
      }).catch((error) => {
        if (isPermissionError(error)) reason = 'denied';
        finish();
      });
      return;
    }
    watchId = geolocation.watchPosition(receive, (error) => {
      // Unavailable readings can recover during the capture window.
      if (error.code === 1) {
        reason = 'denied';
        finish();
      }
    }, { enableHighAccuracy: true, maximumAge: 0, timeout: captureWindowMs });
  });
}

/**
 * The location to put in a submission: the form's own reading when it is a real
 * position, otherwise the last recorded location (which the app may have
 * refreshed since the form opened), otherwise the form's reading unchanged.
 */
export function resolveSubmissionLocation(coordinates) {
  if (coordinates && !coordinates.fallback && isUsableCoordinate(coordinates.lat, coordinates.lng)) return coordinates;
  return lastRecordedSurveyLocation() || coordinates;
}

// ── Keeping the last recorded location current ───────────────────────────────
// Every survey form captures on open (and stores the fix). On top of that the app
// refreshes the stored location when it is opened and each time it comes back to
// the foreground, so a later offline save falls back to a recent position instead
// of the first one ever captured.
const REFRESH_MIN_INTERVAL_MS = 60000;
let refreshInFlight = null;
let lastRefreshStartedAt = 0;

/**
 * Capture a fresh fix and store it as the last recorded location. One capture at
 * a time; a call within minIntervalMs of the previous start reuses that result.
 */
export function refreshLastRecordedLocation({ minIntervalMs = REFRESH_MIN_INTERVAL_MS, force = false } = {}) {
  if (refreshInFlight) return refreshInFlight;
  if (!force && Date.now() - lastRefreshStartedAt < minIntervalMs) return Promise.resolve(null);
  lastRefreshStartedAt = Date.now();
  refreshInFlight = captureSurveyLocation()
    .catch(() => null)
    .finally(() => { refreshInFlight = null; });
  return refreshInFlight;
}

/** Test hook: forget the previous refresh. */
export function _resetLocationRefresh() {
  refreshInFlight = null;
  lastRefreshStartedAt = 0;
}

/**
 * Refresh the stored location now (app opened) and whenever the app or tab comes
 * back to the foreground (app reopened from the background). Returns a cleanup.
 */
export function startLocationRefreshOnOpen() {
  refreshLastRecordedLocation({ force: true });
  if (typeof document === 'undefined') return () => {};
  const onVisible = () => {
    if (document.visibilityState === 'visible') refreshLastRecordedLocation();
  };
  document.addEventListener('visibilitychange', onVisible);
  window.addEventListener('pageshow', onVisible);
  return () => {
    document.removeEventListener('visibilitychange', onVisible);
    window.removeEventListener('pageshow', onVisible);
  };
}

export function surveyLocationMetadata(coordinates) {
  return {
    locationAccuracyMeters: coordinates?.timestamp ? coordinates.accuracy ?? null : null,
    locationCapturedAt: coordinates?.timestamp ?? null
  };
}

// Legacy support - these functions maintain compatibility with existing code
export const getUpdateLocation = getLastLocation;
export const getLocationHistory = () => []; // Simplified - no longer maintaining history

const locationUtils = {
  captureAndStoreLocation,
  getLastLocation,
  getLocationWithFallback,
  clearLocationData,
  hasLocationData
};

export default locationUtils; 