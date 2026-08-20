# Solana Wallet Pulse

Wallet Pulse is a static, read-only MVP for turning a public Solana wallet address into a compact activity snapshot.

## Included

- Mainnet and Devnet RPC switching
- SOL balance and lamport detail
- Recent confirmed signatures with success state, time, and Explorer links
- Non-zero SPL holdings with mint links, decimals, and account count
- Injected wallet connection for address discovery only
- Shareable links with address and network query parameters
- Recent address shortcuts stored locally in the browser
- Responsive dashboard layout with loading, empty, timeout, and error states

The app never requests a signature, reads private keys, or submits transactions. It uses the selected public Solana JSON-RPC endpoint directly from the browser.

## RPC configuration

`app.js` first tries the same-origin `/api/rpc` proxy, then the endpoints in `rpc-config.js`, and finally public Mainnet or Devnet endpoints. The included Vercel function keeps a dedicated RPC key on the server:

```text
SOLANA_RPC_MAINNET=https://your-private-mainnet-rpc-url
SOLANA_RPC_DEVNET=https://your-private-devnet-rpc-url
```

Set those environment variables in the hosting provider before a public submission. If you do not need the proxy, set `proxy` to an empty string in `rpc-config.js` and add a browser-safe dedicated RPC URL instead:

```js
window.WALLET_PULSE_CONFIG = {
  endpoints: {
    "mainnet-beta": ["https://your-rpc-provider.example/mainnet"],
    devnet: ["https://your-rpc-provider.example/devnet"],
  },
};
```

Do not commit private API keys. The proxy is intended to keep private RPC URLs server-side.

## Run locally

Serve this directory with any static file server, then open the printed local URL:

```sh
npx serve .
```

The public RPC endpoints are rate-limited. For production, prefer the included `/api/rpc` proxy with server-side RPC environment variables.

## Deploy

This is a static site with one optional Vercel serverless function. Import the folder into Vercel, add the two RPC environment variables, and deploy. `vercel.json` adds clean URLs and basic security headers. A static-only host still works through the direct RPC fallbacks. After deployment, verify both network selectors, one known active wallet, Explorer links, and the share URL before submitting.

## Submission checklist

- Public deployment URL opens without a build step
- Dedicated RPC endpoint is configured and tested from the deployed origin
- Mainnet and Devnet lookups both return data or a clear empty state
- A short demo shows address lookup, activity, token holdings, and Explorer links
- Grant scope, milestones, budget, and proof links match the current MVP
