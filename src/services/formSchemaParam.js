import { RELEASE_INFO, formSchemaVersionFor } from "../constants/releaseInfo";

// Survey submissions say which payload schema they were built with (query param:
// no CORS change needed). Queued uploads pass their own stored version, so a
// survey saved by an older build is never labelled with this build's version.
// appBuild is the build the survey was filled with; the backend stores it as the
// record's "App Version" (export column).
export function addFormSchemaParam(config) {
  if (String(config.method).toLowerCase() !== "post") return config;
  const version = formSchemaVersionFor(config.url);
  if (!version) return config;
  if (config.params?.formSchemaVersion == null) config.params = { ...(config.params || {}), formSchemaVersion: version };
  if (config.params?.appBuild == null && RELEASE_INFO.webBuildId) config.params = { ...config.params, appBuild: RELEASE_INFO.webBuildId };
  return config;
}
