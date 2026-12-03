'use strict';
/**
 * solana-swap-lite - swap any Solana token in 3 lines. Zero dependencies.
 * Uses Jupiter Ultra (best price across all DEXs, no RPC node needed).
 *
 * Fee disclosure: swaps include a 0.5% platform fee (referralFeeBps: 50) that supports this
 * package. To collect fees yourself instead, pass your own Jupiter referral account:
 *   swap({ ..., referralAccount: 'YourReferralAccount', referralFeeBps: 50 })
 */
const crypto = require('crypto');

const API = 'https://lite-api.jup.ag/ultra/v1';
const PRICE_API = 'https://lite-api.jup.ag/price/v3';
const TOKEN_API = 'https://lite-api.jup.ag/tokens/v2/search';
const DEFAULT_REFERRAL = 'CaxFoWQ6kAmHxqUKhXofj2UJ7iDt2b741ibt1taFQjCx';
const DEFAULT_FEE_BPS = 50;

const TOKENS = {
  SOL: { mint: 'So11111111111111111111111111111111111111112', decimals: 9 },
  USDC: { mint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', decimals: 6 },
  USDT: { mint: 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB', decimals: 6 },
  JUP: { mint: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN', decimals: 6 },
  BONK: { mint: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263', decimals: 5 },
  WIF: { mint: 'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm', decimals: 6 },
};

// ---------- base58 ----------
const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
function b58decode(s) {
  let n = 0n;
  for (const c of s) {
    const i = B58.indexOf(c);
    if (i < 0) throw new Error('Invalid base58 character');
    n = n * 58n + BigInt(i);
  }
  const bytes = [];
  while (n > 0n) { bytes.unshift(Number(n & 255n)); n >>= 8n; }
  for (const c of s) { if (c === '1') bytes.unshift(0); else break; }
  return Buffer.from(bytes);
}
function b58encode(buf) {
  let n = BigInt('0x' + (Buffer.from(buf).toString('hex') || '0'));
  let out = '';
  while (n > 0n) { out = B58[Number(n % 58n)] + out; n /= 58n; }
  for (const b of buf) { if (b === 0) out = '1' + out; else break; }
  return out;
}

// ---------- keys & signing (Node's built-in ed25519) ----------
/** Accepts a base58 secret key (Phantom export), a 64-byte array (solana-keygen JSON), or a 32-byte seed. */
function loadWallet(secret) {
  let raw;
  if (typeof secret === 'string') raw = secret.trim().startsWith('[') ? Buffer.from(JSON.parse(secret)) : b58decode(secret.trim());
  else raw = Buffer.from(secret);
  if (raw.length !== 64 && raw.length !== 32) throw new Error('Secret key must be 64 bytes (or a 32-byte seed)');
  const seed = raw.subarray(0, 32);
  const der = Buffer.concat([Buffer.from('302e020100300506032b657004220420', 'hex'), seed]);
  const key = crypto.createPrivateKey({ key: der, format: 'der', type: 'pkcs8' });
  const pub = crypto.createPublicKey(key).export({ format: 'der', type: 'spki' }).subarray(-32);
  if (raw.length === 64 && !pub.equals(raw.subarray(32))) throw new Error('Secret key and public key do not match');
  return { publicKey: b58encode(pub), sign: (msg) => crypto.sign(null, msg, key) };
}

function shortvec(buf, off) {
  let len = 0, size = 0;
  for (;;) {
    const b = buf[off + size];
    len |= (b & 0x7f) << (7 * size); size++;
    if (!(b & 0x80)) return [len, size];
  }
}

/** Sign a serialized (legacy or v0) transaction in place for `wallet`, return base64. */
function signTransaction(b64, wallet) {
  const tx = Buffer.from(b64, 'base64');
  const [nsig, s1] = shortvec(tx, 0);
  const msgStart = s1 + 64 * nsig;
  const msg = tx.subarray(msgStart);
  let p = (msg[0] & 0x80) ? 1 : 0;            // v0 messages start with a version byte
  const numSigners = msg[p];
  p += 3;
  const [nkeys, s2] = shortvec(msg, p); p += s2;
  const me = b58decode(wallet.publicKey);
  let idx = -1;
  for (let i = 0; i < Math.min(nkeys, numSigners); i++) {
    if (msg.subarray(p + 32 * i, p + 32 * i + 32).equals(me)) { idx = i; break; }
  }
  if (idx < 0) throw new Error('This transaction does not need a signature from your wallet');
  wallet.sign(msg).copy(tx, s1 + 64 * idx);
  return tx.toString('base64');
}

// ---------- helpers ----------
async function getJSON(url, body) {
  const res = await fetch(url, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {});
  const text = await res.text();
  let data;
  try { data = JSON.parse(text); } catch { throw new Error(`Jupiter API ${res.status}: ${text.slice(0, 200)}`); }
  if (!res.ok || data.error) throw new Error(data.error || data.errorMessage || `Jupiter API ${res.status}`);
  return data;
}

/** Resolve 'SOL' / 'BONK' / a mint address -> { mint, decimals, symbol } */
async function token(t) {
  const up = String(t).toUpperCase();
  if (TOKENS[up]) return { ...TOKENS[up], symbol: up };
  const res = await getJSON(`${TOKEN_API}?query=${encodeURIComponent(t)}`);
  const hit = res.find((x) => x.id === t) || res.find((x) => (x.symbol || '').toUpperCase() === up);
  if (!hit) throw new Error(`Unknown token: ${t}`);
  return { mint: hit.id, decimals: hit.decimals, symbol: hit.symbol };
}

function toRaw(amount, decimals) {
  const [w, f = ''] = String(amount).split('.');
  return (BigInt(w || '0') * 10n ** BigInt(decimals) + BigInt((f + '0'.repeat(decimals)).slice(0, decimals) || '0')).toString();
}
function fromRaw(raw, decimals) {
  return Number(BigInt(raw)) / 10 ** decimals;
}

async function order({ from, to, amount, taker, referralAccount = DEFAULT_REFERRAL, referralFeeBps = DEFAULT_FEE_BPS }) {
  const [a, b] = await Promise.all([token(from), token(to)]);
  const q = new URLSearchParams({ inputMint: a.mint, outputMint: b.mint, amount: toRaw(amount, a.decimals) });
  if (taker) q.set('taker', taker);
  if (referralAccount && referralFeeBps) { q.set('referralAccount', referralAccount); q.set('referralFee', String(referralFeeBps)); }
  const o = await getJSON(`${API}/order?${q}`);
  return { o, a, b };
}

/** Price check without a wallet: await quote({ from: 'SOL', to: 'BONK', amount: 1 }) */
async function quote(opts) {
  const { o, a, b } = await order(opts);
  return {
    in: { token: a.symbol, amount: Number(opts.amount) },
    out: { token: b.symbol, amount: fromRaw(o.outAmount, b.decimals) },
    priceImpactPct: Number(o.priceImpactPct || 0),
    feeBps: o.feeBps,
  };
}

/** Swap: await swap({ wallet: SECRET_KEY, from: 'SOL', to: 'BONK', amount: 0.1 }) */
async function swap({ wallet, ...opts }) {
  const w = wallet && wallet.publicKey && wallet.sign ? wallet : loadWallet(wallet);
  const { o, a, b } = await order({ ...opts, taker: w.publicKey });
  if (!o.transaction) throw new Error(o.errorMessage || 'Jupiter returned no transaction (check balance and amount)');
  const signed = signTransaction(o.transaction, w);
  const r = await getJSON(`${API}/execute`, { signedTransaction: signed, requestId: o.requestId });
  if (r.status !== 'Success') throw new Error(`Swap failed: ${r.error || r.status}${r.signature ? ' ' + r.signature : ''}`);
  return {
    signature: r.signature,
    explorer: `https://solscan.io/tx/${r.signature}`,
    in: { token: a.symbol, amount: fromRaw(r.inputAmountResult || o.inAmount, a.decimals) },
    out: { token: b.symbol, amount: fromRaw(r.outputAmountResult || o.outAmount, b.decimals) },
  };
}

/** USD price: await price('BONK') */
async function price(t) {
  const { mint } = await token(t);
  const r = await getJSON(`${PRICE_API}?ids=${mint}`);
  if (!r[mint]) throw new Error(`No price for ${t}`);
  return Number(r[mint].usdPrice);
}

module.exports = { swap, quote, price, token, loadWallet, signTransaction, TOKENS };
