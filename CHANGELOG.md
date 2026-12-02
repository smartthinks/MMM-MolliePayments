# Wijzigingen

## 1.0

Eerste openbare versie van MMM-MolliePayments.

- Recente geslaagde Mollie-klantbetalingen voor meerdere bedrijven, met eigen profielsleutels.
- Daglijst met betaalomschrijvingen; na middernacht verdwijnen oude dagregels, terwijl periodetotalen blijven.
- Geen dagmelding of dagteller wanneer er vandaag geen betalingen zijn.
- Bedragen per betaling en periodetotalen afzonderlijk aan/uit; verborgen bedragen worden tellers.
- Betaalmethode op basis van Mollie-gegevens, zonder kaart- of rekeningdetails.
- Dag, week of een zelfgekozen aantal kalenderdagen; configureerbare weekstart.
- Polling en push onafhankelijk instelbaar; WordPress Push Bridge 0.1.1 en private Pusher-verbinding.
- Altijd synchroniseren bij opstarten, ook buiten kantooruren; standaard stille vieruurscontrole buiten kantooruren.
- MagicMirror-opmaak zonder ingebouwde zoom of vaste pixelbreedte; onderste module volgt de bestaande bovenkolom.
- Grijs Mollie × Wero-logo, automatisch uitgelijnd volgens de modulepositie.
- Geldzakanimatie van vijf seconden, optioneel kassageluid en instelbaar aantal afspeelbeurten.
- Nederlands, Engels, Duits en Frans. Algemene MagicMirror-locale en tijdzone worden overgenomen.
- Kostenraming met een zelf in te vullen vast EUR-transactietarief; standaard verborgen.
- Testmogelijkheden blijven beschikbaar en staan standaard uit.

Dit is een klantbetalingsoverzicht. Het berekent geen bankuitbetalingen en voert
geen volledige credit/debet-administratie. Zie de README voor de grenzen van de kostenraming.
