'use strict';
/**
 * Budget policy for an autonomous payment agent.
 * Pure logic, no network: every payment the agent wants to make is checked
 * against the policy and the audit log of payments already made today.
 */

function toStroops(xlm) {
  // 1 XLM = 10^7 stroops. Work in integer stroops to avoid float drift.
  return Math.round(Number(xlm) * 1e7);
}

function startOfUtcDay(date) {
  const d = new Date(date);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

/**
 * @param {object} policy
 * @param {number} policy.perTxCapXlm   max XLM for a single payment
 * @param {number} policy.dailyCapXlm   max XLM per UTC day
 * @param {string[]} [policy.allowlist] recipient public keys; empty = anyone
 * @param {boolean} [policy.requireMemo]
 * @param {object} payment { to, amountXlm, memo }
 * @param {Array} auditLog entries { at (ISO), to, amountXlm, txHash, status }
 * @param {Date} [now]
 * @returns {{ok:true} | {ok:false, reason:string}}
 */
function checkPayment(policy, payment, auditLog = [], now = new Date()) {
  const amount = Number(payment.amountXlm);
  if (!payment.to || typeof payment.to !== 'string') {
    return { ok: false, reason: 'missing recipient' };
  }
  if (!Number.isFinite(amount) || amount <= 0) {
    return { ok: false, reason: 'amount must be a positive number' };
  }
  if (policy.requireMemo && !payment.memo) {
    return { ok: false, reason: 'memo is required by policy' };
  }
  if (Array.isArray(policy.allowlist) && policy.allowlist.length > 0 &&
      !policy.allowlist.includes(payment.to)) {
    return { ok: false, reason: 'recipient is not on the allowlist' };
  }
  if (toStroops(amount) > toStroops(policy.perTxCapXlm)) {
    return { ok: false, reason: `amount ${amount} XLM exceeds per-transaction cap ${policy.perTxCapXlm} XLM` };
  }
  const dayStart = startOfUtcDay(now);
  const spentTodayStroops = auditLog
    .filter((e) => e.status === 'paid' && new Date(e.at).getTime() >= dayStart)
    .reduce((sum, e) => sum + toStroops(e.amountXlm), 0);
  if (spentTodayStroops + toStroops(amount) > toStroops(policy.dailyCapXlm)) {
    const spent = spentTodayStroops / 1e7;
    return { ok: false, reason: `daily cap reached: already spent ${spent} XLM today, cap is ${policy.dailyCapXlm} XLM` };
  }
  return { ok: true };
}

module.exports = { checkPayment, toStroops };
