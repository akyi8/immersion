import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Handed, reconcile } from './reconcile.ts';

const rule = 'Roll for trouble.\n\nOn a six, the trouble passes.\n\nOn a one, it finds you.\n';

/** An editor that typed each text in turn and handed each one over to be saved. */
function typing(...texts: string[]) {
  const sent = new Handed();
  for (const t of texts) sent.add(t);
  return sent;
}

test('nothing changed outside leaves the editor alone', () => {
  assert.deepEqual(reconcile(rule, rule + 'More.\n', rule), { show: null, seed: rule, seedAt: 0, clash: false });
});

test('an outside change with nothing typed is shown', () => {
  const theirs = rule.replace('six', 'five or six');
  assert.deepEqual(reconcile(rule, rule, theirs), { show: theirs, seed: theirs, seedAt: 0, clash: false });
});

test("the editor's own save coming back is not an outside change", () => {
  const saved = rule + 'A';
  const now = rule + 'AB';
  assert.deepEqual(reconcile(rule, now, saved, typing(rule + 'A', now)), { show: null, seed: saved, seedAt: 1, clash: false });
});

test('an outside change to another paragraph joins the typing', () => {
  const mine = rule.replace('it finds you', 'it finds you first');
  const theirs = rule.replace('six', 'five or six');
  const r = reconcile(rule, mine, theirs);
  assert.equal(r.clash, false);
  assert.equal(r.seed, theirs);
  assert.ok(r.show?.includes('five or six') && r.show.includes('finds you first'));
});

test('a change to the same paragraph keeps the writer text and says so', () => {
  const mine = rule.replace('six', 'four');
  const theirs = rule.replace('six', 'five');
  assert.deepEqual(reconcile(rule, mine, theirs), { show: null, seed: theirs, seedAt: 0, clash: true });
});

// Mike, December 13, 2026: typing in a CRPG chapter's page warned of a clash that was the
// page's own save, read back seconds later after the writer had typed on.
test('a save from many keystrokes back is still the editor own', () => {
  const sent = new Handed();
  let doc = rule;
  for (const ch of ' Then the scene opens on the road out of town, and the rain comes down hard.') {
    doc += ch;
    sent.add(doc);
  }
  const saved = rule + ' Then the';
  const r = reconcile(rule, doc, saved, sent);
  assert.equal(r.clash, false);
  assert.equal(r.show, null);
  assert.equal(r.seed, saved);
});

test('a save that ended on an empty line comes back without it and is still the editor own', () => {
  const para = 'Roll for trouble.\n\nThe next paragraph.\n\n';
  const sent = typing(para, para + 'And', para + 'And on');
  const filed = 'Roll for trouble.\n\nThe next paragraph.';
  const r = reconcile('Roll for trouble.\n', para + 'And on', filed, sent);
  assert.equal(r.clash, false);
  assert.equal(r.show, null);
  assert.equal(r.seed, filed);
});

test('an older save arriving after a newer one leaves the newer seed', () => {
  const sent = typing(rule + 'A', rule + 'AB', rule + 'ABC');
  const newer = reconcile(rule, rule + 'ABCD', rule + 'ABC', sent);
  assert.equal(newer.seedAt, 3);
  const older = reconcile(newer.seed, rule + 'ABCD', rule + 'A', sent, newer.seedAt);
  assert.deepEqual(older, { show: null, seed: rule + 'ABC', seedAt: 3, clash: false });
});

test('a real outside change after the editor own saves is still caught', () => {
  const sent = typing(rule + 'A', rule + 'AB');
  const theirs = (rule + 'A').replace('six', 'five');
  const r = reconcile(rule + 'A', rule + 'AB', theirs, sent, 1);
  assert.equal(r.clash, false);
  assert.ok(r.show?.includes('five') && r.show.endsWith('AB'));
  // An echo of the editor's own save from before that change is old news.
  assert.equal(reconcile(r.seed, r.show!, rule + 'A', sent, r.seedAt).show, null);
  assert.equal(reconcile(r.seed, r.show!, rule + 'A', sent, r.seedAt).seed, theirs);
});

test('a long session forgets only its oldest texts', () => {
  const sent = new Handed(10);
  for (let i = 0; i < 20; i++) sent.add(`text ${i}`);
  assert.equal(sent.when('text 0'), 0);
  assert.equal(sent.when('text 19'), 20);
});
