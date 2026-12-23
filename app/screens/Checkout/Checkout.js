import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons, MaterialIcons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import i18next from "i18next";
import { useTranslation } from "react-i18next";

import apiClient, { isAuthError } from "../../Services/apiClient";
import { deliveryChargeFor, formatMoney, getAppSettings } from "../../Services/appSettings";
import LocationPickerModal from "../../Components/LocationPickerModal";

/**
 * Single page checkout, mirroring the web page
 * (DeliveryAndPayment.jsp / ArabicDeliveryAndPayment.jsp):
 *
 *   shipping method -> contact -> delivery address OR collection store ->
 *   payment -> order items -> summary -> complete purchase
 *
 * For a logged in customer the page is mostly a review: the contact details
 * and the delivery address come from My Account and the location is the saved
 * one. A guest gets the same page with empty fields. The shipping method swaps
 * the address block for the store block in place, like the web page.
 *
 * Coordinates are never typed: the map sheet (LocationPickerModal) owns the pin
 * and applies it as the shopper taps, so closing can never lose it.
 */

const EMAIL_PATTERN = /^[a-zA-Z0-9._-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
const PHONE_PATTERN = /^\+?[0-9]{7,15}$/;

/**
 * Spaces, dashes, dots and brackets are how people type a phone number
 * ("+961 71 234 567"). My Account stores whatever was typed, so they have to be
 * ignored for validation; the value itself is posted unchanged.
 */
const digitsOfPhone = (value) => String(value || "").replace(/[\s\-().]/g, "");

/** A radio style row used by the shipping and payment choices. */
const Choice = ({ selected, label, note, onPress, isRTL }) => (
  <TouchableOpacity
    style={[
      styles.choiceRow,
      selected && styles.choiceRowSelected,
      { flexDirection: isRTL ? "row-reverse" : "row" },
    ]}
    onPress={onPress}
    accessibilityRole="radio"
    accessibilityState={{ selected }}
  >
    <View style={[styles.checkbox, selected && styles.checkboxSelected]}>
      {selected ? <Text style={styles.checkmark}>✓</Text> : null}
    </View>
    <View style={styles.choiceText}>
      <Text style={[styles.choiceLabel, isRTL && styles.textRTL]}>{label}</Text>
      {note ? (
        <Text style={[styles.choiceNote, isRTL && styles.textRTL]}>{note}</Text>
      ) : null}
    </View>
  </TouchableOpacity>
);

const Checkout = () => {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { t, i18n } = useTranslation();

  const lang = i18next.language;
  const isRTL = lang === "ar";

  const [loading, setLoading] = useState(true);
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [basketData, setBasketData] = useState([]);
  // null = "not loaded yet": Place Order is refused rather than guessing a fee.
  const [appSettings, setAppSettings] = useState(null);

  // Contact + address, prefilled from My Account when the customer is logged in.
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [email, setEmail] = useState("");
  const [address, setAddress] = useState("");
  const [country, setCountry] = useState("");
  const [city, setCity] = useState("");

  // The map sheet is the only owner of the coordinates.
  const [latitude, setLatitude] = useState("");
  const [longitude, setLongitude] = useState("");
  // 'none' | 'saved' | 'picked' - only a saved or picked point earns the tick.
  const [locationSource, setLocationSource] = useState("none");
  const [mapVisible, setMapVisible] = useState(false);

  // Home Delivery is the default, exactly like the web page.
  const [shippingMethod, setShippingMethod] = useState("delivery");
  const [selectedStoreId, setSelectedStoreId] = useState("");
  // Cash on Delivery is preselected when the server offers it.
  const [paymentMethod, setPaymentMethod] = useState(null);
  const [selectedCardId, setSelectedCardId] = useState("");

  const [invalidFields, setInvalidFields] = useState([]);
  const [submitting, setSubmitting] = useState(false);

  const scrollRef = useRef(null);
  const fieldInputs = useRef({});
  const fieldLayouts = useRef({});

  const isClickCollect = shippingMethod === "click_collect";
  const collectionStores = (appSettings && appSettings.collectionStores) || [];
  const selectedStore = collectionStores.find(
    (store) => store.id === selectedStoreId,
  );

  /* ----------------------------- data loading ----------------------------- */

  const applyClientDetails = (details) => {
    setFirstName(details[1] || "");
    setLastName(details[2] || "");
    setPhoneNumber(details[4] || "");
    setEmail(details[5] || "");
    setAddress(details[8] || "");
    setCountry(details[12] || "");
    setCity(details[13] || "");

    // Indices: [6] longitude, [7] latitude. The server sends "0" for a client
    // who never pinned a location, and 0,0 is not a usable delivery address.
    const savedLatitude = parseFloat(details[7]);
    const savedLongitude = parseFloat(details[6]);
    if (
      Number.isFinite(savedLatitude) &&
      Number.isFinite(savedLongitude) &&
      !(savedLatitude === 0 && savedLongitude === 0)
    ) {
      setLatitude(String(savedLatitude));
      setLongitude(String(savedLongitude));
      setLocationSource("saved");
    }
  };

  useEffect(() => {
    const load = async () => {
      try {
        const storedCartData = await AsyncStorage.getItem("cartData");
        if (storedCartData) {
          setBasketData(JSON.parse(storedCartData));
        }

        setAppSettings(await getAppSettings());

        const storedLoginDetails = await AsyncStorage.getItem("loginDetails");
        if (storedLoginDetails) {
          const userData = JSON.parse(storedLoginDetails);
          if (userData.isLoggedIn === "true") {
            setIsLoggedIn(true);
            try {
              const response = await apiClient.get("/GetSooqNetClientDetails");
              const details = response?.data?.clientDetailsList?.[0];
              if (details) {
                applyClientDetails(details);
              }
            } catch (error) {
              // A 401 has already been handled by apiClient (logout + redirect).
              if (!isAuthError(error)) {
                console.error("Error fetching client details:", error);
              }
            }
          }
        }
      } catch (error) {
        console.error("Error loading checkout:", error);
      } finally {
        setLoading(false);
      }
    };

    load();
  }, []);

  // The first usable payment method is preselected and the first active store is
  // the default pickup branch - the web <select> behaves the same way.
  useEffect(() => {
    if (!appSettings) {
      return;
    }
    if (appSettings.cashOnDeliveryEnabled) {
      setPaymentMethod((current) => current || "Cash On Delivery");
    } else if (appSettings.creditCardEnabled) {
      setPaymentMethod((current) => current || "Credit Card");
    }
    if (appSettings.collectionStores.length > 0) {
      setSelectedStoreId(
        (current) => current || appSettings.collectionStores[0].id,
      );
    }
    // Like the web <select>, the first saved card is the default option.
    if (appSettings.savedCards.length > 0) {
      setSelectedCardId((current) => current || appSettings.savedCards[0].id);
    }
  }, [appSettings]);

  /* ------------------------------ totals ---------------------------------- */

  const getWholesaleDiscount = (item) => {
    const tier = (item.wholesaleTiers || []).find(
      ({ minQuantity, maxQuantity }) =>
        item.quentity >= minQuantity &&
        (maxQuantity == null || item.quentity <= maxQuantity),
    );
    return Number(tier?.discountPercent || 0);
  };

  const getDiscountedPrice = (item) => {
    const retailDiscount = Number(item.discount || 0);
    const wholesaleDiscount = getWholesaleDiscount(item);
    return item.rate * (1 - retailDiscount / 100) * (1 - wholesaleDiscount / 100);
  };

  const calculateTotals = () => {
    let totalBeforeDiscount = 0;
    let totalDiscount = 0;
    let totalAfterDiscount = 0;
    let totalQty = 0;

    basketData.forEach((item) => {
      const discountPrice = getDiscountedPrice(item);
      totalBeforeDiscount += item.rate * item.quentity;
      totalDiscount += (item.rate - discountPrice) * item.quentity;
      totalAfterDiscount += Math.round(discountPrice * Number(item.quentity) * 100) / 100;
      // Number(): a quantity stored as a string by an older build must not turn
      // the total into a string ("0" + 2 === "02").
      totalQty += Number(item.quentity) || 0;
    });

    // Click & Collect is always free; Home Delivery uses the configured rate.
    const deliveryFee = deliveryChargeFor(appSettings, shippingMethod, totalAfterDiscount);
    const currency = appSettings ? appSettings.currency : "";
    const totalNetAmount = totalAfterDiscount + deliveryFee;

    return {
      totalBeforeDiscount,
      totalDiscount,
      totalAfterDiscount,
      deliveryFee,
      currency,
      totalNetAmount,
      totalQty,
    };
  };

  const {
    totalBeforeDiscount,
    totalDiscount,
    totalAfterDiscount,
    deliveryFee,
    currency,
    totalNetAmount,
    totalQty,
  } = calculateTotals();

  /* ----------------------------- validation ------------------------------- */

  const clearInvalid = (name) => {
    setInvalidFields((current) =>
      current.includes(name)
        ? current.filter((entry) => entry !== name)
        : current,
    );
  };

  const focusField = (name) => {
    const input = fieldInputs.current[name];
    if (input && input.focus) {
      input.focus();
    }
    const y = fieldLayouts.current[name];
    if (typeof y === "number" && scrollRef.current?.scrollTo) {
      scrollRef.current.scrollTo({ y: Math.max(0, y - 24), animated: true });
    }
  };

  const renderField = ({
    name,
    label,
    value,
    onChangeText,
    keyboardType,
    optional = false,
    multiline = false,
    editable = true,
  }) => (
    <View
      style={styles.inputContainer}
      onLayout={(event) => {
        fieldLayouts.current[name] = event.nativeEvent.layout.y;
      }}
    >
      <Text style={[styles.label, isRTL && styles.labelRTL]}>
        {label}
        {optional ? (
          <Text style={styles.optionalMark}> ({t("optional")})</Text>
        ) : (
          <Text style={styles.requiredMark}> *</Text>
        )}
      </Text>
      <View
        style={[
          styles.inputWrapper,
          invalidFields.includes(name) && styles.inputWrapperInvalid,
        ]}
      >
        <TextInput
          ref={(input) => {
            fieldInputs.current[name] = input;
          }}
          style={[styles.input, { textAlign: isRTL ? "right" : "left" }]}
          value={value}
          onChangeText={(text) => {
            onChangeText(text);
            clearInvalid(name);
          }}
          keyboardType={keyboardType}
          multiline={multiline}
          editable={editable}
          placeholderTextColor="#9ca3af"
          autoCapitalize={keyboardType === "email-address" ? "none" : "words"}
        />
      </View>
    </View>
  );

  const localisedStoreName = (store) =>
    i18n.language === "ar" ? store.nameAr || store.name : store.name;

  const localisedStoreCity = (store) =>
    i18n.language === "ar" ? store.cityAr || store.city : store.city;

  const renderStoreBlock = () => (
    <View
      style={styles.section}
      onLayout={(event) => {
        fieldLayouts.current.store = event.nativeEvent.layout.y;
      }}
    >
      <Text style={[styles.sectionTitle, isRTL && styles.labelRTL]}>
        {t("selectStore")}
      </Text>
      {collectionStores.length === 0 ? (
        <Text style={styles.emptyText}>{t("noStoreAvailable")}</Text>
      ) : (
        collectionStores.map((store) => {
          const selected = selectedStoreId === store.id;
          const storeCity = localisedStoreCity(store);
          return (
            <TouchableOpacity
              key={String(store.id)}
              style={[
                styles.storeRow,
                selected && styles.storeRowSelected,
                { flexDirection: isRTL ? "row-reverse" : "row" },
              ]}
              onPress={() => setSelectedStoreId(store.id)}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
            >
              <View style={[styles.checkbox, selected && styles.checkboxSelected]}>
                {selected ? <Text style={styles.checkmark}>✓</Text> : null}
              </View>
              <View style={styles.storeText}>
                <Text style={[styles.storeName, isRTL && styles.textRTL]}>
                  {localisedStoreName(store)}
                </Text>
                {storeCity ? (
                  <Text style={[styles.storeCity, isRTL && styles.textRTL]}>
                    {storeCity}
                  </Text>
                ) : null}
                {store.address ? (
                  <Text style={[styles.storeAddress, isRTL && styles.textRTL]}>
                    {store.address}
                  </Text>
                ) : null}
              </View>
            </TouchableOpacity>
          );
        })
      )}
      <Text style={[styles.note, isRTL && styles.textRTL]}>
        {t("storeDetailsNote")}
      </Text>
    </View>
  );

  /* ---------------------------- place order ------------------------------- */

  const handlePlaceOrder = async () => {
    if (submitting) {
      return;
    }

    // Nothing to buy: the server would silently return an empty body and the app
    // would show the confirmation screen for an order that was never created.
    if (basketData.length === 0) {
      Alert.alert(t("error"), t("emptyBasket"));
      return;
    }

    // Delivery charge and currency must be known: never charge a guessed amount.
    // Keep the freshly loaded copy in a local because the retry can happen in
    // the same tap: state set below is not visible again until the next render.
    let settings = appSettings;
    if (!settings) {
      settings = await getAppSettings();
      if (!settings) {
        Alert.alert(
          t("deliveryChargeUnavailableTitle"),
          t("deliveryChargeUnavailable"),
        );
        return;
      }
      setAppSettings(settings);
    }

    const missing = [];
    if (!firstName.trim()) {
      missing.push("firstName");
    }
    if (!lastName.trim()) {
      missing.push("lastName");
    }
    if (!phoneNumber.trim()) {
      missing.push("mobile");
    }
    if (!isClickCollect && !address.trim()) {
      missing.push("address");
    }

    if (missing.length > 0) {
      setInvalidFields(missing);
      focusField(missing[0]);
      return;
    }

    if (email.trim() && !EMAIL_PATTERN.test(email.trim())) {
      Alert.alert(t("error"), t("pleaseEnterValidEmailAddress"));
      focusField("email");
      return;
    }
    if (!PHONE_PATTERN.test(digitsOfPhone(phoneNumber))) {
      setInvalidFields(["mobile"]);
      Alert.alert(t("error"), t("pleaseEnterValidPhoneNumber"));
      focusField("mobile");
      return;
    }

    if (isClickCollect && !selectedStoreId) {
      Alert.alert(t("selectStoreTitle"), t("selectStoreAlert"));
      return;
    }

    // When the settings were just loaded above, the preselection effect has not
    // run yet, so resolve the default method here rather than dead-ending on
    // "select a payment method".
    const effectivePaymentMethod =
      paymentMethod ||
      (settings.cashOnDeliveryEnabled
        ? "Cash On Delivery"
        : settings.creditCardEnabled
          ? "Credit Card"
          : null);

    if (!effectivePaymentMethod) {
      Alert.alert(t("error"), t("selectPaymetMethodAlert"));
      return;
    }
    if (effectivePaymentMethod === "Credit Card" && !selectedCardId) {
      Alert.alert(t("selectCardTitle"), t("selectCardAlert"));
      return;
    }

    setSubmitting(true);
    try {
      // Every quantity, price and total is normalised to a number here: a value
      // stored as a string by an older build must reach the server as a real
      // number, or the server would reject (or mis-store) the order line.
      const response = await apiClient.post(
        "/placeOrder",
        {
          dictParameter: basketData.map((item) => {
            const retailDiscount = Number(item.discount || 0);
            const wholesaleDiscount = getWholesaleDiscount(item);
            return {
              ...item,
              itemId: item.id,
              rate: Number(item.rate) || 0,
              quentity: Number(item.quentity) || 0,
              discount:
                100 *
                (1 - (1 - retailDiscount / 100) * (1 - wholesaleDiscount / 100)),
            };
          }),
          paymentMethod: effectivePaymentMethod,
          paymentCardId:
            effectivePaymentMethod === "Credit Card" ? selectedCardId : "",
          customerName: `${firstName.trim()} ${lastName.trim()}`,
          // Click & Collect has no delivery address; the branch is stored apart.
          address: isClickCollect ? "" : address,
          city: isClickCollect ? "" : city,
          country: isClickCollect ? "" : country,
          phoneNumber,
          mobile: phoneNumber,
          email,
          long: isClickCollect ? "" : longitude,
          lat: isClickCollect ? "" : latitude,
          shippingMethod,
          collectionStoreId: isClickCollect ? selectedStoreId : "",
          // Items only: the server adds the delivery charge from SYSTEM_SETTINGS.
          netTotal: Number(totalAfterDiscount) || 0,
          totalQty: Number(totalQty) || 0,
          totalAmount: Number(totalAfterDiscount) || 0,
        },
        // Without a timeout a silent server leaves the button spinning forever
        // and the shopper reads that as "nothing happens".
        { timeout: 30000 },
      );

      if (response.status !== 200) {
        Alert.alert(t("error"), t("placingorderErrorAlert"));
        return;
      }

      if (response.data && response.data.success === false) {
        if (response.data.error === "minimumOrderQtyError") {
          Alert.alert(
            t("minimumOrderQtyTitle"),
            response.data.message
              ? t("minimumOrderQtyServerMessage", {
                  details: response.data.message,
                })
              : t("minOrderQtyError", { qty: 1 }),
          );
        } else {
          Alert.alert(
            t("error"),
            response.data.message || t("placingorderErrorAlert"),
          );
        }
        return;
      }

      // Only a response that carries the created order id may show the
      // confirmation screen: a 200 without one means the server rolled the
      // order back, and navigating would thank the customer for an order that
      // does not exist while the basket is wiped.
      if (!response.data || !response.data.orderId) {
        console.error(
          "placeOrder returned no orderId:",
          JSON.stringify(response.data),
        );
        Alert.alert(t("error"), t("placingorderErrorAlert"));
        return;
      }

      const collectionStoreName = selectedStore
        ? localisedStoreName(selectedStore)
        : "";

      // replace: a back gesture must not land on a checkout that was paid.
      router.replace({
        pathname: "/screens/Checkout/ConfirmCheckout",
        // The server's order id is shown on the confirmation screen so the
        // customer can quote it and find the order in My Orders.
        params: {
          shippingMethod, collectionStoreName, orderId: response.data.orderId,
          deliveryCharge: String(response.data.deliveryCharge ?? ""),
          totalAmount: String(response.data.totalAmount ?? ""), currency: settings.currency || "",
        },
      });
    } catch (error) {
      console.error(
        "Error placing order:",
        error.message,
        "status:",
        error.response?.status,
        "body:",
        JSON.stringify(error.response?.data),
      );
      Alert.alert(
        t("error"),
        error.code === "ECONNABORTED"
          ? t("placingorderTimeout")
          : error.response?.status
            ? t("placingorderErrorWithStatus", {
                status: error.response.status,
              })
            : t("placingorderErrorAlert"),
      );
    } finally {
      setSubmitting(false);
    }
  };

  /* ------------------------------- render --------------------------------- */

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#00757c" />
        <Text style={styles.loadingText}>{t("loadingText")}</Text>
      </View>
    );
  }

  const renderItem = ({ item }) => (
    <View style={styles.itemRow}>
      <Image
        source={{ uri: item.imagePath + item.imageName }}
        style={styles.itemImage}
      />
      <Text style={styles.itemPrice}>
        {formatMoney(getDiscountedPrice(item), currency)}
      </Text>
      <Text style={styles.itemQuantity}>
        {`${t("quantity")} ${item.quentity}`}
      </Text>
    </View>
  );

  const locationHint =
    locationSource === "saved"
      ? { icon: "check-circle", color: "#15803d", text: t("usingSavedAddress") }
      : locationSource === "picked"
        ? { icon: "check-circle", color: "#15803d", text: t("locationPinned") }
        : { icon: "info", color: "#6b7280", text: t("noLocationSet") };

  return (
    <KeyboardAwareScrollView
      ref={scrollRef}
      style={styles.screen}
      contentContainerStyle={[
        styles.content,
        { paddingBottom: 28 + insets.bottom },
      ]}
      keyboardShouldPersistTaps="handled"
      bottomOffset={80}
    >
      <Text style={[styles.pageTitle, isRTL && styles.textRTL]}>
        {t("checkout")}
      </Text>

      {/* Shipping method - only when Click & Collect is enabled server side. */}
      {appSettings && appSettings.clickAndCollectEnabled ? (
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, isRTL && styles.labelRTL]}>
            {t("shippingMethod")}
          </Text>
          <Choice
            selected={!isClickCollect}
            label={t("homeDelivery")}
            isRTL={isRTL}
            onPress={() => setShippingMethod("delivery")}
          />
          <Choice
            selected={isClickCollect}
            label={t("clickAndCollect")}
            isRTL={isRTL}
            onPress={() => {
              setShippingMethod("click_collect");
              if (!selectedStoreId && collectionStores.length > 0) {
                setSelectedStoreId(collectionStores[0].id);
              }
            }}
          />
        </View>
      ) : null}

      {/* Contact information: required by both fulfilment methods. */}
      <View style={styles.section}>
        <Text style={[styles.sectionTitle, isRTL && styles.labelRTL]}>
          {t("contactInformation")}
        </Text>
        {renderField({
          name: "firstName",
          label: t("firstName"),
          value: firstName,
          onChangeText: setFirstName,
        })}
        {renderField({
          name: "lastName",
          label: t("lastnNme"),
          value: lastName,
          onChangeText: setLastName,
        })}
        {renderField({
          name: "mobile",
          label: t("phoneNumber"),
          value: phoneNumber,
          onChangeText: setPhoneNumber,
          keyboardType: "phone-pad",
        })}
        {renderField({
          name: "email",
          label: t("email"),
          value: email,
          onChangeText: setEmail,
          keyboardType: "email-address",
          optional: true,
          // The email doubles as the login identifier; it is shown, not edited.
          editable: !isLoggedIn,
        })}
      </View>

      {/* Delivery address, or the pickup branch - the two faces of one step. */}
      {isClickCollect ? (
        renderStoreBlock()
      ) : (
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, isRTL && styles.labelRTL]}>
            {t("deliveryInformation")}
          </Text>
          {renderField({
            name: "address",
            label: t("address"),
            value: address,
            onChangeText: setAddress,
            multiline: true,
          })}
          {renderField({
            name: "country",
            label: t("country"),
            value: country,
            onChangeText: setCountry,
            optional: true,
          })}
          {renderField({
            name: "city",
            label: t("city"),
            value: city,
            onChangeText: setCity,
            optional: true,
          })}

          <TouchableOpacity
            style={[
              styles.locateRow,
              { flexDirection: isRTL ? "row-reverse" : "row" },
            ]}
            onPress={() => setMapVisible(true)}
            accessibilityRole="button"
          >
            <MaterialIcons name="place" size={20} color="#00757c" />
            <Text style={[styles.locateText, isRTL && styles.textRTL]}>
              {t("pinYourLocation")}
            </Text>
            <Ionicons
              name={isRTL ? "chevron-back" : "chevron-forward"}
              size={18}
              color="#6b7280"
            />
          </TouchableOpacity>

          <View
            style={[
              styles.locationState,
              { flexDirection: isRTL ? "row-reverse" : "row" },
            ]}
          >
            <MaterialIcons
              name={locationHint.icon}
              size={16}
              color={locationHint.color}
            />
            <Text
              style={[
                styles.locationStateText,
                { color: locationHint.color },
                isRTL && styles.textRTL,
              ]}
            >
              {locationHint.text}
            </Text>
          </View>
        </View>
      )}

      {/* Payment method */}
      <View style={styles.section}>
        <Text style={[styles.sectionTitle, isRTL && styles.labelRTL]}>
          {t("selectPaymentMethod")}
        </Text>

        {(appSettings === null || appSettings.cashOnDeliveryEnabled) && (
          <Choice
            selected={paymentMethod === "Cash On Delivery"}
            label={t("cashOnDelivery")}
            isRTL={isRTL}
            onPress={() => setPaymentMethod("Cash On Delivery")}
          />
        )}

        {appSettings !== null && appSettings.creditCardEnabled && (
          <Choice
            selected={paymentMethod === "Credit Card"}
            label={t("creditCard")}
            isRTL={isRTL}
            onPress={() => {
              setPaymentMethod("Credit Card");
              if (!selectedCardId && appSettings.savedCards.length > 0) {
                setSelectedCardId(appSettings.savedCards[0].id);
              }
            }}
          />
        )}

        {paymentMethod === "Credit Card" && (
          <View style={styles.cardPicker}>
            <Text style={[styles.cardPickerLabel, isRTL && styles.labelRTL]}>
              {t("savedCard")}
            </Text>
            {!appSettings || appSettings.savedCards.length === 0 ? (
              <Text style={styles.emptyText}>{t("noSavedCard")}</Text>
            ) : (
              appSettings.savedCards.map((card) => {
                const selected = selectedCardId === card.id;
                const expiry =
                  card.expiryMonth && card.expiryYear
                    ? `${String(card.expiryMonth).padStart(2, "0")}/${String(
                        card.expiryYear,
                      ).slice(-2)}`
                    : "";
                return (
                  <TouchableOpacity
                    key={String(card.id)}
                    style={[
                      styles.storeRow,
                      selected && styles.storeRowSelected,
                      { flexDirection: isRTL ? "row-reverse" : "row" },
                    ]}
                    onPress={() => setSelectedCardId(selected ? "" : card.id)}
                    accessibilityRole="radio"
                    accessibilityState={{ selected }}
                  >
                    <View
                      style={[styles.checkbox, selected && styles.checkboxSelected]}
                    >
                      {selected ? <Text style={styles.checkmark}>✓</Text> : null}
                    </View>
                    <View style={styles.storeText}>
                      <Text style={[styles.storeName, isRTL && styles.textRTL]}>
                        {card.brand} •••• {card.lastFour}
                      </Text>
                      <Text style={[styles.storeCity, isRTL && styles.textRTL]}>
                        {card.cardholderName}
                        {expiry ? `  (exp ${expiry})` : ""}
                      </Text>
                    </View>
                  </TouchableOpacity>
                );
              })
            )}
          </View>
        )}
      </View>

      {/* Order items */}
      {basketData.length > 0 ? (
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, isRTL && styles.labelRTL]}>
            {`${t("orderItem")} (${basketData.length})`}
          </Text>
          <FlatList
            data={basketData}
            renderItem={renderItem}
            keyExtractor={(item, index) =>
              item.ID != null ? item.ID.toString() : String(index)
            }
            horizontal
            showsHorizontalScrollIndicator={false}
            inverted={isRTL}
          />
        </View>
      ) : null}

      {/* Order summary */}
      <View style={styles.section}>
        <Text style={[styles.sectionTitle, isRTL && styles.labelRTL]}>
          {t("orderSummary")}
        </Text>
        <View
          style={[
            styles.summaryRow,
            { flexDirection: isRTL ? "row-reverse" : "row" },
          ]}
        >
          <Text style={styles.summaryText}>{t("total")}</Text>
          <Text style={styles.summaryValue}>
            {formatMoney(totalBeforeDiscount, currency)}
          </Text>
        </View>
        <View
          style={[
            styles.summaryRow,
            { flexDirection: isRTL ? "row-reverse" : "row" },
          ]}
        >
          <Text style={styles.summaryText}>{t("totalDiscount")}</Text>
          <Text style={[styles.summaryValue, styles.discountValue]}>
            -{formatMoney(totalDiscount, currency)}
          </Text>
        </View>
        <View
          style={[
            styles.summaryRow,
            { flexDirection: isRTL ? "row-reverse" : "row" },
          ]}
        >
          <Text style={styles.summaryText}>{t("shippingFee")}</Text>
          <Text style={styles.summaryValue}>
            {formatMoney(deliveryFee, currency)}
          </Text>
        </View>
        <View style={styles.lineDivider} />
        <View
          style={[
            styles.summaryRow,
            { flexDirection: isRTL ? "row-reverse" : "row" },
          ]}
        >
          <Text style={styles.summaryText}>{t("totalNetAmount")}</Text>
          <Text style={styles.summaryValue}>
            {formatMoney(totalNetAmount, currency)}
          </Text>
        </View>
      </View>

      <TouchableOpacity
        style={[styles.placeOrderButton, submitting && styles.disabledButton]}
        onPress={handlePlaceOrder}
        disabled={submitting}
        accessibilityRole="button"
      >
        {submitting ? (
          <ActivityIndicator color="#fff" />
        ) : (
          <Text style={styles.placeOrderText}>{t("completePurchase")}</Text>
        )}
      </TouchableOpacity>

      <LocationPickerModal
        visible={mapVisible}
        latitude={latitude}
        longitude={longitude}
        defaultLatitude={appSettings ? appSettings.systemLatitude : ""}
        defaultLongitude={appSettings ? appSettings.systemLongitude : ""}
        onClose={() => setMapVisible(false)}
        onPick={(lat, lng) => {
          setLatitude(lat);
          setLongitude(lng);
          setLocationSource("picked");
        }}
      />
    </KeyboardAwareScrollView>
  );
};

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: "#fff",
  },
  content: {
    padding: 20,
  },
  loadingContainer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#fff",
  },
  loadingText: {
    marginTop: 12,
    color: "#555",
  },
  pageTitle: {
    fontSize: 22,
    fontWeight: "bold",
    color: "#333",
    marginBottom: 10,
  },
  section: {
    marginTop: 18,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: "#eee",
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: "bold",
    color: "#333",
    marginBottom: 10,
  },
  label: {
    fontSize: 14,
    color: "#555",
    marginBottom: 6,
    marginLeft: 2,
  },
  labelRTL: {
    textAlign: "right",
  },
  textRTL: {
    textAlign: "right",
  },
  requiredMark: {
    color: "#CC071E",
  },
  optionalMark: {
    color: "#9ca3af",
    fontSize: 12,
  },
  inputContainer: {
    marginBottom: 14,
  },
  inputWrapper: {
    borderWidth: 1,
    borderColor: "#ccc",
    borderRadius: 8,
    backgroundColor: "#fff",
  },
  inputWrapperInvalid: {
    borderColor: "#CC071E",
    backgroundColor: "#fff6f7",
  },
  input: {
    minHeight: 48,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
    color: "#222",
  },
  choiceRow: {
    alignItems: "center",
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#e5e7eb",
    marginBottom: 8,
  },
  choiceRowSelected: {
    backgroundColor: "#f5fbfb",
    borderColor: "#00757c",
  },
  choiceText: {
    flex: 1,
    marginHorizontal: 10,
  },
  choiceLabel: {
    fontSize: 16,
    color: "#333",
  },
  choiceNote: {
    fontSize: 13,
    color: "#6b7280",
    marginTop: 2,
  },
  checkbox: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: "#333",
    alignItems: "center",
    justifyContent: "center",
  },
  checkboxSelected: {
    borderColor: "#00757c",
    backgroundColor: "#00757c",
  },
  checkmark: {
    fontSize: 12,
    color: "#fff",
  },
  storeRow: {
    alignItems: "center",
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderWidth: 1,
    borderColor: "#e5e7eb",
    borderRadius: 8,
    marginBottom: 8,
  },
  storeRowSelected: {
    backgroundColor: "#f5fbfb",
    borderColor: "#00757c",
  },
  storeText: {
    flex: 1,
    marginHorizontal: 10,
  },
  storeName: {
    fontSize: 16,
    fontWeight: "bold",
    color: "#333",
  },
  storeCity: {
    fontSize: 14,
    color: "#555",
    marginTop: 2,
  },
  storeAddress: {
    fontSize: 13,
    color: "#777",
    marginTop: 2,
  },
  emptyText: {
    fontSize: 15,
    color: "#999",
  },
  note: {
    fontSize: 13,
    color: "#6b7280",
    marginTop: 4,
  },
  locateRow: {
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#00757c",
    borderRadius: 8,
    paddingHorizontal: 12,
    minHeight: 46,
    marginTop: 4,
  },
  locateText: {
    flex: 1,
    color: "#00757c",
    fontWeight: "bold",
    fontSize: 15,
    marginHorizontal: 8,
  },
  locationState: {
    alignItems: "center",
    marginTop: 8,
    marginBottom: 4,
  },
  locationStateText: {
    fontSize: 13,
    marginHorizontal: 6,
  },
  cardPicker: {
    marginTop: 10,
  },
  cardPickerLabel: {
    fontSize: 15,
    fontWeight: "bold",
    color: "#333",
    marginBottom: 8,
  },
  itemRow: {
    alignItems: "center",
    marginRight: 16,
    width: 96,
  },
  itemImage: {
    width: 80,
    height: 80,
    borderRadius: 10,
    marginBottom: 6,
    backgroundColor: "#f2f3f4",
  },
  itemPrice: {
    fontSize: 14,
    fontWeight: "bold",
    color: "#333",
  },
  itemQuantity: {
    fontSize: 13,
    color: "#555",
  },
  summaryRow: {
    justifyContent: "space-between",
    marginBottom: 10,
  },
  summaryText: {
    fontSize: 16,
    color: "#333",
  },
  summaryValue: {
    fontSize: 16,
    fontWeight: "bold",
    color: "#333",
  },
  discountValue: {
    color: "#CC071E",
  },
  lineDivider: {
    height: 1,
    backgroundColor: "#ddd",
    marginVertical: 8,
  },
  placeOrderButton: {
    backgroundColor: "#00757c",
    borderRadius: 10,
    minHeight: 52,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 22,
  },
  disabledButton: {
    opacity: 0.6,
  },
  placeOrderText: {
    color: "#fff",
    fontSize: 18,
    fontWeight: "bold",
  },
});

export default Checkout;
