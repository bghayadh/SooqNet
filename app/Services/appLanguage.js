import { I18nManager } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import i18next from "i18next";
import * as Expo from "expo";
import * as Localization from "expo-localization";

import apiClient from "./apiClient";

/**
 * The two interface languages supported by the app.
 *
 * The codes are the same values stored in CLIENTS.PREFERRED_LANGUAGE, so the
 * language chosen here, in MyAccount, or in the SooqWeb customer form all
 * travel as "en" / "ar".
 */
export const LANGUAGE_OPTIONS = [
  { code: "en", name: "English" },
  { code: "ar", name: "عربي" },
];

/** Anything that is not Arabic is treated as English, matching the server. */
export const normalizeLanguage = (code) => (code === "ar" ? "ar" : "en");

/**
 * The device's own language, reduced to the two supported languages.
 *
 * This is the mobile equivalent of the browser's Accept-Language header: it is
 * only consulted on the very first launch (no stored choice, not logged in).
 * Returns "ar" for an Arabic device, "en" for anything else, and "en" when the
 * platform cannot report a locale.
 */
export function deviceLanguage() {
  try {
    const locales = Localization.getLocales();
    const code = locales && locales[0] && locales[0].languageCode;
    return normalizeLanguage(code);
  } catch (error) {
    return "en";
  }
}

export const languageName = (code) =>
  LANGUAGE_OPTIONS.find((option) => option.code === normalizeLanguage(code))
    ?.name || code;

/**
 * Makes the language current on this device: translations and the value
 * restored at the next start.
 *
 * Direction is deliberately NOT delegated to React Native. Every row in the app
 * is mirrored in JS from `i18next.language` (`isRTL ? "row-reverse" : "row"`,
 * BrandHeader included), so the native layout direction must stay LTR - if
 * `I18nManager` mirrored the rows too, every one of those rows would be
 * mirrored twice (the brand lockup visibly jumped to the wrong side after a
 * language switch + keyboard-driven re-measure). `forceRTL(false)` is written
 * on every call so a device that still carries an old `forceRTL(true)` from a
 * previous build is put back on the single (JS) authority.
 *
 * A runtime language change still reloads the app: several screens read
 * `i18next.language` directly rather than through `useTranslation`, so a fresh
 * root view is the only way to guarantee they all repaint in the new language.
 * Everything that must survive the reload (AsyncStorage, the server call) has
 * to be written before awaiting this helper.
 */
export async function applyAppLanguage(lang, { reload = true } = {}) {
  const language = normalizeLanguage(lang);
  const previousLanguage = i18next.language;
  await i18next.changeLanguage(language);

  // Native direction stays LTR: the JS mirroring above is the only authority.
  I18nManager.allowRTL(false);
  I18nManager.forceRTL(false);

  await AsyncStorage.setItem("appLanguage", language);
  if (reload && previousLanguage !== language) {
    await Expo.reloadAppAsync("Applying the selected interface language");
  }
}

/**
 * Language to use after a login.
 *
 * A customer who already has a language in the profile keeps it. Customers
 * created before the column existed have none, so they inherit the language
 * this device is already showing and that value is stored in the profile, so
 * it follows them to every other device from then on.
 */
export async function rememberProfileLanguage(profileLanguage) {
  if (profileLanguage === "en" || profileLanguage === "ar") {
    return profileLanguage;
  }
  const deviceLanguage = normalizeLanguage(i18next.language);
  try {
    await apiClient.post(
      "/SaveSooqNetClientLanguage",
      new URLSearchParams({ preferredLanguage: deviceLanguage }),
    );
  } catch (error) {
    // A failed adoption must never block the login itself.
    console.log("Unable to store the initial language:", error?.message);
  }
  return deviceLanguage;
}
