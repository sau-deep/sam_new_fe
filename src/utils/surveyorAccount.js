import { ROLES } from "../config";

export function isSurveyorAccount(roles) {
  return Array.isArray(roles) && roles.length > 0 && roles.every(
    role => (role?.authority ?? role) === ROLES.SURVEYOR
  );
}
