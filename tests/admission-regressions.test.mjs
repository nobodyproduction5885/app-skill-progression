import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture, issuer, event, accept, xp, throwsCode } from './helpers.mjs';

function skill(issuerId, id, version = 1) {
  return { id, version, kind: 'skill', title: 'Controlled practice', description: '', aliases: [], tags: [], status: 'active', issuer_id: issuerId, evidence_expectation: '' };
}
function catalog(issuerId, definition, revision = 1) {
  return { format: 'nobodyworld.skill-progression.catalog', schema_version: 1, issuer_id: issuerId, revision, definitions: [definition], icons: [] };
}

test('a nested issuer cannot take over another issuer definition at a newer version', t => {
  const f = fixture(t);
  f.exec('catalog.import', { catalog: catalog('publisher', skill('publisher', 'publisher/team/skill')) });
  const before = f.s.revision();
  assert.throws(() => f.exec('catalog.import', { catalog: catalog('publisher/team', skill('publisher/team', 'publisher/team/skill', 2)) }), throwsCode('DEFINITION_OWNER_CONFLICT'));
  assert.equal(f.s.revision(), before);
});

test('the stable definition kind cannot change at a newer version', t => {
  const f = fixture(t);
  f.exec('catalog.import', { catalog: catalog('publisher', skill('publisher', 'publisher/skill')) });
  const changed = { ...skill('publisher', 'publisher/skill', 2), kind: 'track', level_thresholds: [0, 20] };
  assert.throws(() => f.exec('catalog.import', { catalog: catalog('publisher', changed, 2) }), throwsCode('DEFINITION_KIND_CONFLICT'));
});

test('removing catalog authority prevents new awards without erasing history', t => {
  const f = fixture(t); issuer(f);
  const admitted = f.exec('issuer.list').find(x => x.id === 'progression.starter');
  const { revision, ...policy } = admitted;
  f.exec('issuer.configure', { issuer: { ...policy, roles: ['activity'], expected_revision: revision } });
  const intake = accept(f, event(f));
  assert.equal(xp(f), 0);
  assert.ok(intake.review.evaluation.evaluation.reasons.includes('rule-issuer-not-admitted'));
});

test('a pending activity cannot be accepted after its subject binding was replaced', t => {
  const f = fixture(t); issuer(f);
  const binding = f.exec('profile.bind', { profile_id: f.profile.id, authority: 'fixture.people', external_id: 'person-old', reason: 'Controlled mapping.' });
  const ref = { authority: 'fixture.people', id: 'person-old' };
  const activity = event(f, 'identify', { subject: ref, performer: ref });
  const intake = f.exec('activity.submit', { profile_id: f.profile.id, activity });
  f.exec('profile.bind', { profile_id: f.profile.id, authority: ref.authority, external_id: 'person-new', replace_binding_id: binding.binding_id, reason: 'Correct the mapping; preserve the old claim.' });
  assert.throws(() => f.exec('activity.review', { profile_id: f.profile.id, activity_key: intake.activity_key, decision: 'accept', review_kind: 'performance', reason: 'Must not award the previous person.' }), throwsCode('WRONG_SUBJECT'));
  assert.equal(xp(f), 0);
  assert.equal(f.exec('activity.read', { profile_id: f.profile.id, activity_key: intake.activity_key }).state, 'pending');
});

test('stale performer mapping blocks explicit reassessment, not historical readback', t => {
  const f = fixture(t); issuer(f);
  const binding = f.exec('profile.bind', { profile_id: f.profile.id, authority: 'fixture.people', external_id: 'person-old', reason: 'Controlled mapping.' });
  const activity = event(f, 'identify', { performer: { authority: 'fixture.people', id: 'person-old' } });
  const intake = accept(f, activity);
  const effect = f.exec('awards.list', { profile_id: f.profile.id }).find(x => x.kind === 'grant');
  f.exec('awards.revoke', { profile_id: f.profile.id, effect_id: effect.id, reason: 'Controlled reversal.' });
  f.exec('profile.bind', { profile_id: f.profile.id, authority: 'fixture.people', external_id: 'person-new', replace_binding_id: binding.binding_id, reason: 'A different performer.' });
  const result = f.exec('rules.apply', { profile_id: f.profile.id, activity_key: intake.activity_key, rule_id: effect.rule_id, version: 1, reassess: true, reason: 'Attempt a stale replay.' });
  assert.equal(result.effect, null);
  assert.ok(result.evaluation.reasons.includes('performer-mapping-changed'));
  assert.equal(xp(f), 0);
  assert.equal(f.exec('awards.list', { profile_id: f.profile.id }).length, 2);
});

test('same owner and kind can publish an ordinary new immutable revision', t => {
  const f = fixture(t);
  f.exec('catalog.import', { catalog: catalog('publisher', skill('publisher', 'publisher/skill')) });
  const updated = { ...skill('publisher', 'publisher/skill', 2), title: 'Revised display title' };
  const result = f.exec('catalog.import', { catalog: catalog('publisher', updated, 2) });
  assert.equal(result.status, 'candidate');
  assert.equal(f.s.one('SELECT COUNT(*) n FROM definitions WHERE id=?', 'publisher/skill').n, 2);
});

test('reinstating explicit catalog authority allows deliberate evaluation of a held activity', t => {
  const f = fixture(t); issuer(f);
  const admitted = f.exec('issuer.list').find(x => x.id === 'progression.starter');
  const { revision, ...policy } = admitted;
  const removed = f.exec('issuer.configure', { issuer: { ...policy, roles: ['activity'], expected_revision: revision } });
  const intake = accept(f, event(f)); assert.equal(xp(f), 0);
  const { revision: next, ...withoutRevision } = removed;
  f.exec('issuer.configure', { issuer: { ...withoutRevision, roles: ['catalog'], expected_revision: next } });
  f.exec('rules.apply', { profile_id: f.profile.id, activity_key: intake.activity_key, rule_id: 'progression.starter/identify', version: 1, reason: 'Authority restored and explicitly evaluated.' });
  f.restart(); assert.equal(xp(f), 25);
});
