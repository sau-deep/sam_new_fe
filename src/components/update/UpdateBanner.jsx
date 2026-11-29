import { surveyText, surveyLocale } from "utils/surveyText";
// Tells the user when a newer build is available or this one is no longer
// supported, and offers the update. Never blocks work, never clears data.
import { useState } from 'react';
import { Alert, Button, Modal } from 'antd';
import { useTranslation } from 'react-i18next';
import { useUpdateStatus } from '../../context/UpdateContext';
import { UPDATE_LEVEL } from '../../utils/releaseVerdict';
import { activateUpdateAndReload } from '../../serviceWorkerRegistration';

// Fixed, validated destination (plan §7 "openStore"): only this app's Play listing.
const PLAY_URL = 'https://play.google.com/store/apps/details?id=com.diva.sam';
const PLAY_URL_PATTERN = /^https:\/\/play\.google\.com\/store\/apps\/details\?id=com\.diva\.sam(&.*)?$/;
const DISMISS_KEY = 'samUpdateDismissed';

function targetKey(policy, client) {
  return client?.platform === 'android'
    ? `android:${policy?.android?.latestVersionCode}`
    : `web:${policy?.web?.latestReleaseSequence}`;
}

function readDismissed() {
  try { return localStorage.getItem(DISMISS_KEY); } catch { return null; }
}

export default function UpdateBanner() {
  const { verdict, policy, client } = useUpdateStatus();
  const { i18n } = useTranslation();
  const [dismissed, setDismissed] = useState(readDismissed);

  if (!verdict || !policy) return null;
  const { level } = verdict;
  if (level !== UPDATE_LEVEL.RECOMMENDED && level !== UPDATE_LEVEL.REQUIRED) return null;

  const key = targetKey(policy, client);
  if (level === UPDATE_LEVEL.RECOMMENDED && dismissed === key) return null;

  const lang = i18n.resolvedLanguage || 'en';
  const custom = policy.message?.[lang] || policy.message?.en;
  const deadline = verdict.requiredAfter && level === UPDATE_LEVEL.RECOMMENDED && Date.parse(verdict.requiredAfter) > Date.now()
    ? surveyText("Please update before {{part1}}.", { part1: new Date(verdict.requiredAfter).toLocaleDateString(surveyLocale()) })
    : null;
  const text = [custom || (level === UPDATE_LEVEL.REQUIRED ? surveyText("This version of the app is no longer supported. Please update.") : surveyText("A new version of the app is available.")), deadline].filter(Boolean).join(' ');

  const update = () => {
    if (client?.platform === 'android') {
      const url = PLAY_URL_PATTERN.test(policy.android?.storeUrl || '') ? policy.android.storeUrl : PLAY_URL;
      window.open(url, '_blank', 'noopener');
      return;
    }
    Modal.confirm({
      title: surveyText("Reload the app now?"),
      content: surveyText("Finish or save the form you are working on first. Saved drafts and offline surveys are kept."),
      okText: surveyText("Reload to update"),
      cancelText: surveyText("Later"),
      onOk: () => activateUpdateAndReload(),
    });
  };

  const dismiss = () => {
    try { localStorage.setItem(DISMISS_KEY, key); } catch { /* ignore */ }
    setDismissed(key);
  };

  return (
    <Alert
      type={level === UPDATE_LEVEL.REQUIRED ? 'warning' : 'info'}
      showIcon
      banner
      message={text}
      closable={level === UPDATE_LEVEL.RECOMMENDED}
      onClose={dismiss}
      action={
        <Button size="small" type="primary" onClick={update}>
          {client?.platform === 'android' ? surveyText("Update") : surveyText("Reload to update")}
        </Button>
      }
      style={{ marginBottom: 12 }}
      data-testid="update-banner"
    />
  );
}
