# OrbitPay Agent

**Budget-capped Stellar payments for autonomous AI agents.**

AI agents are starting to pay for things themselves — API credits, data,
compute, other agents' services. Handing an agent a raw wallet is handing it
an unlimited credit card: one bug, one prompt injection, one runaway loop,
and the balance is gone.

OrbitPay Agent is a small payment layer that sits between the agent and its
Stellar wallet. The human sets a policy once; every payment the agent tries
to make is checked against it *before* anything reaches the network:

- **Per-transaction cap** — no single payment above X XLM
- **Daily cap** — total spend per UTC day, tracked from the audit log
- **Recipient allowlist** — the agent can only pay approved services
- **Memo required** — every payment must say what it was for
- **Audit log** — every attempt, paid or blocked, is appended to a JSONL log
  a human can review. Blocked payments never reach the network.

Payments settle on Stellar in seconds for a fraction of a cent, which is
what makes per-call agent payments practical.

## Who it is for

Builders giving an AI agent a wallet: coding agents buying API credits,
research agents paying for data, multi-agent systems where agents pay each
other for work. The policy file is the human's leash; the audit log is the
receipt.

## Run it (Stellar testnet, no real funds)

```bash
npm install
npm run demo   # end-to-end demo: creates + funds testnet wallets, runs 5 payment attempts
npm test       # policy unit tests (8 tests)
```

The demo creates an agent wallet and a service wallet on testnet (funded by
friendbot), sets a policy of 5 XLM per transaction / 12 XLM per day /
service-only allowlist, then attempts five payments: two are paid on-chain,
three are blocked (over per-tx cap, non-allowlisted recipient, daily cap).

### Use it as a CLI

```bash
node cli.js init                      # create + fund a testnet agent wallet
node cli.js balance                   # show balance
node cli.js pay <G...> 3 "api credits"  # pay if policy.json allows it
node cli.js audit                     # print the audit log
```

Edit `policy.json` to set your caps and allowlist.

### Use it as a library

```js
const { pay } = require('./src/agentpay');

const result = await pay({
  secret: process.env.AGENT_SECRET,       // testnet secret for the demo
  to: 'G...',                              // recipient public key
  amountXlm: 3,
  memo: 'api credits',
  policy: { perTxCapXlm: 5, dailyCapXlm: 12, allowlist: ['G...'], requireMemo: true },
  auditLogPath: './audit-log.jsonl',
});
// result: { status: 'paid', txHash } or { status: 'blocked', reason }
```

## Proof it runs (testnet, 17 Dec 2026)

- Agent wallet: `GD3JJH75UA2EP4H3CVIYXR7TAWT5F4IHJZEP3T22VTSZU2K73RT2UCGN`
- Service wallet: `GDUVQUZIZ3AFJP2RACFBCJYJBPL7NU67U5PFNMINVZKRUESRQD2JBBBQ`
- Paid 3 XLM, memo "api credits": tx
  [`acc944db7a61f6f7fcd285c71838419be9b8d54f3e457ad8f83e6f1b3e5158ab`](https://stellar.expert/explorer/testnet/tx/acc944db7a61f6f7fcd285c71838419be9b8d54f3e457ad8f83e6f1b3e5158ab)
- Paid 5 XLM, memo "more credits": tx
  [`6959fe7f3193e50c4ed0cd910ace3ebd91de9119df79ae7683c0468788b72032`](https://stellar.expert/explorer/testnet/tx/6959fe7f3193e50c4ed0cd910ace3ebd91de9119df79ae7683c0468788b72032)
- Blocked in the same run: 50 XLM (per-tx cap), 1 XLM to a non-allowlisted
  address, and a third 5 XLM payment that would break the 12 XLM daily cap.
  All five attempts are in the demo audit log.

## Honest limitations

- **Testnet only for now.** The policy logic is network-agnostic, but the
  demo and CLI are wired to testnet + friendbot. Mainnet needs a funded
  wallet and a deliberate config change; that switch is intentionally not
  one flag flip away in this version.
- **Native XLM only.** No issued assets / stablecoins yet (USDC on Stellar
  is the obvious next step for agent payments).
- **Policy is enforced client-side.** It protects against a buggy or
  manipulated agent using this library, not against someone who extracts
  the secret key. A stronger version would use Stellar multisig / signer
  weights so the cap is enforced by the network.
- Audit log is a local JSONL file; no database, no multi-process locking.

## Built during Stellar Hacks: Full Orbit

Built 17 December 2026 for the Stellar Hacks: Full Orbit hackathon.
Node.js + `@stellar/stellar-sdk`, Horizon testnet, friendbot funding.
MIT license.
