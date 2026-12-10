// Loads GA4 only after explicit measurement consent in the shared c15t cookie
// and never when Global Privacy Control or Do Not Track is active.
(function () {
  if (window.__firecrawlConsentGa4) return;
  window.__firecrawlConsentGa4 = true;

  var MEASUREMENT_ID = "G-JZJ1L5MYR1";
  var COOKIE_NAME = "c15t";

  function isOptOutSignalActive() {
    return (
      navigator.globalPrivacyControl === true ||
      navigator.doNotTrack === "1" ||
      window.doNotTrack === "1"
    );
  }

  function readCookie(name) {
    var prefix = name + "=";
    var parts = (document.cookie || "").split(";");
    for (var i = 0; i < parts.length; i++) {
      var part = parts[i].trim();
      if (part.indexOf(prefix) === 0) {
        var raw = part.slice(prefix.length);
        try {
          return decodeURIComponent(raw);
        } catch (e) {
          return raw;
        }
      }
    }
    return null;
  }

  function hasMeasurementConsent() {
    var raw = readCookie(COOKIE_NAME);
    if (!raw) return false;
    try {
      var params = new URLSearchParams(raw);
      if (params.get("v") !== "3") return false;
      return (params.get("me") || "").startsWith("1.");
    } catch (e) {
      return false;
    }
  }

  if (isOptOutSignalActive() || !hasMeasurementConsent()) return;

  if (
    document.querySelector(
      'script[src^="https://www.googletagmanager.com/gtag/js"]',
    )
  ) {
    return;
  }

  window.dataLayer = window.dataLayer || [];
  window.gtag =
    window.gtag ||
    function gtag() {
      window.dataLayer.push(arguments);
    };
  window.gtag("js", new Date());
  window.gtag("config", MEASUREMENT_ID);

  var script = document.createElement("script");
  script.async = true;
  script.src =
    "https://www.googletagmanager.com/gtag/js?id=" +
    encodeURIComponent(MEASUREMENT_ID);
  (document.head || document.documentElement).appendChild(script);
})();
