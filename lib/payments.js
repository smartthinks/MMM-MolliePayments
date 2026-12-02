"use strict";

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const messages = require("../translations/nl.json");

function paymentError(code, params = {}) {
  const message = (messages[code] || messages.MOLLIE_ERROR_UNKNOWN)
    .replace(/\{(\w+)\}/g, (match, key) => String(params[key] ?? match));
  return Object.assign(new Error(message), { code, params });
}

function errorDetails(error) {
  return { code: messages[error?.code] ? error.code : "MOLLIE_ERROR_UNKNOWN", params: error?.params || {} };
}

function parseAccounts(config) {
  const accounts = config?.accounts || (config?.apiKey ? [{ name: "Mollie", apiKey: config.apiKey }] : null);
  if (!Array.isArray(accounts) || accounts.length < 1 || accounts.length > 10) {
    throw paymentError("MOLLIE_ERROR_ACCOUNTS");
  }
  return accounts.map((account, index) => {
    if (typeof account?.name !== "string" || !account.name.trim() || account.name.length > 80 ||
        typeof account.apiKey !== "string" || !/^(live|test)_[A-Za-z0-9]+$/.test(account.apiKey)) {
      throw paymentError("MOLLIE_ERROR_COMPANY", { number: index + 1 });
    }
    const rawFee = account.transactionFee !== undefined ? account.transactionFee : config.transactionFee;
    let transactionFee = null;
    if (rawFee !== undefined && rawFee !== null && rawFee !== "") {
      const value = String(rawFee).replace(",", ".");
      if (!/^\d{1,6}(\.\d{1,2})?$/.test(value)) {
        throw paymentError("MOLLIE_ERROR_FEE", { number: index + 1 });
      }
      const [whole, fraction = ""] = value.split(".");
      transactionFee = BigInt(whole).toString() + "." + fraction.padEnd(2, "0");
    }
    return { id: String(index), name: account.name.trim(), apiKey: account.apiKey, transactionFee };
  });
}

function readAccounts() {
  if (process.env.MOLLIE_API_KEY) {
    return parseAccounts({ apiKey: process.env.MOLLIE_API_KEY, transactionFee: process.env.MOLLIE_TRANSACTION_FEE });
  }
    const filename = process.env.MOLLIE_CREDENTIALS_FILE ||
      path.join(os.homedir(), ".config", "magicmirror", "mollie.json");
  let config;
  try { config = JSON.parse(fs.readFileSync(filename, "utf8")); }
  catch { throw paymentError("MOLLIE_ERROR_CREDENTIALS"); }
  return parseAccounts(config);
}

function readPushConfig() {
  const filename = process.env.MOLLIE_CREDENTIALS_FILE || path.join(os.homedir(), ".config", "magicmirror", "mollie.json");
  try {
    const config = JSON.parse(fs.readFileSync(filename, "utf8"));
    return require("./push-client").validatePushConfig(config.push);
  } catch { throw paymentError("MOLLIE_ERROR_PUSH_CONFIG"); }
}

function normalize(payment) {
  if (!payment || typeof payment.id !== "string" || typeof payment.status !== "string" ||
      !payment.amount || !/^[A-Z]{3}$/.test(payment.amount.currency) ||
      typeof payment.amount.value !== "string" || !/^\d+(\.\d+)?$/.test(payment.amount.value) ||
      !Number.isFinite(Number(payment.amount.value)) ||
      !Number.isFinite(Date.parse(payment.createdAt))) {
    throw paymentError("MOLLIE_ERROR_PAYMENT_FORMAT");
  }
  // Only these display fields leave the helper: never bank/card/customer details.
  return {
    id: payment.id,
    status: payment.status,
    method: typeof payment.method === "string" && /^[a-z0-9_-]{1,40}$/.test(payment.method) ? payment.method : null,
    description: typeof payment.description === "string" ? payment.description.slice(0, 200) : "",
    amount: { value: payment.amount.value, currency: payment.amount.currency },
    createdAt: payment.createdAt,
    paidAt: typeof payment.paidAt === "string" && Number.isFinite(Date.parse(payment.paidAt)) ? payment.paidAt : null
  };
}

async function getPaymentPage(key, url, fetcher, signal) {
  let response;
  try {
    response = await fetcher(url, {
      method: "GET",
      headers: { Authorization: `Bearer ${key}`, Accept: "application/hal+json" },
      redirect: "error",
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(15000)]) : AbortSignal.timeout(15000)
    });
  } catch {
    throw paymentError("MOLLIE_ERROR_NETWORK");
  }
  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      throw paymentError("MOLLIE_ERROR_AUTH");
    }
    if (response.status === 429) {
      const error = paymentError("MOLLIE_ERROR_RATE_LIMIT");
      const seconds = Number(response.headers.get("retry-after"));
      const date = Date.parse(response.headers.get("retry-after"));
      error.retryMs = Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 :
        Number.isFinite(date) ? Math.max(60000, date - Date.now()) : 300000;
      throw error;
    }
    throw paymentError("MOLLIE_ERROR_HTTP", { status: response.status });
  }
  let body;
  try { body = await response.json(); }
  catch { throw paymentError("MOLLIE_ERROR_JSON"); }
  if (!Array.isArray(body?._embedded?.payments)) {
    throw paymentError("MOLLIE_ERROR_RESPONSE");
  }
  return body;
}

async function getPayments(key, fetcher = fetch, signal) {
  let url = "https://api.mollie.com/v2/payments?limit=250&sort=desc";
  const seen = new Set();
  const payments = new Map();
  while (url) {
    if (signal?.aborted) throw paymentError("MOLLIE_ERROR_NETWORK");
    // Never forward the API key to another origin or resource via pagination.
    let parsed;
    try { parsed = new URL(url); } catch { throw paymentError("MOLLIE_ERROR_NEXT_LINK"); }
    if (parsed.origin !== "https://api.mollie.com" || parsed.pathname !== "/v2/payments" ||
        parsed.username || parsed.password || seen.has(url) || seen.size >= 100) {
      throw paymentError("MOLLIE_ERROR_INCOMPLETE");
    }
    seen.add(url);
    const body = await getPaymentPage(key, url, fetcher, signal);
    for (const raw of body._embedded.payments) {
      const payment = normalize(raw);
      if (!payments.has(payment.id)) payments.set(payment.id, payment);
    }
    const next = body._links?.next;
    if (next != null && typeof next.href !== "string") throw paymentError("MOLLIE_ERROR_NEXT_LINK");
    url = next?.href || null;
  }
  return [...payments.values()].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

async function loadOverview(accounts, previous = {}, getter = getPayments) {
  const results = await Promise.allSettled(accounts.map(account => getter(account.apiKey)));
  const payments = [];
  const companies = [];
  const errors = [];
  const translatedErrors = [];
  let retryMs = 0;
  for (let index = 0; index < accounts.length; index++) {
    const account = accounts[index];
    const result = results[index];
    const oldCompany = previous.companies?.find(company => company.id === account.id && company.name === account.name);
    const testMode = account.apiKey.startsWith("test_");
    let updatedAt = null;
    if (result.status === "fulfilled") {
      updatedAt = new Date().toISOString();
      payments.push(...result.value.map(payment => ({ ...payment, accountId: account.id, company: account.name, testMode })));
    } else {
      errors.push(`${account.name}: ${result.reason.message}`);
      translatedErrors.push({ company: account.name, ...errorDetails(result.reason) });
      retryMs = Math.max(retryMs, result.reason.retryMs || 0);
      if (oldCompany && oldCompany.testMode === testMode) {
        updatedAt = oldCompany.updatedAt;
        payments.push(...(previous.payments || []).filter(payment => payment.accountId === account.id));
      }
    }
    companies.push({ id: account.id, name: account.name, testMode, updatedAt,
      transactionFee: account.transactionFee ?? null, error: result.status === "rejected" });
  }
  payments.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  const dates = companies.map(company => company.updatedAt).filter(Boolean).sort();
  return { payments, companies, updatedAt: dates[0] || null,
    testMode: companies.some(company => company.testMode), error: errors.join(" · ") || null,
    errors: translatedErrors, retryMs };
}

module.exports = { readAccounts, parseAccounts, normalize, getPayments, loadOverview, errorDetails, readPushConfig };
