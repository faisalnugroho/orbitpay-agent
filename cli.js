#!/usr/bin/env node
'use strict';
/**
 * OrbitPay Agent CLI — budget-capped payments for autonomous agents on Stellar.
 *
 *   node cli.js init                 create + fund a testnet agent wallet
 *   node cli.js balance              show agent wallet balance
 *   node cli.js pay <to> <xlm> <memo>  pay if policy allows, else block + log
 *   node cli.js audit                print the audit log
 *   node cli.js demo                 full end-to-end demo on testnet
 */
const fs = require('fs');
const path = require('path');
const { createKeypair, fundWithFriendbot, getBalance, pay, readAuditLog } = require('./src/agentpay');

const ROOT = __dirname;
const WALLET_PATH = path.join(ROOT, '.wallet.json'); // gitignored, testnet only
const POLICY_PATH = path.join(ROOT, 'policy.json');
const AUDIT_PATH = path.join(ROOT, 'audit-log.jsonl');

function loadWallet() {
  if (!fs.existsSync(WALLET_PATH)) throw new Error('no wallet yet — run: node cli.js init');
  return JSON.parse(fs.readFileSync(WALLET_PATH, 'utf8'));
}
function loadPolicy() {
  return JSON.parse(fs.readFileSync(POLICY_PATH, 'utf8'));
}

async function init() {
  const kp = createKeypair();
  await fundWithFriendbot(kp.publicKey());
  fs.writeFileSync(WALLET_PATH, JSON.stringify(
    { publicKey: kp.publicKey(), secret: kp.secret(), network: 'testnet' }, null, 2),
    { mode: 0o600 });
  console.log('Agent wallet (testnet):', kp.publicKey());
  console.log('Balance:', await getBalance(kp.publicKey()), 'XLM');
  console.log('Secret saved to .wallet.json (gitignored). Never use this wallet on mainnet.');
}

async function demo() {
  console.log('== OrbitPay Agent demo (Stellar testnet) ==');
  const agent = createKeypair();
  const service = createKeypair(); // e.g. an API the agent pays for
  await fundWithFriendbot(agent.publicKey());
  await fundWithFriendbot(service.publicKey());
  console.log('Agent wallet:  ', agent.publicKey());
  console.log('Service wallet:', service.publicKey());

  const policy = { perTxCapXlm: 5, dailyCapXlm: 12, allowlist: [service.publicKey()], requireMemo: true };
  console.log('Policy:', JSON.stringify(policy));
  const auditPath = path.join(ROOT, 'demo-audit-log.jsonl');
  if (fs.existsSync(auditPath)) fs.unlinkSync(auditPath);
  const base = { secret: agent.secret(), policy, auditLogPath: auditPath };

  const attempts = [
    { label: 'pay 3 XLM for API credits (allowed)', to: service.publicKey(), amountXlm: 3, memo: 'api credits' },
    { label: 'pay 50 XLM (over per-tx cap)', to: service.publicKey(), amountXlm: 50, memo: 'big purchase' },
    { label: 'pay 1 XLM to a stranger (not allowlisted)', to: createKeypair().publicKey(), amountXlm: 1, memo: 'who dis' },
    { label: 'pay 5 XLM (allowed)', to: service.publicKey(), amountXlm: 5, memo: 'more credits' },
    { label: 'pay 5 XLM again (daily cap: 3+5+5 > 12)', to: service.publicKey(), amountXlm: 5, memo: 'even more' },
  ];
  for (const a of attempts) {
    const r = await pay({ ...base, to: a.to, amountXlm: a.amountXlm, memo: a.memo });
    console.log(`- ${a.label}: ${r.status}${r.txHash ? ' tx=' + r.txHash : ' (' + r.reason + ')'}`);
  }
  console.log('Agent balance now:  ', await getBalance(agent.publicKey()), 'XLM');
  console.log('Service balance now:', await getBalance(service.publicKey()), 'XLM');
  console.log('Audit log:', auditPath);
}

async function main() {
  const [cmd, ...args] = process.argv.slice(2);
  if (cmd === 'init') return init();
  if (cmd === 'demo') return demo();
  if (cmd === 'balance') {
    const w = loadWallet();
    console.log(w.publicKey, await getBalance(w.publicKey), 'XLM');
    return;
  }
  if (cmd === 'pay') {
    const [to, amount, ...memoParts] = args;
    const w = loadWallet();
    const r = await pay({
      secret: w.secret, to, amountXlm: Number(amount),
      memo: memoParts.join(' '), policy: loadPolicy(), auditLogPath: AUDIT_PATH,
    });
    console.log(r.status === 'paid' ? `paid, tx=${r.txHash}` : `blocked: ${r.reason}`);
    return;
  }
  if (cmd === 'audit') {
    for (const e of readAuditLog(AUDIT_PATH)) console.log(JSON.stringify(e));
    return;
  }
  console.log('Usage: node cli.js <init|balance|pay <to> <xlm> <memo>|audit|demo>');
}
main().catch((e) => { console.error('Error:', e.message); process.exit(1); });
