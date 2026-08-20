const defaultEndpoints = {
  "mainnet-beta": [
    "https://solana-rpc.publicnode.com",
    "https://api.mainnet-beta.solana.com",
  ],
  devnet: [
    "https://solana-devnet-rpc.publicnode.com",
    "https://api.devnet.solana.com",
  ],
};

const TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const RECENT_KEY = "wallet-pulse-recent-wallets";
const $ = (id) => document.getElementById(id);
const network = $("network");
const address = $("address");
const load = $("load");
const refresh = $("refresh");
const status = $("status");
let currentWallet = "";
let requestSequence = 0;
let toastTimer;

function short(value, start = 6, end = 4) {
  return value && value.length > start + end ? `${value.slice(0, start)}...${value.slice(-end)}` : value || "-";
}

function networkName(value = network.value) {
  return value === "devnet" ? "Devnet" : "Mainnet";
}

function setText(id, value) {
  $(id).textContent = value;
}

function setStatus(message, tone = "idle") {
  setText("status-text", message);
  status.dataset.tone = tone;
}

function setNetworkLabels() {
  const label = networkName().toUpperCase();
  setText("network-pill", label);
  setText("activity-network", label);
  setText("token-network", label);
  setText("address-network", `${networkName()} public key`);
}

async function rpc(method, params, selectedNetwork, signal) {
  const request = { jsonrpc: "2.0", id: Date.now(), method, params };
  const config = window.WALLET_PULSE_CONFIG || {};
  if (config.proxy) {
    try {
      const response = await fetch(config.proxy, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ network: selectedNetwork, request }),
        signal,
      });
      const body = await response.json();
      if (!response.ok || body.error) throw new Error(body.error?.message || `HTTP ${response.status}`);
      return body.result;
    } catch (error) {
      if (error.name === "AbortError") throw error;
    }
  }
  const configured = config.endpoints?.[selectedNetwork];
  const configuredList = Array.isArray(configured) ? configured : [configured];
  const endpointList = [...new Set([...configuredList, ...defaultEndpoints[selectedNetwork]].filter(Boolean))];
  for (const endpoint of endpointList) {
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(request),
        signal,
      });
      let body;
      try {
        body = await response.json();
      } catch {
        throw new Error("unreadable response");
      }
      if (!response.ok || body.error) throw new Error(body.error?.message || `HTTP ${response.status}`);
      return body.result;
    } catch (error) {
      if (error.name === "AbortError") throw error;
    }
  }
  throw new Error("RPC unavailable. Configure a dedicated RPC or try another network.");
}

function formatSol(lamports) {
  return `${(lamports / 1e9).toLocaleString(undefined, { maximumFractionDigits: 4 })} SOL`;
}

function formatTime(blockTime) {
  if (!blockTime) return "Pending time";
  return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(blockTime * 1000));
}

function formatAge(blockTime) {
  if (!blockTime) return "Pending";
  const minutes = Math.max(0, Math.floor((Date.now() - blockTime * 1000) / 60000));
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

function explorerUrl(kind, value, selectedNetwork = network.value) {
  const cluster = selectedNetwork === "devnet" ? "?cluster=devnet" : "";
  return `https://explorer.solana.com/${kind}/${value}${cluster}`;
}

function makeElement(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function setLoading(loading) {
  load.disabled = loading;
  refresh.disabled = loading;
  load.classList.toggle("is-loading", loading);
  $("live-dot").dataset.state = loading ? "loading" : "ready";
}

function renderEmpty(containerId, icon, title, copy) {
  const container = $(containerId);
  container.replaceChildren();
  const item = makeElement("li", "empty-state");
  item.append(makeElement("span", "empty-icon", icon));
  const content = makeElement("span");
  content.append(makeElement("strong", "", title), makeElement("small", "", copy));
  item.append(content);
  container.append(item);
}

function renderTransactions(transactions, selectedNetwork) {
  const container = $("transactions");
  container.replaceChildren();
  if (!transactions.length) {
    renderEmpty("transactions", "◌", "No recent transactions", "No confirmed signatures were found for this address.");
    return;
  }
  transactions.forEach((transaction) => {
    const item = makeElement("li");
    const signature = makeElement("a", "signature", short(transaction.signature));
    signature.href = explorerUrl("tx", transaction.signature, selectedNetwork);
    signature.target = "_blank";
    signature.rel = "noreferrer";
    signature.title = transaction.signature;
    const detail = makeElement("span", "transaction-detail");
    const state = makeElement("span", transaction.err ? "tx-status failed" : "tx-status", transaction.err ? "Failed" : "Confirmed");
    detail.append(state, makeElement("time", "", `${formatTime(transaction.blockTime)} · ${formatAge(transaction.blockTime)}`));
    item.append(signature, detail);
    container.append(item);
  });
}

function renderTokens(tokenAccounts, selectedNetwork) {
  const container = $("tokens");
  container.replaceChildren();
  const visibleTokens = tokenAccounts.filter((item) => item.account.data.parsed.info.tokenAmount.uiAmount !== 0);
  if (!visibleTokens.length) {
    renderEmpty("tokens", "◇", "No non-zero SPL holdings", "This wallet has no token balances to display.");
    return 0;
  }
  visibleTokens.sort((a, b) => Number(b.account.data.parsed.info.tokenAmount.uiAmount || 0) - Number(a.account.data.parsed.info.tokenAmount.uiAmount || 0));
  visibleTokens.slice(0, 12).forEach((item) => {
    const info = item.account.data.parsed.info;
    const amount = info.tokenAmount.uiAmountString ?? info.tokenAmount.amount;
    const row = makeElement("li");
    const mint = makeElement("a", "mint", short(info.mint, 8, 6));
    mint.href = explorerUrl("address", info.mint, selectedNetwork);
    mint.target = "_blank";
    mint.rel = "noreferrer";
    mint.title = info.mint;
    const balance = makeElement("span", "token-balance");
    balance.append(makeElement("strong", "", amount), makeElement("small", "", `${info.tokenAmount.decimals} decimals`));
    row.append(mint, balance);
    container.append(row);
  });
  if (visibleTokens.length > 12) container.append(makeElement("li", "list-note", `Showing 12 of ${visibleTokens.length} non-zero accounts`));
  return visibleTokens.length;
}

function renderOverview(wallet, data, selectedNetwork) {
  const { balance, transactions, tokenAccounts } = data;
  const nonZeroTokenCount = renderTokens(tokenAccounts, selectedNetwork);
  setText("balance", formatSol(balance.value));
  setText("balance-sub", `${balance.value.toLocaleString()} lamports`);
  setText("token-count", nonZeroTokenCount.toString());
  setText("token-count-sub", tokenAccounts.length === nonZeroTokenCount ? "Non-zero SPL accounts" : `${tokenAccounts.length} total accounts found`);
  setText("tx-count", transactions.length.toString());
  setText("tx-count-sub", transactions.length === 8 ? "Latest 8 signatures found" : "Latest signatures found");
  const latest = transactions[0]?.blockTime;
  setText("last-seen", formatAge(latest));
  setText("last-seen-sub", latest ? formatTime(latest) : "No timestamp available");
  setText("address-stat", short(wallet, 12, 10));
  $("address-stat").title = wallet;
  const explorer = $("explorer-address");
  explorer.href = explorerUrl("address", wallet, selectedNetwork);
  explorer.hidden = false;
  renderTransactions(transactions, selectedNetwork);
  setText("insight-title", latest ? `Last movement ${formatAge(latest)}.` : "No confirmed movement yet.");
  setText("insight-copy", nonZeroTokenCount ? `${nonZeroTokenCount} non-zero SPL ${nonZeroTokenCount === 1 ? "holding" : "holdings"} sit alongside this wallet's SOL balance.` : "This address currently shows SOL activity without non-zero SPL holdings.");
}

function getRecent() {
  try { return JSON.parse(localStorage.getItem(RECENT_KEY) || "[]"); } catch { return []; }
}

function saveRecent(wallet) {
  const wallets = [wallet, ...getRecent().filter((item) => item !== wallet)].slice(0, 4);
  localStorage.setItem(RECENT_KEY, JSON.stringify(wallets));
  renderRecent(wallets);
}

function renderRecent(wallets = getRecent()) {
  const wrapper = $("recent-wrap");
  const list = $("recent-list");
  list.replaceChildren();
  wrapper.hidden = !wallets.length;
  wallets.forEach((wallet) => {
    const button = makeElement("button", "recent-item", short(wallet, 5, 4));
    button.type = "button";
    button.title = wallet;
    button.addEventListener("click", () => { address.value = wallet; loadPulse(); });
    list.append(button);
  });
}

function showToast(message) {
  const toast = $("toast");
  toast.textContent = message;
  toast.classList.add("is-visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("is-visible"), 2400);
}

async function copyShareLink() {
  const wallet = address.value.trim();
  if (!wallet) { showToast("Inspect a wallet before sharing."); return; }
  const shareUrl = new URL(window.location.href);
  shareUrl.search = new URLSearchParams({ address: wallet, cluster: network.value }).toString();
  try { await navigator.clipboard.writeText(shareUrl.toString()); showToast("Share link copied."); } catch { showToast("Copy was blocked by the browser."); }
}

async function connectWallet() {
  if (!window.solana?.connect) { showToast("No injected Solana wallet found."); return; }
  try {
    const response = await window.solana.connect();
    if (response.publicKey) { address.value = response.publicKey.toString(); await loadPulse(); }
  } catch (error) { setStatus(`Wallet connection cancelled: ${error.message || "No wallet selected."}`, "error"); }
}

async function loadPulse() {
  const wallet = address.value.trim();
  if (!wallet) { setStatus("Enter a public Solana address first.", "error"); address.focus(); return; }
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(wallet)) { setStatus("That does not look like a valid Solana address.", "error"); return; }
  const selectedNetwork = network.value;
  const sequence = ++requestSequence;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  currentWallet = wallet;
  setLoading(true);
  setStatus(`Reading ${networkName(selectedNetwork).toLowerCase()} public data...`, "loading");
  try {
    const [balance, transactions, tokenAccounts] = await Promise.all([
      rpc("getBalance", [wallet, { commitment: "confirmed" }], selectedNetwork, controller.signal),
      rpc("getSignaturesForAddress", [wallet, { limit: 8, commitment: "confirmed" }], selectedNetwork, controller.signal),
      rpc("getTokenAccountsByOwner", [wallet, { programId: TOKEN_PROGRAM }, { encoding: "jsonParsed", commitment: "confirmed" }], selectedNetwork, controller.signal),
    ]);
    if (sequence !== requestSequence) return;
    renderOverview(wallet, { balance, transactions, tokenAccounts: tokenAccounts.value }, selectedNetwork);
    saveRecent(wallet);
    setText("last-updated", `Updated ${new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).format(new Date())}`);
    setStatus(`Loaded ${short(wallet)} on ${networkName(selectedNetwork)}.`, "success");
  } catch (error) {
    if (sequence !== requestSequence) return;
    const message = error.name === "AbortError" ? "The RPC request timed out. Try again." : error.message;
    ["balance", "token-count", "tx-count", "last-seen"].forEach((id) => setText(id, "-"));
    setText("balance-sub", "Awaiting wallet"); setText("token-count-sub", "Non-zero SPL accounts"); setText("tx-count-sub", "Latest signatures found"); setText("last-seen-sub", "Latest confirmed signature");
    renderEmpty("transactions", "!", "Could not load activity", "Check the address, network, or try again.");
    renderEmpty("tokens", "!", "Could not load holdings", "The selected RPC endpoint did not respond.");
    setStatus(`Unable to load wallet: ${message}`, "error");
  } finally {
    clearTimeout(timeout);
    if (sequence === requestSequence) setLoading(false);
  }
}

$("clear").addEventListener("click", () => { address.value = ""; currentWallet = ""; $("explorer-address").hidden = true; setStatus("Enter an address to begin."); address.focus(); });
$("share").addEventListener("click", copyShareLink);
$("connect").addEventListener("click", connectWallet);
network.addEventListener("change", () => { setNetworkLabels(); if (currentWallet) loadPulse(); });
load.addEventListener("click", loadPulse);
refresh.addEventListener("click", loadPulse);
address.addEventListener("keydown", (event) => { if (event.key === "Enter") loadPulse(); });

const params = new URLSearchParams(window.location.search);
const sharedAddress = params.get("address");
if (params.get("cluster") === "devnet") network.value = "devnet";
if (sharedAddress) { address.value = sharedAddress; loadPulse(); }
setNetworkLabels();
renderRecent();
