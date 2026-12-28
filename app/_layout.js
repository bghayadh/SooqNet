import React, { useEffect, useState } from "react";
import { Stack } from "expo-router";
import { View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
// Imported for its side effect: it registers the translation resources
// before any screen calls i18next.changeLanguage.
import "./Services/i18next";
import { applyAppLanguage, deviceLanguage } from "./Services/appLanguage";
import { fetchAppApiKeys } from "./Services/appApiKeys";
import {
  fetchLaunchAd,
  isLaunchAdDue,
  markLaunchAdSeen,
} from "./Services/launchAd";
import LaunchAdOverlay from "./Components/LaunchAdOverlay";
import Navbar from "./Navigations/Navbar";
import i18next from "i18next";
import { KeyboardProvider } from "react-native-keyboard-controller";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { useFonts, Pacifico_400Regular } from "@expo-google-fonts/pacifico";
import { Cairo_400Regular } from "@expo-google-fonts/cairo";

export default function Layout() {
  const [languageReady, setLanguageReady] = useState(false);
  // LAYOUT tab: the launch screen advertisement. Nothing is rendered while it
  // is null, and the app never waits for it (see the effect below).
  const [launchAd, setLaunchAd] = useState(null);
  // The brand wordmark uses Pacifico (Latin) and Cairo (Arabic) - the same
  // fonts as the SooqWeb storefront (app-shell.css / header.css). Loaded once
  // here so every screen's BrandHeader can use them by family name.
  const [fontsLoaded, fontError] = useFonts({
    Pacifico_400Regular,
    Cairo_400Regular,
  });

  useEffect(() => {
    const restoreAppPreferences = async () => {
      try {
        const [language, loginDetails] = await Promise.all([
          AsyncStorage.getItem("appLanguage"),
          AsyncStorage.getItem("loginDetails"),
        ]);
        let restoreLanguage = language;
        if (loginDetails) {
          const userData = JSON.parse(loginDetails);
          if (Object.prototype.hasOwnProperty.call(userData, "password")) {
            delete userData.password;
            await AsyncStorage.setItem(
              "loginDetails",
              JSON.stringify(userData),
            );
          }
          // A logged-in customer's profile language wins over the device value.
          if (userData.isLoggedIn === "true" && userData.preferredLanguage) {
            restoreLanguage = userData.preferredLanguage;
          }
        }

        if (restoreLanguage) {
          // Only the translations are restored here. Direction is never handed
          // to React Native (see applyAppLanguage): every screen mirrors itself
          // from i18next, so a start-up reload would only risk a reload loop.
          await applyAppLanguage(restoreLanguage, { reload: false });
        } else {
          // First launch for a guest (no stored choice, not logged in): fall
          // back to the device language (Arabic device -> Arabic, else English).
          // The choice is then persisted by applyAppLanguage for next time.
          await applyAppLanguage(deviceLanguage(), { reload: false });
        }
      } catch (error) {
        console.warn("Unable to restore app preferences:", error);
      } finally {
        setLanguageReady(true);
      }
    };
    restoreAppPreferences();

    // Refresh the API keys from the server in the background (never blocks
    // the UI; the app keys service falls back to the last cached copy).
    fetchAppApiKeys().catch((error) =>
      console.warn("Unable to load app API keys:", error),
    );
  }, []);

  /* Launch screen advertisement (System Settings -> LAYOUT).
     Runs only once the interface language is known, because a campaign is
     language specific. It is deliberately fire-and-forget: the request has a
     short timeout and any failure simply means "no popup", so a slow or down
     server can never hold the app on a blank screen. */
  useEffect(() => {
    if (!languageReady) return;
    let cancelled = false;
    (async () => {
      try {
        const ad = await fetchLaunchAd(i18next.language || deviceLanguage());
        if (!ad || cancelled) return;
        if (await isLaunchAdDue(ad)) {
          if (!cancelled) setLaunchAd(ad);
        }
      } catch (error) {
        // Never let the advert break the start-up.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [languageReady]);

  // Render even if the font failed: the wordmark falls back to the system font
  // rather than blocking the whole app on a font download.
  if (!languageReady || (!fontsLoaded && !fontError)) return null;

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <KeyboardProvider>
        <View style={{ flex: 1 }}>
          {/* The stack takes every pixel above the global bottom navbar. */}
          <View style={{ flex: 1 }}>
            <Stack
              screenOptions={{
                headerShown: false, // This hides the header
                animation: "slide_from_right", // Shein-like animation on both platforms
              }}
            />
          </View>
          {/* Present on every screen; hides itself while the keyboard is open and
              derives the active tab from the current route. */}
          <Navbar />
        </View>
        {launchAd ? (
          <LaunchAdOverlay
            ad={launchAd}
            onClose={() => {
              // Remember the impression for the "once a day / until dismissed"
              // rules, then drop it so navigation never re-opens it.
              markLaunchAdSeen(launchAd);
              setLaunchAd(null);
            }}
          />
        ) : null}
      </KeyboardProvider>
    </GestureHandlerRootView>
  );
}
