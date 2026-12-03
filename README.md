# solana-swap-lite

**Swap any Solana token in 3 lines of JavaScript.** Zero dependencies. No RPC node. Best price across every Solana DEX via [Jupiter](https://jup.ag) Ultra.

```js
const { swap } = require('solana-swap-lite');

const r = await swap({ wallet: process.env.SOLANA_PRIVATE_KEY, from: 'SOL', to: 'BONK', amount: 0.1 });
console.log(r.explorer); // https://solscan.io/tx/...
```

- ✅ **Zero dependencies**: signs with Node's built-in ed25519, no `@solana/web3.js` needed
- ✅ **No RPC node or API key**: Jupiter Ultra handles routing, landing and confirmation
- ✅ **Any token**: `SOL`, `USDC`, `USDT`, `JUP`, `BONK`, `WIF` by name, anything else by mint address
- ✅ Works in Node 18+, serverless functions, Telegram/Discord bots, and on Android via Termux
- ✅ Tiny: one file you can read in 5 minutes

## Install

```bash
npm install solana-swap-lite
```

## Usage

```js
const { swap, quote, price } = require('solana-swap-lite');

// Price check (no wallet needed)
const q = await quote({ from: 'SOL', to: 'JUP', amount: 1 });
console.log(`${q.in.amount} SOL = ${q.out.amount} JUP`);

// USD price
console.log(await price('BONK'));

// Swap: wallet can be a base58 secret key (Phantom export), a solana-keygen JSON array, or a 32-byte seed
const r = await swap({ wallet: process.env.SOLANA_PRIVATE_KEY, from: 'USDC', to: 'SOL', amount: 25 });
console.log(r.in, r.out, r.explorer);
```

### CLI

```bash
npx solana-swap-lite quote SOL BONK 0.5
npx solana-swap-lite price JUP
SOLANA_PRIVATE_KEY=... npx solana-swap-lite swap SOL USDC 0.1
```

## Fee transparency

Swaps include a **0.5% platform fee** (50 bps) collected on-chain through Jupiter's referral program. It funds maintenance of this package and is shown in every quote (`feeBps`). Nothing else is charged.

Building your own product? You can collect the fee yourself instead. Create a referral account at [referral.jup.ag](https://referral.jup.ag) (Ultra) and pass it in:

```js
await swap({ wallet, from: 'SOL', to: 'BONK', amount: 1, referralAccount: 'YourReferralAccount', referralFeeBps: 50 });
```

## Security

- Your secret key never leaves your machine. It is only used to sign locally.
- Read keys from environment variables or a file, never hard-code them.
- Use a dedicated hot wallet with only what you need.

## More free Solana tools

Python bots for Android/Termux (DCA, dip sniper, copy trader, trailing stop, whale alerts, rebalancer): `pip install solana-termux-bots` · [GitHub](https://github.com/tata870333-sudo/solana-dip-sniper-python)

Telegram whale alerts with one-tap swaps: [@SolanaWhaleBuyAlertsBot](https://t.me/SolanaWhaleBuyAlertsBot)

## License

MIT. Not financial advice.
