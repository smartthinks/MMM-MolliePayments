/* global Module, config, Log, MollieOfficeHours */
Module.register("MMM-MolliePayments", {
  defaults: {
    updateInterval: 2 * 60 * 60 * 1000,
    pollingEnabled: true,
    outsideOfficeHoursPollingEnabled: true,
    outsideOfficeHoursUpdateInterval: 4 * 60 * 60 * 1000,
    webhookEnabled: false,
    webhookTestEnabled: false,
    officeHours: { enabled: true, start: "07:00", end: "19:00" },
    maxPayments: 5,
    statuses: ["paid"],
    onlyShowOnPaymentToday: null,
    onlyShowOnPaymentInPeriod: null,
    paymentPeriod: "week",
    paymentListPeriod: "day",
    weekStartsOn: 1,
    paymentDays: 7,
    showSummary: true,
    showPaymentCount: false,
    showLogo: true,
    showNetBalance: false,
    showLastUpdated: false,
    showCombinedTotal: false,
    showPaymentList: true,
    showPaymentAmount: true,
    showPeriodTotal: true,
    showPaymentMethod: true,
    groupPaymentsByDay: true,
    showDescription: true,
    showTime: false,
    showMoneyAnimation: true,
    moneyAnimationDuration: 5000,
    moneyAnimationScope: "module",
    moneyBagSizeRatio: 0.2,
    testMoneyAnimation: false,
    audioEnabled: false,
    audioVolume: 0.7,
    audioRepeatCount: 1,
    locale: null,
    timeZone: null,
    demoMode: false
  },

  getStyles() { return ["MMM-MolliePayments.css"]; },
  getHeader() { return this.config.showLogo ? "" : (this.data?.header || ""); },
  getScripts() { return [this.file("office-hours.js")]; },

  columnReference() {
    const position = this.data?.position || "";
    const match = /^bottom_(left|right|center)$/.exec(position);
    if (!match || typeof document.querySelector !== "function") return null;
    const reference = document.querySelector(`.region.top.${match[1]} > .container`);
    return reference && reference.children.length ? reference : null;
  },

  columnWidth() {
    const reference = this.columnReference();
    const width = reference?.getBoundingClientRect().width;
    return Number.isFinite(width) && width > 0 ? width : null;
  },

  observeColumn() {
    this.columnObserver?.disconnect();
    const reference = this.columnReference();
    if (reference && typeof ResizeObserver === "function") {
      this.columnObserver = new ResizeObserver(() => this.updateDom(0));
      this.columnObserver.observe(reference);
    }
  },

  isOfficeActive(date = new Date()) {
    if (!this.config.officeHours?.enabled) return true;
    try { return MollieOfficeHours.isActive(MollieOfficeHours.normalize(this.config.officeHours, this.getTimeZone()), date); }
    catch { return false; }
  },

  getTranslations() {
    return { en: "translations/en.json", nl: "translations/nl.json", de: "translations/de.json", fr: "translations/fr.json" };
  },

  t(key, variables = {}) { return this.translate(key, variables); },

  getLanguage() {
    const mirrorConfig = typeof config === "object" && config ? config : {};
    const language = String(mirrorConfig.language || "nl").toLowerCase().split(/[-_]/)[0];
    return ["nl", "en", "de", "fr"].includes(language) ? language : "en";
  },

  errorText(state) {
    if (!Array.isArray(state.errors) || !state.errors.length) return this.t("MOLLIE_ERROR_UNKNOWN");
    return state.errors.map(error => {
      const code = error.code || "MOLLIE_ERROR_UNKNOWN";
      let message = this.t(code, error.params || {});
      if (message === code) message = this.t("MOLLIE_ERROR_UNKNOWN");
      return (error.company ? error.company + ": " : "") + message;
    }).join(" · ");
  },

  getLocale() {
    const mirrorConfig = typeof config === "object" && config ? config : {};
    return this.config.locale || mirrorConfig.locale || mirrorConfig.language || "nl-NL";
  },

  getTimeZone() {
    const mirrorConfig = typeof config === "object" && config ? config : {};
    return this.config.timeZone || mirrorConfig.timeZone || "Europe/Amsterdam";
  },

  weekStartDayNumber(today) {
    if (today === null) return null;
    const requested = Number(this.config.weekStartsOn);
    const startDay = Number.isInteger(requested) && requested >= 0 && requested <= 6 ? requested : 1;
    return today - (((today + 4 - startDay) % 7 + 7) % 7);
  },

  weekStartLabel() {
    const requested = Number(this.config.weekStartsOn);
    const startDay = Number.isInteger(requested) && requested >= 0 && requested <= 6 ? requested : 1;
    return new Intl.DateTimeFormat(this.getLanguage(), { weekday: "long", timeZone: "UTC" })
      .format(new Date(Date.UTC(2026, 0, 4 + startDay)));
  },

  start() {
    this.config.officeHours = { ...this.defaults.officeHours, ...this.config.officeHours };
    this.state = null;
    this.domReady = false;
    this.todayHidden = null;
    this.paymentHistory = new Map();
    this.pendingMoneyAnimation = false;
    this.moneyLayer = null;
    this.moneyHost = null;
    this.pushStatus = null;
    if (this.config.demoMode) {
      const now = Date.now();
      this.state = {
        demo: true, updatedAt: new Date(now).toISOString(),
        payments: [
          { id: "demo1", company: this.t("MOLLIE_DEMO_COMPANY", { number: 1 }), description: this.t("MOLLIE_DEMO_ORDER", { number: "1042" }), status: "paid", amount: { value: "49.95", currency: "EUR" }, createdAt: new Date(now - 120000).toISOString() },
          { id: "demo2", company: this.t("MOLLIE_DEMO_COMPANY", { number: 2 }), description: this.t("MOLLIE_DEMO_ORDER", { number: "1041" }), status: "paid", amount: { value: "25.00", currency: "EUR" }, createdAt: new Date(now - 900000).toISOString() },
          { id: "demo3", company: this.t("MOLLIE_DEMO_COMPANY", { number: 1 }), description: this.t("MOLLIE_DEMO_ORDER", { number: "1040" }), status: "failed", amount: { value: "12.50", currency: "EUR" }, createdAt: new Date(now - 3600000).toISOString() }
        ]
      };
      for (const payment of this.state.payments) {
        if (payment.status === "paid") {
          payment.paidAt = payment.createdAt;
          payment.method = payment.id === "demo2" ? "wero" : "ideal";
        }
      }
    }
    this.clock = setInterval(() => this.refreshDisplay(), 30000);
  },

  notificationReceived(notification) {
    if (notification === "DOM_OBJECTS_CREATED") {
      this.domReady = true;
      this.observeColumn();
      this.refreshDisplay();
      if (this.config.testMoneyAnimation || this.pendingMoneyAnimation) {
        this.pendingMoneyAnimation = false;
        this.playMoneyAnimation();
      }
      if (!this.config.demoMode) this.sendSocketNotification("MOLLIE_SUBSCRIBE", {
        updateInterval: this.config.updateInterval, pollingEnabled: this.config.pollingEnabled,
        outsideOfficeHoursPollingEnabled: this.config.outsideOfficeHoursPollingEnabled,
        outsideOfficeHoursUpdateInterval: this.config.outsideOfficeHoursUpdateInterval,
        webhookEnabled: this.config.webhookEnabled, webhookTestEnabled: this.config.webhookTestEnabled,
        officeHours: this.config.officeHours, timeZone: this.getTimeZone()
      });
    }
  },

  socketNotificationReceived(notification, payload) {
    if (notification === "MOLLIE_OFFICE_STATUS") {
      if (!payload?.active) this.stopMoneyAnimation();
      return;
    }
    if (notification === "MOLLIE_PUSH_STATUS") {
      this.pushStatus = payload;
      this.updateDom();
      return;
    }
    if (notification === "MOLLIE_PUSH_TEST") {
      if (this.config.webhookEnabled && this.config.webhookTestEnabled && this.isOfficeActive()) {
        if (this.domReady) this.playMoneyAnimation();
        else this.pendingMoneyAnimation = true;
      }
      return;
    }
    if (notification !== "MOLLIE_STATE" || this.config.demoMode) return;
    const newPayment = this.rememberPayments(payload);
    this.state = payload;
    this.refreshDisplay();
    if (newPayment) {
      if (this.domReady) this.playMoneyAnimation();
      else this.pendingMoneyAnimation = true;
    }
  },

  rememberPayments(state) {
    const payments = state?.payments || [];
    const companies = state?.companies || [...new Set(payments.map(payment => payment.accountId ?? payment.company ?? "default"))]
      .map(id => ({ id, updatedAt: state?.updatedAt || "known" }));
    let newlyPaid = false;
    for (const company of companies) {
      // Initial/recovered first snapshots establish a baseline, never a celebration of history.
      if (company.error || !company.updatedAt) continue;
      const key = JSON.stringify([company.id, company.name || "", Boolean(company.testMode)]);
      const matching = payments.filter(payment => (payment.accountId ?? payment.company ?? "default") === company.id);
      const previous = this.paymentHistory.get(key);
      const seen = previous || new Set();
      for (const payment of matching) {
        if (payment.status !== "paid") continue;
        if (previous && !seen.has(payment.id) && payment.paidAt &&
            Number.isFinite(Date.parse(payment.paidAt)) && Date.parse(payment.paidAt) <= Date.now() &&
            this.isOfficeActive(new Date(payment.paidAt)) &&
            (!this.config.officeHours?.enabled || this.calendarDayNumber(payment.paidAt) === this.calendarDayNumber(new Date())) &&
            (!this.periodEnabled() || this.inPaymentPeriod(payment))) newlyPaid = true;
        seen.add(payment.id);
      }
      this.paymentHistory.set(key, seen);
    }
    return newlyPaid;
  },

  playMoneyAnimation() {
    if (!this.isOfficeActive()) return;
    this.playPaymentSound();
    if (!this.config.showMoneyAnimation) return;
    const requested = Number(this.config.moneyAnimationDuration);
    const duration = Number.isFinite(requested) ? Math.min(120000, Math.max(1000, requested)) : 5000;
    clearTimeout(this.moneyTimer);
    if (!this.moneyLayer) {
      const local = this.config.moneyAnimationScope !== "fullscreen";
      const host = local && typeof document.getElementById === "function" ? document.getElementById(this.identifier) : null;
      if (local && !host) { this.pendingMoneyAnimation = true; return; }
      const layer = document.createElement("div");
      layer.className = "mollie-money-layer" + (host ? " mollie-money-local" : "");
      layer.setAttribute("aria-hidden", "true");
      const actor = document.createElement("div");
      actor.className = "mollie-money-actor";
      const bag = document.createElement("img");
      bag.src = this.file("assets/money-bag.png");
      bag.alt = "";
      bag.draggable = false;
      actor.appendChild(bag);
      layer.appendChild(actor);
      if (host) {
        host.classList.add("mollie-money-host");
        if (!this.visiblePayments().length) host.classList.add("mollie-money-test-host");
      }
      (host || document.body).appendChild(layer);
      this.moneyHost = host;
      this.moneyLayer = layer;
      if (this.domReady) this.refreshDisplay();
      const dimensions = () => {
        const width = Math.max(1, host ? host.clientWidth : window.innerWidth);
        const height = Math.max(1, host ? host.clientHeight : window.innerHeight);
        const requestedRatio = Number(this.config.moneyBagSizeRatio);
        const ratio = Number.isFinite(requestedRatio) ? Math.min(0.5, Math.max(0.05, requestedRatio)) : 0.2;
        const size = Math.min(width, height, Math.max(24, Math.min(host ? 120 : 80, width * ratio, height * 0.45)));
        actor.style.width = `${size}px`;
        return { width, height, size };
      };
      const initial = dimensions();
      let x = initial.width * 0.1;
      let y = initial.height * 0.5;
      let vx = Math.max(25, initial.width * 0.2);
      let vy = -initial.height * 0.75;
      let previous = null;
      const animate = now => {
        if (this.moneyLayer !== layer) return;
        const dt = previous === null ? 0 : Math.min(0.04, (now - previous) / 1000);
        previous = now;
        const { width, height, size } = dimensions();
        const padding = size * 0.12;
        const maxX = Math.max(padding, width - size - padding);
        const maxY = Math.max(padding, height - size - padding);
        vy += height * 1.15 * dt;
        x += vx * dt;
        y += vy * dt;
        if (x >= maxX) { x = maxX; vx = -Math.abs(vx); }
        if (x <= padding) { x = padding; vx = Math.abs(vx); }
        if (y >= maxY) { y = maxY; vy = -Math.max(50, height * 0.78); }
        if (y < padding) { y = padding; vy = Math.abs(vy); }
        actor.style.transform = `translate(${x}px, ${y}px) rotate(${Math.sin(now / 170) * 9}deg)`;
        this.moneyFrame = requestAnimationFrame(animate);
      };
      this.moneyFrame = requestAnimationFrame(animate);
    }
    this.moneyTimer = setTimeout(() => this.stopMoneyAnimation(false), duration);
  },

  stopMoneyAnimation(stopAudio = true) {
    clearTimeout(this.moneyTimer);
    if (this.moneyFrame !== undefined) cancelAnimationFrame(this.moneyFrame);
    this.moneyLayer?.remove();
    this.moneyLayer = null;
    this.moneyHost?.classList.remove("mollie-money-host");
    this.moneyHost?.classList.remove("mollie-money-test-host");
    this.moneyHost = null;
    if (stopAudio) this.stopPaymentSound();
    if (this.domReady) this.refreshDisplay();
  },

  playPaymentSound() {
    if (!this.config.audioEnabled || !this.isOfficeActive()) return;
    const generation = (this.audioPlaybackGeneration || 0) + 1;
    this.audioPlaybackGeneration = generation;
    const failed = () => {
      if (this.audioPlaybackGeneration !== generation) return;
      if (this.moneyAudio) this.moneyAudio.onended = null;
      const message = typeof this.translate === "function" ? this.t("MOLLIE_AUDIO_FAILED") :
        "Cash register audio could not be played. Check sound output and browser autoplay permissions.";
      if (typeof Log !== "undefined") Log.warn("[MMM-MolliePayments] " + message);
      else if (typeof console !== "undefined") console.warn("[MMM-MolliePayments] " + message);
    };
    try {
      if (!this.moneyAudio) {
        this.moneyAudio = new Audio(this.file("assets/cash-register.mp3"));
        this.moneyAudio.preload = "auto";
        this.moneyAudio.loop = false;
      }
      this.moneyAudio.pause();
      this.moneyAudio.currentTime = 0;
      const volume = Number(this.config.audioVolume);
      this.moneyAudio.volume = Number.isFinite(volume) ? Math.min(1, Math.max(0, volume)) : 0.7;
      const requestedCount = Number(this.config.audioRepeatCount);
      const count = Number.isFinite(requestedCount) ? Math.min(20, Math.max(1, Math.floor(requestedCount))) : 1;
      let completed = 0;
      const playOnce = () => {
        try {
          this.moneyAudio.currentTime = 0;
          const playback = this.moneyAudio.play();
          if (playback && typeof playback.catch === "function") playback.catch(failed);
        } catch { failed(); }
      };
      this.moneyAudio.onended = () => {
        if (this.audioPlaybackGeneration !== generation || !this.config.audioEnabled) return;
        completed++;
        if (completed < count) playOnce();
        else this.moneyAudio.onended = null;
      };
      playOnce();
    } catch { failed(); }
  },

  stopPaymentSound() {
    this.audioPlaybackGeneration = (this.audioPlaybackGeneration || 0) + 1;
    if (!this.moneyAudio) return;
    this.moneyAudio.onended = null;
    this.moneyAudio.pause();
    this.moneyAudio.currentTime = 0;
  },

  suspend() {
    // MagicMirror calls this asynchronously when hiding the empty payment panel.
    // Full-screen payment effects have their own timer and outlive that panel.
  },

  calendarDay(value) {
    if (!value || !Number.isFinite(new Date(value).getTime())) return null;
    try {
      return new Intl.DateTimeFormat("en-CA", {
        timeZone: this.getTimeZone(), year: "numeric", month: "2-digit", day: "2-digit"
      }).format(new Date(value));
    } catch { return null; }
  },

  periodEnabled() {
    return typeof this.config.onlyShowOnPaymentInPeriod === "boolean" ?
      this.config.onlyShowOnPaymentInPeriod :
      typeof this.config.onlyShowOnPaymentToday === "boolean" ? this.config.onlyShowOnPaymentToday : true;
  },

  calendarDayNumber(value) {
    if (!value || !Number.isFinite(new Date(value).getTime())) return null;
    try {
      const parts = new Intl.DateTimeFormat("en-US", {
        timeZone: this.getTimeZone(), year: "numeric", month: "2-digit", day: "2-digit"
      }).formatToParts(new Date(value));
      const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
      return Date.UTC(Number(values.year), Number(values.month) - 1, Number(values.day)) / 86400000;
    } catch { return null; }
  },

  inPaymentPeriod(payment) {
    const now = new Date();
    const today = this.calendarDayNumber(now);
    const day = this.calendarDayNumber(payment.paidAt);
    if (today === null || day === null || Date.parse(payment.paidAt) > now.getTime()) return false;
    // Legacy configurations retain the old daily behavior.
    const period = this.getPaymentPeriod();
    let start = today;
    if (period === "week") start = this.weekStartDayNumber(today);
    else if (period === "days") start -= Math.min(365, Math.max(1, Math.floor(Number(this.config.paymentDays) || 7))) - 1;
    return day >= start && day <= today;
  },

  getPaymentPeriod() {
    return this.config.onlyShowOnPaymentInPeriod === null && this.config.onlyShowOnPaymentToday === true ?
      "day" : this.config.paymentPeriod;
  },

  periodLabel() {
    const period = this.getPaymentPeriod();
    if (period === "day") return this.t("MOLLIE_PERIOD_DAY");
    if (period === "days") return this.t("MOLLIE_PERIOD_DAYS", {
      days: Math.min(365, Math.max(1, Math.floor(Number(this.config.paymentDays) || 7)))
    });
    return this.t("MOLLIE_PERIOD_WEEK");
  },

  visiblePayments() {
    const payments = this.state?.payments || [];
    if (this.periodEnabled()) {
      return payments.filter(payment => payment.status === "paid" && this.inPaymentPeriod(payment))
        .sort((a, b) => Date.parse(b.paidAt) - Date.parse(a.paidAt));
    }
    const statuses = Array.isArray(this.config.statuses) ? this.config.statuses : ["paid"];
    return payments.filter(payment => !statuses.length || statuses.includes(payment.status));
  },

  listedPayments() {
    const payments = this.visiblePayments();
    if (this.config.paymentListPeriod === "period") return payments;
    const today = this.calendarDayNumber(new Date());
    return payments.filter(payment => today !== null &&
      this.calendarDayNumber(payment.paidAt || payment.createdAt) === today);
  },

  refreshDisplay() {
    this.updateDom();
    if (!this.domReady) return;
    const hidden = Boolean(this.periodEnabled() && !this.visiblePayments().length && !this.moneyHost);
    if (hidden === this.todayHidden) return;
    // Release only our own visibility lock; respect locks from other modules.
    const options = { lockString: this.identifier + "_mollie_today" };
    if (hidden) this.hide(0, undefined, options);
    else this.show(0, undefined, options);
    this.todayHidden = hidden;
  },

  formatDate(value) {
    try {
      return new Intl.DateTimeFormat(this.getLocale(), {
        timeZone: this.getTimeZone(), day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit"
      }).format(new Date(value));
    } catch { return value; }
  },

  formatMoney(value, currency) {
    try { return new Intl.NumberFormat(this.getLocale(), { style: "currency", currency }).format(Number(value)); }
    catch { return `${value} ${currency}`; }
  },

  paymentTotals(payments) {
    // Sum decimal strings exactly; keep currencies and test/live money separate.
    const groups = new Map();
    for (const payment of payments) {
      const key = payment.amount.currency + (payment.testMode ? "_test" : "_live");
      const group = groups.get(key) || { currency: payment.amount.currency, testMode: Boolean(payment.testMode), values: [] };
      group.values.push(payment.amount.value);
      groups.set(key, group);
    }
    return [...groups.values()].map(group => {
      const scale = group.values.reduce((max, value) => Math.max(max, (value.split(".")[1] || "").length), 0);
      let total = 0n;
      for (const value of group.values) {
        const [whole, fraction = ""] = value.split(".");
        total += BigInt(whole + fraction.padEnd(scale, "0"));
      }
      const digits = total.toString().padStart(scale + 1, "0");
      return { currency: group.currency, testMode: group.testMode,
        value: scale ? digits.slice(0, -scale) + "." + digits.slice(-scale) : digits };
    });
  },

  weekBalances(payments) {
    return this.paymentTotals(payments).map(total => {
      const selected = payments.filter(payment => payment.amount.currency === total.currency &&
        Boolean(payment.testMode) === total.testMode);
      if (total.currency !== "EUR") return { ...total, fee: null, net: null };
      let cents = 0n;
      for (const payment of selected) {
        const company = this.state?.companies?.find(company => company.id !== undefined ?
          company.id === payment.accountId : company.name === payment.company);
        const rate = company?.transactionFee ?? (this.state?.demo ? "0.32" : null);
        if (typeof rate !== "string" || !/^\d+\.\d{2}$/.test(rate)) return { ...total, fee: null, net: null };
        cents += BigInt(rate.replace(".", ""));
      }
      const decimal = value => {
        const negative = value < 0n;
        const digits = (negative ? -value : value).toString().padStart(3, "0");
        return (negative ? "-" : "") + digits.slice(0, -2) + "." + digits.slice(-2);
      };
      const [whole, fraction = ""] = total.value.split(".");
      if (fraction.length > 2) return { ...total, fee: null, net: null };
      const gross = BigInt(whole + fraction.padEnd(2, "0"));
      return { ...total, fee: decimal(cents), net: decimal(gross - cents) };
    });
  },

  summaryRows() {
    const state = this.state || {};
    const payments = state.payments || [];
    const today = this.calendarDayNumber(new Date());
    const weekStart = this.weekStartDayNumber(today);
    const paid = payments.filter(payment => payment.status === "paid" && payment.paidAt &&
      Date.parse(payment.paidAt) <= Date.now());
    const companies = state.companies || [...new Set(payments.map(payment => payment.company || this.t("MOLLIE_MY_COMPANY")))]
      .map(name => ({ name }));
    const summarize = (name, selected, known, outdated) => {
      const daily = selected.filter(payment => today !== null && this.calendarDayNumber(payment.paidAt) === today);
      const weekly = selected.filter(payment => {
        const day = this.calendarDayNumber(payment.paidAt);
        return day !== null && weekStart !== null && day >= weekStart && day <= today;
      });
      const periodPayments = selected.filter(payment => this.inPaymentPeriod(payment));
      return { name, known, outdated, periodCount: periodPayments.length,
        periodTotals: this.paymentTotals(periodPayments), periodBalances: this.weekBalances(periodPayments),
        todayCount: daily.length, weekCount: weekly.length,
        payments: selected, today: this.paymentTotals(daily), week: this.paymentTotals(weekly),
        balances: this.weekBalances(weekly) };
    };
    const active = companies.map(company => {
      const selected = paid.filter(payment => company.id !== undefined ? payment.accountId === company.id :
        (payment.company || this.t("MOLLIE_MY_COMPANY")) === company.name);
      const summary = { ...summarize(company.name + (company.testMode ? this.t("MOLLIE_TEST_SUFFIX") : ""), selected,
        !state.companies || Boolean(company.updatedAt), Boolean(company.error)),
        companyId: company.id, companyName: company.name };
      return { selected, summary };
    }).filter(company => !this.periodEnabled() || company.summary.periodCount > 0);
    const rows = active.map(company => company.summary);
    if (this.config.showCombinedTotal && rows.length > 1) {
      rows.push({ ...summarize(this.t("MOLLIE_COMBINED"), active.flatMap(company => company.selected),
        rows.every(row => row.known), rows.some(row => row.outdated)), isCombined: true });
    }
    return rows;
  },

  renderPaymentGroups(parent, payments, add) {
    const sorted = [...payments].sort((a, b) => Date.parse(b.paidAt || b.createdAt) - Date.parse(a.paidAt || a.createdAt));
    const limit = Math.min(50, Math.max(1, Math.floor(Number(this.config.maxPayments) || 5)));
    const shown = sorted.slice(0, limit);
    for (const payment of shown) {
      const timestamp = payment.paidAt || payment.createdAt;
      const line = add(parent, "div", "", "mollie-daily-payment");
      const detail = add(line, "div", "", "mollie-daily-detail");
      this.renderPaymentInfo(detail, payment, timestamp, add);
      if (this.config.showPaymentAmount) add(line, "div", this.formatMoney(payment.amount.value, payment.amount.currency), "bright mollie-amount");
    }
    if (sorted.length > shown.length) add(parent, "div",
      this.t("MOLLIE_LIST_LIMIT", { shown: shown.length, total: sorted.length }), "dimmed xsmall");
    if (!this.config.showPaymentAmount) this.renderListCount(parent, payments.length, add);
  },

  renderListCount(parent, count, add) {
    if (count <= 0) return;
    const row = add(parent, "div", "", "mollie-period-total mollie-list-count");
    add(row, "div", this.config.paymentListPeriod === "period" ? this.periodLabel() : this.t("MOLLIE_PERIOD_DAY"), "mollie-period-label");
    add(row, "div", this.paymentCount(count), "bright mollie-amount");
  },

  paymentCount(count) {
    return this.t(count === 1 ? "MOLLIE_PAYMENT_COUNT_ONE" : "MOLLIE_PAYMENT_COUNT", { count });
  },

  paymentMethodLabel(payment) {
    const labels = { ideal: "iDEAL", wero: "Wero", creditcard: "MOLLIE_METHOD_CARD", banktransfer: "MOLLIE_METHOD_BANKTRANSFER",
      directdebit: "MOLLIE_METHOD_DIRECTDEBIT", paybybank: "MOLLIE_METHOD_PAYBYBANK", paypal: "PayPal",
      applepay: "Apple Pay", googlepay: "Google Pay", bancontact: "Bancontact", pointofsale: "MOLLIE_METHOD_TERMINAL" };
    const label = Object.prototype.hasOwnProperty.call(labels, payment.method) ? labels[payment.method] : null;
    if (!label) return this.t("MOLLIE_METHOD_UNKNOWN");
    return label.startsWith("MOLLIE_") ? this.t(label) : label;
  },

  renderPaymentInfo(parent, payment, timestamp, add) {
    if (this.config.showDescription) add(parent, "div", payment.description || this.t("MOLLIE_NO_DESCRIPTION"), "mollie-daily-description");
    if (this.config.showPaymentMethod) add(parent, "div",
      this.t("MOLLIE_PAID_VIA", { method: this.paymentMethodLabel(payment) }), "dimmed xsmall mollie-payment-method");
    if (this.config.showTime) add(parent, "div", this.formatDate(timestamp), "dimmed xsmall");
    if (!this.config.showDescription && !this.config.showPaymentMethod && !this.config.showTime) {
      add(parent, "div", this.t("MOLLIE_PAYMENT_RECEIVED"), "mollie-daily-description");
    }
  },

  getDom() {
    const root = document.createElement("div");
    root.className = "mollie-wrapper small";
    const columnWidth = this.columnWidth();
    if (columnWidth && root.style) root.style.setProperty("--mollie-region-width", `${columnWidth}px`);
    if (this.periodEnabled() && !this.visiblePayments().length) return root;
    const add = (parent, tag, text, className) => {
      const node = document.createElement(tag);
      node.textContent = text;
      if (className) node.className = className;
      parent.appendChild(node);
      return node;
    };
    const state = this.state;
    if (this.config.showLogo) {
      const brand = add(root, "div", "", "mollie-brand");
      const logo = document.createElement("img");
      logo.src = this.file("assets/mollie-wero.png");
      logo.alt = "Mollie × Wero";
      logo.className = "mollie-logo";
      brand.appendChild(logo);
    }
    if (!state) {
      add(root, "div", this.t("MOLLIE_LOADING"), "dimmed");
      return root;
    }
    if (state.demo) add(root, "div", this.t("MOLLIE_DEMO_NOTICE"), "mollie-notice");
    else if (state.testMode) add(root, "div", this.t("MOLLIE_TEST_NOTICE"), "mollie-notice");
    if (state.error) add(root, "div", this.errorText(state), "mollie-error");
    if (this.config.webhookEnabled && this.pushStatus?.state === "error") {
      add(root, "div", this.t(this.pushStatus.code || "MOLLIE_PUSH_UNAVAILABLE"), "mollie-error");
    }
    const stale = !state.demo && this.config.pollingEnabled !== false && state.updatedAt &&
      Date.now() - Date.parse(state.updatedAt) > (state.updateInterval || this.config.updateInterval) + 60000;
    if ((state.error || stale) && state.payments) {
      add(root, "div", this.t("MOLLIE_STALE_DATA"), "mollie-notice");
    }
    if (state.payments && this.config.showSummary) {
      const summary = add(root, "div", "", "mollie-summary");
      for (const row of this.summaryRows()) {
        const box = add(summary, "div", "", "mollie-summary-row");
        add(box, "div", row.name, "bright mollie-summary-name");
        if (!row.known) {
          add(box, "div", this.t("MOLLIE_UNKNOWN_TOTAL"), "mollie-notice xsmall");
          continue;
        }
        if (this.config.groupPaymentsByDay && this.config.showPaymentList && !row.isCombined) {
          const visible = this.listedPayments().filter(payment => row.companyId !== undefined ?
            payment.accountId === row.companyId : (payment.company || this.t("MOLLIE_MY_COMPANY")) === row.companyName);
          this.renderPaymentGroups(box, visible, add);
        }
        const amounts = totals => totals.map(total => this.formatMoney(total.value, total.currency) +
          (total.testMode ? this.t("MOLLIE_TEST_SUFFIX") : "")).join(" + ") || "0";
        const total = add(box, "div", "", "mollie-week-total mollie-period-total");
        const totalDetail = add(total, "div", this.periodLabel(), "mollie-period-label");
        if (this.config.showPeriodTotal && this.config.showPaymentCount) add(totalDetail, "div",
          this.paymentCount(row.periodCount), "dimmed xsmall");
        add(total, "div", this.config.showPeriodTotal ? amounts(row.periodTotals) :
          this.paymentCount(row.periodCount), "bright mollie-amount");
        for (const balance of this.config.showPeriodTotal && this.config.showNetBalance ? row.periodBalances : []) {
          const suffix = balance.testMode ? this.t("MOLLIE_TEST_SUFFIX") : "";
          if (balance.fee === null) {
            add(box, "div", this.t("MOLLIE_FEE_UNKNOWN"), "mollie-notice xsmall");
          } else {
            const feeRow = add(box, "div", "", "mollie-period-total mollie-fees-total dimmed xsmall");
            add(feeRow, "div", this.t("MOLLIE_FEES_LABEL"), "mollie-period-label");
            add(feeRow, "div", "−" + this.formatMoney(balance.fee, balance.currency) + suffix, "mollie-amount");
            const netRow = add(box, "div", "", "mollie-period-total bright mollie-net-total");
            add(netRow, "div", this.t("MOLLIE_NET_LABEL"), "mollie-period-label");
            add(netRow, "div", this.formatMoney(balance.net, balance.currency) + suffix, "mollie-amount");
          }
        }
        if (row.outdated) add(box, "div", this.t("MOLLIE_LAST_KNOWN"), "mollie-notice xsmall");
      }
    }
    if (state.payments && this.config.showPaymentList && !(this.config.groupPaymentsByDay && this.config.showSummary)) {
      const statuses = Array.isArray(this.config.statuses) ? this.config.statuses : ["paid"];
      const visible = this.listedPayments();
      if (!visible.length && this.config.paymentListPeriod === "period") add(root, "div", this.t(statuses.length ? "MOLLIE_NO_MATCHING" : "MOLLIE_NO_PAYMENTS"), "dimmed");
      const table = add(root, "table", "", "mollie-payments");
      const body = add(table, "tbody", "");
      const labels = { paid: "MOLLIE_STATUS_PAID", open: "MOLLIE_STATUS_OPEN", pending: "MOLLIE_STATUS_PENDING", authorized: "MOLLIE_STATUS_AUTHORIZED", canceled: "MOLLIE_STATUS_CANCELED", expired: "MOLLIE_STATUS_EXPIRED", failed: "MOLLIE_STATUS_FAILED" };
      const limit = Math.min(50, Math.max(1, Math.floor(Number(this.config.maxPayments) || 5)));
      for (const payment of visible.slice(0, limit)) {
        const row = add(body, "tr", "");
        const detail = add(row, "td", "", "mollie-detail");
        if (payment.company) add(detail, "div", payment.company + (payment.testMode ? this.t("MOLLIE_TEST_SUFFIX") : ""), "mollie-company xsmall");
        this.renderPaymentInfo(detail, payment, this.periodEnabled() ? payment.paidAt : payment.createdAt, add);
        if (this.config.showPaymentAmount) add(row, "td", this.formatMoney(payment.amount.value, payment.amount.currency), "mollie-amount bright");
        add(row, "td", labels[payment.status] ? this.t(labels[payment.status]) : payment.status,
          "mollie-status " + (labels[payment.status] ? "mollie-" + payment.status : ""));
      }
      if (!this.config.showPaymentAmount) this.renderListCount(root, visible.length, add);
    }
    if (this.config.showLastUpdated && state.updatedAt) add(root, "div", this.t("MOLLIE_UPDATED", { time: this.formatDate(state.updatedAt) }), "mollie-updated dimmed xsmall");
    return root;
  }
});
