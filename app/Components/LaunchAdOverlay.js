import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Animated,
  BackHandler,
  Linking,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { Image } from "expo-image";
import { useVideoPlayer, VideoView } from "expo-video";
import { WebView } from "react-native-webview";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import i18next from "i18next";
import { imageUri, mediaUri, videoUri } from "../Services/launchAd";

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
 *
 * The shopper is always in control of what they are looking at:
 *   - a video carries its own Pause/Play and Mute/Unmute buttons;
 *   - the whole card can be dragged aside, so an advert never traps the price
 *     or the button underneath it.
 * Both mirror the web popup (`resources/js/ClientMarket/launchAd.js`).
 */

const RATIO = 3 / 4; // portrait default until the artwork is measured
// Landscape default for a video until its real track / poster is measured.
const VIDEO_RATIO = 16 / 9;
const SIZE_WIDTH = { small: 0.72, medium: 0.86, large: 0.94, full: 1 };

/** How much of the card must stay on screen, whichever way it is pushed. */
const KEEP_VISIBLE = 120;

/**
 * How far a finger may travel before the gesture counts as a DRAG instead of a
 * tap. Below it the press stays a tap, so the close button, the video controls
 * and a tap on the creative all still work - the card and its controls share
 * the same surface.
 */
const DRAG_THRESHOLD = 8;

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

export default function LaunchAdOverlay({ ad, onClose }) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const isRTL = i18next.language === "ar";
  const [ratio, setRatio] = useState(RATIO);
  // The video's own aspect ratio (width / height), measured from the loaded
  // source / video track. A fixed box (60% of the screen) letterboxed a
  // landscape clip inside a tall card on phones, which looked empty and broken.
  const [videoRatio, setVideoRatio] = useState(0);
  const [countdown, setCountdown] = useState(0);
  const [isMuted, setIsMuted] = useState(true);
  const [isPlaying, setIsPlaying] = useState(false);
  // The poster is drawn on top of the VideoView while the stream buffers, so
  // the popup paints artwork at once instead of a black box (web parity).
  const [posterVisible, setPosterVisible] = useState(true);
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
    () => (ad ? videoUri(ad, width <= 768) : ""),
    [ad, width],
  );
  const posterSource = useMemo(
    () => (ad ? mediaUri(ad, ad.poster) : ""),
    [ad],
  );

  const isVideo = ad && ad.type === "video" && !!videoSource;
  const isHtml = !!(ad && ad.type === "html" && ad.html);
  /** The campaign wants sound (`Video muted` unchecked in System Settings). */
  const wantsSound = !!(ad && ad.videoMuted === false);

  // expo-video needs a player; it is created only for a video campaign.
  const player = useVideoPlayer(isVideo ? videoSource : null, (instance) => {
    if (!instance) return;
    /*
     * Start MUTED, always. A player that carries sound may not start on its own
     * - there is no user interaction behind a launch screen yet - so asking for
     * sound at start-up is how a video ends up showing a still first frame and
     * never playing. The sound is switched on by the `playingChange` listener
     * below, once playback has actually begun, and the shopper can always do it
     * with the Unmute button.
     */
    instance.muted = true;
    instance.loop = ad ? ad.videoLoop : true;
    if (isVideo) instance.play();
  });

  /*
   * Keep the two buttons honest: they read the PLAYER, not local guesses, so a
   * pause from anywhere (end of a non-looping video included) flips them back.
   * Wrapped in try/catch because an older expo-video build may not expose every
   * event - the buttons still drive the player directly.
   */
  useEffect(() => {
    if (!player || !isVideo) return undefined;
    const subscriptions = [];
    const subscribe = (event, handler) => {
      try {
        if (typeof player.addListener === "function") {
          subscriptions.push(player.addListener(event, handler));
        }
      } catch (e) {
        // ignore: the buttons below are the fallback
      }
    };

    subscribe("playingChange", (payload) => {
      const playing = !!(payload && payload.isPlaying);
      setIsPlaying(playing);
      // Real frames are moving: drop the poster that covered the buffer.
      if (playing) setPosterVisible(false);
      // Sound was asked for and the video is running: turn it on now.
      if (playing && wantsSound) {
        try {
          player.muted = false;
        } catch (e) {
          // ignore: the Unmute button remains
        }
      }
    });
    subscribe("mutedChange", (payload) => {
      if (payload && typeof payload.muted === "boolean") setIsMuted(payload.muted);
    });
    // The player reports the real frame size once metadata is loaded, both on
    // sourceLoad (all tracks) and when the active video track changes. Use it
    // to size the card to the clip instead of a fixed screen-height box.
    const applyTrackSize = (track) => {
      const size = track && track.size;
      const w = size && Number(size.width);
      const h = size && Number(size.height);
      if (w > 0 && h > 0 && Number.isFinite(w) && Number.isFinite(h)) {
        setVideoRatio(w / h);
      }
    };
    subscribe("sourceLoad", (payload) => {
      const tracks = payload && payload.availableVideoTracks;
      if (Array.isArray(tracks) && tracks.length) applyTrackSize(tracks[0]);
    });
    subscribe("videoTrackChange", (payload) => {
      if (payload && payload.videoTrack) applyTrackSize(payload.videoTrack);
    });

    setIsPlaying(!!player.playing);
    setIsMuted(!!player.muted);
    applyTrackSize(player.videoTrack);
    if (player.playing) setPosterVisible(false);

    return () => {
      subscriptions.forEach((sub) => {
        try {
          sub.remove();
        } catch (e) {
          // ignore
        }
      });
    };
  }, [player, isVideo, wantsSound]);

  const togglePlay = useCallback(() => {
    if (!player) return;
    try {
      if (player.playing) player.pause();
      else player.play();
    } catch (e) {
      return;
    }
    setIsPlaying(!!player.playing);
  }, [player]);

  const toggleMute = useCallback(() => {
    if (!player) return;
    const next = !player.muted;
    try {
      player.muted = next;
      // Turning the sound on should also start the advert: a shopper who taps
      // Unmute on a paused video means "play it, with sound".
      if (!next && !player.playing) player.play();
    } catch (e) {
      return;
    }
    setIsMuted(next);
    if (!next) setIsPlaying(true);
  }, [player]);

  /* ------------------------------------------------------------------
   * Dragging the card
   *
   * The whole card is the drag surface; there is no grip to hit. A gesture is
   * only claimed once it has travelled past DRAG_THRESHOLD, so a tap still
   * reaches the close button, the video controls and the creative.
   *
   * The offset is clamped as a POSITION (the card's own left/top), never as the
   * gesture delta, so the drag can never accumulate a hidden offset - the same
   * rule the web popup follows.
   * ------------------------------------------------------------------ */
  const pan = useRef(new Animated.ValueXY({ x: 0, y: 0 })).current;
  /** The offset the card is committed to right now (always already clamped). */
  const offsetRef = useRef({ x: 0, y: 0 });
  /**
   * The offset the CURRENT gesture started from, and the value it has reached.
   * A gesture's dx/dy are cumulative from where the finger went down, so the
   * move must always be computed from the base, never from the live value -
   * adding a cumulative delta to an already-updated offset counts it twice.
   */
  const baseRef = useRef({ x: 0, y: 0 });
  const liveRef = useRef({ x: 0, y: 0 });
  const sizeRef = useRef({ width: 0, height: 0 });
  /**
   * The overlay's own laid-out box. The window size and this box can differ
   * (system bars / parent insets), and the clamp must always use the box the
   * card is actually positioned in.
   */
  const containerRef = useRef({ width: 0, height: 0 });
  /**
   * Distance the finger travelled while the gesture was only being RECOGNISED
   * (the move that crossed DRAG_THRESHOLD). PanResponder resets dx/dy to zero
   * on grant, so carrying this across to the first move makes the card land
   * under the finger instead of lagging by the threshold.
   */
  const pendingGrantRef = useRef({ x: 0, y: 0 });

  const clampOffset = useCallback(
    (point) => {
      const cardW = sizeRef.current.width;
      const cardH = sizeRef.current.height;
      if (!cardW || !cardH) return point;

      const boxW = containerRef.current.width || width;
      const boxH = containerRef.current.height || height;
      const keepX = Math.min(KEEP_VISIBLE, cardW / 2);
      // The card is centred by the overlay's flexbox, so its untransformed box
      // starts here; the offset is then derived from a CLAMPED position.
      const baseLeft = (boxW - cardW) / 2;
      const baseTop = (boxH - cardH) / 2;
      const minLeft = keepX - cardW;
      const maxLeft = Math.max(minLeft, boxW - keepX);
      // When the card is taller than the overlay (tall artwork), let it move
      // from bottom-aligned to top-aligned instead of pinning it to one end.
      const minTop = Math.min(0, boxH - cardH);
      const maxTop = Math.max(0, boxH - cardH);

      const left = Math.min(Math.max(baseLeft + point.x, minLeft), maxLeft);
      const top = Math.min(Math.max(baseTop + point.y, minTop), maxTop);
      return { x: left - baseLeft, y: top - baseTop };
    },
    [width, height],
  );

  const settle = useCallback(() => {
    const clamped = clampOffset(offsetRef.current);
    offsetRef.current = clamped;
    liveRef.current = clamped;
    pan.setValue(clamped);
  }, [clampOffset, pan]);

  const onCardLayout = useCallback(
    (event) => {
      const { width: w, height: h } = event.nativeEvent.layout;
      sizeRef.current = { width: w, height: h };
      settle();
    },
    [settle],
  );

  const onOverlayLayout = useCallback(
    (event) => {
      const { width: w, height: h } = event.nativeEvent.layout;
      containerRef.current = { width: w, height: h };
      settle();
    },
    [settle],
  );

  // A rotation or a split-screen resize must not leave the card hanging off.
  useEffect(() => {
    settle();
  }, [settle]);

  const panResponder = useMemo(() => {
    const movedPastThreshold = (gesture) =>
      Math.abs(gesture.dx) > DRAG_THRESHOLD || Math.abs(gesture.dy) > DRAG_THRESHOLD;

    return PanResponder.create({
      // A tap belongs to the buttons; the card only claims a moving gesture.
      onStartShouldSetPanResponder: () => false,
      onStartShouldSetPanResponderCapture: () => false,
      onMoveShouldSetPanResponder: (event, gesture) => {
        if (!movedPastThreshold(gesture)) return false;
        pendingGrantRef.current = { x: gesture.dx, y: gesture.dy };
        return true;
      },
      /*
       * Capture phase: claim the drag before a child Pressable / native player
       * / WebView can consume the move. A tap without movement still reaches
       * the child, so close, video controls and the creative keep working.
       */
      onMoveShouldSetPanResponderCapture: (event, gesture) => {
        if (!movedPastThreshold(gesture)) return false;
        pendingGrantRef.current = { x: gesture.dx, y: gesture.dy };
        return true;
      },
      onPanResponderGrant: () => {
        const pending = pendingGrantRef.current;
        pendingGrantRef.current = { x: 0, y: 0 };
        const start = clampOffset({
          x: offsetRef.current.x + pending.x,
          y: offsetRef.current.y + pending.y,
        });
        baseRef.current = start;
        liveRef.current = start;
        offsetRef.current = start;
        pan.setValue(start);
      },
      onPanResponderMove: (event, gesture) => {
        // Clamped live, exactly like the web popup, so the card never leaves
        // the screen even for a moment.
        const next = clampOffset({
          x: baseRef.current.x + gesture.dx,
          y: baseRef.current.y + gesture.dy,
        });
        liveRef.current = next;
        pan.setValue(next);
      },
      onPanResponderRelease: () => {
        offsetRef.current = liveRef.current;
        settle();
      },
      onPanResponderTerminate: () => {
        offsetRef.current = liveRef.current;
        settle();
      },
      // Once the card is being dragged, nothing else may take the gesture.
      onPanResponderTerminationRequest: () => false,
    });
  }, [clampOffset, pan, settle]);

  if (!ad) return null;

  const backdropAlpha = Math.max(0, Math.min(100, ad.backdropOpacity)) / 100;
  const cardOpacity = Math.max(0, Math.min(100, ad.creativeOpacity)) / 100;
  // The HTML document decides its own layout, so the frame needs an explicit
  // height rather than an intrinsic one.
  const htmlHeight = isFull
    ? height
    : Math.max(240, Math.min(maxCardHeight, Math.round(height * 0.7)));

  /*
   * Video sizing: the card follows the CLIP's aspect ratio, not a fixed share
   * of the (tall) phone screen. Before the track/poster is measured it uses a
   * landscape default, so a horizontal advert is a horizontal card with no
   * empty white bands above/below it. Portrait clips are capped by the screen
   * height and shrink their width to match, so nothing is cropped either.
   */
  const effectiveVideoRatio = videoRatio > 0 ? videoRatio : VIDEO_RATIO;
  const videoWidth = Math.min(cardWidth, maxCardHeight * effectiveVideoRatio);
  const videoHeight = videoWidth / effectiveVideoRatio;
  const cardWidthFinal = isVideo ? videoWidth : cardWidth;

  /*
   * This is deliberately a same-window absolute overlay, NOT React Native's
   * <Modal>. Under Fabric a Modal is a separate native window, and the JS
   * gesture responder / PanResponder negotiation is not reliable across that
   * boundary (taps and drags inside a Modal are lost or terminated), which is
   * why the card could not be dragged. The overlay is rendered at the app root
   * (`_layout.js`) above the navigator and the bottom navbar, so it covers the
   * whole screen and Back is handled by the BackHandler effect above.
   */
  return (
    <View style={styles.overlay} onLayout={onOverlayLayout}>
      {/* Backdrop is a sibling BEHIND the card, not its parent: a parent
          Pressable would compete with the drag for the responder. */}
      <Pressable
        style={[StyleSheet.absoluteFill, { backgroundColor: hexToRgba(ad.backdropColor, backdropAlpha) }]}
        onPress={ad.closeOnBackdrop ? close : undefined}
        accessibilityRole={ad.closeOnBackdrop ? "button" : undefined}
        accessibilityLabel={ad.closeOnBackdrop ? i18next.t("close") : undefined}
      />

      {/*
        The transform lives on this wrapper, so the card keeps sizing itself
        from `cardWidth` exactly as before. The pan handlers are attached here
        (outside the card content), and capture-phase claiming in the responder
        lets a drag start from anywhere on the card - image, video, HTML frame,
        controls or the close button - while a tap still reaches the child.
      */}
      <Animated.View
        style={{ transform: pan.getTranslateTransform() }}
        {...panResponder.panHandlers}
        collapsable={false}
      >
        <View
          style={[
            styles.card,
            {
              width: cardWidthFinal,
              maxHeight: maxCardHeight,
              borderRadius: isFull ? 0 : 16,
              opacity: cardOpacity,
            },
          ]}
          onLayout={onCardLayout}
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
            <View style={{ width: videoWidth, height: videoHeight, backgroundColor: "#000" }}>
              <VideoView
                player={player}
                style={StyleSheet.absoluteFill}
                contentFit="contain"
                nativeControls={false}
                allowsFullscreen={false}
              />
              {posterSource && posterVisible ? (
                <View style={[StyleSheet.absoluteFill, { pointerEvents: "none" }]}>
                  <Image
                    source={{ uri: posterSource }}
                    style={StyleSheet.absoluteFill}
                    contentFit="contain"
                    onLoad={({ source }) => {
                      if (source && source.width && source.height) {
                        setVideoRatio((prev) =>
                          prev > 0 ? prev : source.width / source.height,
                        );
                      }
                    }}
                  />
                </View>
              ) : null}
            </View>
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

          {/*
            The video's own controls. A browser or a player refuses to start a
            video with sound on its own, so Unmute is the shopper's route to
            the audio, and Pause is how a long advert is stopped.
          */}
          {isVideo ? (
            <View style={[styles.videoBar, isRTL ? { right: 10 } : { left: 10 }]}>
              <Pressable
                onPress={togglePlay}
                style={styles.vbtn}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={i18next.t(isPlaying ? "videoPause" : "videoPlay")}
              >
                <Ionicons name={isPlaying ? "pause" : "play"} size={22} color="#fff" />
              </Pressable>
              <Pressable
                onPress={toggleMute}
                style={styles.vbtn}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={i18next.t(isMuted ? "videoUnmute" : "videoMute")}
              >
                <Ionicons name={isMuted ? "volume-mute" : "volume-high"} size={22} color="#fff" />
              </Pressable>
            </View>
          ) : null}

          {/* No visible grip on purpose: the whole card is the drag surface,
              and a second handle is clutter. Dragging is discovered by
              trying - the card simply follows the finger. */}

          {ad.closeButton ? (
            <Pressable
              onPress={close}
              style={[styles.close, isRTL ? { left: 10 } : { right: 10 }]}
              hitSlop={12}
              accessibilityRole="button"
              accessibilityLabel={i18next.t("close")}
            >
              <Text style={styles.closeText}>×</Text>
            </Pressable>
          ) : null}

          {countdown > 0 ? (
            <View style={[styles.countdown, isRTL ? { left: 12 } : { right: 12 }]}>
              <Text style={styles.countdownText}>{countdown}</Text>
            </View>
          ) : null}
        </View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    /*
     * Written out on purpose: RN 0.88 removed `StyleSheet.absoluteFillObject`
     * (spreading the missing property silently produced `{}`), which turned
     * this overlay into an in-flow flex child under the app view - squeezing
     * the navbar up and placing the ad at the bottom of the screen.
     */
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: "center",
    justifyContent: "center",
    zIndex: 1000,
    elevation: 1000,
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
  /* Pause/Play + Mute/Unmute, on the creative like the web popup's. */
  videoBar: {
    position: "absolute",
    bottom: 10,
    flexDirection: "row",
    gap: 8,
  },
  vbtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: "rgba(0,0,0,0.62)",
    alignItems: "center",
    justifyContent: "center",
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
