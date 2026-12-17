import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { compareReleaseVersions, publishedReleases, pendingReleases } from '../src/release-notices.js';
import { APP_VERSION } from '../src/build.js';

const manifest = JSON.parse(readFileSync(new URL('../release-notes.json',import.meta.url)));
test('published release matches the visible version and is cached offline', () => {
  const releases = publishedReleases(manifest,APP_VERSION);
  assert.equal(releases[0].version,APP_VERSION);
  assert.ok(releases[0].changes.length);
  const sw = readFileSync(new URL('../sw.js',import.meta.url),'utf8');
  assert.ok(sw.includes('./release-notes.json') && sw.includes('./src/release-notices.js'));
  assert.deepEqual(pendingReleases(releases,null,APP_VERSION),[]);
  assert.deepEqual(pendingReleases(releases,releases[0],APP_VERSION),[]);
  assert.equal(pendingReleases(releases,{id:'saving-v1.16.0',version:'V1.16.0'},APP_VERSION).length,1);
  assert.deepEqual(publishedReleases({...manifest,releases:[{...releases[0],published:false}]},APP_VERSION),[]);
});
test('release ordering uses numeric components', () => {
  assert.equal(compareReleaseVersions('V1.16.10','V1.16.2'),1);
  assert.equal(compareReleaseVersions('invalid','V1.0.0'),null);
});
