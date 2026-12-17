let translations = {};

export async function initializeLocalization() {
  let storedLanguage;
  try { storedLanguage = localStorage.getItem("dha-adversaries-language"); } catch (error) { console.warn("Could not read the saved language preference.", error); }
  const language = storedLanguage === "de" || storedLanguage === "en" ? storedLanguage : (navigator.language?.toLowerCase().startsWith("de") ? "de" : "en");
  await loadLocaleWithFallback(language);
  const selector = document.getElementById("language-select");
  if (selector) selector.value = document.documentElement.lang;
  document.addEventListener("change", async (event) => {
    const languageSelector = event.target instanceof Element && event.target.closest("#language-select");
    if (!languageSelector) return;
    event.stopImmediatePropagation();
    const selected = languageSelector.value === "de" ? "de" : "en";
    try { localStorage.setItem("dha-adversaries-language", selected); } catch (error) { console.warn("Could not save the language preference.", error); }
    try {
      const loaded = await loadLocaleWithFallback(selected);
      document.querySelectorAll("#language-select").forEach((item) => { item.value = loaded; });
      window.dispatchEvent(new CustomEvent("locale-changed", { detail: { language: loaded } }));
    } catch (error) {
      console.error("Could not load selected or fallback translations.", error);
      document.querySelectorAll("#language-select").forEach((item) => { item.value = document.documentElement.lang; });
    }
  });
  return translations;
}

async function loadLocaleWithFallback(language) {
  try { await loadLocale(language); return language; }
  catch (error) {
    if (language === "en") throw error;
    console.warn(`Could not load ${language} translations; falling back to English.`, error);
    await loadLocale("en");
    return "en";
  }
}

async function loadLocale(language) {
  const response = await fetch(`./locales/${language}.json`);
  if (!response.ok) throw new Error(`Could not load ${language} translations.`);
  const loaded = await response.json();
  translations = loaded;
  document.documentElement.lang = language;
  applyTranslations(document);
}

export function t(key, values = {}) {
  const localized = key.split(".").reduce((value, part) => value?.[part], translations);
  const text = typeof localized === "string" ? localized : key;
  return text.replace(/\{([\w]+)\}/g, (_, name) => String(values[name] ?? `{${name}}`));
}

function applyTranslations(root) {
  root.querySelectorAll("[data-i18n]").forEach((element) => {
    element.textContent = t(element.dataset.i18n);
    if (element.tagName === "TITLE") document.title = element.textContent;
  });
  root.querySelectorAll("[data-i18n-aria-label]").forEach((element) => element.setAttribute("aria-label", t(element.dataset.i18nAriaLabel)));
  root.querySelectorAll("[data-i18n-title]").forEach((element) => element.title = t(element.dataset.i18nTitle));
  root.querySelectorAll("[data-i18n-placeholder]").forEach((element) => element.placeholder = t(element.dataset.i18nPlaceholder));
  root.querySelectorAll("[data-i18n-value]").forEach((element) => element.value = t(element.dataset.i18nValue));
}
