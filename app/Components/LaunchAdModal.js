import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BackHandler,
  Linking,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { Image } from "expo-image";
import { useVideoPlayer, VideoView } from "expo-video";
import { WebView } from "react-native-webview";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import i18next from "i18next";
import { imageUri, mediaUri } from "../Services/launchAd";

/**
 * Launch Screen Advertisement - the "Shein" popup at app start.
 *
 * The decision to show it (switch on, live campaign, this device has not seen
 * it yet) is made by `app/Services/launchAd.js` on top of the server rule, so
 * this component is pure presentation: it draws the creative the server chose
 * and reports a close.
 *
 * Closing is in-memory only - navigation inside the app must never re-open it,
 * and the next cold start is decided again from the stored "seen" memory.
 */

const RATIO = 3 / 4; // portrait default until the artwork is measured
const SIZE_WIDTH = { small: 0.72, medium: 0.86, large: 0.94, full: 1 };

/**
 * The HTML creative may run its own script, but it must never be able to
 * replace this app's UI with a web page: only the document it was given loads
 * inside the frame. This is the app-side twin of the web's
 * `sandbox="allow-scripts"` (React Native's WebView has no sandbox attribute,
 * so the rule has to be enforced through configuration).
 *
 * A link the shopper taps is the campaign's call to action, so it is handed to
 * the phone's own browser - the same thing the web does when the frame is
 * allowed to navigate the top page on a user gesture.
 */
function handleFrameNavigation(request) {
  const target = String((request && request.url) || "");
  if (
    target === "" ||
    target === "about:blank" ||
    target.startsWith("about:") ||
    target.startsWith("data:")
  ) {
    return true;
  }
  if (/^https?:\/\//i.test(target)) {
    Linking.openURL(target).catch(() => {});
  }
  return false;
}

function hexToRgba(hex, alpha) {
  let value = String(hex || "#000000").trim();
  if (value.charAt(0) === "#") value = value.slice(1);
  if (value.length === 3) {
    value = value
      .split("")
      .map((c) => c + c)
      .join("");
  }
  if (!/^[0-9a-fA-F]{6}$/.test(value)) value = "000000";
  const r = parseInt(value.slice(0, 2), 16);
  const g = parseInt(value.slice(2, 4), 16);
  const b = parseInt(value.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${Math.max(0, Math.min(1, alpha))})`;
}

export default function LaunchAdModal({ ad, onClose }) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const isRTL = i18next.language === "ar";
  const [ratio, setRatio] = useState(RATIO);
  const [countdown, setCountdown] = useState(0);
  const closedRef = useRef(false);

  const isFull = ad && ad.sizeMode === "full";
  const cardWidth = isFull
    ? width
    : Math.min(width * (SIZE_WIDTH[ad?.sizeMode] || SIZE_WIDTH.medium), width - 24);
  const maxCardHeight = isFull ? height : height - insets.top - insets.bottom - 48;

  const close = useCallback(() => {
    if (closedRef.current) return;
    closedRef.current = true;
    if (onClose) onClose();
  }, [onClose]);

  // Android back button: closing is the only sensible action.
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      close();
      return true;
    });
    return () => sub.remove();
  }, [close]);

  // Auto close, when the campaign asks for one.
  useEffect(() => {
    const seconds = Number(ad?.autoClose) || 0;
    if (seconds <= 0) return undefined;
    setCountdown(seconds);
    const tick = setInterval(() => {
      setCountdown((value) => {
        if (value <= 1) {
          clearInterval(tick);
          return 0;
        }
        return value - 1;
      });
    }, 1000);
    const done = setTimeout(close, seconds * 1000);
    return () => {
      clearInterval(tick);
      clearTimeout(done);
    };
  }, [ad, close]);

  const imageSource = useMemo(
    () => (ad ? imageUri(ad, width <= 768) : ""),
    [ad, width],
  );
  const videoSource = useMemo(
    () => (ad ? mediaUri(ad, ad.video) : ""),
    [ad],
  );
  const posterSource = useMemo(
    () => (ad ? mediaUri(ad, ad.poster) : ""),
    [ad],
  );

  const isVideo = ad && ad.type === "video" && !!videoSource;
  const isHtml = !!(ad && ad.type === "html" && ad.html);

  // expo-video needs a player; it is created only for a video campaign.
  const player = useVideoPlayer(isVideo ? videoSource : null, (instance) => {
    if (!instance) return;
    instance.muted = ad ? ad.videoMuted : true;
    instance.loop = ad ? ad.videoLoop : true;
    instance.play();
  });

  if (!ad) return null;

  const backdropAlpha = Math.max(0, Math.min(100, ad.backdropOpacity)) / 100;
  const cardOpacity = Math.max(0, Math.min(100, ad.creativeOpacity)) / 100;
  // The HTML document decides its own layout, so the frame needs an explicit
  // height rather than an intrinsic one.
  const htmlHeight = isFull
    ? height
    : Math.max(240, Math.min(maxCardHeight, Math.round(height * 0.7)));

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      onRequestClose={close}
      statusBarTranslucent
    >
      <Pressable
        style={[styles.backdrop, { backgroundColor: hexToRgba(ad.backdropColor, backdropAlpha) }]}
        onPress={ad.closeOnBackdrop ? close : undefined}
      >
        {/* Swallows taps that land on the card so they never close it. */}
        <Pressable
          style={[
            styles.card,
            {
              width: cardWidth,
              maxHeight: maxCardHeight,
              borderRadius: isFull ? 0 : 16,
              opacity: cardOpacity,
            },
          ]}
          onPress={() => {}}
        >
          {isHtml ? (
            <WebView
              originWhitelist={["*"]}
              source={{ html: ad.html }}
              style={{ width: "100%", height: htmlHeight, backgroundColor: "#fff" }}
              javaScriptEnabled
              domStorageEnabled={false}
              allowFileAccess={false}
              allowFileAccessFromFileURLs={false}
              allowUniversalAccessFromFileURLs={false}
              setSupportMultipleWindows={false}
              // Only the document itself may load inside the frame. A link the
              // shopper taps opens in the phone's browser, exactly like the
              // web's user-activated top navigation.
              onShouldStartLoadWithRequest={handleFrameNavigation}
            />
          ) : isVideo ? (
            <VideoView
              player={player}
              style={{ width: "100%", height: height * 0.6 }}
              contentFit="contain"
              nativeControls={false}
              allowsFullscreen={false}
            />
          ) : imageSource ? (
            <Image
              source={{ uri: imageSource }}
              style={[{ width: "100%", aspectRatio: ratio }, isFull && { maxHeight: height }]}
              contentFit="contain"
              onLoad={({ source }) => {
                if (source && source.width && source.height) {
                  setRatio(source.width / source.height);
                }
              }}
            />
          ) : (
            // No usable creative: show nothing rather than an empty white card.
            <View style={{ height: 1 }} />
          )}

          {ad.closeButton ? (
            <Pressable
              onPress={close}
              style={[styles.close, isRTL ? { left: 10 } : { right: 10 }]}
              hitSlop={12}
              accessibilityRole="button"
              accessibilityLabel="Close"
            >
              <Text style={styles.closeText}>×</Text>
            </Pressable>
          ) : null}

          {countdown > 0 ? (
            <View style={[styles.countdown, isRTL ? { left: 12 } : { right: 12 }]}>
              <Text style={styles.countdownText}>{countdown}</Text>
            </View>
          ) : null}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  card: {
    backgroundColor: "#fff",
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
    elevation: 12,
    shadowColor: "#000",
    shadowOpacity: 0.35,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 12 },
  },
  close: {
    position: "absolute",
    top: 10,
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "rgba(0,0,0,0.55)",
    alignItems: "center",
    justifyContent: "center",
  },
  closeText: {
    color: "#fff",
    fontSize: 24,
    lineHeight: 26,
  },
  countdown: {
    position: "absolute",
    bottom: 12,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 12,
    backgroundColor: "rgba(0,0,0,0.6)",
  },
  countdownText: {
    color: "#fff",
    fontSize: 12,
  },
});
