import AsyncStorage from "@react-native-async-storage/async-storage";
import { ipAddress, port, webAppPath, url } from "@env";
import apiClient from "./apiClient";

/**
 * Launch Screen Advertisement for the SooqNet app
 * (System Settings -> LAYOUT -> Show Launch Ad).
 *
 * The visibility rule - switch on, Active, inside the date window, matching
 * language and platform - is decided by the server (`LaunchAdService`), the
 * same class the storefront uses. This file only adds the part the server
 * cannot know: whether *this device* has already seen the advert.
 *
 * Deliberately NOT cached for display: showing a campaign that has already
 * ended because the phone was offline is worse than showing nothing. Only the
 * "already seen" memory is stored locally.
 */

const STORAGE_KEY = "launchAdSeen";

/** The server is asked with a short timeout so a slow network cannot hold the UI. */
const REQUEST_TIMEOUT_MS = 2500;

/**
 * Fetch the advert that should be shown on this launch.
 *
 * @param {string} language "en" or "ar"
 * @returns {Promise<object|null>} the advert, or null when there is nothing to show.
 */
export async function fetchLaunchAd(language) {
  let data;
  try {
    const response = await apiClient.get("/GetSooqNetLaunchAd", {
      params: { lang: language === "ar" ? "ar" : "en" },
      timeout: REQUEST_TIMEOUT_MS,
    });
    data = response && response.data;
  } catch (error) {
    // Offline, slow or the endpoint is down: nothing to show, never an error.
    return null;
  }
  if (!data || !data.id) return null;
  return normalize(data);
}

function normalize(data) {
  const images = data.images && typeof data.images === "object" ? data.images : {};
  const videos = data.videos && typeof data.videos === "object" ? data.videos : {};
  const legacyVideo = String(data.video || "");
  const type =
    data.type === "video" ? "video" : data.type === "html" ? "html" : "image";
  return {
    id: String(data.id || ""),
    revision: String(data.revision || "0"),
    title: String(data.title || ""),
    type,
    // The complete HTML creative (inline CSS and JS included), drawn in a
    // script-enabled but origin-isolated WebView - never in the app's own UI.
    html: type === "html" ? String(data.html || "") : "",
    images: {
      mobile: String(images.mobile || ""),
      desktop: String(images.desktop || ""),
    },
    videos: {
      mobile: String(videos.mobile || ""),
      desktop: String(videos.desktop || legacyVideo),
    },
    // Legacy single-video field (older server payloads / builds).
    video: legacyVideo,
    poster: String(data.poster || ""),
    mediaPath: String(data.mediaPath || ""),
    link: String(data.link || ""),
    linkType: String(data.linkType || ""),
    linkValue: String(data.linkValue || ""),
    frequency: String(data.frequency || "session"),
    dismissDays: Number(data.dismissDays) || 0,
    autoClose: Number(data.autoClose) || 0,
    sizeMode: String(data.sizeMode || "medium"),
    backdropOpacity: Number(data.backdropOpacity) || 0,
    backdropColor: String(data.backdropColor || "#000000"),
    creativeOpacity:
      data.creativeOpacity === undefined || data.creativeOpacity === null
        ? 100
        : Number(data.creativeOpacity),
    closeButton: data.closeButton !== false,
    closeOnBackdrop: data.closeOnBackdrop !== false,
    videoMuted: data.videoMuted !== false,
    videoLoop: data.videoLoop !== false,
    relativePath: String(data.relativePath || "0"),
    ipAddress: String(data.ipAddress || ""),
    port: String(data.port || ""),
  };
}

/**
 * Absolute URL of a stored creative file. The app builds its own media base
 * from @env exactly like every other screen; the server only sends the file
 * name plus the shared "relative or absolute" flag.
 *
 * @param {object} ad the advert returned by {@link fetchLaunchAd}
 * @param {string} fileName a bare file name from `ad.images.*` / `ad.videos.*`
 */
export function mediaUri(ad, fileName) {
  if (!ad || !fileName) return "";
  if (/^https?:\/\//i.test(fileName)) return fileName;
  const base =
    ad.relativePath === "1"
      ? url + webAppPath
      : "https://" + (ad.ipAddress || ipAddress) + ":" + (ad.port || port);
  return base + ad.mediaPath + fileName;
}

/** The image bucket for the current device: the phone artwork is preferred. */
export function imageUri(ad, isPhone) {
  if (!ad) return "";
  const images = ad.images || {};
  const pick = isPhone ? images.mobile || images.desktop : images.desktop || images.mobile;
  return mediaUri(ad, pick || "");
}

/**
 * The video clip for the current device: the mobile clip on a phone, the
 * desktop clip on a tablet, the other bucket as fallback, then the legacy
 * single `video` field.
 */
export function videoUri(ad, isPhone) {
  if (!ad) return "";
  const videos = ad.videos || {};
  const legacy = ad.video || "";
  const pick = isPhone
    ? videos.mobile || videos.desktop || legacy
    : videos.desktop || videos.mobile || legacy;
  return mediaUri(ad, pick || "");
}

/** Reads the "already seen" memory: `{ id, revision, shownAt }`. */
async function readSeen() {
  try {
    const stored = await AsyncStorage.getItem(STORAGE_KEY);
    if (!stored) return null;
    const parsed = JSON.parse(stored);
    if (!parsed || !parsed.id) return null;
    return parsed;
  } catch (error) {
    return null;
  }
}

/**
 * True when this advert may be shown now, per its own frequency:
 *
 *   session  - once per app process (the caller only asks on a cold start),
 *   day      - at most once every 24 hours on this device,
 *   dismiss  - hoarded until dismissed, then hidden for `dismissDays`
 *              (0 means "never show it again on this device"),
 *   always   - every launch.
 *
 * A new revision of the same campaign (the admin replaced the artwork) counts
 * as a new advert and is shown again.
 */
export async function isLaunchAdDue(ad) {
  if (!ad) return false;
  if (ad.frequency === "always" || ad.frequency === "session") return true;

  const seen = await readSeen();
  if (!seen || seen.id !== ad.id || String(seen.revision) !== String(ad.revision)) {
    return true;
  }
  const elapsed = Date.now() - (Number(seen.shownAt) || 0);
  const DAY = 24 * 60 * 60 * 1000;
  if (ad.frequency === "day") return elapsed >= DAY;
  // "dismiss": hidden for dismissDays after the shopper closed it.
  return ad.dismissDays > 0 && elapsed >= ad.dismissDays * DAY;
}

/** Remembers that the advert was shown today, for the next launch. */
export async function markLaunchAdSeen(ad) {
  if (!ad) return;
  try {
    await AsyncStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ id: ad.id, revision: ad.revision, shownAt: Date.now() }),
    );
  } catch (error) {
    // Best effort: the next launch may show it once more, which is harmless.
  }
}
