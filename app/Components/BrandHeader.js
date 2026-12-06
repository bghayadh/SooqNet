import React, { useEffect, useState } from "react";
import { View, Text, Image, StyleSheet, TouchableOpacity } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { getAppSettings, getBrandIconUri } from "../Services/appSettings";

/**
 * One brand header for the whole app. The wordmark is Pacifico (the same script
 * font as the SooqWeb storefront), in the brand red, at a size that suits it -
 * never squeezed to the height of the icon.
 *
 * Variants:
 *   - "home" : a proper top app-bar row for the Home screen. The brand sits on
 *              its own line and the search bar is a full-width row below it, so
 *              the wordmark gets a real size and the search keeps full width.
 *   - "auth" : centred, icon beside the name (a lockup row) - the one place
 *              the brand lockup belongs (Login / Sign up / Change password /
 *              confirmation).
 *   - "bar"  : a slim row that can show a back button and, only when
 *              `showBrand` is true, the brand. Interior pages use it with
 *              `showBrand={false}` to keep their back button without a wordmark.
 *
 * When the icon is disabled or missing it is NOT rendered at all (no reserved
 * space): the name simply starts at the beginning. The name is never truncated -
 * it shrinks with adjustsFontSizeToFit instead.
 */
const BrandHeader = ({
  variant = "home",
  showBrand = true,
  showBack = false,
  onBack,
  style,
}) => {
  const [settings, setSettings] = useState(null);
  // Direction is decided here, in JS, from the active language - SooqNet never
  // delegates mirroring to React Native (see Services/appLanguage.js). The hook
  // subscribes to language changes, so a switch repaints this header at once
  // instead of leaving it mirrored for the previous language.
  const { i18n } = useTranslation();
  const isRTL = i18n.language === "ar";
  const router = useRouter();

  useEffect(() => {
    let mounted = true;
    getAppSettings()
      .then((loaded) => {
        if (mounted) setSettings(loaded);
      })
      .catch(() => {
        /* a missing brand never breaks a screen */
      });
    return () => {
      mounted = false;
    };
  }, []);

  // Arabic wordmark when the interface is Arabic and one is configured,
  // otherwise the English name (never blank).
  const arabicName = settings && settings.applicationNameAr;
  const englishName = (settings && settings.applicationName) || "";
  const name = isRTL && arabicName ? arabicName : englishName;
  const iconUri = getBrandIconUri(settings);

  const iconSize = variant === "auth" ? styles.authIcon : styles.homeIcon;

  const brand = showBrand ? (
    <View style={[styles.brandRow, isRTL && styles.brandRowRtl]}>
      {iconUri ? (
        <Image
          source={{ uri: iconUri }}
          style={[iconSize]}
          resizeMode="contain"
        />
      ) : null}
      <Text
        style={[
          styles.name,
          isRTL && styles.nameAr,
          variant === "home" && styles.homeName,
          variant === "auth" && styles.authName,
        ]}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.6}
      >
        {name}
      </Text>
    </View>
  ) : null;

  const backButton = showBack ? (
    <TouchableOpacity
      onPress={onBack || (() => router.back())}
      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
      style={styles.backBtn}
      accessibilityLabel="Back"
    >
      <Ionicons
        name={isRTL ? "chevron-forward" : "chevron-back"}
        size={26}
        color="#1a1a1a"
      />
    </TouchableOpacity>
  ) : null;

  if (variant === "auth") {
    return <View style={[styles.authWrap, style]}>{brand}</View>;
  }

  if (variant === "bar") {
    if (!showBrand && !showBack) return null;
    return (
      <View style={[styles.bar, isRTL && styles.barRtl, style]}>
        {backButton}
        {brand}
      </View>
    );
  }

  // home (default)
  return (
    <View style={[styles.home, isRTL && styles.homeRtl, style]}>{brand}</View>
  );
};

const styles = StyleSheet.create({
  brandRow: {
    flexDirection: "row",
    alignItems: "center",
    // Direction-agnostic space between the icon and the wordmark (works with
    // both `row` and `row-reverse`, so Arabic gets the gap too).
    columnGap: 16,
  },
  brandRowRtl: {
    // The one and only mirror. React Native's native RTL flag is kept off
    // (Services/appLanguage.js), so `row-reverse` here is what puts the icon on
    // the right in Arabic - it must never be applied on top of a native flip.
    flexDirection: "row-reverse",
  },
  name: {
    // Same script wordmark as the SooqWeb storefront (.navbar-brand):
    // Pacifico, brand red, normal weight (Pacifico ships a single weight).
    fontFamily: "Pacifico_400Regular",
    color: "#CC071E",
    fontWeight: "normal",
  },
  nameAr: {
    // Arabic wordmark: Cairo, the same family the SooqWeb Arabic pages use
    // (app-shell.css `.navbar-brand--ar`), so the shape matches the web.
    fontFamily: "Cairo_400Regular",
  },

  /* home (top app bar, brand on its own line above the search) */
  home: {
    height: 60,
    paddingHorizontal: 16,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#fff",
  },
  homeRtl: {
    // Single lockup: row-reverse puts it on the right in Arabic (left in EN).
    flexDirection: "row-reverse",
  },
  homeIcon: {
    width: 36,
    height: 36,
  },
  homeName: {
    fontSize: 32,
    flexShrink: 1,
  },

  /* bar (back only, or back + brand) */
  bar: {
    height: 44,
    paddingHorizontal: 12,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#fff",
  },
  barRtl: {
    flexDirection: "row-reverse",
  },
  backBtn: {
    paddingHorizontal: 4,
    paddingVertical: 4,
  },

  /* auth (centred, lockup: icon beside the name) */
  authWrap: {
    alignItems: "center",
    paddingTop: 20,
    paddingBottom: 40,
  },
  authIcon: {
    width: 44,
    height: 44,
    borderRadius: 12,
    // Nudged down a few px so the icon's center lines up with the name's
    // visible glyphs (the name's line box is much taller than the icon).
    marginTop: 12,
  },
  authName: {
    fontSize: 82,
  },
});

export default BrandHeader;
