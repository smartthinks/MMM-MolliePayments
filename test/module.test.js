"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { getPayments, normalize, parseAccounts, loadOverview } = require("../lib/payments");
const payment = {
  id: "tr_example", status: "paid", description: "<script>secret</script>",
  amount: { value: "49.95", currency: "EUR" }, createdAt: "2026-11-10T10:00:00Z",
  details: { consumerAccount: "private" }, metadata: { private: true }
};

function translator(language) {
  const dictionary = JSON.parse(fs.readFileSync(path.join(__dirname, `../translations/${language}.json`), "utf8"));
  const fallback = JSON.parse(fs.readFileSync(path.join(__dirname, "../translations/en.json"), "utf8"));
  return (key, variables = {}) => (dictionary[key] || fallback[key] || key)
    .replace(/\{(\w+)\}/g, (match, name) => String(variables[name] ?? match));
}

test("only necessary display fields leave the server", () => {
  const result = normalize(payment);
  assert.deepEqual(Object.keys(result).sort(), ["amount", "createdAt", "description", "id", "method", "paidAt", "status"]);
  assert.equal(JSON.stringify(result).includes("private"), false);
  assert.throws(() => normalize({ ...payment, amount: { value: "NaN", currency: "EUR" } }));
});

test("payment method exposes only a validated method code without card or account details", () => {
  for (const method of ["ideal", "wero", "banktransfer", "creditcard"]) {
    const result = normalize({ ...payment, method, details: { cardNumber: "sensitive", consumerAccount: "private" } });
    assert.equal(result.method, method);
    assert.equal(JSON.stringify(result).includes("sensitive"), false);
    assert.equal(JSON.stringify(result).includes("private"), false);
  }
  for (const method of [null, {}, "<script>alert(1)</script>", "x".repeat(41)]) {
    assert.equal(normalize({ ...payment, method }).method, null);
  }
});

test("request uses fixed read-only endpoint and newest-first ordering", async () => {
  const result = await getPayments("test_fake", async (url, options) => {
    assert.equal(url, "https://api.mollie.com/v2/payments?limit=250&sort=desc");
    assert.equal(options.method, "GET");
    assert.equal(options.redirect, "error");
    assert.equal(options.headers.Authorization, "Bearer test_fake");
    return { ok: true, json: async () => ({ _embedded: { payments: [
      { ...payment, id: "tr_older", createdAt: "2026-11-09T10:00:00Z" }, payment
    ] } }) };
  });
  assert.equal(result[0].id, "tr_example");
});

test("network and authentication errors never echo credential or response body", async () => {
  await assert.rejects(getPayments("test_secret", async () => { throw new Error("test_secret"); }),
    error => !error.message.includes("test_secret") && error.message.includes("niet bereikbaar"));
  await assert.rejects(getPayments("test_secret", async () => ({ ok: false, status: 401 })), /weigert toegang/);
});

test("rate limits honor Retry-After and malformed payloads fail clearly", async () => {
  await assert.rejects(getPayments("test_fake", async () => ({
    ok: false, status: 429, headers: { get: () => "600" }
  })), error => error.retryMs === 600000);
  await assert.rejects(getPayments("test_fake", async () => ({ ok: true, json: async () => ({}) })), /onverwacht antwoord/);
  assert.equal((await getPayments("test_fake", async () => ({
    ok: true, json: async () => ({ _embedded: { payments: [] } })
  }))).length, 0);
});

function loadHelper() {
  let helper;
  const timers = [];
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../node_helper.js"), "utf8"), {
    module: { exports: {} },
    require: name => name === "node_helper" ? { create: value => { helper = value; return value; } } :
      name === "./lib/payments" ? { readAccounts: () => [{ id: "0", name: "Bedrijf", apiKey: "test_fake" }],
        loadOverview: async () => ({ payments: [normalize(payment)], updatedAt: new Date().toISOString(), retryMs: 0 }) } :
      require(name === "./office-hours" ? "../office-hours" : "../lib/push-client"),
    Date, AbortController, setTimeout: (fn, ms) => { const timer = { fn, ms }; timers.push(timer); return timer; },
    clearTimeout: timer => { if (timer) timer.canceled = true; }, setInterval: () => 1, clearInterval() {}
  });
  helper.sendSocketNotification = () => {};
  helper.start();
  return { helper, timers };
}

test("default is two hours; four-hour config reschedules without an immediate API call", async () => {
  const { helper, timers } = loadHelper();
  assert.equal(helper.updateInterval, 7200000);
  helper.running = true;
  await helper.poll();
  assert.ok(timers.at(-1).ms > 7199000 && timers.at(-1).ms <= 7200000);
  helper.socketNotificationReceived("MOLLIE_SUBSCRIBE", { updateInterval: 14400000 });
  assert.equal(helper.updateInterval, 14400000);
  assert.ok(timers.at(-1).ms > 14399000);
  const count = timers.length;
  helper.socketNotificationReceived("MOLLIE_SUBSCRIBE", { updateInterval: 14400000 });
  assert.equal(timers.length, count);
  helper.stop();
  assert.equal(timers.at(-1).canceled, true);
});

test("interval bounds and Mollie cooldown survive setting changes", () => {
  const { helper, timers } = loadHelper();
  helper.running = true;
  helper.lastAttemptAt = Date.now();
  helper.retryNotBefore = Date.now() + 600000;
  helper.socketNotificationReceived("MOLLIE_SUBSCRIBE", { updateInterval: 1 });
  assert.equal(helper.updateInterval, 60000);
  assert.ok(timers.at(-1).ms > 599000);
  helper.socketNotificationReceived("MOLLIE_SUBSCRIBE", { updateInterval: 1e15 });
  assert.equal(helper.updateInterval, 86400000);
});

function loadFrontend(clock, language = "nl", testDocument = null) {
  let frontend;
  let tick;
  const ClockDate = clock ? class extends Date {
    constructor(...args) { super(...(args.length ? args : [clock.value])); }
    static now() { return Date.parse(clock.value); }
  } : Date;
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../MMM-MolliePayments.js"), "utf8"), {
    Module: { register: (name, value) => { frontend = value; } }, config: { language }, Date: ClockDate, Intl,
    MollieOfficeHours: require("../office-hours"), clearTimeout() {}, cancelAnimationFrame() {},
    setInterval: fn => { tick = fn; return 1; },
    document: testDocument || { createElement: tag => ({ tag, children: [], appendChild(child) { this.children.push(child); } }) },
    ResizeObserver: testDocument?.ResizeObserver
  });
  frontend.config = { ...frontend.defaults, officeHours: { enabled: false } };
  frontend.config.paymentListPeriod = "period"; // Older list tests explicitly exercise the full-period option.
  frontend.file = file => "/modules/MMM-MolliePayments/" + file;
  frontend.translate = translator(language);
  frontend.config.onlyShowOnPaymentToday = false;
  frontend.identifier = "module_test";
  frontend.visibility = [];
  frontend.hide = (speed, callback, options) => frontend.visibility.push({ hidden: true, options });
  frontend.show = (speed, callback, options) => frontend.visibility.push({ hidden: false, options });
  frontend.tick = () => tick();
  frontend.updateDom = () => {};
  frontend.sendSocketNotification = () => {};
  return frontend;
}

test("frontend sends interval but no key; demo never subscribes", () => {
  const frontend = loadFrontend();
  let sent = null;
  frontend.sendSocketNotification = (name, data) => { sent = { name, data }; };
  frontend.start();
  frontend.notificationReceived("DOM_OBJECTS_CREATED");
  assert.equal(sent.data.updateInterval, 7200000);
  assert.deepEqual(Object.keys(sent.data).sort(), ["officeHours", "outsideOfficeHoursPollingEnabled", "outsideOfficeHoursUpdateInterval", "pollingEnabled", "timeZone", "updateInterval", "webhookEnabled", "webhookTestEnabled"]);
  sent = null;
  frontend.config.demoMode = true;
  frontend.start();
  frontend.notificationReceived("DOM_OBJECTS_CREATED");
  assert.equal(sent, null);
  assert.equal(frontend.state.payments.length, 3);
});

test("frontend escapes descriptions and marks data stale only after configured interval", () => {
  const frontend = loadFrontend();
  frontend.state = { payments: [normalize(payment)], updateInterval: 14400000,
    updatedAt: new Date(Date.now() - 3 * 3600000).toISOString() };
  let tree = JSON.stringify(frontend.getDom());
  assert.ok(tree.includes("<script>secret</script>")); // textContent, never innerHTML
  assert.equal(tree.includes("innerHTML"), false);
  assert.equal(tree.includes("Verouderde gegevens"), false);
  frontend.state.updatedAt = new Date(Date.now() - 5 * 3600000).toISOString();
  assert.ok(JSON.stringify(frontend.getDom()).includes("Verouderde gegevens"));
  frontend.config.showDescription = false;
  assert.equal(JSON.stringify(frontend.getDom()).includes("secret"), false);
});

test("two companies merge newest-first without exposing keys; failure retains only affected company data", async () => {
  const accounts = parseAccounts({ accounts: [
    { name: "Bedrijf A", apiKey: "live_secretA" }, { name: "Bedrijf B", apiKey: "test_secretB" }
  ] });
  const previous = await loadOverview(accounts, {}, async key => [normalize({ ...payment,
    id: key.endsWith("A") ? "tr_a" : "tr_b", createdAt: key.endsWith("A") ? "2026-11-09T10:00:00Z" : "2026-11-10T10:00:00Z"
  })]);
  assert.equal(previous.payments[0].company, "Bedrijf B");
  assert.equal(JSON.stringify(previous).includes("secret"), true); // description contains the word secret
  assert.equal(JSON.stringify(previous).includes("live_secretA"), false);
  assert.equal(JSON.stringify(previous).includes("test_secretB"), false);
  const state = await loadOverview(accounts, previous, async key => {
    if (key.endsWith("B")) throw Object.assign(new Error("Tijdelijk onbereikbaar"), { retryMs: 600000 });
    return [normalize({ ...payment, id: "tr_new" })];
  });
  assert.equal(state.payments.length, 2);
  assert.ok(state.payments.some(payment => payment.id === "tr_new"));
  assert.ok(state.payments.some(payment => payment.id === "tr_b"));
  assert.ok(state.error.includes("Bedrijf B"));
  assert.equal(state.retryMs, 600000);
  assert.equal(state.companies[1].updatedAt, previous.companies[1].updatedAt);
  assert.equal(state.companies[0].error, false);
  assert.throws(() => parseAccounts({ accounts: [{ name: "A", apiKey: "invalid" }] }));
  assert.equal(parseAccounts({ apiKey: "live_legacy" }).length, 1);
});

test("status filter applies before row limit and permits all or selected statuses", () => {
  const frontend = loadFrontend();
  frontend.config.groupPaymentsByDay = false;
  frontend.config.maxPayments = 1;
  frontend.state = { payments: [
    { ...normalize(payment), description: "MISLUKT", status: "failed", company: "Bedrijf A" },
    { ...normalize(payment), description: "GESLAAGD", company: "Bedrijf B" }
  ] };
  let tree = JSON.stringify(frontend.getDom());
  assert.ok(tree.includes("GESLAAGD"));
  assert.ok(tree.includes("Bedrijf B"));
  assert.equal(tree.includes("MISLUKT"), false);
  frontend.config.statuses = [];
  tree = JSON.stringify(frontend.getDom());
  assert.ok(tree.includes("MISLUKT"));
  assert.equal(tree.includes("GESLAAGD"), false);
  frontend.config.statuses = ["open", "pending"];
  assert.ok(JSON.stringify(frontend.getDom()).includes("Geen recente betalingen met de gekozen status"));
});

test("today mode uses paidAt in Amsterdam, not creation date, and hides the whole module", () => {
  const frontend = loadFrontend({ value: "2026-11-19T23:30:00Z" }); // Nov 20 in Amsterdam
  frontend.config.onlyShowOnPaymentToday = true;
  frontend.start();
  frontend.notificationReceived("DOM_OBJECTS_CREATED");
  assert.equal(frontend.visibility.at(-1).hidden, true);
  assert.equal(frontend.getDom().children.length, 0);
  frontend.socketNotificationReceived("MOLLIE_STATE", { payments: [
    { ...normalize(payment), id: "yesterday", paidAt: "2026-11-19T22:59:00Z" },
    { ...normalize(payment), id: "today", createdAt: "2026-11-18T12:00:00Z", paidAt: "2026-11-19T23:01:00Z" },
    { ...normalize(payment), id: "failed", status: "failed", paidAt: "2026-11-19T23:02:00Z" }
  ] });
  assert.equal(frontend.visiblePayments().length, 1);
  assert.equal(frontend.visiblePayments()[0].id, "today");
  assert.equal(frontend.visibility.at(-1).hidden, false);
  assert.equal(frontend.visibility.at(-1).options.lockString, "module_test_mollie_today");
});

test("midnight timer hides yesterday's payment without an API refresh; switch off restores normal mode", () => {
  const clock = { value: "2026-11-19T22:59:30Z" };
  const frontend = loadFrontend(clock);
  frontend.config.onlyShowOnPaymentToday = true;
  frontend.start();
  frontend.state = { payments: [{ ...normalize(payment), paidAt: "2026-11-19T12:00:00Z" }] };
  frontend.notificationReceived("DOM_OBJECTS_CREATED");
  assert.equal(frontend.visibility.at(-1).hidden, false);
  clock.value = "2026-11-19T23:00:01Z";
  frontend.tick();
  assert.equal(frontend.visibility.at(-1).hidden, true);
  frontend.config.onlyShowOnPaymentToday = false;
  frontend.tick();
  assert.equal(frontend.visibility.at(-1).hidden, false);
  assert.equal(frontend.visiblePayments().length, 1);
});

test("missing paidAt never triggers today mode; calendar dates handle the DST boundary", () => {
  const frontend = loadFrontend({ value: "2026-03-29T22:30:00Z" }); // March 30 00:30 summer time
  frontend.config.onlyShowOnPaymentToday = true;
  frontend.state = { payments: [normalize(payment)] };
  assert.equal(frontend.visiblePayments().length, 0);
  assert.equal(frontend.calendarDay("2026-03-29T21:59:00Z"), frontend.calendarDay("2026-03-29T12:00:00Z"));
  assert.equal(frontend.calendarDay("2026-03-29T22:01:00Z"), frontend.calendarDay("2026-03-30T12:00:00Z"));
});

test("calendar week includes Monday and expires at next Monday in Amsterdam", () => {
  const clock = { value: "2026-12-06T22:59:00Z" }; // Sunday 23:59
  const frontend = loadFrontend(clock);
  frontend.config.onlyShowOnPaymentInPeriod = true;
  frontend.config.paymentPeriod = "week";
  frontend.start();
  frontend.state = { payments: [
    { ...normalize(payment), id: "before", paidAt: "2026-11-29T22:59:00Z" },
    { ...normalize(payment), id: "monday", paidAt: "2026-11-29T23:00:00Z" }
  ] };
  frontend.notificationReceived("DOM_OBJECTS_CREATED");
  assert.equal(frontend.visiblePayments().length, 1);
  assert.equal(frontend.visiblePayments()[0].id, "monday");
  assert.equal(frontend.visibility.at(-1).hidden, false);
  clock.value = "2026-12-06T23:00:01Z";
  frontend.tick();
  assert.equal(frontend.visibility.at(-1).hidden, true);
});

test("custom calendar days include today across DST; new off switch overrides legacy on switch", () => {
  const frontend = loadFrontend({ value: "2026-03-30T12:00:00Z" });
  frontend.config.onlyShowOnPaymentInPeriod = true;
  frontend.config.paymentPeriod = "days";
  frontend.config.paymentDays = 2;
  frontend.state = { payments: [
    { ...normalize(payment), id: "before", paidAt: "2026-03-28T22:59:00Z" },
    { ...normalize(payment), id: "inside", paidAt: "2026-03-28T23:00:00Z" },
    { ...normalize(payment), id: "future", paidAt: "2026-03-30T13:00:00Z" }
  ] };
  assert.equal(frontend.visiblePayments().length, 1);
  assert.equal(frontend.visiblePayments()[0].id, "inside");
  frontend.config.paymentPeriod = "day";
  assert.equal(frontend.visiblePayments().length, 0);
  frontend.config.onlyShowOnPaymentToday = true;
  frontend.config.onlyShowOnPaymentInPeriod = false;
  assert.equal(frontend.periodEnabled(), false);
  assert.equal(frontend.visiblePayments().length, 3);
});

test("pagination includes older-created payments, deduplicates and never leaks key to foreign next URL", async () => {
  let calls = 0;
  const rows = await getPayments("test_fake", async () => {
    calls++;
    return { ok: true, json: async () => calls === 1 ? {
      _embedded: { payments: [payment] },
      _links: { next: { href: "https://api.mollie.com/v2/payments?from=tr_old&limit=250" } }
    } : { _embedded: { payments: [payment, { ...payment, id: "tr_old", createdAt: "2025-01-01T10:00:00Z" }] } } };
  });
  assert.equal(calls, 2);
  assert.equal(rows.length, 2);
  calls = 0;
  await assert.rejects(getPayments("test_secret", async () => {
    calls++;
    return { ok: true, json: async () => ({ _embedded: { payments: [] },
      _links: { next: { href: "https://example.com/v2/payments" } } }) };
  }), /niet volledig/);
  assert.equal(calls, 1);
});

test("daily and weekly totals cover all companies beyond display limit and use exact decimal sums", () => {
  const frontend = loadFrontend({ value: "2026-12-01T14:00:00Z" });
  frontend.config.showCombinedTotal = true;
  frontend.config.maxPayments = 1;
  frontend.state = { companies: [
    { id: "0", name: "A", updatedAt: "2026-12-01T14:00:00Z" },
    { id: "1", name: "B", updatedAt: "2026-12-01T14:00:00Z" }
  ], payments: [
    { ...normalize(payment), accountId: "0", paidAt: "2026-12-01T10:00:00Z", amount: { value: "0.10", currency: "EUR" } },
    { ...normalize(payment), accountId: "0", paidAt: "2026-12-01T11:00:00Z", amount: { value: "0.20", currency: "EUR" } },
    { ...normalize(payment), accountId: "1", paidAt: "2026-11-30T12:00:00Z", amount: { value: "100.00", currency: "EUR" } },
    { ...normalize(payment), accountId: "1", paidAt: "2026-11-29T12:00:00Z" },
    { ...normalize(payment), accountId: "1", status: "failed", paidAt: "2026-12-01T10:00:00Z" }
  ] };
  const rows = frontend.summaryRows();
  assert.equal(rows[0].today[0].value, "0.30");
  assert.equal(rows[1].todayCount, 0);
  assert.equal(rows[1].week[0].value, "100.00");
  assert.equal(rows[2].name, "Samen");
  assert.equal(rows[2].week[0].value, "100.30");
  assert.equal(rows[2].weekCount, 3);
  frontend.state.companies[1].updatedAt = null;
  assert.equal(frontend.summaryRows()[2].known, false);
  const separate = frontend.paymentTotals([
    { amount: { value: "2.00", currency: "USD" } },
    { amount: { value: "3.00", currency: "EUR" } },
    { testMode: true, amount: { value: "4.00", currency: "EUR" } }
  ]);
  assert.equal(separate.length, 3);
});

test("inactive company summary stays hidden independently and combined total is optional", () => {
  const clock = { value: "2026-12-01T15:00:00Z" };
  const frontend = loadFrontend(clock);
  frontend.config.onlyShowOnPaymentInPeriod = true;
  frontend.config.paymentPeriod = "week";
  frontend.start();
  frontend.state = { companies: [
    { id: "0", name: "Rijopleidingen", updatedAt: clock.value },
    { id: "1", name: "Airco Service Online", updatedAt: clock.value }
  ], payments: [
    { ...normalize(payment), accountId: "0", company: "Rijopleidingen", paidAt: "2026-12-01T10:00:00Z" },
    { ...normalize(payment), accountId: "1", company: "Airco Service Online", paidAt: "2026-11-29T10:00:00Z" }
  ] };
  frontend.notificationReceived("DOM_OBJECTS_CREATED");
  assert.equal(frontend.summaryRows().length, 1);
  assert.equal(frontend.summaryRows()[0].name, "Rijopleidingen");
  assert.equal(JSON.stringify(frontend.getDom()).includes("Airco Service Online"), false);
  assert.equal(JSON.stringify(frontend.getDom()).includes("Samen"), false);
  assert.equal(frontend.visibility.at(-1).hidden, false);
  frontend.state.payments[1].paidAt = "2026-11-30T10:00:00Z";
  assert.equal(frontend.summaryRows().length, 2);
  frontend.config.showCombinedTotal = true;
  assert.equal(frontend.summaryRows().at(-1).name, "Samen");
  frontend.config.paymentPeriod = "day";
  assert.equal(frontend.summaryRows().length, 1);
  clock.value = "2026-12-02T15:00:00Z";
  frontend.tick();
  assert.equal(frontend.summaryRows().length, 0);
  assert.equal(frontend.getDom().children.length, 0);
  assert.equal(frontend.visibility.at(-1).hidden, true);
  frontend.config.onlyShowOnPaymentInPeriod = false;
  frontend.tick();
  assert.equal(frontend.summaryRows().length, 3);
  assert.equal(frontend.visibility.at(-1).hidden, false);
});

test("Friday week start governs both totals and visibility at local midnight", () => {
  const clock = { value: "2026-12-03T22:59:30Z" }; // Thursday 23:59 Amsterdam
  const frontend = loadFrontend(clock);
  frontend.config.onlyShowOnPaymentInPeriod = true;
  frontend.config.paymentPeriod = "week";
  frontend.config.weekStartsOn = 5;
  frontend.start();
  frontend.state = { companies: [{ id: "0", name: "Bedrijf", updatedAt: clock.value }], payments: [
    { ...normalize(payment), id: "previous", accountId: "0", paidAt: "2026-11-26T22:59:59Z" },
    { ...normalize(payment), id: "friday", accountId: "0", paidAt: "2026-11-26T23:00:00Z" },
    { ...normalize(payment), id: "thursday", accountId: "0", paidAt: "2026-12-03T12:00:00Z" }
  ] };
  frontend.notificationReceived("DOM_OBJECTS_CREATED");
  assert.equal(frontend.visiblePayments().length, 2);
  assert.equal(frontend.summaryRows()[0].weekCount, 2);
  assert.equal(frontend.weekStartLabel(), "vrijdag");
  clock.value = "2026-12-03T23:00:01Z"; // Friday 00:00 Amsterdam
  frontend.tick();
  assert.equal(frontend.visiblePayments().length, 0);
  assert.equal(frontend.summaryRows().length, 0);
  assert.equal(frontend.visibility.at(-1).hidden, true);
  frontend.state.payments.push({ ...normalize(payment), id: "new", accountId: "0", paidAt: "2026-12-03T23:00:00Z" });
  frontend.tick();
  assert.equal(frontend.summaryRows()[0].weekCount, 1);
  assert.equal(frontend.visibility.at(-1).hidden, false);
});

test("fee in credential file supports shared and per-company rates without exposing API keys", async () => {
  const accounts = parseAccounts({ transactionFee: "0,32", accounts: [
    { name: "A", apiKey: "live_secretA" },
    { name: "B", apiKey: "live_secretB", transactionFee: "0.40" }
  ] });
  assert.equal(accounts[0].transactionFee, "0.32");
  assert.equal(accounts[1].transactionFee, "0.40");
  const result = await loadOverview(accounts, {}, async () => []);
  assert.equal(result.companies[0].transactionFee, "0.32");
  assert.equal(JSON.stringify(result).includes("live_secret"), false);
  assert.throws(() => parseAccounts({ apiKey: "live_key", transactionFee: "invalid" }));
  assert.equal(parseAccounts({ apiKey: "live_key" })[0].transactionFee, null);
});

test("weekly end balance subtracts exact per-success fees across companies; missing fees stay unknown", () => {
  const frontend = loadFrontend({ value: "2026-12-01T14:00:00Z" });
  frontend.config.showCombinedTotal = true;
  frontend.state = { companies: [
    { id: "0", name: "A", updatedAt: "2026-12-01T14:00:00Z", transactionFee: "0.32" },
    { id: "1", name: "B", updatedAt: "2026-12-01T14:00:00Z", transactionFee: "0.40" }
  ], payments: [
    { ...normalize(payment), accountId: "0", paidAt: "2026-12-01T10:00:00Z", amount: { value: "100.00", currency: "EUR" } },
    { ...normalize(payment), accountId: "0", paidAt: "2026-11-30T10:00:00Z", amount: { value: "20.00", currency: "EUR" } },
    { ...normalize(payment), accountId: "0", status: "failed", paidAt: "2026-12-01T10:00:00Z" },
    { ...normalize(payment), accountId: "1", paidAt: "2026-12-01T10:00:00Z", amount: { value: "50.00", currency: "EUR" } }
  ] };
  const rows = frontend.summaryRows();
  assert.equal(rows[0].balances[0].fee, "0.64");
  assert.equal(rows[0].balances[0].net, "119.36");
  assert.equal(rows[2].balances[0].fee, "1.04");
  assert.equal(rows[2].balances[0].net, "168.96");
  frontend.state.companies[0].transactionFee = null;
  assert.equal(frontend.summaryRows()[0].balances[0].net, null);
  assert.equal(frontend.summaryRows()[2].balances[0].net, null);
  frontend.state.companies[0].transactionFee = "0.00";
  assert.equal(frontend.summaryRows()[0].balances[0].net, "120.00");
});

test("payments show their own date and time without separate day headings, with weekly balance below", () => {
  const frontend = loadFrontend({ value: "2026-12-01T14:00:00Z" });
  frontend.config.showNetBalance = true;
  frontend.config.showTime = true;
  frontend.config.onlyShowOnPaymentInPeriod = true;
  frontend.config.paymentPeriod = "week";
  frontend.state = { companies: [{ id: "0", name: "A", updatedAt: "2026-12-01T14:00:00Z", transactionFee: "0.32" }], payments: [
    { ...normalize(payment), accountId: "0", description: "Dinsdagomschrijving", paidAt: "2026-12-01T10:00:00Z" },
    { ...normalize(payment), accountId: "0", description: "Maandagomschrijving", paidAt: "2026-11-30T10:00:00Z" }
  ] };
  const tree = JSON.stringify(frontend.getDom());
  assert.ok(tree.includes("Dinsdagomschrijving"));
  assert.ok(tree.includes("Maandagomschrijving"));
  assert.equal(tree.includes("mollie-day-heading"), false);
  assert.ok(tree.includes(frontend.formatDate("2026-12-01T10:00:00Z")));
  assert.ok(tree.includes(frontend.formatDate("2026-11-30T10:00:00Z")));
  assert.ok(tree.indexOf("Maandagomschrijving") < tree.indexOf("Berekend eindsaldo"));
  assert.equal(tree.includes("Samen"), false);
});

test("money animation triggers once for newly paid status and treats first company snapshots as baseline", () => {
  const frontend = loadFrontend({ value: "2026-12-01T14:00:00Z" });
  frontend.start();
  frontend.domReady = true;
  let plays = 0;
  frontend.playMoneyAnimation = () => plays++;
  const company = { id: "0", name: "A", updatedAt: "2026-12-01T14:00:00Z", error: false };
  const open = { ...normalize(payment), id: "tr_new", accountId: "0", status: "open", paidAt: null };
  const baseline = { companies: [company], payments: [
    { ...normalize(payment), id: "tr_old", accountId: "0", paidAt: "2026-11-30T10:00:00Z" }, open
  ] };
  frontend.socketNotificationReceived("MOLLIE_STATE", baseline);
  assert.equal(plays, 0);
  const updated = { ...baseline, payments: [baseline.payments[0],
    { ...open, status: "paid", paidAt: "2026-12-01T12:00:00Z" }] };
  frontend.socketNotificationReceived("MOLLIE_STATE", updated);
  assert.equal(plays, 1);
  frontend.socketNotificationReceived("MOLLIE_STATE", updated);
  assert.equal(plays, 1);
  frontend.socketNotificationReceived("MOLLIE_STATE", { ...updated,
    companies: [company, { id: "1", name: "B", updatedAt: null, error: true }] });
  frontend.socketNotificationReceived("MOLLIE_STATE", { companies: [company,
    { id: "1", name: "B", updatedAt: company.updatedAt, error: false }], payments: [
      ...updated.payments, { ...normalize(payment), accountId: "1", paidAt: "2026-12-01T13:00:00Z" }
    ] });
  assert.equal(plays, 1); // First successful snapshot for B is historical baseline.
});

test("animation test runs without API in demo; bag overlay expires after five seconds", () => {
  let frontend;
  let timeout;
  let nextFrame = 0;
  const frames = new Map();
  const body = { children: [], appendChild(node) { this.children.push(node); } };
  const makeNode = tag => ({ tag, style: {}, children: [], offsetWidth: 200, offsetHeight: 200,
    setAttribute() {}, appendChild(node) { this.children.push(node); },
    remove() { body.children = body.children.filter(node => node !== this); }
  });
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../MMM-MolliePayments.js"), "utf8"), {
    Module: { register: (name, value) => { frontend = value; } }, Date, Intl,
    document: { body, createElement: makeNode }, window: { innerWidth: 1080, innerHeight: 1920 },
    setInterval: () => 1, setTimeout: (fn, ms) => { timeout = { fn, ms }; return timeout; },
    clearTimeout() {}, requestAnimationFrame: fn => { frames.set(++nextFrame, fn); return nextFrame; },
    cancelAnimationFrame: id => frames.delete(id)
  });
  frontend.config = { ...frontend.defaults, officeHours: { enabled: false }, demoMode: true, testMoneyAnimation: true, moneyAnimationScope: "fullscreen" };
  frontend.translate = translator("nl");
  frontend.identifier = "test";
  frontend.file = file => "/modules/MMM-MolliePayments/" + file;
  frontend.updateDom = () => {};
  frontend.show = frontend.hide = () => {};
  frontend.sendSocketNotification = () => { throw new Error("Demo must not call API"); };
  frontend.start();
  frontend.notificationReceived("DOM_OBJECTS_CREATED");
  assert.equal(timeout.ms, 5000);
  assert.equal(body.children.length, 1);
  assert.equal(body.children[0].children[0].children[0].src, "/modules/MMM-MolliePayments/assets/money-bag.png");
  const firstFrame = frontend.moneyFrame;
  frames.get(firstFrame)(100);
  assert.ok(body.children[0].children[0].style.transform.includes("translate("));
  frontend.playMoneyAnimation();
  assert.equal(body.children.length, 1); // New events extend the same overlay.
  timeout.fn();
  assert.equal(body.children.length, 0);
  assert.equal(frontend.moneyLayer, null);
  frontend.config.showMoneyAnimation = false;
  frontend.playMoneyAnimation();
  assert.equal(body.children.length, 0);
});

test("four translation dictionaries have identical keys and interpolation variables", () => {
  const dictionaries = ["nl", "en", "de", "fr"].map(language =>
    JSON.parse(fs.readFileSync(path.join(__dirname, `../translations/${language}.json`), "utf8")));
  const keys = Object.keys(dictionaries[0]).sort();
  for (const dictionary of dictionaries) {
    assert.deepEqual(Object.keys(dictionary).sort(), keys);
    for (const key of keys) {
      assert.equal(typeof dictionary[key], "string");
      assert.ok(dictionary[key].length);
      assert.deepEqual((dictionary[key].match(/\{\w+\}/g) || []).sort(),
        (dictionaries[0][key].match(/\{\w+\}/g) || []).sort());
    }
  }
});

test("language controls UI, demo and errors in all four languages without translating customer descriptions", () => {
  for (const language of ["nl", "en", "de", "fr"]) {
    const frontend = loadFrontend({ value: "2026-12-01T14:00:00Z" }, language);
    frontend.config.demoMode = true;
    frontend.config.locale = "nl-NL"; // Formatting remains independent of language.
    frontend.start();
    assert.ok(JSON.stringify(frontend.getDom()).includes(frontend.t("MOLLIE_DEMO_NOTICE")));
    assert.equal(frontend.state.payments[0].company, frontend.t("MOLLIE_DEMO_COMPANY", { number: 1 }));
    frontend.config.showLastUpdated = true;
    frontend.config.showNetBalance = true;
    frontend.state = { updatedAt: "2026-12-01T14:00:00Z", error: "server-side diagnostic",
      errors: [{ company: "My company", code: "MOLLIE_ERROR_AUTH", params: {} }],
      companies: [{ id: "0", name: "My company", updatedAt: "2026-12-01T14:00:00Z", transactionFee: "0.32" }],
      payments: [{ ...normalize(payment), accountId: "0", description: "Factuur blijft origineel", paidAt: "2026-12-01T10:00:00Z" }]
    };
    const tree = JSON.stringify(frontend.getDom());
    assert.ok(tree.includes(frontend.t("MOLLIE_ERROR_AUTH")));
    assert.ok(tree.includes("Factuur blijft origineel"));
    assert.ok(tree.includes(frontend.t("MOLLIE_PERIOD_WEEK")));
    assert.ok(tree.includes(frontend.formatMoney("49.95", "EUR")));
    assert.equal(tree.includes(frontend.t("MOLLIE_PAYMENT_COUNT", { count: 1 })), false);
    assert.ok(tree.includes(frontend.t("MOLLIE_NET_LABEL")));
    assert.ok(tree.includes(frontend.formatMoney("49.63", "EUR")));
    assert.equal(tree.includes("server-side diagnostic"), false);
    assert.equal(frontend.getLocale(), "nl-NL");
    frontend.config.weekStartsOn = 5;
    assert.equal(frontend.weekStartLabel(), new Intl.DateTimeFormat(language, { weekday: "long", timeZone: "UTC" })
      .format(new Date("2026-01-09T00:00:00Z")));
  }
});

test("standalone animation page switches all four languages without a fetch or API request", () => {
  const elements = Object.fromEntries(["language", "test-title", "test-description", "play", "stop", "language-label", "audio-label",
    "audio-count-label", "scope-label", "scope-module", "scope-fullscreen"]
    .map(id => [id, { textContent: "", value: "", addEventListener(event, fn) { this.change = fn; } }]));
  const document = { documentElement: {}, title: "", getElementById: id => elements[id] };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../animation-test-i18n.js"), "utf8"), {
    document, navigator: { language: "de-DE" }, location: { search: "" }, URLSearchParams
  });
  assert.equal(document.documentElement.lang, "de");
  for (const language of ["nl", "en", "de", "fr"]) {
    elements.language.value = language;
    elements.language.change();
    assert.equal(elements["test-title"].textContent, translator(language)("MOLLIE_ANIMATION_TITLE"));
    assert.equal(elements.play.textContent, translator(language)("MOLLIE_ANIMATION_AGAIN"));
    assert.equal(elements.stop.textContent, translator(language)("MOLLIE_ANIMATION_STOP"));
    assert.equal(elements["test-description"].textContent, translator(language)("MOLLIE_ANIMATION_DESCRIPTION"));
    assert.equal(elements["audio-label"].textContent, translator(language)("MOLLIE_ANIMATION_AUDIO"));
    assert.equal(elements["scope-module"].textContent, translator(language)("MOLLIE_ANIMATION_MODULE"));
  }
});

test("cash register audio is opt-in, plays once per trigger, respects volume and stops cleanly", async () => {
  let frontend;
  const audio = [];
  const warnings = [];
  class FakeAudio {
    constructor(src) { this.src = src; this.plays = 0; this.pauses = 0; this.currentTime = 0; audio.push(this); }
    pause() { this.pauses++; }
    play() { this.plays++; return this.reject ? Promise.reject(new Error("Autoplay denied")) : Promise.resolve(); }
  }
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../MMM-MolliePayments.js"), "utf8"), {
    Module: { register: (name, value) => { frontend = value; } }, Audio: FakeAudio,
    console: { warn: text => warnings.push(text) }
  });
  frontend.config = { ...frontend.defaults, officeHours: { enabled: false }, showMoneyAnimation: false };
  frontend.translate = translator("nl");
  frontend.file = file => "/modules/MMM-MolliePayments/" + file;
  frontend.playMoneyAnimation();
  assert.equal(audio.length, 0); // Disabled by default; no sound object or file request.
  frontend.config.audioEnabled = true;
  frontend.config.audioVolume = 0.6;
  frontend.playMoneyAnimation();
  assert.equal(audio.length, 1);
  assert.equal(audio[0].src, "/modules/MMM-MolliePayments/assets/cash-register.mp3");
  assert.equal(audio[0].plays, 1);
  assert.equal(audio[0].volume, 0.6);
  assert.equal(audio[0].loop, false);
  audio[0].currentTime = 1;
  frontend.playMoneyAnimation();
  assert.equal(audio.length, 1);
  assert.equal(audio[0].plays, 2);
  assert.equal(audio[0].currentTime, 0);
  frontend.stopPaymentSound();
  assert.ok(audio[0].pauses >= 3);
  audio[0].reject = true;
  frontend.playPaymentSound();
  await Promise.resolve();
  assert.equal(warnings.length, 1); // Playback restrictions never break payment display.
  frontend.config.audioEnabled = false;
  frontend.playPaymentSound();
  assert.equal(audio[0].plays, 3);
});

test("startup test survives MagicMirror's asynchronous hide callback with no payments", () => {
  let frontend;
  const timers = [];
  const hideCallbacks = [];
  const body = { children: [], appendChild(node) { this.children.push(node); } };
  const makeNode = tag => ({ tag, style: {}, children: [], offsetWidth: 200, offsetHeight: 200,
    setAttribute() {}, appendChild(node) { this.children.push(node); },
    remove() { body.children = body.children.filter(node => node !== this); }
  });
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../MMM-MolliePayments.js"), "utf8"), {
    Module: { register: (name, value) => { frontend = value; } }, Date, Intl,
    document: { body, createElement: makeNode }, window: { innerWidth: 1080, innerHeight: 1920 },
    setInterval: () => 1, setTimeout: (fn, ms) => { const timer = { fn, ms }; timers.push(timer); return timer; },
    clearTimeout: timer => { if (timer) timer.canceled = true; },
    requestAnimationFrame: () => 1, cancelAnimationFrame() {}
  });
  frontend.config = { ...frontend.defaults, officeHours: { enabled: false }, onlyShowOnPaymentInPeriod: true, testMoneyAnimation: true, moneyAnimationScope: "fullscreen" };
  frontend.identifier = "startup_test";
  frontend.translate = translator("nl");
  frontend.file = file => "/modules/MMM-MolliePayments/" + file;
  frontend.updateDom = frontend.sendSocketNotification = frontend.show = () => {};
  // MagicMirror calls suspend() after the hide transition finishes, even at speed 0.
  frontend.hide = (speed, callback, options) => {
    assert.equal(options.lockString, "startup_test_mollie_today");
    hideCallbacks.push(() => { frontend.suspend(); if (typeof callback === "function") callback(); });
  };
  frontend.start();
  frontend.notificationReceived("DOM_OBJECTS_CREATED");
  assert.equal(frontend.getDom().children.length, 0); // Payment panel stays hidden.
  assert.equal(body.children.length, 1);
  hideCallbacks.forEach(callback => callback());
  assert.equal(body.children.length, 1); // Full-screen animation must keep running.
  const expiration = timers.find(timer => timer.ms === 5000 && !timer.canceled);
  assert.ok(expiration);
  expiration.fn();
  assert.equal(body.children.length, 0);
});

test("audio repeat count plays exactly four times and ignores callbacks from stopped or replaced playback", () => {
  let frontend;
  let sound;
  class FakeAudio {
    constructor() { sound = this; this.plays = 0; }
    pause() {}
    play() { this.plays++; return Promise.resolve(); }
  }
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../MMM-MolliePayments.js"), "utf8"), {
    Module: { register: (name, value) => { frontend = value; } }, Audio: FakeAudio,
    clearTimeout() {}, cancelAnimationFrame() {}
  });
  frontend.config = { ...frontend.defaults, officeHours: { enabled: false }, audioEnabled: true, audioRepeatCount: 4 };
  frontend.file = file => file;
  frontend.playPaymentSound();
  assert.equal(sound.plays, 1);
  sound.onended();
  sound.onended();
  sound.onended();
  assert.equal(sound.plays, 4);
  sound.onended();
  assert.equal(sound.onended, null);
  assert.equal(sound.plays, 4);
  frontend.playPaymentSound();
  const staleHandler = sound.onended;
  frontend.playPaymentSound();
  const newCount = sound.plays;
  staleHandler();
  assert.equal(sound.plays, newCount);
  frontend.stopMoneyAnimation(false); // Natural visual expiration must not cut audio repeats short.
  assert.equal(typeof sound.onended, "function");
  frontend.stopPaymentSound();
  assert.equal(sound.onended, null);
});

test("module-sized animation scales to its host, stays within bounds and restores auto-hide after startup test", () => {
  let frontend;
  let expiration;
  let nextFrame = 0;
  const frames = new Map();
  const hideCallbacks = [];
  const node = () => ({ style: {}, children: [], setAttribute() {},
    appendChild(child) { child.parent = this; this.children.push(child); },
    remove() { if (this.parent) this.parent.children = this.parent.children.filter(child => child !== this); }
  });
  const body = node();
  const host = node();
  host.clientWidth = 400;
  host.clientHeight = 240;
  const classes = new Set();
  host.classList = { add: name => classes.add(name), remove: name => classes.delete(name) };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../MMM-MolliePayments.js"), "utf8"), {
    Module: { register: (name, value) => { frontend = value; } }, Date, Intl,
    document: { body, createElement: node, getElementById: id => id === "local_test" ? host : null },
    window: { innerWidth: 1080, innerHeight: 1920 }, setInterval: () => 1,
    setTimeout: (fn, ms) => { expiration = { fn, ms }; return expiration; }, clearTimeout() {},
    requestAnimationFrame: fn => { frames.set(++nextFrame, fn); return nextFrame; },
    cancelAnimationFrame: id => frames.delete(id)
  });
  frontend.config = { ...frontend.defaults, officeHours: { enabled: false }, testMoneyAnimation: true };
  frontend.identifier = "local_test";
  frontend.file = file => file;
  frontend.updateDom = frontend.sendSocketNotification = () => {};
  let hidden = null;
  frontend.hide = () => { hidden = true; hideCallbacks.push(() => frontend.suspend()); };
  frontend.show = () => { hidden = false; };
  frontend.start();
  frontend.notificationReceived("DOM_OBJECTS_CREATED");
  hideCallbacks.forEach(fn => fn());
  assert.equal(hidden, false); // Empty panel is temporarily visible for local startup animation.
  assert.equal(body.children.length, 0);
  assert.equal(host.children.length, 1);
  assert.ok(classes.has("mollie-money-host"));
  const actor = host.children[0].children[0];
  assert.equal(actor.style.width, "80px"); // 20% of module width, 60% smaller than original 200px.
  for (let frame = 0; frame < 300; frame++) {
    const callback = frames.get(frontend.moneyFrame);
    frames.delete(frontend.moneyFrame);
    callback(frame * 16);
    const [x, y] = /translate\(([^p]+)px, ([^p]+)px\)/.exec(actor.style.transform).slice(1).map(Number);
    assert.ok(x >= 0 && x + 80 <= host.clientWidth);
    assert.ok(y >= 0 && y + 80 <= host.clientHeight);
  }
  host.clientWidth = 600;
  host.clientHeight = 300;
  frames.get(frontend.moneyFrame)(5000);
  assert.equal(actor.style.width, "120px");
  assert.equal(expiration.ms, 5000);
  expiration.fn();
  assert.equal(host.children.length, 0);
  assert.equal(classes.has("mollie-money-host"), false);
  assert.equal(hidden, true); // Original visibility rule resumes after the test.
});

test("short config inherits office activation and new display defaults while preserving custom hours", () => {
  const frontend = loadFrontend({ value: "2026-12-01T05:30:00Z" });
  assert.equal(frontend.defaults.showNetBalance, false);
  assert.equal(frontend.defaults.showTime, false);
  assert.equal(frontend.defaults.paymentListPeriod, "day");
  assert.equal(frontend.defaults.moneyAnimationDuration, 5000);
  assert.equal(frontend.defaults.officeHours.enabled, true);
  assert.equal(frontend.defaults.officeHours.start, "07:00");
  assert.equal(frontend.defaults.officeHours.end, "19:00");
  frontend.config.officeHours = { start: "06:30", end: "20:00" };
  frontend.start();
  assert.equal(frontend.config.officeHours.enabled, true);
  assert.equal(frontend.config.officeHours.start, "06:30");
  assert.equal(frontend.config.officeHours.end, "20:00");
  assert.equal(frontend.isOfficeActive(), true);
  assert.equal(frontend.isOfficeActive(new Date("2026-12-01T19:00:00Z")), false);
});

test("office reopening includes overnight amounts without playing old notifications, but alerts new daytime payments", () => {
  const clock = { value: "2026-12-01T05:30:00Z" };
  const frontend = loadFrontend(clock);
  frontend.config.officeHours = { enabled: true, start: "06:30", end: "20:00" };
  frontend.start(); frontend.domReady = true;
  let plays = 0;
  frontend.playMoneyAnimation = () => plays++;
  const company = { id: "0", name: "Bedrijf", updatedAt: clock.value, transactionFee: "0.32" };
  const first = { ...normalize(payment), id: "tr_initial", accountId: "0", paidAt: "2026-12-01T01:00:00Z" };
  frontend.socketNotificationReceived("MOLLIE_STATE", { companies: [company], payments: [first] });
  frontend.socketNotificationReceived("MOLLIE_STATE", { companies: [company], payments: [first,
    { ...first, id: "tr_night", paidAt: "2026-12-01T03:00:00Z" },
    { ...first, id: "tr_yesterday", paidAt: "2026-11-30T12:00:00Z" }
  ] });
  assert.equal(plays, 0);
  assert.equal(frontend.summaryRows()[0].weekCount, 3);
  assert.equal(frontend.summaryRows()[0].todayCount, 2);
  clock.value = "2026-12-01T05:35:00Z";
  frontend.socketNotificationReceived("MOLLIE_STATE", { ...frontend.state, payments: [...frontend.state.payments,
    { ...first, id: "tr_daytime", paidAt: "2026-12-01T05:34:00Z" }
  ] });
  assert.equal(plays, 1);
  frontend.config.webhookEnabled = true;
  frontend.config.webhookTestEnabled = true;
  const oldState = frontend.state;
  frontend.socketNotificationReceived("MOLLIE_PUSH_TEST");
  assert.equal(plays, 2);
  assert.equal(frontend.state, oldState); // A connection test cannot create revenue.
  clock.value = "2026-12-01T19:00:00Z";
  frontend.socketNotificationReceived("MOLLIE_PUSH_TEST");
  assert.equal(plays, 2);
});

test("midnight removes yesterday's payment rows while keeping both companies and their weekly totals without a fetch", () => {
  const clock = { value: "2026-12-01T22:59:50Z" }; // 23:59:50 Amsterdam.
  const frontend = loadFrontend(clock);
  frontend.config.paymentListPeriod = frontend.defaults.paymentListPeriod;
  frontend.config.onlyShowOnPaymentInPeriod = true;
  frontend.config.weekStartsOn = 5;
  frontend.start(); frontend.domReady = true;
  frontend.state = { companies: [
    { id: "0", name: "Company A", updatedAt: clock.value },
    { id: "1", name: "Company B", updatedAt: clock.value }
  ], payments: [
    { ...normalize(payment), id: "tr_one", accountId: "0", description: "Yesterday A", paidAt: "2026-12-01T12:00:00Z" },
    { ...normalize(payment), id: "tr_two", accountId: "1", description: "Yesterday B", paidAt: "2026-12-01T13:00:00Z" }
  ] };
  assert.equal(frontend.listedPayments().length, 2);
  clock.value = "2026-12-01T23:00:05Z"; // 00:00:05 Amsterdam, 2 December.
  frontend.tick();
  assert.equal(frontend.listedPayments().length, 0);
  assert.equal(frontend.todayHidden, false);
  const tree = JSON.stringify(frontend.getDom());
  assert.ok(tree.includes("Company A") && tree.includes("Company B"));
  assert.ok(!tree.includes("Yesterday A") && !tree.includes("Yesterday B"));
  assert.equal(frontend.summaryRows().length, 2);
  assert.equal(frontend.summaryRows()[0].periodTotals[0].value, "49.95");
  assert.equal(frontend.summaryRows()[1].periodTotals[0].value, "49.95");
  frontend.config.showPaymentAmount = false;
  frontend.config.showPeriodTotal = false;
  for (const grouped of [true, false]) {
    frontend.config.groupPaymentsByDay = grouped;
    const emptyDay = JSON.stringify(frontend.getDom());
    assert.ok(!emptyDay.includes("mollie-list-count"));
    assert.ok(!emptyDay.includes(frontend.paymentCount(0)));
    assert.ok(!emptyDay.includes(frontend.t("MOLLIE_NO_MATCHING")));
    assert.ok(emptyDay.includes("Company A") && emptyDay.includes("Company B"));
    assert.ok(emptyDay.includes(frontend.paymentCount(1)));
  }
  frontend.config.paymentListPeriod = "period";
  assert.equal(frontend.listedPayments().length, 2);
});

test("summary label, gross, fees and optional count follow the chosen period independently of the list limit", () => {
  const frontend = loadFrontend({ value: "2026-12-01T14:00:00Z" });
  frontend.config.onlyShowOnPaymentInPeriod = true;
  frontend.config.maxPayments = 1;
  frontend.state = { companies: [{ id: "0", name: "Voorbeeld", updatedAt: "2026-12-01T14:00:00Z", transactionFee: "0.32" }],
    payments: [
      ["10.00", "2026-12-01T10:00:00Z"],
      ["20.00", "2026-11-30T10:00:00Z"],
      ["40.00", "2026-11-24T10:00:00Z"]
    ].map(([value, paidAt], index) => ({ ...normalize(payment), id: "tr_period" + index, accountId: "0", paidAt,
      amount: { value, currency: "EUR" } })) };
  const findTotal = node => node.className?.includes("mollie-period-total") ? node :
    (node.children || []).map(findTotal).find(Boolean);
  for (const [period, value, count, fee] of [["day", "10.00", 1, "0.32"], ["week", "30.00", 2, "0.64"], ["days", "70.00", 3, "0.96"]]) {
    frontend.config.paymentPeriod = period;
    frontend.config.paymentDays = 14;
    const row = frontend.summaryRows()[0];
    assert.equal(row.periodTotals[0].value, value);
    assert.equal(row.periodBalances[0].fee, fee);
    assert.equal(row.periodCount, count);
    let total = findTotal(frontend.getDom());
    assert.equal(total.children[0].textContent, frontend.periodLabel());
    assert.equal(total.children[1].textContent, frontend.formatMoney(value, "EUR"));
    assert.equal(total.children[0].children.length, 0); // Count hidden by default.
    frontend.config.showPaymentCount = true;
    total = findTotal(frontend.getDom());
    assert.equal(total.children[0].children[0].textContent, frontend.paymentCount(count));
    frontend.config.showPaymentCount = false;
  }
});

test("payment amounts and period amounts can independently become counters without leaking fees or hidden descriptions", () => {
  const frontend = loadFrontend({ value: "2026-12-01T14:00:00Z" });
  frontend.config.onlyShowOnPaymentInPeriod = true;
  frontend.config.paymentListPeriod = "day";
  frontend.config.maxPayments = 1;
  frontend.config.showDescription = false;
  frontend.config.showNetBalance = true;
  frontend.state = { companies: [{ id: "0", name: "Voorbeeld", updatedAt: "2026-12-01T14:00:00Z", transactionFee: "0.32" }],
    payments: [
      { ...normalize(payment), id: "tr_privacy1", accountId: "0", method: "ideal", description: "PRIVATE €21,23", amount: { value: "21.23", currency: "EUR" }, paidAt: "2026-12-01T13:00:00Z" },
      { ...normalize(payment), id: "tr_privacy2", accountId: "0", method: "wero", amount: { value: "34.56", currency: "EUR" }, paidAt: "2026-12-01T10:00:00Z" }
    ] };
  for (const grouped of [true, false]) {
    frontend.config.groupPaymentsByDay = grouped;
    for (const showPaymentAmount of [true, false]) for (const showPeriodTotal of [true, false]) {
      frontend.config.showPaymentAmount = showPaymentAmount;
      frontend.config.showPeriodTotal = showPeriodTotal;
      const tree = JSON.stringify(frontend.getDom());
      assert.equal(tree.includes(frontend.formatMoney("21.23", "EUR")), showPaymentAmount);
      assert.equal(tree.includes(frontend.formatMoney("55.79", "EUR")), showPeriodTotal);
      assert.equal(tree.includes(frontend.formatMoney("55.15", "EUR")), showPeriodTotal);
      assert.equal(tree.includes("PRIVATE"), false);
      assert.ok(tree.includes(frontend.t("MOLLIE_PAID_VIA", { method: "iDEAL" })));
      if (!showPaymentAmount) assert.ok(tree.includes("mollie-list-count"));
      if (!showPeriodTotal || !showPaymentAmount) assert.ok(tree.includes(frontend.t("MOLLIE_PAYMENT_COUNT", { count: 2 })));
    }
  }
  frontend.config.showPaymentMethod = false;
  const hidden = JSON.stringify(frontend.getDom());
  assert.ok(!hidden.includes("iDEAL"));
  assert.ok(hidden.includes(frontend.t("MOLLIE_PAYMENT_RECEIVED")));
});

test("methods follow Mollie codes and never guess a Tikkie origin", () => {
  const frontend = loadFrontend();
  assert.equal(frontend.paymentMethodLabel({ method: "ideal" }), "iDEAL");
  assert.equal(frontend.paymentMethodLabel({ method: "wero" }), "Wero");
  assert.equal(frontend.paymentMethodLabel({ method: "banktransfer" }), frontend.t("MOLLIE_METHOD_BANKTRANSFER"));
  assert.equal(frontend.paymentMethodLabel({ method: "creditcard" }), frontend.t("MOLLIE_METHOD_CARD"));
  assert.equal(frontend.paymentMethodLabel({ method: null }), frontend.t("MOLLIE_METHOD_UNKNOWN"));
  assert.equal(frontend.paymentMethodLabel({ method: "constructor" }), frontend.t("MOLLIE_METHOD_UNKNOWN"));
});

test("bottom modules follow the matching upper column width, with a resize observer and no peer layout mutations", () => {
  let width = 360, observed, callback, updates = 0;
  const reference = { children: [{}], getBoundingClientRect: () => ({ width }) };
  const selectors = [];
  const document = { createElement: tag => ({ tag, style: { setProperty(name, value) { this[name] = value; } }, children: [], appendChild(child) { this.children.push(child); } }),
    querySelector: selector => { selectors.push(selector); return reference; },
    ResizeObserver: class { constructor(cb) { callback = cb; } observe(node) { observed = node; } disconnect() {} }
  };
  const frontend = loadFrontend({ value: "2026-12-01T14:00:00Z" }, "nl", document);
  frontend.data = { position: "bottom_left" };
  frontend.config.onlyShowOnPaymentInPeriod = false;
  frontend.state = { payments: [] };
  assert.equal(frontend.getDom().style["--mollie-region-width"], "360px");
  assert.equal(selectors.at(-1), ".region.top.left > .container");
  frontend.updateDom = () => updates++;
  frontend.observeColumn();
  assert.equal(observed, reference);
  width = 420; callback();
  assert.equal(updates, 1);
  assert.equal(frontend.getDom().style["--mollie-region-width"], "420px");
  assert.equal(reference.style, undefined);
  frontend.data.position = "bottom_right";
  assert.equal(frontend.columnWidth(), 420);
  assert.equal(selectors.at(-1), ".region.top.right > .container");
  frontend.data.position = "top_left";
  assert.equal(frontend.columnWidth(), null);
});

test("logo replaces the text header and payment dates remain hidden unless requested", () => {
  const frontend = loadFrontend({ value: "2026-12-01T14:00:00Z" });
  frontend.data = { header: "Recente betalingen" };
  frontend.state = { companies: [{ id: "0", name: "Voorbeeld", updatedAt: "2026-12-01T14:00:00Z" }],
    payments: [{ ...normalize(payment), accountId: "0", paidAt: "2026-12-01T10:00:00Z" }] };
  let tree = JSON.stringify(frontend.getDom());
  assert.equal(frontend.getHeader(), "");
  assert.ok(tree.includes("assets/mollie-wero.png"));
  assert.ok(!tree.includes(frontend.formatDate("2026-12-01T10:00:00Z")));
  frontend.config.showTime = true;
  assert.ok(JSON.stringify(frontend.getDom()).includes(frontend.formatDate("2026-12-01T10:00:00Z")));
  frontend.config.showLogo = false;
  assert.equal(frontend.getHeader(), "Recente betalingen");
  assert.ok(!JSON.stringify(frontend.getDom()).includes("assets/mollie-wero.png"));
  frontend.config.onlyShowOnPaymentInPeriod = true;
  frontend.state.payments = [];
  assert.equal(frontend.getDom().children.length, 0);
});

test("module name, styles, assets and translation file paths match the final package name", () => {
  const frontend = loadFrontend();
  const root = path.join(__dirname, "..");
  for (const style of frontend.getStyles()) assert.ok(fs.existsSync(path.join(root, style)));
  for (const translation of Object.values(frontend.getTranslations())) assert.ok(fs.existsSync(path.join(root, translation)));
  const css = fs.readFileSync(path.join(root, "MMM-MolliePayments.css"), "utf8");
  assert.ok(css.includes(".MMM-MolliePayments.mollie-money-host"));
  assert.equal(/\.MMM-Mollie(?!Payments)/.test(css), false);
  assert.ok(fs.existsSync(path.join(root, "assets/money-bag.png")));
  assert.ok(fs.existsSync(path.join(root, "assets/cash-register.mp3")));
});
