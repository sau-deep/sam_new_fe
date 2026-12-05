import { profileAccess } from "./profileAccess";

test.each([
  [true, "up", false, "online"],
  [true, "checking", false, "checking"],
  [false, "up", false, "offline"],
  [false, "down", false, "offline"],
  [true, "up", true, "offline"],
])("network online=%s, health=%s, offline session=%s gives %s", (isOnline, serverHealth, offlineSession, expected) => {
  expect(profileAccess({ isOnline, serverHealth }, offlineSession)).toBe(expected);
});
