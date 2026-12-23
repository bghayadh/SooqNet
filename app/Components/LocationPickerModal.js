import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import MapView, { Marker } from "react-native-maps";
import * as Location from "expo-location";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";

/**
 * Full screen map sheet used by checkout to pin the delivery location.
 *
 * <p>This is the mobile form of the web checkout's floating map panel
 * (DeliveryAndPayment.jsp, which becomes a full screen sheet on a phone): the
 * coordinates are never typed, a tap on the map moves the one marker, and the
 * pin is applied as the shopper taps ({@code onPick} runs on every tap and on
 * "use my current location"). Closing can therefore never discard a location
 * that was just chosen - X and Done both simply close.</p>
 *
 * <p>The app never asks for a location permission by itself: the system dialog
 * only appears when the shopper presses "use my current location". That is why
 * checkout only needs the saved / picked distinction and not the web's third
 * "suggested by the browser" state.</p>
 *
 * <p>With no saved coordinates the sheet opens on the app-wide default location
 * from System Settings ({@code defaultLatitude} / {@code defaultLongitude},
 * published by {@code /GetSooqNetAppSettings}) - the same point the web
 * checkout uses - and only falls back to a built-in region when the admin has
 * not configured one.</p>
 */
const DEFAULT_REGION = {
  latitude: 33.8547,
  longitude: 35.8623,
  latitudeDelta: 0.05,
  longitudeDelta: 0.05,
};

const parseCoordinate = (value) => {
  const parsed = parseFloat(value);
  return Number.isFinite(parsed) ? parsed : null;
};

/**
 * Builds the region the sheet opens on when the shopper has no saved
 * coordinates, from the app-wide location returned by
 * {@code /GetSooqNetAppSettings} (the same SYSTEM_SETTINGS point the web
 * checkout uses). Returns null when it is not configured, not a number,
 * out of range, or the 0/0 "not set" marker.
 */
const systemDefaultRegion = (latitude, longitude) => {
  const lat = parseCoordinate(latitude);
  const lng = parseCoordinate(longitude);
  if (lat === null || lng === null) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  if (lat === 0 && lng === 0) return null;
  return {
    latitude: lat,
    longitude: lng,
    latitudeDelta: 0.05,
    longitudeDelta: 0.05,
  };
};

const LocationPickerModal = ({
  visible,
  latitude,
  longitude,
  defaultLatitude,
  defaultLongitude,
  onClose,
  onPick,
}) => {
  const { t, i18n } = useTranslation();
  const isRTL = i18n.language === "ar";

  // Where the sheet opens when there is no saved pin: the configured system
  // location, else the built-in fallback.
  const fallbackRegion =
    systemDefaultRegion(defaultLatitude, defaultLongitude) || DEFAULT_REGION;

  const mapRef = useRef(null);
  // Only re-seed the pin when the sheet is actually (re)opened, never while the
  // shopper is moving it - otherwise a parent re-render would undo a fresh tap.
  const wasVisible = useRef(false);

  const [pin, setPin] = useState(null);
  const [region, setRegion] = useState(fallbackRegion);
  const [mapReady, setMapReady] = useState(false);
  const [locating, setLocating] = useState(false);

  useEffect(() => {
    if (visible && !wasVisible.current) {
      const lat = parseCoordinate(latitude);
      const lng = parseCoordinate(longitude);
      if (lat !== null && lng !== null) {
        setPin({ latitude: lat, longitude: lng });
        setRegion({
          latitude: lat,
          longitude: lng,
          latitudeDelta: 0.01,
          longitudeDelta: 0.01,
        });
      } else {
        // Nothing saved yet: never drop a pin at 0,0 (that is off the coast of
        // Africa and the shopper would then be charged for a delivery there).
        // Open on the configured system location instead of a hard-coded point.
        setPin(null);
        setRegion(fallbackRegion);
      }
    }
    wasVisible.current = visible;
  }, [visible, latitude, longitude, fallbackRegion]);

  // `initialRegion` is only read once by the native map, so an already saved
  // address has to be centred explicitly every time the sheet opens. `region`
  // is deliberately a dependency: the open effect above sets it in the same
  // commit, and without it the map would stay on the previous centre while the
  // marker sits at the saved address - often off screen.
  useEffect(() => {
    if (!visible || !mapReady) {
      return;
    }
    mapRef.current?.animateToRegion(region, 0);
  }, [visible, mapReady, region]);

  const applyPin = (lat, lng) => {
    const next = { latitude: lat, longitude: lng };
    setPin(next);
    setRegion({ ...next, latitudeDelta: 0.01, longitudeDelta: 0.01 });
    mapRef.current?.animateToRegion(
      { ...next, latitudeDelta: 0.01, longitudeDelta: 0.01 },
      350,
    );
    // Applied immediately, exactly like a click on the web map.
    onPick(lat.toFixed(6), lng.toFixed(6));
  };

  const handleMapPress = (event) => {
    const { latitude: lat, longitude: lng } = event.nativeEvent.coordinate;
    setPin({ latitude: lat, longitude: lng });
    onPick(lat.toFixed(6), lng.toFixed(6));
  };

  const handleUseCurrentLocation = async () => {
    setLocating(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== "granted") {
        Alert.alert(t("error"), t("allowLocationAccessToUseThisFeatureStat"));
        return;
      }
      const position = await Location.getCurrentPositionAsync({});
      applyPin(position.coords.latitude, position.coords.longitude);
    } catch (error) {
      console.error("Error fetching current location:", error);
      Alert.alert(t("error"), t("UnableToFetchLocationStat"));
    } finally {
      setLocating(false);
    }
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={onClose}
    >
      <SafeAreaView style={styles.container}>
        <View
          style={[
            styles.header,
            { flexDirection: isRTL ? "row-reverse" : "row" },
          ]}
        >
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={t("close")}
            style={styles.iconButton}
            onPress={onClose}
          >
            <Ionicons name="close" size={26} color="#333" />
          </TouchableOpacity>
          <Text style={styles.title}>{t("pinYourLocation")}</Text>
          {/* Keeps the title centred without a second visible control. */}
          <View style={styles.iconButton} />
        </View>

        <MapView
          ref={mapRef}
          style={styles.map}
          initialRegion={fallbackRegion}
          onMapReady={() => setMapReady(true)}
          onPress={handleMapPress}
          showsUserLocation={false}
          showsMyLocationButton={false}
          toolbarEnabled={false}
        >
          {pin ? <Marker coordinate={pin} /> : null}
        </MapView>

        <View style={styles.bottom}>
          <Text
            style={[
              styles.hint,
              { textAlign: isRTL ? "right" : "left" },
            ]}
          >
            {t("tapToPinHint")}
          </Text>

          <TouchableOpacity
            style={[
              styles.geoButton,
              { flexDirection: isRTL ? "row-reverse" : "row" },
            ]}
            onPress={handleUseCurrentLocation}
            disabled={locating}
            accessibilityRole="button"
          >
            {locating ? (
              <ActivityIndicator color="#00757c" />
            ) : (
              <>
                <Ionicons name="locate-outline" size={20} color="#00757c" />
                <Text style={styles.geoButtonText}>
                  {t("useMyCurrentLocation")}
                </Text>
              </>
            )}
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.doneButton}
            onPress={onClose}
            accessibilityRole="button"
          >
            <Text style={styles.doneButtonText}>{t("done")}</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#fff",
  },
  header: {
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  iconButton: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
  },
  title: {
    flex: 1,
    textAlign: "center",
    fontSize: 18,
    fontWeight: "bold",
    color: "#333",
  },
  map: {
    flex: 1,
  },
  bottom: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 8,
  },
  hint: {
    fontSize: 14,
    color: "#6b7280",
    marginBottom: 12,
  },
  geoButton: {
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#00757c",
    borderRadius: 10,
    minHeight: 46,
    marginBottom: 10,
  },
  geoButtonText: {
    color: "#00757c",
    fontSize: 16,
    fontWeight: "bold",
    marginHorizontal: 8,
  },
  doneButton: {
    backgroundColor: "#00757c",
    borderRadius: 10,
    minHeight: 50,
    alignItems: "center",
    justifyContent: "center",
  },
  doneButtonText: {
    color: "#fff",
    fontSize: 18,
    fontWeight: "bold",
  },
});

export default LocationPickerModal;
