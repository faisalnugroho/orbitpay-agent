'use strict';
const fs = require('fs');
const path = require('path');
const StellarSdk = require('@stellar/stellar-sdk');
const { checkPayment } = require('./policy');

const HORIZON_URL = process.env.STELLAR_HORIZON_URL || 'https://horizon-testnet.stellar.org';
const FRIENDBOT_URL = process.env.STELLAR_FRIENDBOT_URL || 'https://friendbot.stellar.org';
const NETWORK_PASSPHRASE = StellarSdk.Networks.TESTNET;

const server = new StellarSdk.Horizon.Server(HORIZON_URL);

function createKeypair() {
  return StellarSdk.Keypair.random();
}

async function withRetry(fn, tries = 4) {
  let lastErr;
  for (let i = 0; i < tries; i++) {
    try { return await fn(); } catch (e) {
      lastErr = e;
      await new Promise((r) => setTimeout(r, 1500 * (i + 1)));
    }
  }
  throw lastErr;
}

async function fundWithFriendbot(publicKey) {
  return withRetry(async () => {
    const res = await fetch(`${FRIENDBOT_URL}/?addr=${encodeURIComponent(publicKey)}`);
    if (!res.ok) throw new Error(`friendbot failed: HTTP ${res.status}`);
    return res.json();
  });
}

async function getBalance(publicKey) {
  const account = await withRetry(() => server.loadAccount(publicKey));
  const native = account.balances.find((b) => b.asset_type === 'native');
  return native ? native.balance : '0';
}

/**
 * Send a native XLM payment, but only if the budget policy allows it.
 * Blocked payments never reach the network; they are recorded in the audit
 * log with status "blocked" so a human can review what the agent tried.
 */
async function pay({ secret, to, amountXlm, memo, policy, auditLogPath }) {
  const keypair = StellarSdk.Keypair.fromSecret(secret);
  const auditLog = readAuditLog(auditLogPath);
  const verdict = checkPayment(policy, { to, amountXlm, memo }, auditLog);
  const entry = {
    at: new Date().toISOString(),
    from: keypair.publicKey(),
    to,
    amountXlm: Number(amountXlm),
    memo: memo || null,
  };
  if (!verdict.ok) {
    entry.status = 'blocked';
    entry.reason = verdict.reason;
    appendAuditLog(auditLogPath, entry);
    return { status: 'blocked', reason: verdict.reason };
  }

  const account = await withRetry(() => server.loadAccount(keypair.publicKey()));
  const txBuilder = new StellarSdk.TransactionBuilder(account, {
    fee: StellarSdk.BASE_FEE,
    networkPassphrase: NETWORK_PASSPHRASE,
  }).addOperation(StellarSdk.Operation.payment({
    destination: to,
    asset: StellarSdk.Asset.native(),
    amount: Number(amountXlm).toFixed(7),
  })).setTimeout(60);
  if (memo) txBuilder.addMemo(StellarSdk.Memo.text(String(memo).slice(0, 28)));
  const tx = txBuilder.build();
  tx.sign(keypair);
  // Resubmitting the same signed envelope cannot double-pay: the sequence
  // number is consumed once. If a retry is rejected, check by hash first.
  let result;
  try {
    result = await withRetry(() => server.submitTransaction(tx), 3);
  } catch (e) {
    const hash = tx.hash().toString('hex');
    const existing = await withRetry(() => server.transactions().transaction(hash).call()).catch(() => null);
    if (!existing || !existing.successful) throw e;
    result = { hash };
  }
  entry.status = 'paid';
  entry.txHash = result.hash;
  appendAuditLog(auditLogPath, entry);
  return { status: 'paid', txHash: result.hash };
}

function readAuditLog(auditLogPath) {
  if (!auditLogPath || !fs.existsSync(auditLogPath)) return [];
  return fs.readFileSync(auditLogPath, 'utf8')
    .split('\n').filter(Boolean).map((line) => JSON.parse(line));
}

function appendAuditLog(auditLogPath, entry) {
  if (!auditLogPath) return;
  fs.mkdirSync(path.dirname(auditLogPath), { recursive: true });
  fs.appendFileSync(auditLogPath, JSON.stringify(entry) + '\n');
}

module.exports = { createKeypair, fundWithFriendbot, getBalance, pay, readAuditLog, HORIZON_URL };
