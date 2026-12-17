const STORAGE_KEY = 'ava-saving:release-ack:v1';

export function releaseVersionParts(version) {
  const match = /^V(\d+)\.(\d+)\.(\d+)$/.exec(String(version || ''));
  return match ? match.slice(1).map(Number) : null;
}

export function compareReleaseVersions(a, b) {
  const left = releaseVersionParts(a), right = releaseVersionParts(b);
  if (!left || !right) return null;
  for (let i = 0; i < 3; i++) if (left[i] !== right[i]) return Math.sign(left[i] - right[i]);
  return 0;
}

export function publishedReleases(manifest, runningVersion) {
  if (manifest?.appId !== 'saving' || !Array.isArray(manifest.releases)) return [];
  const seen = new Set();
  const releases = manifest.releases.filter(release => {
    if (!release || release.published !== true || typeof release.id !== 'string' || !release.id ||
        !releaseVersionParts(release.version) || compareReleaseVersions(release.version, runningVersion) > 0 ||
        !/^\d{4}-\d{2}-\d{2}$/.test(release.date || '') || typeof release.title !== 'string' ||
        !Array.isArray(release.changes) || !release.changes.length ||
        !release.changes.every(change => typeof change === 'string' && change.trim()) || seen.has(release.id)) return false;
    seen.add(release.id);
    return true;
  });
  return releases.sort((a, b) => compareReleaseVersions(b.version, a.version));
}

export function pendingReleases(releases, acknowledged, runningVersion) {
  const current = releases.find(release => release.version === runningVersion);
  if (!current || !acknowledged?.id || !releaseVersionParts(acknowledged.version)) return [];
  if (current.id === acknowledged.id || compareReleaseVersions(current.version, acknowledged.version) <= 0) return [];
  return releases.filter(release => compareReleaseVersions(release.version, acknowledged.version) > 0);
}

export function installReleaseNotices(runningVersion, { document: doc = document, storage = localStorage, fetch: fetchImpl = fetch } = {}) {
  const historyButton = doc.querySelector('#release-history');
  const readAck = () => { try { return JSON.parse(storage.getItem(STORAGE_KEY) || 'null'); } catch { return null; } };
  const saveAck = release => { try { storage.setItem(STORAGE_KEY, JSON.stringify({id:release.id,version:release.version})); } catch { /* Optional storage */ } };
  let releases = [];
  // Read only same-origin bundled release metadata. Missing metadata never blocks the app.
  const load = Promise.resolve().then(() => fetchImpl('./release-notes.json')).then(async response =>
    response.ok ? publishedReleases(await response.json(), runningVersion) : []
  ).catch(() => []);
  function show(items, automatic = false) {
    if (!items.length) return;
    const dialog = doc.createElement('dialog');
    dialog.className = 'release-dialog';
    const title = doc.createElement('h2');
    title.textContent = automatic ? '更新通知' : '更新紀錄';
    dialog.append(title);
    for (const release of items) {
      const heading = doc.createElement('h3');
      heading.textContent = 'AVA Saving · ' + release.version + ' · ' + release.title;
      const date = doc.createElement('small'); date.textContent = release.date;
      const list = doc.createElement('ul');
      for (const change of release.changes) {
        const item = doc.createElement('li'); item.textContent = change; list.append(item);
      }
      dialog.append(heading, date, list);
    }
    const actions = doc.createElement('div'); actions.className = 'release-dialog__actions';
    if (automatic) {
      const history = doc.createElement('button'); history.type = 'button'; history.className = 'ava-button ava-button--secondary';
      history.textContent = '更新紀錄';
      history.addEventListener('click', () => { dialog.close(); show(releases); });
      actions.append(history);
    }
    const close = doc.createElement('button'); close.type = 'button'; close.className = 'ava-button ava-button--primary';
    close.textContent = automatic ? '了解，開始使用' : '關閉';
    close.addEventListener('click', () => dialog.close()); actions.append(close); dialog.append(actions);
    dialog.addEventListener('close', () => {
      if (automatic) saveAck(items[0]);
      dialog.remove();
    }, {once:true});
    doc.body.append(dialog);
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else { dialog.remove(); }
  }
  historyButton?.addEventListener('click', async () => { await load; show(releases); });
  load.then(items => {
    releases = items;
    const current = items.find(release => release.version === runningVersion);
    if (!current) return;
    const acknowledged = readAck();
    if (!acknowledged) { saveAck(current); return; }
    const pending = pendingReleases(items, acknowledged, runningVersion);
    if (pending.length) show(pending.slice(0, 4), true);
  });
}
