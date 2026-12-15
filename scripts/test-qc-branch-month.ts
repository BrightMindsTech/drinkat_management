import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  BRANCH_QC_MONTH_WEIGHTS,
  classifyQcMonthReport,
  scoreBranchQcMonth,
  shiftMonthPeriodKey,
} from '../src/lib/qc-branch-month-score';

const inspectionJson = JSON.stringify({
  kind: 'branch_inspection',
  v: 1,
  answers: {
    a1: { result: 'pass', photoUrl: null, photoUrls: [], photoNotes: {} },
    a2: { result: 'pass', photoUrl: null, photoUrls: [], photoNotes: {} },
    a3: { result: 'pass', photoUrl: null, photoUrls: [], photoNotes: {} },
    a4: { result: 'pass', photoUrl: null, photoUrls: [], photoNotes: {} },
    a5: { result: 'pass', photoUrl: null, photoUrls: [], photoNotes: {} },
    a6: { result: 'pass', photoUrl: null, photoUrls: [], photoNotes: {} },
    a7: { result: 'pass', photoUrl: null, photoUrls: [], photoNotes: {} },
    b1: { result: 'pass', photoUrl: null, photoUrls: [], photoNotes: {} },
    b2: { result: 'pass', photoUrl: null, photoUrls: [], photoNotes: {} },
    b3: { result: 'fail', photoUrl: null, photoUrls: [], photoNotes: {} },
  },
  notes: '',
});

const complaintJson = JSON.stringify({
  kind: 'customer_complaint',
  v: 2,
  talabat: [{ note: 'Late order', photoUrl: null }],
  careem: [],
  extraChannels: [],
  additionalNotes: '',
  description: '',
});

assert.equal(classifyQcMonthReport({ category: 'branch_inspection', photosJson: inspectionJson }), 'inspection');
assert.equal(classifyQcMonthReport({ category: 'customer_complaint', photosJson: complaintJson }), 'complaint');
assert.equal(classifyQcMonthReport({ category: 'observation', severity: 'medium', photosJson: '[]' }), 'note');

const empty = scoreBranchQcMonth([]);
assert.equal(empty.total, null);
assert.equal(empty.usedWeight, 0);

const onlyNotes = scoreBranchQcMonth([{ category: 'observation', severity: 'critical', photosJson: '[]' }]);
assert.equal(onlyNotes.noteCount, 1);
assert.equal(onlyNotes.components.find((c) => c.key === 'notes')?.raw, 75);
assert.equal(onlyNotes.total, 75);

const mixed = scoreBranchQcMonth([
  { category: 'branch_inspection', photosJson: inspectionJson },
  { category: 'observation', severity: 'medium', photosJson: '[]' },
  { category: 'customer_complaint', photosJson: complaintJson },
]);
assert.equal(mixed.inspectionPass, 9);
assert.equal(mixed.inspectionFail, 1);
assert.equal(mixed.noteCount, 1);
assert.equal(mixed.complaintCount, 1);
assert.equal(mixed.components.find((c) => c.key === 'inspections')?.raw, 90);
assert.equal(mixed.components.find((c) => c.key === 'notes')?.raw, 92);
assert.equal(mixed.components.find((c) => c.key === 'complaints')?.raw, 82);
assert.equal(mixed.usedWeight, 100);
assert.equal(mixed.total, 88.5);
assert.equal(BRANCH_QC_MONTH_WEIGHTS.inspections, 50);

assert.equal(shiftMonthPeriodKey('2026-12', 1), '2027-01');
assert.equal(shiftMonthPeriodKey('2026-01', -1), '2025-12');

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
assert.match(fs.readFileSync(path.join(root, 'src/lib/permissions.ts'), 'utf8'), /qc-reports\/branch-scores/);
assert.doesNotMatch(
  fs.readFileSync(path.join(root, 'src/components/qc/QcFieldReportsPanel.tsx'), 'utf8'),
  /QcBranchMonthScores/
);
assert.match(
  fs.readFileSync(path.join(root, 'src/app/dashboard/branch-score/page.tsx'), 'utf8'),
  /QcBranchMonthScores/
);
assert.doesNotMatch(fs.readFileSync(path.join(root, 'src/components/qc-ops/KpiPanel.tsx'), 'utf8'), /branch-scores/);
assert.doesNotMatch(fs.readFileSync(path.join(root, 'src/lib/kpi-compute.ts'), 'utf8'), /scoreBranchQcMonth/);
assert.match(
  fs.readFileSync(path.join(root, 'src/app/api/qc-reports/branch-scores/route.ts'), 'utf8'),
  /requireSession/
);
assert.match(fs.readFileSync(path.join(root, 'src/locales/en.ts'), 'utf8'), /qcBranchMonthTitle/);
assert.match(fs.readFileSync(path.join(root, 'src/locales/ar.ts'), 'utf8'), /qcBranchMonthTitle/);

console.log('qc-branch-month: ok');
