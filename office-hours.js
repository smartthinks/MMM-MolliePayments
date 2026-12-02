/* Shared by the MagicMirror browser module and its Node helper. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.MollieOfficeHours = factory();
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";
  function normalize(value, timeZone = "Europe/Amsterdam") {
    const config = value || {};
    const result = { enabled: config.enabled === true, start: config.start || "06:30", end: config.end || "20:00",
      days: config.days || [0, 1, 2, 3, 4, 5, 6], timeZone };
    if (!result.enabled) return result;
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(result.start) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(result.end) ||
        !Array.isArray(result.days) || !result.days.every(day => Number.isInteger(day) && day >= 0 && day <= 6)) {
      throw new Error("MOLLIE_ERROR_OFFICE_HOURS");
    }
    new Intl.DateTimeFormat("en-US", { timeZone }).format();
    return result;
  }
  function isActive(config, date = new Date()) {
    if (!config.enabled) return true;
    const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: config.timeZone,
      weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23"
    }).formatToParts(date).map(part => [part.type, part.value]));
    const day = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(parts.weekday);
    const minute = Number(parts.hour) * 60 + Number(parts.minute);
    const asMinutes = text => Number(text.slice(0, 2)) * 60 + Number(text.slice(3));
    const start = asMinutes(config.start), end = asMinutes(config.end);
    if (start === end) return config.days.includes(day);
    if (start < end) return config.days.includes(day) && minute >= start && minute < end;
    return (minute >= start && config.days.includes(day)) || (minute < end && config.days.includes((day + 6) % 7));
  }
  return { normalize, isActive };
});
