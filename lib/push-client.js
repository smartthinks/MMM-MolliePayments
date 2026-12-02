"use strict";

const crypto = require("node:crypto");

function validatePushConfig(value) {
  if (!value || !/^[a-z0-9-]{2,12}$/.test(value.cluster || "") ||
      !/^[a-zA-Z0-9]{8,80}$/.test(value.key || "") ||
      !/^[a-zA-Z0-9]{16,128}$/.test(value.secret || "") ||
      !/^private-[a-zA-Z0-9_-]{1,100}$/.test(value.channel || "")) {
    throw new Error("MOLLIE_ERROR_PUSH_CONFIG");
  }
  return { cluster: value.cluster, key: value.key, secret: value.secret, channel: value.channel };
}

class PushClient {
  constructor(options) {
    this.config = validatePushConfig(options.config);
    this.onSignal = options.onSignal;
    this.onStatus = options.onStatus;
    this.socketFactory = options.socketFactory || (url => new WebSocket(url));
    this.setTimer = options.setTimer || setTimeout;
    this.clearTimer = options.clearTimer || clearTimeout;
    this.stopped = true;
    this.attempt = 0;
    this.seen = new Set();
  }

  start() { this.stopped = false; this.connect(); }

  connect() {
    if (this.stopped) return;
    this.onStatus("connecting");
    const config = this.config;
    let socket;
    try {
      socket = this.socketFactory(`wss://ws-${config.cluster}.pusher.com/app/${config.key}?protocol=7&client=mmm-mollie&version=1.0.0`);
    } catch { this.reconnect(); return; }
    this.socket = socket;
    this.subscribed = false;
    this.fatal = false;
    this.activitySeconds = 120;
    this.connectTimer = this.setTimer(() => socket.close(), 15000);
    socket.addEventListener("message", event => {
      if (this.stopped || socket !== this.socket) return;
      if (typeof event.data !== "string" || event.data.length > 65536) return;
      let message;
      try { message = JSON.parse(event.data); } catch { return; }
      this.heartbeat(socket);
      let data = message.data;
      try { if (typeof data === "string") data = JSON.parse(data); } catch { return; }
      if (message.event === "pusher:connection_established") {
        if (!/^\d+\.\d+$/.test(data?.socket_id || "")) { socket.close(); return; }
        this.activitySeconds = Math.min(120, Math.max(10, Number(data.activity_timeout) || 120));
        const signature = crypto.createHmac("sha256", config.secret).update(`${data.socket_id}:${config.channel}`).digest("hex");
        socket.send(JSON.stringify({ event: "pusher:subscribe", data: {
          channel: config.channel, auth: `${config.key}:${signature}`
        } }));
      } else if (message.event === "pusher_internal:subscription_succeeded" && message.channel === config.channel) {
        this.clearTimer(this.connectTimer);
        this.subscribed = true;
        this.attempt = 0;
        this.onStatus("connected");
        // A reconciliation read catches payments received during a disconnection.
        this.onSignal({ reason: "connected" });
      } else if (message.event === "pusher:ping") {
        socket.send(JSON.stringify({ event: "pusher:pong", data: {} }));
      } else if (message.event === "pusher:error") {
        this.fatal = Number(data?.code) >= 4000 && Number(data?.code) < 4100;
        this.onStatus("error");
        socket.close();
      } else if (this.subscribed && message.channel === config.channel && message.event === "mollie-changed" &&
          ["payment", "test"].includes(data?.reason) && /^[a-f0-9]{32,64}$/.test(data?.revision || "")) {
        if (this.seen.has(data.revision)) return;
        this.seen.add(data.revision);
        if (this.seen.size > 2000) this.seen.delete(this.seen.values().next().value);
        this.onSignal({ reason: data.reason });
      }
    });
    socket.addEventListener("error", () => {
      if (socket === this.socket && !this.stopped) socket.close();
    });
    socket.addEventListener("close", event => {
      if (socket !== this.socket || this.stopped) return;
      this.socket = null;
      if (this.fatal || (event?.code >= 4000 && event?.code < 4100)) {
        this.clearTimer(this.connectTimer);
        this.clearTimer(this.activityTimer);
        this.clearTimer(this.pongTimer);
        this.onStatus("error");
        return;
      }
      this.reconnect();
    });
  }

  heartbeat(socket) {
    this.clearTimer(this.connectTimer && this.subscribed ? this.connectTimer : null);
    this.clearTimer(this.activityTimer);
    this.clearTimer(this.pongTimer);
    this.activityTimer = this.setTimer(() => {
      if (this.stopped || socket !== this.socket) return;
      try { socket.send(JSON.stringify({ event: "pusher:ping", data: {} })); }
      catch { socket.close(); return; }
      this.pongTimer = this.setTimer(() => socket.close(), 30000);
    }, this.activitySeconds * 1000);
  }

  reconnect() {
    this.clearTimer(this.connectTimer);
    this.clearTimer(this.activityTimer);
    this.clearTimer(this.pongTimer);
    if (this.stopped) return;
    this.onStatus("error");
    const delay = Math.min(60000, 2000 * 2 ** Math.min(this.attempt++, 5));
    this.reconnectTimer = this.setTimer(() => this.connect(), delay);
  }

  stop() {
    this.stopped = true;
    for (const name of ["connectTimer", "activityTimer", "pongTimer", "reconnectTimer"]) this.clearTimer(this[name]);
    this.socket?.close();
    this.socket = null;
  }
}

module.exports = { PushClient, validatePushConfig };
