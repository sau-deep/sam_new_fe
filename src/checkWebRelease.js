import { RELEASE_INFO } from './constants/releaseInfo';

const current = RELEASE_INFO.webBuildId;
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

function workerBuild(worker) {
  if (!worker) return Promise.resolve(null);
  return new Promise(resolve => {
    const channel = new MessageChannel();
    const finish = value => { clearTimeout(timer); channel.port1.close(); resolve(value); };
    const timer = setTimeout(() => finish(null), 400);
    channel.port1.onmessage = event => finish(event.data?.build);
    try { worker.postMessage({ type: 'GET_BUILD' }, [channel.port2]); }
    catch { finish(null); }
  });
}

// Runs before mounting forms. Never interrupt data entry in an open page.
export async function checkWebRelease() {
  if (process.env.NODE_ENV !== 'production' || window.Capacitor?.isNativePlatform?.() ||
      !navigator.onLine || !('serviceWorker' in navigator)) return false;
  const base = process.env.PUBLIC_URL || '';
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    let latest;
    try {
      const res = await fetch(base + '/sam-release.json', { cache: 'no-store', signal: controller.signal });
      if (!res.ok) return false;
      latest = await res.json();
    } finally { clearTimeout(timer); }
    if (latest.variant !== 'web' || latest.dirty || !latest.webBuildId ||
        !/^[0-9a-f]{40}$/.test(latest.frontendCommit)) return false;
    const target = latest.webBuildId;
    const previous = localStorage.getItem('samWebBuild');
    if (current === target && (!previous || previous === target || sessionStorage.getItem('samUpdateAttempt') === target)) {
      localStorage.setItem('samWebBuild', current);
      sessionStorage.removeItem('samUpdateAttempt');
      return false;
    }
    if (sessionStorage.getItem('samUpdateAttempt') === target) return false;
    document.getElementById('root').innerHTML = '<main role="status" style="padding:12vh 8vw;font:20px system-ui"><h1>Updating SAM…</h1><p>Preparing the latest version.</p></main>';
    // A slow or interrupted installation must still allow the current app to open.
    const registration = await Promise.race([
      navigator.serviceWorker.register(base + '/serviceWorker.js', { updateViaCache: 'none' }),
      delay(4000).then(() => null),
    ]);
    if (!registration) return false;
    registration.update().catch(() => {});
    const deadline = Date.now() + 20000;
    while (Date.now() < deadline) {
      if (registration.waiting && await workerBuild(registration.waiting) === target) {
        registration.waiting.postMessage({ type: 'SKIP_WAITING' });
      }
      if (await workerBuild(navigator.serviceWorker.controller) === target) {
        const url = new URL(window.location.href);
        url.searchParams.set('sam-update', target);
        sessionStorage.setItem('samUpdateAttempt', target);
        window.location.replace(url.href);
        return true;
      }
      await delay(250);
    }
  } catch { /* offline, storage unavailable, or release not yet published */ }
  return false;
}
