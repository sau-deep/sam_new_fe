import {
  getCachedFormLocations,
  fetchFormLocations,
} from "../services/formLocationService";

/**
 * Form-aware location helpers.
 *
 * Each survey form has its own set of active BLOCKS (managed by admins and served
 * by the backend, cached to localStorage for offline use). State / District / Block
 * dropdown options are derived from that per-form block set, so two forms can expose
 * different locations. Only active entries are shown; inactive or unconfigured locations
 * are excluded — dropdowns are empty rather than falling back to a master list.
 *
 * The exported helpers intentionally mirror the signatures of the original
 * constants/locations helpers so wiring a survey form is close to a drop-in swap:
 *   const { getStateOptions, getDistrictOptions, getBlockOptions, getVillageOptions }
 *       = getFormLocationHelpers('BI_ANNUAL');
 */

// formKey -> normalized block rows. Hydrated lazily from localStorage, refreshed
// by loadFormLocations(). Module-scoped so helpers work outside React too.
const cache = {};

/**
 * Drop the in-memory cache for one form. Call this from the admin UI after any
 * add / deactivate / remove so the next getBlocks() call re-hydrates from the
 * fresh localStorage data (which is separately cleared by clearFormLocationCache
 * in formLocationService).
 */
export function clearFormLocationsCache(formKey) {
  delete cache[formKey];
}

function normalize(rows) {
  return (rows || []).map((r) => ({
    state:         r.state,
    state_code:    r.stateCode    ?? null,
    district:      r.district,
    district_code: r.districtCode ?? null,
    block:         r.block,
    block_code:    r.blockCode    ?? null,
    village:       r.village      || null,
    village_code:  r.villageCode  || null,
    entry_type:    r.entryType    || "BLOCK",
    is_active:     r.isActive !== false,
  }));
}

function getBlocks(formKey) {
  if (!cache[formKey]) {
    // Synchronous hydrate so a returning/offline user has data on first render.
    cache[formKey] = normalize(getCachedFormLocations(formKey));
  }
  return cache[formKey];
}

/**
 * Fetch (online) or read (offline) the form's active blocks and refresh the cache.
 * Returns the normalized block rows.
 */
export async function loadFormLocations(formKey) {
  const rows = await fetchFormLocations(formKey);
  cache[formKey] = normalize(rows);
  return cache[formKey];
}

/** Every survey form whose location list must be on the phone before it goes offline. */
export const SURVEY_FORM_KEYS = Object.freeze(["ROUTINE_MONITORING", "HOUSE_HOLD", "FOLLOWUP", "BI_ANNUAL"]);

/** True when this phone has a saved location list for the form (usable offline). */
export function hasFormLocations(formKey) {
  return getBlocks(formKey).length > 0;
}

/**
 * Download and cache every survey form's location list, so the dropdowns work offline even for
 * a form the surveyor has never opened online. Failures keep the existing cache.
 */
export function prefetchFormLocations(formKeys = SURVEY_FORM_KEYS) {
  return Promise.allSettled(formKeys.map((k) => loadFormLocations(k)));
}

/** Distinct states present in the form's active blocks. Empty when none are active. */
function deriveStates(formKey) {
  const seen = new Map();
  getBlocks(formKey)
    .filter((b) => b.is_active)
    .forEach((b) => {
      if (b.state_code != null && !seen.has(b.state_code))
        seen.set(b.state_code, { text: b.state, state_code: b.state_code });
    });
  return Array.from(seen.values()).sort((a, b) => a.text.localeCompare(b.text));
}

/**
 * Distinct districts present in the form's active blocks. Empty when none are active.
 *
 * District codes are only unique WITHIN a state, so the dedup key must include the
 * state_code — otherwise two states sharing a district_code collide and one district
 * silently overwrites the other in the Map.
 */
function deriveDistricts(formKey) {
  const seen = new Map();
  getBlocks(formKey)
    .filter((b) => b.is_active)
    .forEach((b) => {
      if (b.district_code == null) return;
      const key = `${b.state_code}:${b.district_code}`;
      if (!seen.has(key))
        seen.set(key, {
          text: b.district,
          district_code: b.district_code,
          state_code: b.state_code,
        });
    });
  return Array.from(seen.values()).sort((a, b) => a.text.localeCompare(b.text));
}

/**
 * Active blocks for the form. Empty when none are active.
 *
 * Block codes are only unique WITHIN a district, so the dedup key is the full
 * state:district:block path — otherwise blocks from different states leak together.
 */
function deriveBlocks(formKey) {
  const mapped = getBlocks(formKey)
    .filter((b) => b.is_active)
    .map((b) => ({
      text: b.block,
      block_code: b.block_code,
      district_code: b.district_code,
      state_code: b.state_code,
    }));
  return Array.from(
    new Map(
      mapped.map((b) => [`${b.state_code}:${b.district_code}:${b.block_code}:${b.text}`, b])
    ).values()
  ).sort((a, b) => (a.text || "").localeCompare(b.text || ""));
}

/**
 * Returns location helper functions scoped to a single form. Functions read the
 * live cache on every call, so they reflect data loaded after they were created.
 */
export function getFormLocationHelpers(formKey) {
  const getStateOptions = (value) => {
    const all = deriveStates(formKey);
    if (value == null || value === "") return all;
    if (typeof value === "string") return all.filter((e) => e.text?.toLowerCase() === value.toLowerCase());
    if (typeof value === "number") return all.filter((e) => String(e.state_code) === String(value));
    return all;
  };

  const getDistrictOptions = (stateCode) =>
    deriveDistricts(formKey).filter((e) => e.state_code === stateCode);

  // Blocks are scoped by state + district: a district_code alone is not unique
  // across states, so filtering by it would surface blocks from other states.
  const getBlockOptions = (stateCode, districtCode) =>
    deriveBlocks(formKey).filter(
      (e) => e.state_code === stateCode && e.district_code === districtCode
    );

  // Villages are scoped by the full state + district + block path for the same
  // reason: block_code is only unique within a district.
  const getVillageOptions = (stateCode, districtCode, blockCode) => {
    return (cache[formKey] || [])
      .filter(
        (loc) =>
          loc.is_active &&
          loc.entry_type === "VILLAGE" &&
          loc.state_code === stateCode &&
          loc.district_code === districtCode &&
          loc.block_code === blockCode
      )
      .map((loc) => ({
        text: loc.village,
        village_code: loc.village_code,
        block_code: loc.block_code,
        district_code: loc.district_code,
        state_code: loc.state_code,
      }));
  };

  // Resolve a (possibly differently-cased) state name to the canonical form-location
  // text so callers send the exact value stored in the data. State-admin users carry
  // an UPPERCASE state (users.state is stored uppercased); survey/form-location data is
  // proper-case. Returns the input unchanged when no active form-location matches.
  const getCanonicalStateName = (stateName) => {
    if (!stateName) return stateName;
    const st = deriveStates(formKey).find((s) => s.text?.toLowerCase() === stateName.toLowerCase());
    return st ? st.text : stateName;
  };

  const getDistrictOptionsByStateName = (stateName) => {
    const st = deriveStates(formKey).find((s) => s.text?.toLowerCase() === stateName?.toLowerCase());
    return st ? deriveDistricts(formKey).filter((d) => d.state_code === st.state_code) : [];
  };

  // The *ByName lookups match by NAME, so they follow every code that carries the
  // name: one block name can sit under several block codes (e.g. each ward of a
  // town imported as its own block). Taking only the first match hid the blocks /
  // villages under the other codes.
  const districtsByName = (stateName, districtName) => {
    const st = deriveStates(formKey).find((s) => s.text?.toLowerCase() === stateName?.toLowerCase());
    if (!st) return [];
    return deriveDistricts(formKey).filter(
      (x) => x.text?.toLowerCase() === districtName?.toLowerCase() && x.state_code === st.state_code
    );
  };

  const getBlockOptionsByDistrictName = (stateName, districtName) => {
    const ds = districtsByName(stateName, districtName);
    return deriveBlocks(formKey).filter((b) =>
      ds.some((d) => b.state_code === d.state_code && b.district_code === d.district_code)
    );
  };

  const getVillageOptionsByBlockName = (stateName, districtName, blockName) => {
    const bs = getBlockOptionsByDistrictName(stateName, districtName).filter(
      (x) => x.text?.toLowerCase() === blockName?.toLowerCase()
    );
    if (!bs.length) return [];
    return (cache[formKey] || [])
      .filter(
        (loc) =>
          loc.is_active &&
          loc.entry_type === "VILLAGE" &&
          bs.some(
            (b) =>
              loc.state_code === b.state_code &&
              loc.district_code === b.district_code &&
              loc.block_code === b.block_code
          )
      )
      .map((loc) => ({
        text: loc.village,
        village_code: loc.village_code,
        block_code: loc.block_code,
        district_code: loc.district_code,
        state_code: loc.state_code,
      }));
  };

  return {
    getStateOptions,
    getDistrictOptions,
    getBlockOptions,
    getVillageOptions,
    getCanonicalStateName,
    getDistrictOptionsByStateName,
    getBlockOptionsByDistrictName,
    getVillageOptionsByBlockName,
  };
}
