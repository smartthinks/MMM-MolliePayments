// Voeg dit moduleblok toe aan de modules-lijst in je MagicMirror-config.
{
  module: "MMM-MolliePayments",
  disabled: false,
  position: "bottom_right",
  config: {
    pollingEnabled: false, // Intervalcontrole uit
    webhookEnabled: true, // Push aan; vereist de bestaande Pusher-koppeling
    officeHours: {
      start: "06:30",
      end: "20:00"
    },
    maxPayments: 10,
    onlyShowOnPaymentInPeriod: true,
    weekStartsOn: 5, // Vrijdag
    audioEnabled: true,
    audioRepeatCount: 2
  }
},
