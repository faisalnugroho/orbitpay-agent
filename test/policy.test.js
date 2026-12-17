'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const { checkPayment } = require('../src/policy');

const policy = {
  perTxCapXlm: 5,
  dailyCapXlm: 12,
  allowlist: ['GRECIPIENT'],
  requireMemo: true,
};
const now = new Date('2026-12-17T12:00:00Z');

test('allows a payment inside all caps', () => {
  assert.deepEqual(
    checkPayment(policy, { to: 'GRECIPIENT', amountXlm: 3, memo: 'api credits' }, [], now),
    { ok: true });
});

test('blocks a payment above the per-transaction cap', () => {
  const v = checkPayment(policy, { to: 'GRECIPIENT', amountXlm: 6, memo: 'x' }, [], now);
  assert.equal(v.ok, false);
  assert.match(v.reason, /per-transaction cap/);
});

test('blocks a recipient not on the allowlist', () => {
  const v = checkPayment(policy, { to: 'GSTRANGER', amountXlm: 1, memo: 'x' }, [], now);
  assert.equal(v.ok, false);
  assert.match(v.reason, /allowlist/);
});

test('blocks when the daily cap would be exceeded', () => {
  const log = [
    { at: '2026-12-17T01:00:00Z', to: 'GRECIPIENT', amountXlm: 5, status: 'paid' },
    { at: '2026-12-17T02:00:00Z', to: 'GRECIPIENT', amountXlm: 5, status: 'paid' },
  ];
  const v = checkPayment(policy, { to: 'GRECIPIENT', amountXlm: 3, memo: 'x' }, log, now);
  assert.equal(v.ok, false);
  assert.match(v.reason, /daily cap/);
});

test('yesterday payments do not count toward today', () => {
  const log = [{ at: '2026-12-16T23:00:00Z', to: 'GRECIPIENT', amountXlm: 12, status: 'paid' }];
  assert.deepEqual(
    checkPayment(policy, { to: 'GRECIPIENT', amountXlm: 5, memo: 'x' }, log, now),
    { ok: true });
});

test('blocked attempts do not consume the daily budget', () => {
  const log = [{ at: '2026-12-17T01:00:00Z', to: 'GRECIPIENT', amountXlm: 12, status: 'blocked' }];
  assert.deepEqual(
    checkPayment(policy, { to: 'GRECIPIENT', amountXlm: 5, memo: 'x' }, log, now),
    { ok: true });
});

test('requires a memo when policy says so', () => {
  const v = checkPayment(policy, { to: 'GRECIPIENT', amountXlm: 1 }, [], now);
  assert.equal(v.ok, false);
  assert.match(v.reason, /memo/);
});

test('rejects zero and negative amounts', () => {
  assert.equal(checkPayment(policy, { to: 'GRECIPIENT', amountXlm: 0, memo: 'x' }, [], now).ok, false);
  assert.equal(checkPayment(policy, { to: 'GRECIPIENT', amountXlm: -1, memo: 'x' }, [], now).ok, false);
});
