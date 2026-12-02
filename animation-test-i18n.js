/* Standalone animation-test labels; mirrors translations/*.json. */
var animationTestTranslate;
(function () {
  const translations = {
  "nl": {
    "MOLLIE_ANIMATION_TITLE": "Geldzak — animatietest",
    "MOLLIE_ANIMATION_DESCRIPTION": "De geldzak springt 5 seconden in het gekozen gebied. Deze test gebruikt geen API-sleutels en haalt geen betalingen op.",
    "MOLLIE_ANIMATION_AGAIN": "Nogmaals testen",
    "MOLLIE_ANIMATION_STOP": "Stoppen",
    "MOLLIE_ANIMATION_LANGUAGE": "Taal",
    "MOLLIE_ANIMATION_AUDIO": "Kassageluid",
    "MOLLIE_AUDIO_FAILED": "Kassageluid kon niet afspelen. Controleer de geluidsuitvoer en toestemming voor automatisch afspelen.",
    "MOLLIE_ANIMATION_AUDIO_COUNT": "Aantal keer",
    "MOLLIE_ANIMATION_SCOPE": "Animatiegebied",
    "MOLLIE_ANIMATION_MODULE": "Binnen de module",
    "MOLLIE_ANIMATION_FULLSCREEN": "Hele scherm"
  },
  "en": {
    "MOLLIE_ANIMATION_TITLE": "Money bag — animation test",
    "MOLLIE_ANIMATION_DESCRIPTION": "The money bag bounces in the selected area for 5 seconds. This test uses no API keys and retrieves no payments.",
    "MOLLIE_ANIMATION_AGAIN": "Test again",
    "MOLLIE_ANIMATION_STOP": "Stop",
    "MOLLIE_ANIMATION_LANGUAGE": "Language",
    "MOLLIE_ANIMATION_AUDIO": "Cash register sound",
    "MOLLIE_AUDIO_FAILED": "Cash register audio could not be played. Check sound output and browser autoplay permissions.",
    "MOLLIE_ANIMATION_AUDIO_COUNT": "Repeat count",
    "MOLLIE_ANIMATION_SCOPE": "Animation area",
    "MOLLIE_ANIMATION_MODULE": "Inside the module",
    "MOLLIE_ANIMATION_FULLSCREEN": "Full screen"
  },
  "de": {
    "MOLLIE_ANIMATION_TITLE": "Geldsack — Animationstest",
    "MOLLIE_ANIMATION_DESCRIPTION": "Der Geldsack springt 5 Sekunden lang im gewählten Bereich. Dieser Test verwendet keine API-Schlüssel und ruft keine Zahlungen ab.",
    "MOLLIE_ANIMATION_AGAIN": "Erneut testen",
    "MOLLIE_ANIMATION_STOP": "Stoppen",
    "MOLLIE_ANIMATION_LANGUAGE": "Sprache",
    "MOLLIE_ANIMATION_AUDIO": "Kassengeräusch",
    "MOLLIE_AUDIO_FAILED": "Das Kassengeräusch konnte nicht abgespielt werden. Prüfen Sie die Audioausgabe und die Berechtigung zur automatischen Wiedergabe.",
    "MOLLIE_ANIMATION_AUDIO_COUNT": "Wiederholungen",
    "MOLLIE_ANIMATION_SCOPE": "Animationsbereich",
    "MOLLIE_ANIMATION_MODULE": "Innerhalb des Moduls",
    "MOLLIE_ANIMATION_FULLSCREEN": "Ganzer Bildschirm"
  },
  "fr": {
    "MOLLIE_ANIMATION_TITLE": "Sac d’argent — test d’animation",
    "MOLLIE_ANIMATION_DESCRIPTION": "Le sac d’argent rebondit dans la zone sélectionnée pendant 5 secondes. Ce test n’utilise aucune clé API et ne récupère aucun paiement.",
    "MOLLIE_ANIMATION_AGAIN": "Tester à nouveau",
    "MOLLIE_ANIMATION_STOP": "Arrêter",
    "MOLLIE_ANIMATION_LANGUAGE": "Langue",
    "MOLLIE_ANIMATION_AUDIO": "Son de caisse",
    "MOLLIE_AUDIO_FAILED": "Le son de caisse n’a pas pu être lu. Vérifiez la sortie audio et l’autorisation de lecture automatique.",
    "MOLLIE_ANIMATION_AUDIO_COUNT": "Nombre de lectures",
    "MOLLIE_ANIMATION_SCOPE": "Zone d’animation",
    "MOLLIE_ANIMATION_MODULE": "Dans le module",
    "MOLLIE_ANIMATION_FULLSCREEN": "Plein écran"
  }
};
  const selector = document.getElementById("language");
  animationTestTranslate = function (key, variables = {}) {
    const labels = translations[selector.value] || translations.en;
    return (labels[key] || key).replace(/\{(\w+)\}/g, (match, name) => String(variables[name] ?? match));
  };
  function apply(language) {
    const labels = translations[language] || translations.en;
    document.documentElement.lang = language;
    document.title = labels.MOLLIE_ANIMATION_TITLE;
    document.getElementById("test-title").textContent = labels.MOLLIE_ANIMATION_TITLE;
    document.getElementById("test-description").textContent = labels.MOLLIE_ANIMATION_DESCRIPTION;
    document.getElementById("play").textContent = labels.MOLLIE_ANIMATION_AGAIN;
    document.getElementById("stop").textContent = labels.MOLLIE_ANIMATION_STOP;
    document.getElementById("language-label").textContent = labels.MOLLIE_ANIMATION_LANGUAGE;
    document.getElementById("audio-label").textContent = labels.MOLLIE_ANIMATION_AUDIO;
    document.getElementById("audio-count-label").textContent = labels.MOLLIE_ANIMATION_AUDIO_COUNT;
    document.getElementById("scope-label").textContent = labels.MOLLIE_ANIMATION_SCOPE;
    document.getElementById("scope-module").textContent = labels.MOLLIE_ANIMATION_MODULE;
    document.getElementById("scope-fullscreen").textContent = labels.MOLLIE_ANIMATION_FULLSCREEN;
    selector.value = language;
  }
  selector.addEventListener("change", function () { apply(selector.value); });
  const requested = (new URLSearchParams(location.search).get("lang") || navigator.language || "en")
    .toLowerCase().split(/[-_]/)[0];
  apply(translations[requested] ? requested : "en");
})();
