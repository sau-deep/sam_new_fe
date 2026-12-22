import { useEffect } from "react";
import { useAuth } from "../context/AuthContext";
import { prefetchFormLocations } from "../utils/formLocations";

/**
 * Keeps every survey form's location list saved on the phone. Runs after sign-in and whenever the
 * phone comes back online, so the State/District/Block/Village dropdowns work offline even for a
 * form the surveyor has never opened while online. Renders nothing.
 */
export default function FormLocationPrefetch() {
  const { user } = useAuth();
  const signedInOnline = !!user && !user.offline;

  useEffect(() => {
    if (!signedInOnline) return undefined;
    const refresh = () => {
      if (navigator.onLine !== false) prefetchFormLocations();
    };
    refresh();
    window.addEventListener("online", refresh);
    return () => window.removeEventListener("online", refresh);
  }, [signedInOnline]);

  return null;
}
