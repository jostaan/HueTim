import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const rules = fs.readFileSync('firestore.rules', 'utf8');

test('firestore.rules includes default-deny safety net, server-only locks, and Option A audio constraints', () => {
  assert.match(rules, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;/);
  assert.match(rules, /match \/system\/\{docId\}\s*\{\s*allow read, write: if false;/);
  assert.match(rules, /match \/users\/\{uid\}\/jobs\/\{jobId\}[\s\S]*?allow write: if false;/);
  assert.match(rules, /match \/users\/\{uid\}\/audio\/\{audioId\}[\s\S]*?isValidAudioMeta\(incoming\(\)\)/);
  assert.match(rules, /data\.data\.size\(\)\s*<=\s*700000/);
  assert.match(rules, /data\.audioBytes\s*<=\s*629145600/);
  assert.match(rules, /email_verified == true/);
  assert.match(rules, /isOptionalString\(data, 'text', 60000\)/);
  assert.match(rules, /data\.workflowState in \['idea', 'outline', 'draft', 'polished', 'podcastReady'\]/);
  assert.match(rules, /data\.aiHistory is list && data\.aiHistory\.size\(\) <= 10/);
});
