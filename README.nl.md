# MMM-MolliePayments

[English](README.md) | **Nederlands**

**Versie 1.0** · Mollie-klantbetalingen op MagicMirror², met optionele pushmeldingen.

Zie wanneer een klant heeft betaald: bedrag en omschrijving, met een weektotaal
per bedrijf. Datum en tijd zijn standaard verborgen; zet `showTime: true` om ze
te tonen. Bij een nieuwe geslaagde betaling springt een geldzak
binnen de module. Het kassageluid is optioneel.

Dit overzicht gaat over **klantbetalingen**, niet over uitbetalingen van Mollie
naar de bank. Je gekozen weekstart is onafhankelijk van Mollie's uitbetaaldag.

## Download versie 1.0

- [MagicMirror-module 1.0](https://github.com/smartthinks/MMM-MolliePayments/releases/download/v1.0/MMM-MolliePayments-1.0.zip)
- [WordPress Push Bridge 0.1.1](https://github.com/smartthinks/MMM-MolliePayments/releases/download/v1.0/mmm-molliepayments-bridge-0.1.1.zip)
- [Release en wijzigingen](https://github.com/smartthinks/MMM-MolliePayments/releases/tag/v1.0)

## Voorbeelden

Screenshots van de modulecode en stylesheet van versie 1.0, met fictieve namen
en betalingen.

### Twee bedrijven met afzonderlijke weektotalen

![Links uitgelijnd Mollie × Wero-logo en aparte weektotalen, zonder datum of tijd](docs/screenshots/payments.png)

Het grijze mollie × wero-logo staat zonder horizontale lijn boven het overzicht.
Het volgt automatisch de regio: links bij linkerposities, rechts bij rechterposities
en gecentreerd bij middenposities. De voorbeelden tonen linksuitlijning.
Bedrijven blijven gescheiden; een gezamenlijk totaal staat standaard uit.
De losse betaalregels zijn standaard alleen van vandaag; de weektotalen kunnen
ook betalingen van eerdere dagen bevatten.

### Kosten en berekend eindsaldo optioneel zichtbaar

![Optionele transactiekosten en berekende eindsaldi](docs/screenshots/balances.png)

Dit voorbeeld gebruikt `showNetBalance: true` en een zelf ingesteld tarief van
€ 0,32 per geslaagde betaling. Deze regels zijn standaard verborgen.

## Mogelijkheden

- Eén tot tien bedrijven met eigen Mollie-profiel API-sleutels; de optionele
  WordPress-bridge heeft twee afzonderlijke ontvangers.
- Alleen geslaagde betalingen in de gekozen periode; bedrijven zonder betaling
  verdwijnen. Zonder betalingen verdwijnt de hele module.
- Vandaag, deze week of een zelfgekozen aantal kalenderdagen; eigen weekstart.
- Omschrijving per betaling; datum en tijd optioneel met `showTime: true`, zonder dubbele datumkoppen.
- Weektotalen op basis van alle opgehaalde betalingen, ook wanneer de zichtbare
  lijst korter is. Verschillende valuta en test/livebedragen blijven apart.
- Intervalcontrole, push via WordPress en Pusher, of beide als reserve.
- Instelbare kantoortijden en weekdagen; algemene MagicMirror-taal en tijdzone.
- Nederlands, Engels, Duits en Frans voor module en WordPress-plugin.
- Kassageluid met instelbaar volume en aantal afspeelbeurten; tests standaard uit.

## Benodigdheden

- MagicMirror² met **Node.js 22 of hoger**.
- Een Mollie-profiel API-sleutel per te tonen bedrijf.
- Voor geluid: werkende geluidsuitvoer op de MagicMirror-computer.
- Alleen voor push: WordPress 6.2+, PHP 8.0+, HTTPS, beheerdersrechten en een
  eigen Pusher **Channels**-app.

Voor alleen intervalcontrole zijn WordPress en Pusher niet nodig. De module heeft
geen extra npm-pakketten nodig tijdens het gebruik. Pusher is een externe dienst;
bekijk de [actuele pakketten en voorwaarden](https://pusher.com/channels/pricing/).

## Installeren of bijwerken

Je kunt de module ook rechtstreeks met Git installeren:

```sh
cd ~/MagicMirror/modules
git clone https://github.com/smartthinks/MMM-MolliePayments.git
```

Of gebruik het module-ZIP-bestand uit de downloadsectie:

1. Stop MagicMirror.
2. Pak uit naar `MagicMirror/modules/MMM-MolliePayments`. Het hoofdbestand moet
   direct in die map staan, niet in een tweede gelijknamige map.
3. Maak het API-bestand uit de volgende paragraaf aan. Bij een update behoud je
   het bestaande API-bestand en je Pusher-gegevens.
4. Voeg één moduleblok toe aan de `modules`-lijst van `config/config.js`.
5. Start MagicMirror opnieuw.

Gebruik je nog `MMM-Mollie`? Verander de module-entry naar `MMM-MolliePayments`
en schakel de oude entry uit om dubbele overzichten en meldingen te voorkomen.
Eigen CSS moet voortaan `.MMM-MolliePayments` gebruiken. De oude map kun je na
een geslaagde migratie verwijderen. De plek van je API-bestand verandert niet.

De meegeleverde WordPress-bridge is versie **0.1.1**. Is die al geïnstalleerd,
dan hoef je hem voor deze module-update niet opnieuw te installeren.

Voor de normale MagicMirror-opmaak verwijder je eerdere Mollie-regels met
`zoom`, een vaste `width` of handmatige `position`/`top`/`bottom`/`left` uit
`custom.css`. Verwijder alleen die oude Mollie-aanpassingen, niet het CSS-bestand
of de instellingen voor camera's en andere modules.

## API-sleutels en transactietarief

Maak dit bestand onder de gebruiker waarmee MagicMirror draait:

```text
~/.config/magicmirror/mollie.json
```

Voor twee bedrijven, zonder push:

```json
{
  "transactionFee": "0.32",
  "accounts": [
    { "name": "Bedrijf 1", "apiKey": "live_JOUW_SLEUTEL_1" },
    { "name": "Bedrijf 2", "apiKey": "live_JOUW_SLEUTEL_2" }
  ]
}
```

### Twee bedrijven met pushmeldingen

Gebruik voor push dit complete voorbeeld in hetzelfde bestand. Behoud je eigen
bedrijfsnamen, Mollie-sleutels en bestaande Pusher-gegevens:

```json
{
  "transactionFee": "0.32",
  "accounts": [
    { "name": "Bedrijf 1", "apiKey": "live_JOUW_SLEUTEL_1" },
    { "name": "Bedrijf 2", "apiKey": "live_JOUW_SLEUTEL_2" }
  ],
  "push": {
    "key": "JOUW_PUSHER_APP_KEY",
    "secret": "JOUW_PUSHER_APP_SECRET",
    "cluster": "eu",
    "channel": "private-mmm-mollie"
  }
}
```

Neem het `push`-blok over uit de instellingen van de WordPress-bridge. Gebruik
op de spiegel en in WordPress dezelfde Pusher-app, cluster en kanaalnaam.
De **Pusher App ID** is alleen in WordPress nodig. De Mollie-ondertekeningssleutel
voor de webhook hoort ook in de WordPress-bridge, niet in dit bestand.

Zet daarnaast `webhookEnabled: true` in de moduleconfig. Met
`pollingEnabled: false` gebruik je binnen kantooruren alleen push; met `true`
blijft intervalcontrole als reserve actief. De stille controle buiten kantooruren
blijft afzonderlijk ingesteld. Volg de [pushhandleiding](docs/PUSH-TEST.nl.md)
voor het instellen van de bridge en de Mollie-webhooks voor beide bedrijven.

Vervang de voorbeeldwaarden lokaal. Zet echte sleutels niet in `config.js`, deze
modulemap, screenshots of GitHub. Maak de map indien nodig aan en beperk toegang:

```sh
mkdir -p ~/.config/magicmirror
chmod 600 ~/.config/magicmirror/mollie.json
```

Eén bedrijf mag ook; maximaal tien. De sleutel moet horen bij het websiteprofiel
waar de betalingen worden aangemaakt. Alleen een webhook toevoegen maakt andere
profielen niet uitleesbaar. Gebruik `test_...` voor tests en `live_...` voor echt.

`"transactionFee": "0.32"` betekent **€ 0,32 (32 cent) aan vaste transactiekosten**.
Dit is een zelf ingevuld voorbeeldtarief, geen door de module opgehaald tarief
en geen abonnement. Vul het transactietarief in dat bij jouw Mollie-afspraken past.

De huidige kostenraming past dit vaste tarief toe op elke opgenomen geslaagde
betaaltransactie, ook als die via een creditcard of debetkaart is voldaan.
Terugbetalingen en andere afschrijvingen worden momenteel niet als aparte
kostentransacties opgehaald of afgetrokken. Daarmee is dit geen volledige
credit/debet-administratie. Voor financiële mutaties zoals betalingen,
terugbetalingen en chargebacks heeft Mollie een aparte
[Balance Transactions API](https://docs.mollie.com/reference/list-balance-transactions).
Verschillende vaste of procentuele kaarttarieven worden niet apart berekend.

**Later aanpassen:** open op de Pi `~/.config/magicmirror/mollie.json`, verander
bijvoorbeeld `"transactionFee": "0.32"` naar `"transactionFee": "0.35"` en sla op.
Dat betekent vanaf de volgende verversing € 0,35 per meegetelde betaaltransactie.
Herstart MagicMirror als je de wijziging direct wilt laten ophalen. Het tarief
hoort niet in `config.js`. Met `showNetBalance: true` zie je de kostenraming;
bij `false` blijven kosten en eindsaldo verborgen. Bruto betaalbedragen veranderen niet.

Het algemene tarief geldt voor alle bedrijven. Een eigen tarief bij een bedrijf
krijgt voorrang boven het algemene tarief:

```json
{ "name": "Bedrijf 2", "apiKey": "live_JOUW_SLEUTEL_2", "transactionFee": "0.40" }
```

Gebruik bijvoorbeeld `"0.32"`; een decimale komma wordt ook geaccepteerd.
`"0.00"` betekent expliciet geen kosten. Zonder tarief zijn kosten en eindsaldo
onbekend wanneer je die weergave inschakelt.

| Alternatief | Werking |
| --- | --- |
| `MOLLIE_CREDENTIALS_FILE` | Ander absoluut pad naar hetzelfde JSON-formaat. |
| `MOLLIE_API_KEY` | Eén bedrijf via een omgevingsvariabele; krijgt voorrang boven `accounts` uit het bestand. |
| `MOLLIE_TRANSACTION_FEE` | Vast tarief bij gebruik van `MOLLIE_API_KEY`. |
| Oud JSON-formaat `{ "apiKey": "live_..." }` | Eén bedrijf blijft ondersteund. |

Het `push`-blok wordt altijd uit het JSON-bestand gelezen, ook als je
`MOLLIE_API_KEY` gebruikt voor de betalingen.

## Korte config

### Zonder push

Dit gebruikt intervalcontrole elke twee uur, kantooruren 07:00–19:00, maandag
als weekstart, maximaal vijf betalingen per bedrijf en geen geluid:

```js
{
  module: "MMM-MolliePayments",
  position: "bottom_right",
  config: {}
},
```

### Alleen push, twee keer kassageluid en eigen tijden

Richt hiervoor eerst de [pushkoppeling](docs/PUSH-TEST.nl.md) in:

```js
{
  module: "MMM-MolliePayments",
  disabled: false,
  position: "bottom_right",
  config: {
    pollingEnabled: false,             // Intervalcontrole uit
    webhookEnabled: true,             // Push aan
    officeHours: {
      start: "06:30",
      end: "20:00"
    },
    maxPayments: 10,
    onlyShowOnPaymentInPeriod: true,
    weekStartsOn: 5,                   // Vrijdag
    audioEnabled: true,
    audioRepeatCount: 2
  }
},
```

`onlyShowOnPaymentInPeriod: true` maakt het gedrag expliciet; zonder deze regel
is periodemodus ook standaard actief zolang er geen oude daginstelling aanwezig is.
`disabled` en `position` zijn algemene MagicMirror-opties. `disabled: false`
schakelt de module in; hij kan zichzelf alsnog verbergen zonder geslaagde betaling.

## Intervalcontrole en push

| Gebruik | `pollingEnabled` | `webhookEnabled` |
| --- | --- | --- |
| Alleen intervalcontrole — standaard | `true` | `false` |
| Alleen push | `false` | `true` |
| Beide, met intervalcontrole als reserve | `true` | `true` |
| Geen automatische updates binnen kantooruren | `false` | `false` |

Bij opstarten wordt altijd eenmaal de actuele stand opgehaald, ook buiten kantooruren. Push
doet ook een herstelcontrole na verbinden of opnieuw verbinden. Daarna leidt
een betaalmelding tot een controle bij Mollie. Alleen push betekent dus geen
periodieke statusaanvraag aan je website, maar wel API-verzoeken aan Mollie
wanneer nodig en heartbeatberichten op de verbinding.

Een intervalcontrole geeft geen tweede geluid voor dezelfde bekende betaling.
De eerste succesvolle momentopname per bedrijf is een uitgangspunt: historische
betalingen veroorzaken bij opstarten geen feestmelding. Nieuwe geslaagde
betalingen worden daarna herkend aan bedrijf en betalings-ID. Meerdere nieuwe
betalingen in één verversing geven één animatie en één ingestelde geluidsreeks.

Voor vier uur in plaats van twee uur:

```js
updateInterval: 4 * 60 * 60 * 1000,
```

Het interval is in milliseconden, begrensd op één minuut tot 24 uur. Bij alleen
push heeft dit geen periodieke werking. Alle zichtbare instanties delen één
helper: gebruik dezelfde verbindingsinstellingen, anders gelden de laatst
ontvangen instellingen voor alle instanties.

## Kantoortijden

Standaard actief van **07:00 tot 19:00**, iedere dag, in de algemene tijdzone.
Alleen afwijkende tijden invullen is voldoende:

```js
officeHours: { start: "06:15", end: "20:30" },
```

Alleen maandag tot vrijdag:

```js
officeHours: { start: "07:00", end: "19:00", days: [1, 2, 3, 4, 5] },
```

`0` is zondag en `6` zaterdag. Een venster over middernacht wordt ondersteund;
gelijke start- en eindtijd betekenen 24 uur op de geselecteerde dagen.
Schakel de beperking uit met `officeHours: { enabled: false }`.

Buiten de uren pauzeert push en wordt de gewone intervalcontrole vervangen door
een **stille controle elke 4 uur**. Die staat standaard aan, onafhankelijk van
`pollingEnabled`. Animatie en geluid blijven uit. Het overzicht blijft volgens
de gekozen betaalperiode zichtbaar: kantooruren
regelen updates en effecten, niet de zichtbaarheid van het paneel. De tijd wordt
lokaal ongeveer elke 15 seconden gecontroleerd. Bij heropening wordt de stand
opgehaald als polling of push actief is. Betalingen vanaf 00:00 van vandaag en
eerdere dagen tellen in hun juiste periode mee. Buiten kantooruren betaalde
bedragen worden niet alsnog met geluid aangekondigd. Je website kan ondertussen
wel Mollie-meldingen ontvangen en doorsturen.

Bij opstarten wordt direct opgehaald, ook buiten kantooruren. Daarna volgt
buiten kantooruren iedere 4 uur een controle vanaf de laatste controle of
sluitingstijd. Een geslaagde betaling in de gekozen periode blijft nodig om
het paneel te tonen. Mollie-limieten kunnen een controle uitstellen.

Je hoeft de volgende standaardwaarden niet aan je config toe te voegen:

```js
outsideOfficeHoursPollingEnabled: true,
outsideOfficeHoursUpdateInterval: 4 * 60 * 60 * 1000,
```

Zet `outsideOfficeHoursPollingEnabled: false` om de stille controle buiten uren
uit te zetten. Als ook `pollingEnabled` en `webhookEnabled` uitstaan, blijft dan
alleen de opstartcontrole over. Met `officeHours.enabled: false` is er geen
buitenurenperiode en gelden de normale polling/push-instellingen de hele dag.

## Periode, weektotalen en zichtbaarheid

Standaard is `paymentPeriod: "week"`. De week begint op maandag; met
`weekStartsOn: 5` op vrijdag 00:00 tot de volgende vrijdag 00:00.
Dit verandert geen uitbetalingsinstelling bij Mollie.

| Gewenste periode | Config |
| --- | --- |
| Vandaag vanaf 00:00 | `paymentPeriod: "day"` |
| Deze week | `paymentPeriod: "week"` |
| Laatste 14 kalenderdagen inclusief vandaag | `paymentPeriod: "days", paymentDays: 14` |

In periodemodus worden uitsluitend geslaagde betalingen op basis van `paidAt`
getoond. Een bedrijf zonder betaling in die periode verdwijnt. Zonder betalingen
verdwijnt de hele module, inclusief logo en koptekst. Datumgrenzen worden lokaal
elke 30 seconden opnieuw gecontroleerd.

De losse lijst heeft een eigen instelling: `paymentListPeriod: "day"` is standaard.
Daardoor verdwijnen betaalomschrijvingen van gisteren binnen 30 seconden na
00:00 in de ingestelde tijdzone. Bij `paymentPeriod: "week"` blijven de
bedrijfsnamen en weektotalen zichtbaar zolang er die week betaald is. Er is geen
nieuwe netwerkcontrole nodig om de regels weg te halen. Met
`paymentListPeriod: "period"` toon je weer alle losse betalingen uit de gekozen
overzichtsperiode. Een nieuwe week begint nog steeds op `weekStartsOn`.

`showSummary` toont het **totaal van de ingestelde periode**: “Vandaag”, “Deze week”
of “Laatste N dagen”. De periodenaam staat links, het bedrag rechts onder de
bedragen van de losse betalingen. Het aantal betalingen is standaard verborgen;
zet `showPaymentCount: true` om het te tonen. Datum en tijd zijn standaard
verborgen; `showTime: true` toont ze per betaling. Er is geen extra regel
“Vandaag betaald” of losse datumkop.
`maxPayments` beperkt de lijst, niet de berekening van het totaal.

Met `showCombinedTotal: true` verschijnt bovendien “Samen” bij minstens twee
zichtbare bedrijven. Standaard staan de bedrijven apart.

Voor recente betalingen zonder periodefilter:

```js
onlyShowOnPaymentInPeriod: false,
statuses: ["paid"], // Of [] voor alle statussen
```

Het statusfilter werkt alleen buiten periodemodus. Statussen zijn `paid`, `open`,
`pending`, `authorized`, `canceled`, `expired` en `failed`. Geautoriseerd betekent
nog niet betaald. De oude `onlyShowOnPaymentToday` blijft ondersteund; gebruik
voor nieuwe configuraties `paymentPeriod` en `onlyShowOnPaymentInPeriod`.

## Kosten en berekend eindsaldo

Standaard uit. Inschakelen:

```js
showNetBalance: true,
```

Dit toont **zowel kosten als berekend eindsaldo** onder het periodetotaal. Bij
`false` verdwijnen beide, inclusief een eventuele melding over ontbrekend tarief.
Het tarief blijft in het API-bestand staan.

Voorbeeld: drie betalingen van samen € 915,00, met € 0,32 per betaling, geven
€ 0,96 kosten en € 914,04 berekend eindsaldo. Dit ondersteunt één vast EUR-tarief
per bedrijf. Procentuele kosten en verschillende tarieven per betaalmethode
worden niet automatisch berekend. Een tariefwijziging geldt bij de volgende
verversing voor alle getoonde betalingen; er is geen tariefhistorie.
Terugbetalingen, chargebacks en andere correcties zijn niet verrekend.
Het saldo is daarom geen voorspelling van het bankuitbetalingsbedrag.

## Bedragen, tellers en betaalmethode

Bedragen blijven standaard zichtbaar. Wil je dat bezoekers geen betaalde
bedragen zien, dan zijn er afzonderlijke keuzes:

```js
showPaymentAmount: false, // Geen bedrag per betaling; dag-/lijstteller tonen
showPeriodTotal: false,   // Geen periodetotaal in geld; periodeteller tonen
showPaymentMethod: true,  // Bijvoorbeeld iDEAL, Wero of overschrijving
```

De daglijst toont dan bijvoorbeeld **Vandaag — 2 betalingen**. De samenvatting
toont **Deze week — 5 betalingen**, of de periode uit je config. Tellers gebruiken
alle passende betalingen, ook als `maxPayments` de zichtbare lijst beperkt.
Zonder betalingen vandaag blijft de hele daglijst inclusief dagteller verborgen:
er verschijnt geen regel “Vandaag 0 betalingen” of melding dat er vandaag niet
betaald is. De periodetotalen blijven volgens de ingestelde periode zichtbaar.
Het verbergen van het periodetotaal verbergt ook de transactiekosten en het
berekende eindsaldo. Alle berekeningen blijven intern beschikbaar.

De omschrijving en betaalmethode kunnen zichtbaar blijven. Staan er bedragen
of klantnamen in de omschrijving zelf, zet ook `showDescription: false` om die
te verbergen. De module past geen automatische tekstredactie toe.

![Voorbeeld zonder geldbedragen, met dag- en periodetellers en betaalmethoden](docs/screenshots/privacy.png)

De betaalmethode komt uit het bestaande Mollie-veld `method`; er zijn geen extra
Mollie-aanvragen nodig. Ondersteund zijn onder meer iDEAL, Wero, overschrijving,
creditcard, incasso, betalen via bank, Bancontact, PayPal en Apple/Google Pay.
Kaart- of bankrekeninggegevens worden niet naar het scherm doorgestuurd.
Bij een ontbrekende of niet-herkende methode staat “Onbekende betaalmethode”.
Tikkie wordt niet afgeleid uit een omschrijving of betaallink. Het is geen aparte
methode in de [Mollie-methodenlijst](https://docs.mollie.com/reference/create-payment).
De module toont alleen de methode die Mollie bij de transactie doorgeeft.

## Geldzak en kassageluid

De geldzak staat standaard aan, duurt **5 seconden** en blijft binnen de module.
De breedte is circa 20% van het paneel, maximaal 120 pixels en 45% van de hoogte.
Voor het hele scherm gebruik je `moneyAnimationScope: "fullscreen"`.

Geluid staat standaard uit. Dit zet twee afspeelbeurten aan:

```js
audioEnabled: true,
audioRepeatCount: 2,
```

Het geluid duurt circa 2,46 seconden; twee keer is circa 4,9 seconden. De
animatie van 5 seconden past daarbij. Beeld en geluid zijn afzonderlijk:
vier afspeelbeurten duren circa 9,8 seconden en verlengen de animatie niet vanzelf.

`audioVolume: 0.7` is standaard 70% binnen de module, los van het Pi-systeemvolume.
De module verandert het systeemvolume niet. Een nieuwe melding start de reeks
opnieuw zonder overlappende geluidslagen. Met `showMoneyAnimation: false` kan
alleen het geluid aan blijven.

## Taal, datumopmaak en tijdzone

De module neemt de algemene MagicMirror-instellingen over. Bijvoorbeeld
bovenaan `config.js`, buiten het moduleblok:

```js
language: "nl",
locale: "nl-NL",
timeZone: "Europe/Amsterdam",
```

`language` bepaalt schermteksten: Nederlands (`nl`), Engels (`en`), Duits (`de`)
en Frans (`fr`), met Engels als terugval. Namen en omschrijvingen worden niet
vertaald. `locale` bepaalt bedrag- en datumopmaak; `timeZone` de tijd en grenzen
van dagen/weken. Modulewaarden voor `locale` en `timeZone` krijgen voorrang, maar
hoeven normaal niet ingevuld te worden. Zonder tijdzone geldt Europe/Amsterdam.
De WordPress-plugin volgt de WordPress-beheertaal, met dezelfde vier talen.

## Logo, zoom en eigen CSS

Het grijze mollie × wero-logo volgt automatisch de modulepositie: links bij
`top_left`/`bottom_left`, rechts bij `top_right`/`bottom_right` en gecentreerd bij
middenposities en balken. Geen extra config nodig. Het logo is standaard
204 pixels breed en nooit breder dan het paneel, zonder lijn eronder. Het staat
3 pixels hoger en gebruikt het standaardgrijs van MagicMirror-headers (#666).
De lege ruimte binnen het logobestand wordt bij links- en rechtsuitlijning
gecompenseerd, zodat de zichtbare letters aansluiten op de betalingskolommen.
Laat de algemene `header` weg. Met `showLogo: false` verdwijnt het logo; een
zelf ingevulde MagicMirror-`header` kan dan weer tekst tonen. Lijnen tussen
bedrijven blijven aanwezig. Het logo wordt lokaal geladen.
De onderste lijn na het laatste bedrijfsblok is verborgen.

De module gebruikt standaard de normale MagicMirror-lettergrootte, zonder zoom.
Eigen optionele opmaak hoort in `MagicMirror/css/custom.css`, zodat updates die behouden.
Zie ook het losse [kopieervoorbeeld](custom.css.example); dat voorbeeldbestand
wordt niet automatisch geladen.

### Alles kleiner of groter

```css
.MMM-MolliePayments {
  zoom: 0.85; /* 85%; 1 = 100%, 1.2 = 120% */
}
```

Dit is browser-CSS, geen moduleconfig. Het schaalt ook logo en animatie.
Regels voor de oude naam `.MMM-Mollie` raken deze module niet.

### Compacte breedte en lange omschrijvingen

Er is geen vaste standaardbreedte in pixels en geen ingebouwde zoom. De module
volgt de MagicMirror-regio. Bij een onderste linker-, rechter- of middenpositie
neemt hij de breedte van de bestaande bovenkolom over, als daar modules staan.
Zo kan `bottom_left` aansluiten op kalender en Formula 1 in `top_left`, ook
wanneer alleen de periodetotalen zichtbaar zijn. Een formaatwijziging van de
bovenkolom wordt automatisch gevolgd; andere modules worden niet aangepast.
Zonder bovenkolom gebruikt hij de normale beschikbare ruimte van zijn regio.
De hoogte volgt het aantal regels. Alleen als je bewust wilt afwijken:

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

Lange omschrijvingen breken af; bedragen blijven rechts. Pas de breedte aan je
scherm en marges aan. Alleen het logoformaat veranderen:

```css
.MMM-MolliePayments {
  --mollie-logo-width: 180px; /* Standaard 204px; nooit breder dan het paneel */
}
```

## Alle module-instellingen

Opties gelijk aan de standaard hoef je niet in `config` te herhalen.

### Verbinding en kantoortijden

| Instelling | Standaard | Betekenis |
| --- | --- | --- |
| `pollingEnabled` | `true` | Periodieke Mollie-controle. |
| `outsideOfficeHoursPollingEnabled` | `true` | Stille controle buiten kantooruren, onafhankelijk van gewone polling. |
| `outsideOfficeHoursUpdateInterval` | `14400000` | Buitenureninterval in milliseconden; 4 uur. Grenzen: 60000–86400000. |
| `webhookEnabled` | `false` | Push via WordPress en Pusher; inrichting vereist. |
| `updateInterval` | `7200000` | Milliseconden tussen intervalcontroles; 2 uur. Grenzen: 60000–86400000. |
| `officeHours.enabled` | `true` | Updates en effecten beperken tot kantooruren. |
| `officeHours.start` | `"07:00"` | Begin in 24-uursnotatie. |
| `officeHours.end` | `"19:00"` | Einde; op de eindtijd is het venster gesloten. |
| `officeHours.days` | Alle dagen | Optionele lijst 0–6, zondag–zaterdag. |
| `timeZone` | `null` | Algemene tijdzone gebruiken; optioneel overschrijven. |
| `locale` | `null` | Algemene locale gebruiken; optioneel overschrijven. |

### Betalingen en totalen

| Instelling | Standaard | Betekenis |
| --- | --- | --- |
| `paymentPeriod` | `"week"` | `"day"`, `"week"` of `"days"`. |
| `paymentListPeriod` | `"day"` | Losse betalingen alleen van vandaag. `"period"` laat de lijst de ingestelde overzichtsperiode volgen. Totalen en bedrijfszichtbaarheid volgen `paymentPeriod`. |
| `paymentDays` | `7` | Kalenderdagen inclusief vandaag bij `"days"`; 1–365. |
| `weekStartsOn` | `1` | 0=zondag, 1=maandag, …, 5=vrijdag, 6=zaterdag. Ook voor weektotalen. |
| `onlyShowOnPaymentInPeriod` | `null` | Zonder oude dagoptie effectief aan. `true`: alleen betaald in de periode; `false`: normale statusfilter, niet automatisch verbergen. |
| `onlyShowOnPaymentToday` | `null` | Oude dagoptie. De nieuwe periodeoptie heeft voorrang als deze expliciet boolean is. |
| `statuses` | `["paid"]` | Buiten periodemodus: gewenste statussen; `[]` toont alle statussen. |
| `maxPayments` | `5` | 1–50; per bedrijf in de standaardweergave, anders gezamenlijk. |
| `showSummary` | `true` | Bedrijfsblokken met totaal van de ingestelde periode, bedrag rechts uitgelijnd. |
| `showPaymentCount` | `false` | Aantal geslaagde betalingen in de totaalregel tonen. |
| `showPaymentList` | `true` | Losse betalingen tonen. |
| `showPaymentAmount` | `true` | Bedrag per betaling tonen. Bij `false` komt er een dag-/lijstteller in plaats van bedragen. |
| `showPeriodTotal` | `true` | Geldtotaal van de periode tonen. Bij `false` staat daar het aantal betalingen en zijn kosten/eindsaldo verborgen. |
| `showPaymentMethod` | `true` | Betaalmethode uit Mollie tonen, zonder kaart- of rekeninggegevens. |
| `groupPaymentsByDay` | `true` | Bedrijfsweergave op betaaldatum, met periodetotaal eronder; vereist samenvatting en lijst. Anders een gezamenlijke tabel. |
| `showDescription` | `true` | Betalingsomschrijving tonen. |
| `showTime` | `false` | Datum en tijd bij betalingen standaard verborgen. Met `true`: betaaltijdstip in de standaardweergave; in de ongefilterde tabel het aanmaaktijdstip. |
| `showNetBalance` | `false` | Kosten en berekend eindsaldo samen tonen/verbergen. |
| `showCombinedTotal` | `false` | Extra totaal voor minstens twee zichtbare bedrijven; valuta en test/live apart. |
| `showLastUpdated` | `false` | Laatste bijwerktijdstip tonen. |
| `showLogo` | `true` | Grijs mollie × wero-logo zonder headerlijn; uitlijning volgt automatisch de modulepositie. |

### Animatie, audio en tests

| Instelling | Standaard | Betekenis |
| --- | --- | --- |
| `showMoneyAnimation` | `true` | Geldzak bij nieuw ontdekte geslaagde betaling. |
| `moneyAnimationDuration` | `5000` | Animatieduur in milliseconden; 1000–120000. |
| `moneyAnimationScope` | `"module"` | `"module"` of `"fullscreen"`. |
| `moneyBagSizeRatio` | `0.2` | Geldzakbreedte als deel van het paneel; 0.05–0.5, begrensd door hoogte en maximumformaat. |
| `audioEnabled` | `false` | Kassageluid aan/uit. |
| `audioVolume` | `0.7` | Volume binnen de module, 0–1. |
| `audioRepeatCount` | `1` | Totaal aantal afspeelbeurten; 1–20. |
| `testMoneyAnimation` | `false` | Eenmalige opstarttest, zonder betaling. |
| `webhookTestEnabled` | `false` | WordPress-testknop en ondertekende Mollie `hook.ping` mogen effecten starten. |
| `demoMode` | `false` | Voorbeeldbetalingen zonder Mollie- of pushverbinding. |

## Testen en terug naar live

| Test | Wat controleer je? | Verandert omzet? |
| --- | --- | --- |
| `demoMode: true` | Overzicht zonder netwerk. | Alleen fictieve weergave. |
| `testMoneyAnimation: true` | Geldzak en optioneel geluid bij opstarten. | Nee. |
| WordPress-testknop / Mollie `hook.ping` | Pushroute; `webhookTestEnabled: true` vereist. | Nee. |
| Afgeronde Mollie-testbetaling | Betaalstatus, omschrijving, totaal en pushroute. | Alleen duidelijk gemarkeerde testbedragen. |

Module-tests respecteren kantooruren. Gebruik voor een avondtest tijdelijk
`officeHours: { enabled: false }`. Herstart na een configwijziging. Zet testopties
daarna uit of verwijder ze. De losse `animation-test.html` biedt een audio- en
animatietest zonder sleutels, onafhankelijk van kantooruren.

Voor een betaaltest moeten **testsleutel, Mollie-testwebhook en WordPress-modus
test** overeenkomen. Een live-webhook ontvangt geen testbetaling. De testwebhook
heeft een eigen ondertekeningssleutel: kopieer die naar het juiste bedrijf in
WordPress. Maak na inrichting een nieuwe testbetaling.

Voor live zet je de API-sleutel terug naar `live_...`, de WordPress-ontvanger op
`live` en de ondertekeningssleutel op die van de **live-webhook**. Herstart de
spiegel. De plugin bewaart één actieve sleutel per bedrijf, niet tegelijkertijd
een test- en live-sleutel. Pusher-gegevens blijven gelijk.

Zie de [stapsgewijze pushhandleiding](docs/PUSH-TEST.nl.md).

## Problemen oplossen

| Probleem | Controle |
| --- | --- |
| Module onzichtbaar | Is er betaald in de gekozen periode? Voor diagnose tijdelijk `onlyShowOnPaymentInPeriod: false`. |
| Wel geldzak, geen geluid | `audioEnabled`, browser-autoplay, Pi-systeemvolume en geselecteerde HDMI/USB/audio-uitgang. |
| Geluidsbestand testen | Open op de Pi `http://localhost:8080/modules/MMM-MolliePayments/assets/cash-register.mp3` en druk op afspelen. Elders gebruik je het Pi-adres en de werkelijke poort. |
| `hook.ping` afgeleverd, geen effect | `webhookTestEnabled`, pushverbinding en kantooruren controleren. Een ping maakt geen betaalregel aan. |
| Testbetaling ontbreekt | Testmodus van betaling, webhook, API-sleutel en plugin moeten overeenkomen; controleer ook websiteprofiel. |
| Fout 401 bij webhook | Neem de ondertekeningssleutel van de juiste Mollie-webhook over in WordPress. |
| Geen push buiten kantooruren | Verwacht: synchronisatie volgt bij heropening, zonder nachtelijke betalingen alsnog met geluid aan te kondigen. |
| Breedte wijkt af | Lange omschrijvingen en oude `.MMM-Mollie`-CSS controleren; zie CSS-voorbeelden. |
| Verouderde totalen | Verbinding/API-fout controleren. Laatst bekende gegevens blijven waar mogelijk behouden; een onvolledige historie geeft geen nieuw volledig totaal. |

## Gegevens en grenzen

De module leest betalingen; hij maakt of wijzigt geen betalingen. Sleutels
blijven in de Node-helper. Alleen benodigde weergavevelden gaan naar verbonden
MagicMirror-schermen. Gebruik `showDescription: false` voor meer privacy.

Elke synchronisatie haalt maximaal 100 pagina's van 250 betalingen per bedrijf
op, zodat oudere, later betaalde facturen meetellen. Bij een fout of overschrijding
wordt geen onvolledig nieuw totaal gepubliceerd. De zichtbare lijst blijft
begrensd door `maxPayments`. API-limieten en storingen veroorzaken wachttijd en
herstelpogingen; push garandeert geen vaste aflevertijd.

Pusher krijgt alleen een revisiehash en reden (`payment` of `test`), geen bedragen,
klantnamen, omschrijvingen, betalings-ID's of Mollie API-sleutels. WordPress
ontvangt wel de ondertekende Mollie-inhoud en bewaart secrets in zijn database.
De spiegel opent een uitgaande verbinding; geen inkomende routerpoort nodig.

## Ontwikkeling en credits

Voer JavaScript-tests vanuit de modulemap uit met `npm test`. De PHP-test staat
in `wordpress/tests/bridge-test.php` en werkt met PHP 8+. Deze tests gebruiken
gesimuleerde diensten en draaien niet automatisch tijdens gebruik op de spiegel.

De Mollie- en Wero-merken behoren aan hun respectieve merkhouders. Het
meegeleverde mollie × wero-beeld is door de maker aangeleverd en wordt lokaal
geladen met behoud van verhouding. Zie ook de
[officiële Mollie-resources](https://www.mollie.com/resources). Dit is een onafhankelijke MagicMirror-module.
De geldzak en het kassageluid zijn door de maker aangeleverde assets.

Bronnen: [Mollie-betalingen](https://docs.mollie.com/reference/list-payments),
[Mollie-webhooks](https://docs.mollie.com/reference/webhooks-new),
[Mollie-testmodus](https://docs.mollie.com/reference/testing),
[Pusher Channels](https://pusher.com/docs/channels/).
