# MMM-MolliePayments

**English** | [Nederlands](README.nl.md)

**Version 1.0** · Mollie customer payments on MagicMirror², with optional push notifications.

Show successful customer payments, descriptions and separate weekly totals for each company. Dates and times are hidden by default. A new successful payment triggers a money bag animation inside the module; cash register audio is optional.

This module tracks **customer payments**, not Mollie payouts to your bank. Your chosen week start is independent of Mollie's payout schedule.

## Downloads

- [MagicMirror module 1.0](https://github.com/smartthinks/MMM-MolliePayments/releases/download/v1.0/MMM-MolliePayments-1.0.zip)
- [WordPress Push Bridge 0.1.1](https://github.com/smartthinks/MMM-MolliePayments/releases/download/v1.0/mmm-molliepayments-bridge-0.1.1.zip)
- [Release notes](https://github.com/smartthinks/MMM-MolliePayments/releases/tag/v1.0)

## Screenshots

Rendered from the version 1.0 module code and stylesheet using fictional companies and payments. The examples use Dutch display text; the module also supports English, German and French.

### Separate company totals

![Payments and weekly totals with right-aligned amounts](docs/screenshots/payments.png)

The grey mollie × wero logo follows the module's region: left, centre or right. Company totals are separate by default. Individual payment rows show today's payments; weekly totals can include earlier days.

### Optional fees and calculated closing balance

![Fees and calculated closing balances aligned below payment amounts](docs/screenshots/balances.png)

This example enables `showNetBalance` and uses an estimated fixed fee of €0.32 per included successful payment transaction. Fees and closing balances are hidden by default.

## Features and requirements

- One to ten Mollie profiles with separate API keys. The optional WordPress bridge provides two company receivers.
- Successful payments for today, the current week or a chosen number of calendar days, with a configurable week start.
- Hide companies with no payments in the selected period; hide the whole module when none qualify.
- Optional descriptions, payment methods, amounts, counters, timestamps, fees and combined totals.
- Polling, push through WordPress and Pusher, or both.
- Configurable office hours and silent background checks outside those hours.
- Dutch, English, German and French; follows MagicMirror language, locale and time zone.
- Configurable animation, audio volume and repeat count. Test features are off by default.

Requires MagicMirror² with **Node.js 22+**, a Mollie profile API key per company, and working audio output if sound is enabled. Push additionally requires WordPress 6.2+, PHP 8.0+, HTTPS, administrator access and a Pusher **Channels** app. WordPress and Pusher are unnecessary for polling alone. No additional npm packages are required at runtime. See [Pusher plans and terms](https://pusher.com/channels/pricing/).

## Installation and updates

```sh
cd ~/MagicMirror/modules
git clone https://github.com/smartthinks/MMM-MolliePayments.git
```

Alternatively, stop MagicMirror and extract the module ZIP into `MagicMirror/modules/MMM-MolliePayments`. The main JavaScript file must be directly inside that folder, without a second nested module folder. Create the credentials file below, add one module entry to `config/config.js`, then restart MagicMirror.

When updating, preserve your credentials file and Pusher settings. If migrating from `MMM-Mollie`, rename the config entry to `MMM-MolliePayments` and disable the old entry to avoid duplicate displays and notifications. Custom selectors now start with `.MMM-MolliePayments`. The credentials location stays the same. The supplied bridge remains version **0.1.1**; an existing installation of that bridge does not need reinstalling for this module release.

Remove old Mollie-specific `zoom`, fixed `width`, or manual positioning overrides if you want the normal MagicMirror layout. Keep `custom.css` itself and all camera/other module rules.

## Credentials and transaction fee

Create this file for the operating-system user running MagicMirror:

```text
~/.config/magicmirror/mollie.json
```

### Two companies without push

```json
{
  "transactionFee": "0.32",
  "accounts": [
    { "name": "Company 1", "apiKey": "live_YOUR_MOLLIE_KEY_1" },
    { "name": "Company 2", "apiKey": "live_YOUR_MOLLIE_KEY_2" }
  ]
}
```

### Two companies with push notifications

Use this complete example in the same file. Preserve your existing company names, Mollie keys and Pusher credentials when updating:

```json
{
  "transactionFee": "0.32",
  "accounts": [
    { "name": "Company 1", "apiKey": "live_YOUR_MOLLIE_KEY_1" },
    { "name": "Company 2", "apiKey": "live_YOUR_MOLLIE_KEY_2" }
  ],
  "push": {
    "key": "YOUR_PUSHER_APP_KEY",
    "secret": "YOUR_PUSHER_APP_SECRET",
    "cluster": "eu",
    "channel": "private-mmm-mollie"
  }
}
```

Copy the `push` block from the WordPress bridge settings. Use the same Pusher app, cluster and private channel on both sides. The **Pusher App ID** is needed only in WordPress. Mollie's webhook signing secret also belongs in the WordPress bridge, not in this file.

Enable `webhookEnabled: true` in the module config. Set `pollingEnabled: false` for push only during office hours, or `true` to retain polling as a backup. Silent outside-hours polling is configured separately. Follow the [step-by-step push setup guide (Dutch)](docs/PUSH-TEST.nl.md) to configure the bridge and each company's Mollie webhook.

Replace placeholders locally. Never put real keys in `config.js`, the module folder, screenshots or GitHub. Create the directory if needed and restrict access after saving the file:

```sh
mkdir -p ~/.config/magicmirror
chmod 600 ~/.config/magicmirror/mollie.json
```

One company is also supported, up to ten. Each key must belong to the website profile that creates the payments. Adding a webhook does not grant access to other profiles. Use `test_...` for testing and `live_...` for production.

`"transactionFee": "0.32"` means **€0.32 (32 cents) in fixed transaction costs**. This is a manually entered estimate, not a fee retrieved from Mollie or a subscription charge. Enter the rate agreed with Mollie.

The estimate applies to each included successful payment transaction, including credit/debit card payments. Refunds, chargebacks and other debits are not fetched or deducted as separate fee transactions. This is not a full credit/debit ledger. Percentage fees and different rates per payment method are not calculated automatically. Mollie provides a separate [Balance Transactions API](https://docs.mollie.com/reference/list-balance-transactions) for financial mutations.

To change the rate later, edit `~/.config/magicmirror/mollie.json`, for example changing `"0.32"` to `"0.35"`. The next refresh applies the new rate to all displayed transactions; restart for an immediate fetch. There is no fee history. The rate does not belong in `config.js`. Gross amounts remain unchanged. `showNetBalance: true` displays estimated costs and the calculated balance; `false` hides both.

A company-specific rate overrides the shared rate:

```json
{ "name": "Company 2", "apiKey": "live_YOUR_MOLLIE_KEY_2", "transactionFee": "0.40" }
```

A decimal comma is also accepted. `"0.00"` explicitly means no fee; an omitted rate means fees/balances are unknown when enabled.

| Alternative | Behaviour |
| --- | --- |
| `MOLLIE_CREDENTIALS_FILE` | Another absolute path to the same JSON format. |
| `MOLLIE_API_KEY` | One company via environment variable; overrides file accounts. |
| `MOLLIE_TRANSACTION_FEE` | Fixed fee when using `MOLLIE_API_KEY`. |
| Legacy `{ "apiKey": "live_..." }` | Still supports one company. |

The `push` block is always read from the JSON file, even when payments use `MOLLIE_API_KEY`.

## Minimal configuration

### Polling only

Checks every two hours, office hours 07:00–19:00, Monday week start, up to five payment rows per company, no sound:

```js
{
  module: "MMM-MolliePayments",
  position: "bottom_right",
  config: {}
},
```

### Push, custom hours and two audio plays

Configure the bridge and credentials first:

```js
{
  module: "MMM-MolliePayments",
  position: "bottom_right",
  config: {
    pollingEnabled: false,
    webhookEnabled: true,
    officeHours: { start: "06:30", end: "20:00" },
    maxPayments: 10,
    onlyShowOnPaymentInPeriod: true,
    weekStartsOn: 5, // Friday
    audioEnabled: true,
    audioRepeatCount: 2
  }
},
```

Period mode is effectively on by default unless a legacy day option overrides it; the explicit `true` makes this clear. `disabled` and `position` are standard MagicMirror options. An enabled module can still hide itself when no qualifying payments exist.

## Polling and push

| Mode | `pollingEnabled` | `webhookEnabled` |
| --- | --- | --- |
| Polling only (default) | `true` | `false` |
| Push only | `false` | `true` |
| Push with polling backup | `true` | `true` |
| No automatic updates during office hours | `false` | `false` |

The module always fetches once at startup, including outside office hours. Push also reconciles after connecting/reconnecting. Payment notifications trigger a fresh Mollie API check. Push avoids periodic status requests to your website, but still uses Mollie API requests when necessary and connection heartbeats.

Known payment IDs do not trigger duplicate sounds after polling. Each company's first successful snapshot establishes a baseline: historical payments do not trigger startup celebrations. Later payments are identified by company and payment ID. Multiple newly discovered payments in one refresh produce one animation and one configured audio sequence.

To poll every four hours instead:

```js
updateInterval: 4 * 60 * 60 * 1000,
```

Intervals are milliseconds, limited to one minute–24 hours. `updateInterval` does not schedule daytime polling when polling is disabled. All visible instances share one helper; use identical connection settings, otherwise the most recently received settings apply to all.

## Office hours

Enabled by default, **07:00–19:00 every day**, using the general time zone. You can override just the times:

```js
officeHours: { start: "06:15", end: "20:30" },
```

Weekdays only:

```js
officeHours: { start: "07:00", end: "19:00", days: [1, 2, 3, 4, 5] },
```

Days use 0=Sunday through 6=Saturday. Overnight windows are supported; identical start/end times mean 24 hours on the selected days. Disable the restriction with `officeHours: { enabled: false }`.

Outside office hours, push pauses and normal polling is replaced by a **silent check every four hours**, independently of `pollingEnabled`. Animation and sound stay off. Office hours control updates and effects, not panel visibility. Time is checked locally roughly every 15 seconds. At reopening the module reconciles if polling or push is enabled; overnight payments are included without delayed celebration sounds. Your website can continue receiving and forwarding Mollie events.

Outside-hours checks run from the last check or closing time, after the unconditional startup fetch. API limits can delay a check. These defaults need not be repeated:

```js
outsideOfficeHoursPollingEnabled: true,
outsideOfficeHoursUpdateInterval: 4 * 60 * 60 * 1000,
```

Set `outsideOfficeHoursPollingEnabled: false` to disable those checks. If polling and push are also disabled, only startup fetching remains. Disabling office hours makes normal polling/push settings apply all day.

## Periods, totals and visibility

The default is `paymentPeriod: "week"`, starting Monday. `weekStartsOn: 5` selects Friday 00:00 through the following Friday 00:00; it does not change Mollie's payout settings.

| Period | Configuration |
| --- | --- |
| Today since 00:00 | `paymentPeriod: "day"` |
| Current week | `paymentPeriod: "week"` |
| Last 14 calendar days including today | `paymentPeriod: "days", paymentDays: 14` |

Period mode uses successful payments and `paidAt`. Companies without qualifying payments disappear; if none qualify, the whole module including its logo disappears. Date boundaries are checked locally every 30 seconds.

`paymentListPeriod: "day"` is independent of the total period. Yesterday's individual rows disappear within 30 seconds after midnight in the selected time zone, while company names and weekly totals remain if that week has payments. No network refresh is needed. Use `paymentListPeriod: "period"` for individual rows covering the entire selected period.

`showSummary` displays the configured period total: Today, This week or Last N days. The label is on the left and the amount on the right, below individual amounts. Payment counts are hidden by default; enable `showPaymentCount` to add them. `showTime: true` displays a timestamp per payment, without extra date headings. `maxPayments` limits rows, not total calculations. `showCombinedTotal: true` adds a combined total for at least two visible companies; currencies and test/live amounts remain separate.

For recent payments without period filtering:

```js
onlyShowOnPaymentInPeriod: false,
statuses: ["paid"], // [] shows all statuses
```

The status filter applies only outside period mode. Supported statuses: `paid`, `open`, `pending`, `authorized`, `canceled`, `expired`, `failed`. Authorized does not mean paid. The legacy `onlyShowOnPaymentToday` remains supported; prefer the period options for new configurations.

## Fees and calculated closing balance

Hidden by default. Enable with `showNetBalance: true`. Both estimated fees and the calculated closing balance appear below the period total; `false` hides both, including missing-rate notices.

For example, three payments totalling €915.00 at €0.32 each produce €0.96 in estimated fees and €914.04 in calculated balance. Only one fixed EUR rate per company is supported. Refunds, chargebacks, percentage charges and other corrections are not reconciled. This balance does not predict the bank payout.

## Amount privacy, counters and payment methods

Amounts are visible by default. Configure individual amounts and period money totals separately:

```js
showPaymentAmount: false, // Replace payment amounts with a day/list counter
showPeriodTotal: false,   // Replace the monetary total with a period counter
showPaymentMethod: true,  // e.g. iDEAL, Wero or bank transfer
```

For example, Today — 2 payments and This week — 5 payments. Counters include all matching payments, even when `maxPayments` truncates visible rows. With no payments today the entire day list and counter remain hidden: there is no “Today 0 payments” row or empty-day notice. Period totals remain according to their selected period. Hiding period money totals also hides fees and the calculated closing balance.

Descriptions and methods can remain visible. If a description contains customer names or amounts, set `showDescription: false` too; automatic text redaction is not provided.

![Amounts hidden, with day and period counters](docs/screenshots/privacy.png)

The method comes from Mollie's existing `method` field, without extra requests or forwarding card/account details. Examples include iDEAL, Wero, bank transfer, credit card, direct debit, pay by bank, Bancontact, PayPal and Apple/Google Pay. Missing or unsupported codes display Unknown payment method. Tikkie is not guessed from a description/link; it is not a separate code in the [Mollie payment method list](https://docs.mollie.com/reference/create-payment).

## Animation and sound

The money bag is enabled by default for **five seconds**, inside the module. Its width is approximately 20% of the panel, capped at 120 pixels and 45% of panel height. Use `moneyAnimationScope: "fullscreen"` for full-screen animation.

Sound is off by default:

```js
audioEnabled: true,
audioRepeatCount: 2,
```

One play lasts about 2.46 seconds; two plays about 4.9 seconds. Four plays last about 9.8 seconds and do not automatically extend the animation. Default `audioVolume: 0.7` is 70% within the module, independent of system volume. The module does not change system volume. New notifications restart the audio sequence without overlapping layers. `showMoneyAnimation: false` can leave sound enabled independently.

## Language, locale and time zone

Uses general MagicMirror settings outside the module block, for example:

```js
language: "en",
locale: "en-GB",
timeZone: "Europe/Amsterdam",
```

Display languages: `nl`, `en`, `de`, `fr`, with English fallback. Company names/descriptions are not translated. `locale` controls amount/date formatting; `timeZone` controls timestamps and day/week boundaries. Module-level overrides are optional and take precedence. Without a configured time zone, Europe/Amsterdam is used. The WordPress plugin follows its administrator language, supporting the same four languages.

## Logo, sizing and custom CSS

The locally loaded grey logo automatically aligns left/right/centre according to the module region. Default width is 204 pixels, capped by panel width. It is shifted three pixels up and uses MagicMirror header grey (#666). Internal image margins are compensated at the left/right edge. Omit the general `header` option. `showLogo: false` removes the logo and permits a custom text header. Separators between companies remain; no line follows the final company.

Normal MagicMirror font sizes are used, with no built-in zoom or fixed pixel width. Bottom regions follow the corresponding upper column width when that column contains modules, including when only totals remain visible. Resizing that column updates the module without changing other modules. Otherwise normal region space is used; height follows content.

Optional overrides belong in `MagicMirror/css/custom.css`. See [custom.css.example](custom.css.example), which is not loaded automatically.

```css
.MMM-MolliePayments {
  zoom: 0.85; /* 85%; 1 = 100%, 1.2 = 120% */
  --mollie-logo-width: 180px; /* Default: 204px */
}
```

To deliberately override width:

```css
.MMM-MolliePayments .mollie-wrapper {
  width: 420px;
  max-width: calc(100vw - 120px);
}
.MMM-MolliePayments .mollie-daily-detail {
  flex: 1;
  min-width: 0;
}
```

Long descriptions wrap; amounts stay right-aligned. CSS zoom scales the logo and animation too. Old `.MMM-Mollie` selectors do not affect this module.

## Configuration reference

Defaults do not need to be repeated in `config`.

### Connection and office hours

| Option | Default | Description |
| --- | --- | --- |
| `pollingEnabled` | `true` | Periodic Mollie checks. |
| `outsideOfficeHoursPollingEnabled` | `true` | Silent outside-hours polling, independent of normal polling. |
| `outsideOfficeHoursUpdateInterval` | `14400000` | Outside-hours interval, milliseconds; four hours. Range 60000–86400000. |
| `webhookEnabled` | `false` | Push through WordPress/Pusher; requires setup. |
| `updateInterval` | `7200000` | Polling interval in milliseconds; two hours. Range 60000–86400000. |
| `officeHours.enabled` | `true` | Restrict normal updates/effects to office hours. |
| `officeHours.start` | `"07:00"` | Start, 24-hour format. |
| `officeHours.end` | `"19:00"` | End, exclusive. |
| `officeHours.days` | All days | Optional list 0–6, Sunday–Saturday. |
| `timeZone` | `null` | Inherit global time zone; optional override. |
| `locale` | `null` | Inherit global locale; optional override. |

### Payments and totals

| Option | Default | Description |
| --- | --- | --- |
| `paymentPeriod` | `"week"` | `"day"`, `"week"` or `"days"`. |
| `paymentListPeriod` | `"day"` | Today's individual rows; `"period"` follows the summary period. Totals/company visibility follow `paymentPeriod`. |
| `paymentDays` | `7` | Calendar days including today for `"days"`; 1–365. |
| `weekStartsOn` | `1` | 0=Sunday, 1=Monday, …, 5=Friday, 6=Saturday. |
| `onlyShowOnPaymentInPeriod` | `null` | Effectively enabled without a legacy day option. `true`: paid in selected period; `false`: normal status filter, no automatic hiding. |
| `onlyShowOnPaymentToday` | `null` | Legacy day mode; explicit boolean period option takes precedence. |
| `statuses` | `["paid"]` | Status filter outside period mode; `[]` shows all. |
| `maxPayments` | `5` | 1–50; per company in default layout, otherwise shared. |
| `showSummary` | `true` | Company blocks and right-aligned period totals. |
| `showPaymentCount` | `false` | Add payment count alongside monetary totals. |
| `showPaymentList` | `true` | Show individual payments. |
| `showPaymentAmount` | `true` | Show individual amounts; `false` substitutes a day/list counter. |
| `showPeriodTotal` | `true` | Show monetary total; `false` substitutes period count and hides fees/balance. |
| `showPaymentMethod` | `true` | Show method without card/bank details. |
| `groupPaymentsByDay` | `true` | Company/day layout with period totals; requires summary and list. Otherwise a shared table. |
| `showDescription` | `true` | Show payment description. |
| `showTime` | `false` | Show payment date/time when enabled; unfiltered table uses creation time. |
| `showNetBalance` | `false` | Show/hide estimated fees and calculated closing balance together. |
| `showCombinedTotal` | `false` | Combined total for at least two companies; currencies and test/live separate. |
| `showLastUpdated` | `false` | Show last refresh time. |
| `showLogo` | `true` | Grey mollie × wero logo, automatically aligned. |

### Animation, audio and tests

| Option | Default | Description |
| --- | --- | --- |
| `showMoneyAnimation` | `true` | Money bag for newly discovered successful payments. |
| `moneyAnimationDuration` | `5000` | Duration in milliseconds; 1000–120000. |
| `moneyAnimationScope` | `"module"` | `"module"` or `"fullscreen"`. |
| `moneyBagSizeRatio` | `0.2` | Fraction of panel width; 0.05–0.5, capped by height/maximum size. |
| `audioEnabled` | `false` | Enable cash register sound. |
| `audioVolume` | `0.7` | Module volume, 0–1. |
| `audioRepeatCount` | `1` | Total plays, 1–20. |
| `testMoneyAnimation` | `false` | One-time startup effect test without payment. |
| `webhookTestEnabled` | `false` | Allow WordPress test button and signed Mollie `hook.ping` effects. |
| `demoMode` | `false` | Fictional payments without Mollie/push connections. |

## Testing and returning to production

| Test | Checks | Changes revenue? |
| --- | --- | --- |
| `demoMode: true` | Layout without network access. | Fictional display only. |
| `testMoneyAnimation: true` | Startup animation and optional audio. | No. |
| WordPress test / Mollie `hook.ping` | Push route; requires `webhookTestEnabled: true`. | No. |
| Completed Mollie test payment | Payment status, description, totals and push. | Clearly marked test amounts only. |

Module tests respect office hours. For an evening test temporarily use `officeHours: { enabled: false }`, then restore normal settings. Restart after config changes. The standalone `animation-test.html` tests audio/animation without credentials or office-hour restrictions.

A payment test requires matching **test API key, test webhook and WordPress receiver test mode**. Live webhooks do not receive test payments. Copy the test webhook's own signing secret into the correct WordPress company receiver, then create a new test payment.

For production, restore `live_...`, WordPress receiver mode `live`, and the **live webhook's** signing secret, then restart the mirror. The bridge stores one active signing secret per receiver, not simultaneous test/live secrets. Pusher credentials remain unchanged. See the [detailed push guide (Dutch)](docs/PUSH-TEST.nl.md).

## Troubleshooting

| Problem | Check |
| --- | --- |
| Module invisible | Any qualifying payments? Temporarily use `onlyShowOnPaymentInPeriod: false` for diagnosis. |
| Animation but no sound | `audioEnabled`, browser autoplay, system volume, selected HDMI/USB/audio output. |
| Test audio file | On the Pi open `http://localhost:8080/modules/MMM-MolliePayments/assets/cash-register.mp3` and play it. From another computer use the Pi address and actual port. |
| Delivered `hook.ping`, no effect | `webhookTestEnabled`, connection and office hours. A ping does not create payment rows. |
| Missing test payment | Payment, API key, webhook and receiver test/live modes must match; verify website profile. |
| Webhook 401 | Correct Mollie webhook signing secret in WordPress. |
| No push outside hours | Expected; silent polling and reopening reconciliation apply, without delayed celebration sounds. |
| Unexpected width | Long descriptions and old Mollie CSS; see sizing examples. |
| Stale totals | Connection/API errors. Last known data is retained where possible; incomplete history does not produce a new complete total. |

## Data and limits

The module reads payments without creating or changing them. Credentials remain in the Node helper. Only required display fields reach connected MagicMirror screens. Use `showDescription: false` for additional display privacy.

Each synchronisation reads up to 100 pages of 250 payments per company so older invoices paid later can count. Errors/limits do not publish partial new totals. `maxPayments` limits displayed rows only. API limits/outages can delay retries; push has no guaranteed delivery time.

Pusher receives only a revision hash and reason (`payment` or `test`), not amounts, customer names, descriptions, payment IDs or Mollie keys. WordPress receives signed Mollie payloads and stores secrets in its database. The mirror opens an outbound connection; no incoming router port is required.

## Development and credits

Run `npm test` from the module folder. PHP 8+ tests are in `wordpress/tests/bridge-test.php`. Tests use simulated services and do not run automatically during normal mirror operation.

Mollie and Wero trademarks belong to their respective owners. The supplied logo, money bag and audio assets were provided by the author. The logo is loaded locally with its aspect ratio preserved. This is an independent MagicMirror module. See [official Mollie resources](https://www.mollie.com/resources).

Sources: [Mollie payments](https://docs.mollie.com/reference/list-payments), [webhooks](https://docs.mollie.com/reference/webhooks-new), [test mode](https://docs.mollie.com/reference/testing), [Pusher Channels](https://pusher.com/docs/channels/).
