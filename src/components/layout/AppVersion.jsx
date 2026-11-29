import { useEffect, useState } from "react";
import { APP_VERSION } from "../../constants/appInfo";
import { getNativeAppInfo, isNativeApp, loadNativeAppInfo } from "../../utils/nativeAppInfo";

export default function AppVersion() {
  const native = isNativeApp();
  const [info, setInfo] = useState(getNativeAppInfo);

  useEffect(() => {
    if (!native) return;
    let mounted = true;
    loadNativeAppInfo().then(value => {
      if (mounted) setInfo(value);
    });
    return () => { mounted = false; };
  }, [native]);

  if (!native) return APP_VERSION;
  if (!info?.versionName || info.versionCode == null) return null;
  return `${info.versionName} (${info.versionCode})`;
}
