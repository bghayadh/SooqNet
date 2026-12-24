import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  AppState,
  Pressable,
  StyleSheet,
  View,
  useWindowDimensions,
} from "react-native";
import { Image } from "expo-image";
import Carousel from "react-native-reanimated-carousel";
import { useFocusEffect } from "expo-router";
import i18next from "i18next";

/**
 * Home banner carousel (System Settings -> LAYOUT -> Display Banner).
 *
 * The data is delivered by `GET /getCat1DetailsAndPaths` (see
 * `BannerService.mobileBanners` on the server), so the visibility rule
 * (Display Banner flag, Active, date window, language) is the same one the
 * web market pages use - this file only decides which image to draw and how.
 *
 * Image pick per slide follows the same fallback order as the web carousel:
 *
 *   exact size bucket -> nearest WIDER bucket -> nearest NARROWER bucket
 *
 * Display mode comes from the same admin settings:
 *   - "full"": the image's own ratio decides the band height (never cropped),
 *   - "fit":    a fixed height with the whole image scaled to fit inside, or
 *               stretched to fill it when "stretch" is on.
 *
 * One slide = a static image, no dots, no autoplay. Several slides = 5s
 * autoplay, dots and swipe. Autoplay stops while the Home screen is not
 * focused or while the app is in the background.
 */

const BUCKETS = ["mobile", "tablet", "desktop", "wide"];
const AUTOPLAY_MS = 5000;
/** Recommended mobile upload is 1080 x 450, used until the real image is measured. */
const FALLBACK_ASPECT = 1080 / 450;
const MIN_FIT_HEIGHT = 120;

/** Same breakpoints as the web carousel and the admin size guidance. */
function bucketForWidth(width) {
  if (width <= 768) return "mobile";
  if (width <= 1024) return "tablet";
  if (width <= 1440) return "desktop";
  return "wide";
}

/** Fallback order of the size buckets for one viewport bucket. */
function orderedBuckets(bucket) {
  let index = BUCKETS.indexOf(bucket);
  if (index < 0) index = BUCKETS.length - 1;
  const order = [BUCKETS[index]];
  for (let wider = index + 1; wider < BUCKETS.length; wider += 1) {
    order.push(BUCKETS[wider]);
  }
  for (let narrower = index - 1; narrower >= 0; narrower -= 1) {
    order.push(BUCKETS[narrower]);
  }
  return order;
}

/** First available image file of a slide, following the fallback rule. */
function imageFor(slide, bucket) {
  const images = slide && slide.images ? slide.images : {};
  const order = orderedBuckets(bucket);
  for (let i = 0; i < order.length; i += 1) {
    if (images[order[i]]) return images[order[i]];
  }
  return "";
}

const BannerCarousel = ({
  banners,
  imagesBase,
  mode = "full",
  height = 280,
  stretch = false,
  onSlidePress,
}) => {
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const bucket = bucketForWidth(windowWidth);

  const [failed, setFailed] = useState({});
  const [index, setIndex] = useState(0);
  const [aspect, setAspect] = useState(FALLBACK_ASPECT);
  const [appActive, setAppActive] = useState(
    AppState.currentState === "active",
  );
  const [focused, setFocused] = useState(true);

  const carouselRef = useRef(null);
  const aspectMeasured = useRef(false);

  // A rotated phone can change the size bucket: re-measure the image ratio.
  useEffect(() => {
    aspectMeasured.current = false;
    setAspect(FALLBACK_ASPECT);
    setIndex(0);
  }, [bucket]);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      setAppActive(state === "active");
    });
    return () => subscription.remove();
  }, []);

  // Never keep an autoplay timer running behind another screen.
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );

  const slides = useMemo(() => {
    const list = Array.isArray(banners) ? banners : [];
    return list.filter((slide) => {
      const key = slide && slide.id ? slide.id : imageFor(slide, bucket);
      if (key && failed[key]) return false;
      return Boolean(imageFor(slide, bucket));
    });
  }, [banners, bucket, failed]);

  const handleLoad = useCallback((event) => {
    if (aspectMeasured.current) return;
    const source = event && event.source;
    if (!source || !source.width || !source.height) return;
    aspectMeasured.current = true;
    setAspect(source.width / source.height);
  }, []);

  if (!slides.length) {
    return null;
  }

  const safeAspect = aspect > 0 ? aspect : FALLBACK_ASPECT;
  const fitHeight = Math.min(
    Math.max(Number(height) || 280, MIN_FIT_HEIGHT),
    Math.max(MIN_FIT_HEIGHT, Math.round(windowHeight * 0.45)),
  );
  // "full" keeps the image's own ratio; "fit" uses the admin height.
  const bandHeight =
    mode === "fit" ? Math.round(fitHeight) : Math.round(windowWidth / safeAspect);
  const contentFit = mode === "fit" ? (stretch ? "fill" : "contain") : "cover";
  const autoplay = slides.length > 1 && appActive && focused;

  const markFailed = (slide) => {
    const key = slide && slide.id ? slide.id : imageFor(slide, bucket);
    if (!key) return;
    setFailed((previous) => ({ ...previous, [key]: true }));
  };

  return (
    <View style={styles.wrap}>
      <Carousel
        key={i18next.language}
        ref={carouselRef}
        width={windowWidth}
        height={bandHeight}
        data={slides}
        loop={slides.length > 1}
        autoPlay={autoplay}
        autoPlayInterval={AUTOPLAY_MS}
        scrollAnimationDuration={400}
        onConfigurePanGesture={(panGesture) => {
          // Horizontal swipe only: let the vertical category list keep its drags
          // and activate the carousel after a clear horizontal movement.
          panGesture.activeOffsetX([-12, 12]);
          panGesture.failOffsetY([-18, 18]);
        }}
        onSnapToItem={(snapped) => setIndex(snapped)}
        renderItem={({ item }) => (
          <Pressable
            style={styles.slide}
            onPress={() => onSlidePress && onSlidePress(item)}
            disabled={!item || !item.linkValue}
            accessibilityRole={item && item.linkValue ? "button" : "image"}
            accessibilityLabel={item && item.title ? item.title : undefined}
          >
            <Image
              source={{ uri: `${imagesBase || ""}${imageFor(item, bucket)}` }}
              style={styles.image}
              contentFit={contentFit}
              transition={150}
              cachePolicy="memory-disk"
              onLoad={handleLoad}
              onError={() => markFailed(item)}
            />
          </Pressable>
        )}
      />
      {slides.length > 1 && (
        <View style={styles.dots} pointerEvents="box-none">
          {slides.map((slide, dotIndex) => (
            <Pressable
              key={`${slide.id || "banner"}-${dotIndex}`}
              hitSlop={8}
              onPress={() =>
                carouselRef.current &&
                carouselRef.current.scrollTo({ index: dotIndex, animated: true })
              }
              accessibilityRole="button"
              accessibilityLabel={`${i18next.t("bannerSlide", {
                defaultValue: "Banner",
              })} ${dotIndex + 1}`}
              style={[styles.dot, dotIndex === index && styles.dotActive]}
            />
          ))}
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: {
    marginTop: 8,
    marginBottom: 4,
    paddingHorizontal: 0,
    backgroundColor: "#ffff",
  },
  slide: {
    flex: 1,
  },
  image: {
    width: "100%",
    height: "100%",
    backgroundColor: "#F2F2F2",
  },
  dots: {
    position: "absolute",
    bottom: 6,
    left: 0,
    right: 0,
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    marginHorizontal: 3,
    backgroundColor: "rgba(255, 255, 255, 0.6)",
    borderWidth: 1,
    borderColor: "rgba(0, 0, 0, 0.15)",
  },
  dotActive: {
    backgroundColor: "#CC071E",
    borderColor: "#CC071E",
  },
});

export default BannerCarousel;
