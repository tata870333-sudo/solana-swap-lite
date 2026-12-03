#!/usr/bin/env node
'use strict';
const { swap, quote, price } = require('./index.js');

const [cmd, ...args] = process.argv.slice(2);
const usage = `solana-swap-lite - swap Solana tokens from the command line

  quote  <from> <to> <amount>   e.g.  quote SOL BONK 0.5
  price  <token>                e.g.  price JUP
  swap   <from> <to> <amount>   needs SOLANA_PRIVATE_KEY in the environment

Tokens: SOL USDC USDT JUP BONK WIF, or any mint address.
Swaps include a 0.5% platform fee (see README).`;

(async () => {
  try {
    if (cmd === 'quote' && args.length === 3) {
      const q = await quote({ from: args[0], to: args[1], amount: args[2] });
      console.log(`${q.in.amount} ${q.in.token} -> ${q.out.amount} ${q.out.token}  (impact ${q.priceImpactPct.toFixed(3)}%)`);
    } else if (cmd === 'price' && args.length === 1) {
      console.log(`${args[0].toUpperCase()}: $${await price(args[0])}`);
    } else if (cmd === 'swap' && args.length === 3) {
      const key = process.env.SOLANA_PRIVATE_KEY;
      if (!key) throw new Error('Set SOLANA_PRIVATE_KEY first (never paste it into a command; use: read -rsp "Key: " SOLANA_PRIVATE_KEY && export SOLANA_PRIVATE_KEY)');
      const r = await swap({ wallet: key, from: args[0], to: args[1], amount: args[2] });
      console.log(`Swapped ${r.in.amount} ${r.in.token} -> ${r.out.amount} ${r.out.token}\n${r.explorer}`);
    } else {
      console.log(usage);
    }
  } catch (e) {
    console.error('Error:', e.message);
    process.exit(1);
  }
})();
