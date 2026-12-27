import apiClient from "./apiClient";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { ipAddress, port, webAppPath, url } from "@env";

/**
 * Checkout settings the app must share with the server, loaded from
 * {@code /GetSooqNetAppSettings} instead of being hardcoded in the bundle.
 *
 * <p>Today that is the flat delivery charge and the currency label. The charge
 * is a server setting: {@code /placeOrder} recomputes the order from the same
 * SYSTEM_SETTINGS column, so an old build or a modified request can never change
 * what the customer is actually charged.</p>
 *
 * <p>The last successful response is cached on the device so the checkout screen
 * still shows a total when the server is briefly unreachable. When nothing has
 * ever been cached, {@link #getAppSettings} returns {@code null} and the caller
 * must refuse to place the order rather than guess an amount.</p>
 */

const STORAGE_KEY = "appSettings";

let cachedSettings = null;

function normalize(data) {
  const legacyRate = Number(data && data.flatRateDelivery) || 0;
  return {
    flatRateDelivery: legacyRate,
    merchantCustomer: Boolean(data && data.merchantCustomer),
    merchantFlatRateDelivery: data?.merchantFlatRateDelivery == null ? legacyRate : Number(data.merchantFlatRateDelivery) || 0,
    merchantZeroDeliveryAbove: Boolean(data && data.merchantZeroDeliveryAbove),
    merchantZeroDeliveryAmount: Number(data && data.merchantZeroDeliveryAmount) || 0,
    endCustomerFlatRateDelivery: data?.endCustomerFlatRateDelivery == null ? legacyRate : Number(data.endCustomerFlatRateDelivery) || 0,
    endCustomerZeroDeliveryAbove: Boolean(data && data.endCustomerZeroDeliveryAbove),
    endCustomerZeroDeliveryAmount: Number(data && data.endCustomerZeroDeliveryAmount) || 0,
    currency: String((data && data.currency) || "").trim(),
    systemLanguage: (data && data.systemLanguage) === "ar" ? "ar" : "en",
    clickAndCollectEnabled: Boolean(data && data.clickAndCollectEnabled),
    collectionStores: Array.isArray(data && data.collectionStores) ? data.collectionStores : [],
    creditCardEnabled: Boolean(data && data.creditCardEnabled),
    cashOnDeliveryEnabled: data && data.cashOnDeliveryEnabled === undefined
      ? true
      : Boolean(data.cashOnDeliveryEnabled),
    savedCards: Array.isArray(data && data.savedCards) ? data.savedCards : [],
    // LAYOUT-tab branding: the application name and the optional brand icon.
    // `brandIcon` is the context-relative path ("/resources/images/..."); it is
    // resolved to an absolute URL by {@link getBrandIconUri} with the app host.
    applicationName: String((data && data.applicationName) || "").trim(),
    applicationNameAr: String((data && data.applicationNameAr) || "").trim(),
    brandIcon: String((data && data.brandIcon) || "").trim(),
    brandIconEnabled: Boolean(data && data.brandIconEnabled),
    relativePath: String((data && data.relativePath) || "0").trim(),
    // App-wide default map location (GENERAL tab of System Settings). The
    // checkout location picker opens here when the shopper has no saved
    // coordinates. Blank = not configured.
    systemLatitude: String((data && data.systemLatitude) || "").trim(),
    systemLongitude: String((data && data.systemLongitude) || "").trim(),
  };
}

/** Display the same delivery policy the server applies at checkout. */
export function deliveryChargeFor(settings, shippingMethod, itemsNet) {
  if (!settings || shippingMethod === "click_collect") return 0;
  const merchant = settings.merchantCustomer;
  const rate = merchant ? settings.merchantFlatRateDelivery : settings.endCustomerFlatRateDelivery;
  const enabled = merchant ? settings.merchantZeroDeliveryAbove : settings.endCustomerZeroDeliveryAbove;
  const threshold = merchant ? settings.merchantZeroDeliveryAmount : settings.endCustomerZeroDeliveryAmount;
  return enabled && Math.round(itemsNet * 100) > Math.round(threshold * 100) ? 0 : Math.max(0, rate || 0);
}

/**
 * Fetches the settings from the server and caches them on the device.
 * @param {boolean} force ignore the in-memory copy (used when the checkout opens).
 */
export async function fetchAppSettings(force = false) {
  if (cachedSettings && !force) {
    return cachedSettings;
  }
  const response = await apiClient.get("/GetSooqNetAppSettings");
  cachedSettings = normalize(response.data);
  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(cachedSettings));
  } catch (storageError) {
    // Caching is best effort: the in-memory copy is still valid.
  }
  return cachedSettings;
}

/**
 * @returns {Promise<{flatRateDelivery: number, currency: string}|null>} the
 * server settings, the last cached copy when the server is unreachable, or
 * {@code null} when nothing is known yet.
 */
export async function getAppSettings() {
  try {
    return await fetchAppSettings(true);
  } catch (error) {
    // Server unreachable: fall back to the last copy stored on the device.
  }
  try {
    const stored = await AsyncStorage.getItem(STORAGE_KEY);
    if (stored) {
      cachedSettings = normalize(JSON.parse(stored));
      return cachedSettings;
    }
  } catch (storageError) {
    // nothing cached
  }
  return null;
}

/**
 * Cheap read for screens that only need the branding (the brand header on
 * every screen): the in-memory copy, else the last copy on the device, and only
 * a single background fetch when nothing is known yet. Unlike
 * {@link getAppSettings} this never forces a network round trip per mount, so
 * navigating between screens does not hammer the server.
 *
 * @returns {Promise<object|null>} the settings, or {@code null} when unknown.
 */
export async function peekAppSettings() {
  if (cachedSettings) return cachedSettings;
  try {
    const stored = await AsyncStorage.getItem(STORAGE_KEY);
    if (stored) {
      cachedSettings = normalize(JSON.parse(stored));
      return cachedSettings;
    }
  } catch (storageError) {
    // fall through to the one-time fetch below
  }
  try {
    return await fetchAppSettings(false);
  } catch (error) {
    return null;
  }
}

/** Formats an amount with the configured currency, for example "USD 12.50". */
export function formatMoney(amount, currency) {
  const value = Number(amount) || 0;
  return currency ? `${currency} ${value.toFixed(2)}` : value.toFixed(2);
}

/**
 * Resolves the brand icon to an absolute URL the phone can load, or "" when the
 * icon is disabled / not configured. The server returns the same
 * context-relative path the web uses ("/resources/images/brand_....png"); the
 * app turns it into an absolute URL with its own host, exactly like the category
 * and banner images (relative to the web app when `relativePath === "1"`, else
 * the absolute host).
 *
 * @param {{brandIconEnabled?: boolean, brandIcon?: string, relativePath?: string}|null} settings
 * @returns {string} an absolute URL, or "" when there is no icon to show.
 */
export function getBrandIconUri(settings) {
  if (!settings || !settings.brandIconEnabled) return "";
  const path = settings.brandIcon;
  if (!path) return "";
  return settings.relativePath === "1"
    ? url + webAppPath + path
    : "https://" + ipAddress + ":" + port + path;
}
