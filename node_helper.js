"use strict";

const NodeHelper = require("node_helper");
const { readAccounts, loadOverview, errorDetails, readPushConfig, getPayments } = require("./lib/payments");
const { PushClient } = require("./lib/push-client");
const officeHours = require("./office-hours");

module.exports = NodeHelper.create({
  start() {
    this.stopped = false;
    this.running = false;
    this.timer = null;
    this.state = null;
    this.updateInterval = 2 * 60 * 60 * 1000;
    this.lastAttemptAt = 0;
    this.retryNotBefore = 0;
    this.apiFailures = 0;
    this.busy = false;
    this.pollingEnabled = true;
    this.outsideOfficeHoursPollingEnabled = true;
    this.outsideOfficeHoursUpdateInterval = 14400000;
    this.outsideOfficeHoursStartedAt = 0;
    this.webhookEnabled = false;
    this.webhookTestEnabled = false;
    this.pendingRefresh = false;
    this.officeActive = true;
    this.officeSettings = { enabled: false };
    this.officeTimer = setInterval(() => this.applyOfficeHours(), 15000);
  },

  socketNotificationReceived(notification, payload) {
    if (notification !== "MOLLIE_SUBSCRIBE") return;
    const requested = Number(payload?.updateInterval);
    const interval = Number.isFinite(requested) ? Math.min(86400000, Math.max(60000, requested)) : 7200000;
    const pollingEnabled = payload?.pollingEnabled !== false;
    const webhookEnabled = payload?.webhookEnabled === true;
    const outsideEnabled = payload?.outsideOfficeHoursPollingEnabled !== false;
    const outsideRequested = Number(payload?.outsideOfficeHoursUpdateInterval);
    const outsideInterval = Number.isFinite(outsideRequested) ? Math.min(86400000, Math.max(60000, outsideRequested)) : 14400000;
    const changed = interval !== this.updateInterval || pollingEnabled !== this.pollingEnabled ||
      outsideEnabled !== this.outsideOfficeHoursPollingEnabled || outsideInterval !== this.outsideOfficeHoursUpdateInterval;
    const pushChanged = webhookEnabled !== this.webhookEnabled;
    this.updateInterval = interval;
    this.pollingEnabled = pollingEnabled;
    this.outsideOfficeHoursPollingEnabled = outsideEnabled;
    this.outsideOfficeHoursUpdateInterval = outsideInterval;
    this.webhookEnabled = webhookEnabled;
    this.webhookTestEnabled = payload?.webhookTestEnabled === true;
    try { this.officeSettings = officeHours.normalize(payload?.officeHours, payload?.timeZone || "Europe/Amsterdam"); }
    catch { this.officeSettings = { enabled: true, invalid: true }; }
    const wasActive = this.officeActive;
    this.officeActive = !this.officeSettings.invalid && officeHours.isActive(this.officeSettings);
    if (!this.officeActive && (wasActive || !this.outsideOfficeHoursStartedAt)) this.outsideOfficeHoursStartedAt = Date.now();
    if (wasActive !== this.officeActive) this.sendSocketNotification("MOLLIE_OFFICE_STATUS", { active: this.officeActive });
    if (!this.officeActive) {
      this.pollAbort?.abort();
      clearTimeout(this.timer);
      clearTimeout(this.pushRefreshTimer);
      this.pendingRefresh = false;
      this.pushClient?.stop();
      this.pushClient = null;
    }
    if (pushChanged || (webhookEnabled && !this.pushClient)) this.configurePush();
    else if (this.pushStatus) this.sendSocketNotification("MOLLIE_PUSH_STATUS", this.pushStatus);
    if (this.state) this.state.updateInterval = this.officeActive ? interval : outsideInterval;
    if (this.state) this.sendSocketNotification("MOLLIE_STATE", this.state);
    if (!this.running) {
      this.running = true;
      // Fill the overview once after every start, even outside office hours.
      this.poll("startup");
    } else if (!wasActive && this.officeActive) {
      this.poll();
    } else if ((changed || !this.officeActive) && !this.busy) {
      this.schedule();
    }
  },

  schedule() {
    clearTimeout(this.timer);
    if (this.stopped || this.officeSettings.invalid) return;
    const outside = !this.officeActive;
    if (outside ? !this.outsideOfficeHoursPollingEnabled : !this.pollingEnabled) return;
    const interval = outside ? this.outsideOfficeHoursUpdateInterval : this.updateInterval;
    const anchor = outside ? Math.max(this.lastAttemptAt, this.outsideOfficeHoursStartedAt) : this.lastAttemptAt;
    const next = Math.max(anchor + interval, this.retryNotBefore);
    this.timer = setTimeout(() => this.poll(outside ? "outsideOfficeHours" : "poll"), Math.max(0, next - Date.now()));
  },

  configurePush() {
    this.pushClient?.stop();
    this.pushClient = null;
    if (!this.webhookEnabled || !this.officeActive) {
      clearTimeout(this.pushRefreshTimer);
      this.pendingRefresh = false;
      this.pushStatus = { state: this.webhookEnabled ? "paused" : "disabled" };
      this.sendSocketNotification("MOLLIE_PUSH_STATUS", this.pushStatus);
      return;
    }
    try {
      this.pushClient = new PushClient({ config: readPushConfig(),
        onStatus: state => {
          this.pushStatus = { state };
          this.sendSocketNotification("MOLLIE_PUSH_STATUS", this.pushStatus);
        },
        onSignal: signal => {
          if (signal.reason === "test") {
            if (this.webhookTestEnabled) this.sendSocketNotification("MOLLIE_PUSH_TEST");
          } else this.queueRefresh();
        }
      });
      this.pushClient.start();
    } catch {
      this.pushStatus = { state: "error", code: "MOLLIE_ERROR_PUSH_CONFIG" };
      this.sendSocketNotification("MOLLIE_PUSH_STATUS", this.pushStatus);
    }
  },

  queueRefresh() {
    if (this.stopped || !this.webhookEnabled || !this.officeActive) return;
    this.pendingRefresh = true;
    if (this.busy) return;
    clearTimeout(this.pushRefreshTimer);
    const delay = Math.max(500, this.retryNotBefore - Date.now(), 3000 - (Date.now() - this.lastAttemptAt));
    this.pushRefreshTimer = setTimeout(() => {
      this.pendingRefresh = false;
      this.poll("push");
    }, delay);
  },

  async poll(reason = "initial") {
    const startup = reason === "startup";
    const outside = reason === "outsideOfficeHours";
    if (this.stopped || this.busy || (outside && (this.officeActive || this.officeSettings.invalid || !this.outsideOfficeHoursPollingEnabled)) ||
        (!this.officeActive && !startup && !outside)) return;
    this.busy = true;
    this.lastAttemptAt = Date.now();
    this.pollAbort = new AbortController();
    try {
      const overview = await loadOverview(readAccounts(), this.state || {}, key => getPayments(key, fetch, this.pollAbort.signal));
      const { retryMs, ...state } = overview;
      this.retryNotBefore = retryMs ? Date.now() + Math.min(2147483647, retryMs) : 0;
      this.state = state;
      if (state.error) this.retryNotBefore = Math.max(this.retryNotBefore, Date.now() + 60000);
    } catch (error) {
      this.retryNotBefore = Date.now() + Math.min(2147483647, Math.max(60000, error.retryMs || 0));
      this.state = { ...this.state, error: error.message, errors: [errorDetails(error)] };
    }
    if (this.state.error) {
      this.apiFailures++;
      this.retryNotBefore = Math.max(this.retryNotBefore,
        Date.now() + Math.min(900000, 60000 * 2 ** Math.min(this.apiFailures - 1, 4)));
    } else this.apiFailures = 0;
    this.busy = false;
    if (this.stopped || (!this.officeActive && !startup && !outside)) return;
    this.state.updateInterval = this.officeActive ? this.updateInterval : this.outsideOfficeHoursUpdateInterval;
    this.sendSocketNotification("MOLLIE_STATE", this.state);
    this.schedule();
    if (this.state.error && reason !== "poll" && !outside && this.officeActive && this.webhookEnabled) this.pendingRefresh = true;
    if (this.pendingRefresh) this.queueRefresh();
  },

  stop() {
    this.stopped = true;
    this.pollAbort?.abort();
    clearTimeout(this.timer);
    clearTimeout(this.pushRefreshTimer);
    this.pushClient?.stop();
    clearInterval(this.officeTimer);
  },

  applyOfficeHours() {
    if (this.stopped) return;
    const active = !this.officeSettings.invalid && officeHours.isActive(this.officeSettings);
    if (active === this.officeActive) return;
    this.officeActive = active;
    this.sendSocketNotification("MOLLIE_OFFICE_STATUS", { active });
    if (!active) {
      this.outsideOfficeHoursStartedAt = Date.now();
      this.pollAbort?.abort();
      clearTimeout(this.timer);
      clearTimeout(this.pushRefreshTimer);
      this.pendingRefresh = false;
      this.pushClient?.stop();
      this.pushClient = null;
      this.pushStatus = { state: "paused" };
      this.sendSocketNotification("MOLLIE_PUSH_STATUS", this.pushStatus);
      this.schedule();
    } else {
      clearTimeout(this.timer);
      if (this.webhookEnabled) this.configurePush();
      if (this.pollingEnabled || this.webhookEnabled) this.poll("initial");
    }
  }
});
