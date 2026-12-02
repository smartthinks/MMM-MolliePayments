# Pushkoppeling instellen en testen — MMM-MolliePayments 1.0

Deze koppeling bestaat uit de MagicMirror-module **MMM-MolliePayments 1.0** en
de WordPress-plugin **MMM-MolliePayments Push Bridge 0.1.1**. De plugin is bij
eerste installatie standaard uitgeschakeld. Bij bijwerken blijven de instellingen behouden.

## Hoe de melding reist

`Mollie → WordPress → Pusher Channels → MagicMirror → controle bij Mollie`

Mollie stuurt een ondertekend `payment.paid`-event naar WordPress. De plugin
controleert de handtekening en stuurt een klein wijzigingssignaal over een
privékanaal. De spiegel luistert via een zelf geopende, uitgaande WebSocket-
verbinding naar Pusher. Hij vraagt de website niet steeds om een status.
Je hoeft geen routerpoort naar de MagicMirror open te zetten.

Bij een melding, bij het openen van kantooruren, bij opstarten en bij het herstellen
van de pushverbinding worden de betalingen opnieuw bij Mollie opgehaald.
Buiten kantooruren volgt standaard ook een stille controle elke 4 uur.
Daarna controleert de module zelf welke betalingen werkelijk geslaagd zijn.
Pusher krijgt geen bedragen, klantnamen, omschrijvingen, betalings-ID's of Mollie-
API-sleutels, maar kan wel zien wanneer een wijzigingssignaal wordt verstuurd.
De verbinding gebruikt kleine heartbeatberichten om bereikbaar te blijven.

## Wat je nodig hebt

- MagicMirror met Node.js 22 of hoger.
- WordPress 6.2 of hoger, PHP 8.0 of hoger, HTTPS en beheerdersrechten.
- Een eigen Pusher Channels-app met App ID, key, secret en cluster.
- Je bestaande `~/.config/magicmirror/mollie.json` op de spiegel.

Pusher heeft op 1 december 2026 een gratis Sandbox-pakket met maximaal 100
verbindingen en 200.000 berichten per dag. Voor twee bedrijven en één spiegel
is dat ruim; controleer de actuele voorwaarden bij het aanmaken. Kies een
eigen app voor deze koppeling en een privékanaal. Client events hoeven niet aan.
Alleen de testgebruiker maakt dit account aan; deze code sluit geen abonnement af.

Bronnen: [Pusher-tarieven](https://pusher.com/channels/pricing/),
[Mollie-webhooks](https://docs.mollie.com/reference/webhooks-new).

## 1. De nieuwe modulenaam installeren

1. Stop MagicMirror.
2. Pak de module uit naar `MagicMirror/modules/MMM-MolliePayments`.
3. Verander de bestaande entry van `module: "MMM-Mollie"` naar
   `module: "MMM-MolliePayments"`. Laat de oude module niet daarnaast ingeschakeld.
4. Je API-bestand blijft op dezelfde plek staan. Verwijder of overschrijf dat niet.

Er zijn geen extra npm-pakketten nodig om de module te gebruiken.

## 2. WordPress-plugin installeren

1. Ga in WordPress naar **Plugins → Nieuwe plugin → Plugin uploaden**.
2. Upload `mmm-molliepayments-bridge-0.1.1.zip` en activeer de plugin.
3. Open **Instellingen → MMM-MolliePayments**.
4. Vul de Pusher App ID, key, secret en cluster in. Gebruik bijvoorbeeld cluster
   `eu` als je die bij Pusher voor je app hebt gekozen.
5. Gebruik kanaal `private-mmm-mollie` of een eigen naam die met `private-` begint.
6. Vink **Pushkoppeling inschakelen** aan en sla op. Voor de eerste verbindingstest
   mogen de twee Mollie-ontvangers zelf nog uit blijven.

De plugin maakt voor elk bedrijf een eigen ondertekeningssleutel. Mollie API-
sleutels voer je hier niet in. De plugin toont onderaan een `push`-blok voor
je spiegel. Dit bevat een geheim; deel het niet publiek.

### Mollie-dashboardtest (bridge 0.1.1)

De knop **Webhook testen** in Mollie verstuurt `hook.ping`. De bridge controleert
de handtekening en stuurt dit door als animatietest, zonder betaling of omzet.
Hiervoor moet `webhookTestEnabled: true` op de spiegel staan. Kantoortijden blijven
gelden; zet `officeHours.enabled` tijdelijk op `false` om buiten die tijden te testen
en herstart MagicMirror. Dubbele afleveringen van hetzelfde evenement geven geen
extra animatie. Niet-ondertekende pings worden geweigerd.

Als Mollie de sleutel aanmaakt via **Meer → Nieuwe geheim**, kopieer die sleutel
naar **Mollie-ondertekeningssleutel** van het juiste bedrijf in de plugin en sla op.
De sleutels op beide plekken moeten overeenkomen.

## 3. Het API-bestand op de spiegel aanvullen

### Waar vind je de Pusher-gegevens?

Open je Channels-app op het Pusher-dashboard en ga naar **App Keys**.
`app_id`, `key`, `secret` en `cluster` horen bij dezelfde app. De App ID is
alleen voor WordPress. De voorbeeldcode voor React Native hoef je niet te gebruiken.

### Instellingen in WordPress

| Instelling | Betekenis |
| --- | --- |
| Pushkoppeling inschakelen | Globale schakelaar voor de bridge. |
| App-ID, App-key, App-secret, cluster | Gegevens van je eigen Pusher Channels-app. |
| Privékanaal | Dezelfde `private-...` naam als in het push-blok op de spiegel. |
| Actief bij bedrijf-1/bedrijf-2 | Afzonderlijke ontvanger voor dat bedrijf inschakelen. |
| Bedrijfsnaam | Herkenningspunt in WordPress; de spiegel gebruikt de naam uit `mollie.json`. |
| Mollie-modus | `test` of `live`, gelijk aan de betaalgegevens die je wilt ontvangen. |
| Mollie-ondertekeningssleutel | Neem de sleutel van de juiste Mollie-webhook over; geen API- of Pusher-sleutel. |
| Mollie-ontvangstadres | Kopieer dit volledige adres naar de betreffende Mollie-webhook. |
| Testmelding versturen | Test animatie/geluid via Pusher, zonder nieuwe betaling. |

Bewaar vóór wisselen tussen test en live de bijbehorende sleutels veilig. De
bridge bewaart één actieve ondertekeningssleutel per bedrijfsontvanger.

Voeg het getoonde `push`-blok toe in `~/.config/magicmirror/mollie.json`.
Behoud de bestaande accounts en het transactietarief. Het complete formaat is:

```json
{
  "transactionFee": "0.32",
  "accounts": [
    { "name": "Bedrijf 1", "apiKey": "live_JOUW_MOLLIE_SLEUTEL_1" },
    { "name": "Bedrijf 2", "apiKey": "live_JOUW_MOLLIE_SLEUTEL_2" }
  ],
  "push": {
    "key": "JOUW_PUSHER_APP_KEY",
    "secret": "JOUW_PUSHER_APP_SECRET",
    "cluster": "eu",
    "channel": "private-mmm-mollie"
  }
}
```

De App ID is alleen op WordPress nodig. Gebruik op beide plekken dezelfde app
en hetzelfde kanaal. Houd toegang tot dit bestand beperkt tot de MagicMirror-
gebruiker (`chmod 600 ~/.config/magicmirror/mollie.json`). De Pusher-sleutels gaan
nooit via de browserinstellingen van de module; de Node-helper gebruikt ze.

## 4. Eerst alleen de verbinding testen

Voeg deze instellingen toe aan je bestaande moduleconfig:

```js
module: "MMM-MolliePayments",
config: {
  pollingEnabled: true,        // Tijdelijke reservecontrole
  webhookEnabled: true,
  webhookTestEnabled: true,   // Alleen voor de WordPress-testknop
  updateInterval: 2 * 60 * 60 * 1000,
  officeHours: { enabled: false }, // Tijdens de eerste test op elk tijdstip
  showMoneyAnimation: true,
  audioEnabled: true,
  audioRepeatCount: 4,
  moneyAnimationScope: "module",
  moneyBagSizeRatio: 0.2,
  testMoneyAnimation: false,
  demoMode: false
}
```

Dit is een aanvulling/voorbeeld: behoud ook je instellingen voor weekperiode,
beschrijvingen en totalen. Herstart MagicMirror. Klik in WordPress op
**Testmelding versturen**. De geldzak moet verschijnen en het kassageluid moet
afgaan. Deze knop maakt geen betaling aan en verandert geen bedragen.

De WordPress-melding “verstuurd” bewijst dat Pusher het bericht heeft ontvangen;
de zichtbare animatie bevestigt dat ook de spiegel verbonden is. Als de spiegel
geen test toont, controleer dezelfde app/kanaal, kantooruren en de twee
`webhook...`-schakelaars. Een browser kan automatisch geluid blokkeren; de
animatie hoort dan wel te werken.

## 5. Echte Mollie-meldingen aansluiten

Doe dit per Mollie-account. Dit vervangt geen bestaande webhook van je
planningsapp, facturatiesoftware of webshop.

1. Vul in de WordPress-plugin de bedrijfsnaam in bij `bedrijf-1` of `bedrijf-2`.
2. Kies dezelfde modus als je wilt testen: `test` of `live`, en schakel die ontvanger in.
3. Maak in het betreffende Mollie-account via **Developers → Webhooks** een
   nieuwe webhook met het getoonde ontvangstadres, bijvoorbeeld:
   `https://jouwwebsite.nl/wp-json/mmm-molliepayments/v1/payment/bedrijf-1`.
4. Kies **`payment.paid`**, **Snapshot** als payloadstijl en de passende test/live-
   modus. Neem de ondertekeningssleutel van de Mollie-webhook over bij de juiste
   ontvanger in WordPress. Zo nodig vind je deze via **Meer → Nieuwe geheim**.
   Een testwebhook en een live-webhook hebben elk hun eigen sleutel.
5. Bewaar bestaande koppelingen. Als jouw Mollie-dashboard dit event nog niet
   aanbiedt, laat de reservecontrole aan en wijzig geen bestaande betalingshook.
6. Test desgewenst eerst met een echte Mollie-testbetaling en testsleutels voor
   hetzelfde profiel. Controleer daarna pas een normale live klantbetaling.

De API-sleutels op de spiegel bepalen welke Mollie-profielen hij kan lezen.
Betalingen uit andere profielen verschijnen niet automatisch door een webhook.
De profielen van planningsapp en factuurlinks moeten dus overeenkomen met de
geconfigureerde sleutels. De bron van de betaling zelf maakt verder niet uit.

De plugin accepteert uitsluitend ondertekende Next-gen Snapshot-events; geen
klassieke onbeveiligde `id=...`-meldingen. Verkeerde handtekeningen of ongeldige
inhoud worden geweigerd, dubbele events worden herkend en een fout bij doorsturen
geeft Mollie een foutstatus zodat het opnieuw kan proberen.

## 6. Of/of en en/en kiezen

| Gebruik | `pollingEnabled` | `webhookEnabled` |
| --- | --- | --- |
| Alleen de bestaande intervalcontrole | `true` | `false` |
| Alleen pushmeldingen | `false` | `true` |
| Beide, met intervalcontrole als reserve | `true` | `true` |
| Geen automatische updates binnen kantooruren | `false` | `false` |

Bij iedere start wordt eenmaal de huidige stand opgehaald, ook buiten kantooruren.
Bij push komt daar een controle na het verbinden/herverbinden bij, om gemiste
meldingen te herstellen. Alleen push betekent dus niet nul API-aanvragen:
er is nog een controle nodig om de echte betaalstatus te verifiëren. Herhalingen
van hetzelfde event veroorzaken geen extra animatie; snelle meldingen worden
gebundeld. Een API-limiet of tijdelijke fout wordt met wachttijd opnieuw geprobeerd.

Bij beide schakelaars op `false` blijven de opstartcontrole en de standaard
stille vieruurscontrole buiten kantooruren actief. Zet ook
`outsideOfficeHoursPollingEnabled: false` om alleen de opstartcontrole over te houden.
Bij meerdere module-instanties moeten deze instellingen gelijk zijn;
ze delen één helper en de laatst ontvangen instellingen gelden voor alle instanties.

## 7. Kantooruren instellen

```js
officeHours: {
  enabled: true,
  start: "06:30",
  end: "20:00"
}
```

Deze uren gelden standaard elke dag en gebruiken de algemene `timeZone`.
Optioneel kun je `days: [1, 2, 3, 4, 5]` toevoegen voor maandag tot vrijdag
(0=zondag, 6=zaterdag). Ook een venster over middernacht wordt ondersteund.
Gelijke start/eindtijden betekenen een etmaal op de gekozen dagen.

Buiten de uren sluit de spiegel de pushverbinding. Animatie en geluid blijven
uit, maar standaard worden betalingen stil elke 4 uur gecontroleerd, ook als
`pollingEnabled: false` staat. Dit is uit te zetten met
`outsideOfficeHoursPollingEnabled: false`; het interval is instelbaar met
`outsideOfficeHoursUpdateInterval`. Bij opstarten volgt altijd direct een controle.
Overgangen worden binnen circa
15 seconden lokaal verwerkt, zonder netwerkverzoeken voor die tijdcontrole.
De website blijft inkomende Mollie-meldingen afhandelen; de spiegel haalt bij het
openen de actuele stand op. In het dagoverzicht staan betalingen van vandaag
vanaf 00:00; eerdere dagen blijven onder hun eigen datum in de week staan.
Betalingen van buiten de kantooruren, en oude dagen, veroorzaken bij heropening
geen kassageluid. Ze tellen wel mee in het weektotaal.

Zet `webhookTestEnabled: false` na de test. De gewone `testMoneyAnimation` staat
los van de WordPress-test, maar respecteert eveneens de kantooruren.

## Compleet modulevoorbeeld voor jouw test

Plaats dit in de `modules`-lijst van MagicMirror nadat het `push`-blok is ingevuld:

```js
{
  module: "MMM-MolliePayments",
  disabled: false,
  position: "top_right",
  config: {
    pollingEnabled: true,
    webhookEnabled: true,
    webhookTestEnabled: true, // Na de WordPress-test weer false
    updateInterval: 2 * 60 * 60 * 1000,
    officeHours: { enabled: true, start: "06:30", end: "20:00" },
    showSummary: true,
    showPaymentList: true,
    groupPaymentsByDay: true,
    showCombinedTotal: false,
    showNetBalance: false,
    showLastUpdated: false,
    showDescription: true,
    showTime: true,
    maxPayments: 10,
    onlyShowOnPaymentInPeriod: true,
    paymentPeriod: "week",
    weekStartsOn: 5,
    showMoneyAnimation: true,
    moneyAnimationDuration: 5000,
    moneyAnimationScope: "module",
    moneyBagSizeRatio: 0.2,
    audioEnabled: true,
    audioVolume: 0.7,
    audioRepeatCount: 4,
    testMoneyAnimation: false,
    demoMode: false
  }
},
```

`locale`, `language` en `timeZone` worden uit de hoofdconfiguratie gebruikt.
Voor uitsluitend push zet je alleen `pollingEnabled` op `false`. Voor de oude
werking zonder Pusher zet je `webhookEnabled` op `false` en laat je polling aan.

## Beveiliging en testgrenzen

De ontvanger is een extra publiek endpoint. Handtekeningen, invoerlimieten,
herkenning van herhalingen, beheerdersrechten en formuliernonces verkleinen het
risico; ze zijn geen garantie tegen alle aanvallen. De plugin voert geen
betalingen uit, ontvangt geen Mollie API-sleutels en stuurt geen klantgegevens
naar Pusher. WordPress ontvangt de Mollie-snapshot wel in geheugen om de melding
te verifiëren; deze plugin slaat die snapshot niet op.

De WordPress-database bevat de Pusher-secret en ondertekeningssleutels. Bescherm
beheerdersaccounts en backups. Alleen beheerders kunnen instellingen bekijken
en wijzigen. Bij verwijderen van de plugin worden zijn instellingen en
herhalingscache verwijderd; verwijder dan ook de betreffende Mollie-webhooks.

De meegeleverde tests controleren de module, verbindingstoestanden en PHP-
webhookafhandeling met gesimuleerde externe diensten. Controleer je eigen
inrichting met de verbindingstest en vervolgens een Mollie-testbetaling.
