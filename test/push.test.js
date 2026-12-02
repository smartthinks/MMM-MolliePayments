"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { PushClient, validatePushConfig } = require("../lib/push-client");
const hours = require("../office-hours");
const pushConfig = { key: "publickey12345678", secret: "privatesecret1234567890", cluster: "eu", channel: "private-mmm-mollie" };

test("private push connection authenticates subscription, deduplicates messages and uses heartbeat rather than polling", () => {
  const sockets = [], timers = [], signals = [], statuses = [];
  const client = new PushClient({ config: pushConfig, onSignal: signal => signals.push(signal), onStatus: status => statuses.push(status),
    setTimer: (fn, ms) => { const timer = { fn, ms }; timers.push(timer); return timer; },
    clearTimer: timer => { if (timer) timer.canceled = true; },
    socketFactory: url => {
      const socket = { url, listeners: {}, sent: [], addEventListener(name, fn) { this.listeners[name] = fn; },
        send(text) { this.sent.push(JSON.parse(text)); }, close() { this.closed = true; this.listeners.close?.(); },
        emit(value) { this.listeners.message({ data: JSON.stringify(value) }); }
      };
      sockets.push(socket); return socket;
    }
  });
  client.start();
  const socket = sockets[0];
  assert.ok(socket.url.startsWith("wss://ws-eu.pusher.com/"));
  assert.equal(socket.url.includes(pushConfig.secret), false);
  socket.emit({ event: "pusher:connection_established", data: JSON.stringify({ socket_id: "123.456", activity_timeout: 120 }) });
  const expected = crypto.createHmac("sha256", pushConfig.secret).update("123.456:" + pushConfig.channel).digest("hex");
  assert.equal(socket.sent[0].data.auth, pushConfig.key + ":" + expected);
  socket.emit({ event: "pusher_internal:subscription_succeeded", channel: pushConfig.channel, data: {} });
  assert.equal(statuses.at(-1), "connected");
  assert.equal(signals[0].reason, "connected");
  const message = { event: "mollie-changed", channel: pushConfig.channel, data: { reason: "payment", revision: "a".repeat(64) } };
  socket.emit(message); socket.emit(message);
  assert.equal(signals.filter(signal => signal.reason === "payment").length, 1);
  socket.emit({ ...message, channel: "public-untrusted", data: { reason: "payment", revision: "b".repeat(64) } });
  assert.equal(signals.length, 2);
  client.activityTimer.fn();
  assert.equal(socket.sent.at(-1).event, "pusher:ping");
  socket.emit({ event: "pusher:pong", data: {} });
  assert.ok(client.pongTimer.canceled);
  socket.close();
  assert.equal(statuses.at(-1), "error");
  assert.ok(client.reconnectTimer.ms >= 1000);
  client.stop();
  assert.ok(client.reconnectTimer.canceled);
  assert.throws(() => validatePushConfig({ ...pushConfig, channel: "public-channel" }));
  assert.throws(() => validatePushConfig({ ...pushConfig, cluster: "evil.example.com" }));
});

function helperHarness(value = "2026-12-01T10:00:00Z") {
  const clock = { value }, timers = [], pushes = [], messages = [];
  let helper, calls = 0;
  let failure = false;
  class Clock extends Date {
    constructor(...args) { super(...(args.length ? args : [clock.value])); }
    static now() { return Date.parse(clock.value); }
  }
  class FakePush {
    constructor(options) { this.options = options; pushes.push(this); }
    start() { this.options.onStatus("connected"); }
    stop() { this.stopped = true; }
  }
  const timer = (fn, ms) => { const result = { fn, ms }; timers.push(result); return result; };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../node_helper.js"), "utf8"), {
    module: { exports: {} }, Date: Clock, AbortController,
    require: name => name === "node_helper" ? { create: value => { helper = value; return value; } } :
      name === "./lib/push-client" ? { PushClient: FakePush } :
      name === "./office-hours" ? { normalize: hours.normalize, isActive: config => hours.isActive(config, new Date(clock.value)) } : {
        readAccounts: () => [], readPushConfig: () => pushConfig, errorDetails: () => ({ code: "MOLLIE_ERROR_UNKNOWN" }),
        loadOverview: async () => { calls++; return { payments: [], companies: [], updatedAt: clock.value,
          error: failure ? "temporary error" : null, retryMs: failure ? 120000 : 0 }; }
      },
    setTimeout: timer, clearTimeout: item => { if (item) item.canceled = true; }, setInterval: () => 1, clearInterval() {}
  });
  helper.sendSocketNotification = (name, data) => messages.push({ name, data });
  helper.start();
  return { helper, clock, timers, pushes, messages, get calls() { return calls; }, set failure(value) { failure = value; } };
}
const flush = () => new Promise(resolve => setImmediate(resolve));

test("polling only, webhook only, both and neither obey independent update switches", async () => {
  for (const [pollingEnabled, webhookEnabled] of [[true, false], [false, true], [true, true], [false, false]]) {
    const h = helperHarness();
    h.helper.socketNotificationReceived("MOLLIE_SUBSCRIBE", { pollingEnabled, webhookEnabled, updateInterval: 3600000 });
    await flush();
    assert.equal(h.calls, 1); // One initial reconciliation, regardless of periodic setting.
    assert.equal(h.pushes.length, webhookEnabled ? 1 : 0);
    assert.equal(h.timers.filter(timer => !timer.canceled && timer.ms === 3600000).length, pollingEnabled ? 1 : 0);
    h.helper.stop();
  }
});

test("push test changes no totals, real push triggers one reconciliation, and retries honor cooldown", async () => {
  const h = helperHarness();
  h.helper.socketNotificationReceived("MOLLIE_SUBSCRIBE", { pollingEnabled: false, webhookEnabled: true, webhookTestEnabled: true });
  await flush();
  h.pushes[0].options.onSignal({ reason: "test" });
  assert.ok(h.messages.some(message => message.name === "MOLLIE_PUSH_TEST"));
  assert.equal(h.calls, 1);
  h.pushes[0].options.onSignal({ reason: "payment" });
  h.pushes[0].options.onSignal({ reason: "payment" });
  const pending = h.timers.filter(timer => !timer.canceled);
  assert.equal(pending.length, 1);
  h.clock.value = "2026-12-01T10:00:03Z";
  pending[0].fn(); await flush();
  assert.equal(h.calls, 2);
  h.failure = true;
  await h.helper.poll("push");
  assert.ok(h.timers.at(-1).ms >= 120000);
  h.helper.stop();
});

test("startup outside office hours fills the overview once; disabling outside polling leaves no timer", async () => {
  for (const [pollingEnabled, webhookEnabled] of [[false, true], [true, false], [true, true], [false, false]]) {
    const h = helperHarness("2026-12-01T21:30:00Z");
    const settings = { pollingEnabled, webhookEnabled, outsideOfficeHoursPollingEnabled: false,
      officeHours: { enabled: true, start: "06:45", end: "21:00" }, timeZone: "Europe/Amsterdam" };
    h.helper.socketNotificationReceived("MOLLIE_SUBSCRIBE", settings);
    await flush();
    assert.equal(h.calls, 1);
    assert.equal(h.pushes.length, 0);
    assert.ok(h.messages.some(message => message.name === "MOLLIE_STATE" && message.data.updatedAt === h.clock.value));
    assert.equal(h.messages.filter(message => message.name === "MOLLIE_PUSH_TEST").length, 0);
    assert.equal(h.timers.filter(timer => !timer.canceled).length, 0);
    h.helper.socketNotificationReceived("MOLLIE_SUBSCRIBE", settings);
    h.helper.queueRefresh();
    await h.helper.poll();
    await flush();
    assert.equal(h.calls, 1);
    h.clock.value = "2026-12-02T05:45:00Z";
    h.helper.applyOfficeHours();
    await flush();
    assert.equal(h.calls, pollingEnabled || webhookEnabled ? 2 : 1);
    h.helper.stop();
  }
});

test("office hours pause all network work at closing and reconcile once on reopening", async () => {
  const h = helperHarness("2026-12-01T18:59:00Z"); // 19:59 Amsterdam
  h.helper.socketNotificationReceived("MOLLIE_SUBSCRIBE", { pollingEnabled: false, webhookEnabled: true,
    officeHours: { enabled: true, start: "06:30", end: "20:00" }, timeZone: "Europe/Amsterdam" });
  await flush();
  assert.equal(h.calls, 1);
  h.clock.value = "2026-12-01T19:00:00Z";
  h.helper.applyOfficeHours();
  assert.ok(h.pushes[0].stopped);
  h.helper.queueRefresh(); await h.helper.poll();
  assert.equal(h.calls, 1);
  h.clock.value = "2026-12-02T05:30:00Z";
  h.helper.applyOfficeHours(); await flush();
  assert.equal(h.calls, 2);
  assert.equal(h.pushes.length, 2);
  h.helper.stop();
});

test("outside hours default to a silent four-hour refresh independent of daytime polling, then cancel on opening", async () => {
  const h = helperHarness("2026-12-01T21:30:00Z");
  const settings = { pollingEnabled: false, webhookEnabled: true,
    officeHours: { enabled: true, start: "06:45", end: "21:00" }, timeZone: "Europe/Amsterdam" };
  h.helper.socketNotificationReceived("MOLLIE_SUBSCRIBE", settings);
  await flush();
  assert.equal(h.calls, 1);
  assert.equal(h.pushes.length, 0);
  let pending = h.timers.filter(timer => !timer.canceled);
  assert.equal(pending.length, 1);
  assert.equal(pending[0].ms, 14400000);
  h.clock.value = "2026-12-02T01:30:00Z";
  pending[0].fn(); await flush();
  assert.equal(h.calls, 2);
  assert.equal(h.pushes.length, 0);
  assert.equal(h.messages.filter(message => message.name === "MOLLIE_PUSH_TEST").length, 0);
  assert.equal(h.helper.state.updateInterval, 14400000);
  assert.equal(h.timers.at(-1).ms, 14400000);
  const nightTimer = h.timers.at(-1);
  h.clock.value = "2026-12-02T05:45:00Z";
  h.helper.applyOfficeHours(); await flush();
  assert.ok(nightTimer.canceled);
  assert.equal(h.calls, 3);
  assert.equal(h.pushes.length, 1);
  assert.equal(h.timers.at(-1), nightTimer); // No daytime polling when disabled.
  h.helper.stop();
});

test("closing starts the outside interval, custom interval and disabling it reschedule safely", async () => {
  const h = helperHarness("2026-12-01T18:59:00Z");
  const settings = { pollingEnabled: true, webhookEnabled: true,
    officeHours: { enabled: true, start: "06:30", end: "20:00" }, timeZone: "Europe/Amsterdam" };
  h.helper.socketNotificationReceived("MOLLIE_SUBSCRIBE", settings); await flush();
  const dayTimer = h.timers.at(-1);
  h.clock.value = "2026-12-01T19:00:00Z";
  h.helper.applyOfficeHours();
  assert.ok(dayTimer.canceled);
  assert.equal(h.timers.at(-1).ms, 14400000);
  assert.equal(h.calls, 1); // No extra API call on closing.
  h.helper.socketNotificationReceived("MOLLIE_SUBSCRIBE", { ...settings, outsideOfficeHoursUpdateInterval: 18000000 });
  assert.equal(h.timers.at(-1).ms, 18000000);
  h.helper.retryNotBefore = Date.parse(h.clock.value) + 21600000;
  h.helper.schedule();
  assert.equal(h.timers.at(-1).ms, 21600000); // Mollie cooldown takes priority.
  h.helper.socketNotificationReceived("MOLLIE_SUBSCRIBE", { ...settings, outsideOfficeHoursPollingEnabled: false });
  assert.equal(h.timers.filter(timer => !timer.canceled).length, 0);
  h.helper.stop();
});

test("office schedule handles local day boundaries, overnight windows, workdays and daylight saving", () => {
  const daytime = hours.normalize({ enabled: true, start: "06:30", end: "20:00" }, "Europe/Amsterdam");
  assert.equal(hours.isActive(daytime, new Date("2026-12-01T05:29:59Z")), false);
  assert.equal(hours.isActive(daytime, new Date("2026-12-01T05:30:00Z")), true);
  assert.equal(hours.isActive(daytime, new Date("2026-12-01T19:00:00Z")), false);
  assert.equal(hours.isActive(daytime, new Date("2026-07-01T04:30:00Z")), true);
  const overnight = hours.normalize({ enabled: true, start: "20:00", end: "06:30", days: [1] }, "Europe/Amsterdam");
  assert.equal(hours.isActive(overnight, new Date("2026-12-07T20:00:00Z")), true);
  assert.equal(hours.isActive(overnight, new Date("2026-12-08T04:00:00Z")), true);
  assert.equal(hours.isActive(overnight, new Date("2026-12-08T06:00:00Z")), false);
  assert.throws(() => hours.normalize({ enabled: true, start: "26:00" }));
});
