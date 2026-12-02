# MMM-MolliePayments Push Bridge — versie 0.1.1

WordPress-plugin voor MMM-MolliePayments 1.0. Vereist WordPress 6.2+, PHP 8.0+
en HTTPS. De plugin is na eerste installatie standaard uitgeschakeld.

Installeer het losse plugin-ZIP-bestand via **Plugins → Nieuwe plugin → Plugin
uploaden**. Open daarna **Instellingen → MMM-MolliePayments**.

De plugin ontvangt ondertekende Mollie Next-gen `payment.paid` Snapshot-events
voor maximaal twee Mollie-accounts en stuurt een klein signaal naar een private
Pusher Channels-app. De spiegel luistert via een eigen uitgaande WebSocket-
verbinding. Er zijn geen inkomende poorten naar de spiegel en er is geen
periodieke statusaanvraag aan de website nodig.

## Instellen

1. Maak een eigen Pusher Channels-app en vul App ID, key, secret, cluster en een
   `private-` kanaal in. Schakel de pushkoppeling in en sla op.
2. Kopieer het getoonde `push`-blok naar het bestaande API-bestand van de spiegel;
   behoud de Mollie-accounts en `transactionFee` in dat bestand.
3. Zet in de module `webhookEnabled: true` en voor de test
   `webhookTestEnabled: true`. Herstart de spiegel.
4. Klik op **Testmelding versturen**. Dit maakt geen betaling aan en verandert
   geen totalen; er hoort alleen een animatie/geluid op de spiegel te verschijnen.
   Test binnen kantooruren, of schakel de kantooruren tijdens deze test uit.
5. Activeer vervolgens per bedrijf de gewenste test/live-ontvanger en maak in
   het juiste Mollie-account een extra webhook: `payment.paid`, **Snapshot**, de
   getoonde URL. Neem de ondertekeningssleutel van deze Mollie-webhook over in
   de plugin bij het juiste bedrijf. Verwijder geen bestaande app-webhooks.
6. Zet `webhookTestEnabled` op de spiegel weer uit na de verbindingstest.

Voorbeeld ontvangstadres:
`https://jouwwebsite.nl/wp-json/mmm-molliepayments/v1/payment/bedrijf-1`

De Mollie API-sleutels horen uitsluitend op de spiegel en niet in deze plugin.
De geconfigureerde API-profielen bepalen welke betalingen de spiegel kan lezen.

## Gegevens en beveiliging

- Verifieert HMAC-SHA256 op de ongewijzigde requestbody vóór verwerking.
- Beperkt de body tot 256 KiB en vereist overeenkomende event/snapshot, modus en betaaldstatus.
- Herkent dubbele meldingen, laat mislukte verzendingen opnieuw proberen.
- Stuurt alleen een hash en reden (`payment` of `test`) naar het private kanaal.
- Geen klantnamen, bedragen, betaalomschrijvingen of Mollie API-sleutels naar Pusher.
- Beheerdersrechten en formuliernonces voor instellingen en de testknop.
- Geen publieke route om configuratie of secrets op te vragen.
- TLS-verificatie en geen redirects bij het versturen naar de vaste Pusher-host.

Pusher verwerkt wel de timing van wijzigingssignalen. WordPress ontvangt de
Mollie-snapshot in geheugen; deze plugin slaat hem niet op. De WordPress-database
bevat wel de Pusher-secret en ondertekeningssleutels, dus bescherm accounts en
backups. Dit endpoint vergroot het aanvalsoppervlak: deze maatregelen zijn geen
garantie tegen alle aanvallen. Bij verwijderen worden instellingen en
herhalingscache verwijderd; verwijder ook de externe Mollie-webhooks.

De lokale tests gebruiken PHP 8.4 met gesimuleerde WordPress- en Pusher-functies.
De ondertekende Mollie-test `hook.ping` wordt doorgestuurd als animatietest,
zonder betaling of omzet toe te voegen. De plugin volgt de WordPress-beheertaal
(nl/en/de/fr, anders Engels).

Bronnen: [Mollie Next-gen Webhooks](https://docs.mollie.com/reference/webhooks-new),
[Pusher Channels](https://pusher.com/docs/channels/),
[Pusher-prijzen](https://pusher.com/channels/pricing/).
