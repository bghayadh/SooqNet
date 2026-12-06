import React, { useState, useCallback } from "react";
import {
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import {
  FlatList,
  StyleSheet,
  Text,
  View,
  //  Image,
  TouchableOpacity,
  TouchableWithoutFeedback,
  Animated,
  Dimensions,
} from "react-native";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import i18next from "i18next";

const { width: screenWidth } = Dimensions.get("window");

const AnimatedFlatList = Animated.createAnimatedComponent(FlatList);

// Item Component
const Item = React.memo(({ item, isRTL, itemImagesPath, textColor, imageHeight }) => {
  const validImages = item.imageData.filter((img) => img.name !== null);
  const [currentIndex, setCurrentIndex] = useState(0);
  const router = useRouter();

  const itemCode = item.itemCode || "unknown";
  const itemId = item.itemId || "";

  const renderImage = ({ item }) => (
    <View style={styles.slide}>
      {/* Make image clickable for navigation */}
      <TouchableWithoutFeedback
        onPress={() => {
          // Navigate to AddToCart screen when image is clicked
          router.push({
            pathname: "/screens/AddToCart/AddToCartView",
            params: { itemId },
          });
        }}
      >
        <Image
          source={{ uri: itemImagesPath + item.name }}
          style={styles.image}
          contentFit="contain" // instead of resizeMode
          cachePolicy="disk" // disk caching
        />
      </TouchableWithoutFeedback>
    </View>
  );

  const calculateDiscountedPrice = (oldPrice, discount) => {
    if (oldPrice && discount) {
      const discountAmount = (oldPrice * discount) / 100;
      return oldPrice - discountAmount;
    }
    return oldPrice;
  };

  const oldPrice = parseFloat(item.itemPriceStr.replace(/[^0-9.-]+/g, ""));
  const discount = item.itemDiscount;
  const newPrice = calculateDiscountedPrice(oldPrice, discount);

  return (
    <View style={styles.item}>
      <View style={[styles.swiperContainer, { height: imageHeight }]}>
        {validImages.length > 0 ? (
          <AnimatedFlatList
            horizontal
            data={validImages}
            renderItem={renderImage}
            keyExtractor={(item, index) => `item.name-${index}`}
            onMomentumScrollEnd={(event) => {
              const index = Math.floor(
                event.nativeEvent.contentOffset.x /
                  event.nativeEvent.layoutMeasurement.width,
              );
              setCurrentIndex(index);
            }}
            snapToAlignment="center"
            decelerationRate={0.4}
            snapToInterval={screenWidth / 2 - 4} // Adjust this based on your image width (50% of screen width)
            showsHorizontalScrollIndicator={false}
          />
        ) : (
          <View style={[styles.noImageContainer, { height: imageHeight }]}>
            <Text style={[styles.noImageText, { color: textColor }]}>
              No image found
            </Text>
          </View>
        )}
        {/* Item level verdict from the server (StockStatusService), so the card
            label always matches what add-to-cart will accept. */}
        {item.outOfStock ? (
          <View
            style={[
              styles.oosBadge,
              isRTL ? styles.oosBadgeRtl : styles.oosBadgeLtr,
            ]}
          >
            <View style={styles.oosBadgeDot} />
            <Text style={styles.oosBadgeText}>
              {i18next.t("outOfStock")}
            </Text>
          </View>
        ) : null}
      </View>

      <TouchableOpacity
        style={styles.textContainer}
        onPress={() => {
          // Navigate to AddToCart screen when description is clicked
          router.push({
            pathname: "/screens/AddToCart/AddToCartView",
            params: { itemId },
          });
        }}
      >
        <Text
          numberOfLines={1}
          style={[
            styles.title,
            { color: textColor, marginLeft: 2 },
            { textAlign: isRTL ? "right" : "left" },
          ]}
        >
          {isRTL ? item.arabicItemName : item.itemName}
        </Text>

        <View
          style={[
            styles.priceContainer,
            { flexDirection: isRTL ? "row-reverse" : "row" },
          ]}
        >
          {discount ? (
            <>
              <Text
                style={[
                  styles.title,
                  {
                    color: textColor,
                    textDecorationLine: "line-through",
                    marginLeft: 2,
                  },
                ]}
              >
                {oldPrice ? `$${oldPrice.toFixed(2)}` : "N/A"}
              </Text>

              <View style={styles.discountContainer}>
                <Text
                  style={[
                    styles.title,
                    { color: textColor, marginHorizontal: 2 },
                  ]}
                >
                  {`- ${discount}%`}
                </Text>
              </View>

              <Text style={[styles.title, { color: textColor, marginLeft: 5 }]}>
                {newPrice ? `$${newPrice.toFixed(2)}` : "N/A"}
              </Text>
            </>
          ) : (
            <Text style={[styles.title, { color: textColor, marginLeft: 2 }]}>
              {oldPrice ? `$${oldPrice.toFixed(2)}` : "N/A"}
            </Text>
          )}
        </View>
      </TouchableOpacity>
    </View>
  );
});

// ItemList Component
const ItemList = ({ data, itemImagesPath, onScroll, headerHeight = 0 }) => {
  const insets = useSafeAreaInsets();
  const [selectedId, setSelectedId] = useState(null);
  const lang = i18next.language;
  const isRTL = lang === "ar";

  // Natural 2:3 card image (height = 1.5 * width). No height cap: capping made
  // the image shorter than the fixed-width slide, which letterboxed it
  // horizontally (text/path misaligned + phantom side gaps) and blinked on load.
  const slideWidth = screenWidth / 2 - 4;
  const imageHeight = Math.round(slideWidth * 1.5);

  // Adjust the data to prevent the last item from overflowing into both columns
  const adjustedData =
    data.length % 2 === 0
      ? data
      : [...data, { itemId: "empty", imageData: [] }];

  const getColor = (item) => (item === selectedId ? "white" : "black");

  const renderItem = useCallback(
    ({ item }) => {
      if (item.itemId === "empty") {
        return <View style={[styles.emptyItem, { height: imageHeight }]} />;
      }

      return (
        <Item
          item={item}
          isRTL={isRTL}
          itemImagesPath={itemImagesPath}
          textColor={getColor(item.itemCode)}
          imageHeight={imageHeight}
        />
      );
    },
    [selectedId, imageHeight],
  );

  return (
    <SafeAreaView style={styles.container}>
      <FlatList
        data={adjustedData}
        renderItem={renderItem}
        keyExtractor={(item) => String(item.itemId)}
        extraData={selectedId}
        numColumns={2}
        initialNumToRender={10}
        windowSize={5}
        onScroll={onScroll}
        scrollEventThrottle={16}
        contentContainerStyle={[
          styles.flatListContent,
          { paddingTop: headerHeight, paddingBottom: 72 + insets.bottom },
        ]}
        columnWrapperStyle={{
          //justifyContent: 'space-between',
          // paddingHorizontal: 16,
          flexDirection: isRTL ? "row-reverse" : "row", // Handle RTL layout
        }}
      />
    </SafeAreaView>
  );
};

// Styles
const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  item: {
    flex: 1,
    paddingVertical: 1,
    margin: 1,
    borderRadius: 5,
  },
  title: {
    fontSize: 14,
  },
  swiperContainer: {
    height: 290,
    overflow: "hidden",
  },
  oosBadge: {
    position: "absolute",
    top: 10,
    zIndex: 5,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 10,
    paddingVertical: 5,
    backgroundColor: "#CC071E",
    borderRadius: 4,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.28,
    shadowRadius: 5,
    elevation: 5,
    pointerEvents: "none", // the label must never swallow a tap on the image
  },
  oosBadgeLtr: { left: 10 },
  oosBadgeRtl: { right: 10 },
  oosBadgeDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: "#fff",
    marginRight: 5,
  },
  oosBadgeText: {
    color: "#fff",
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 0.4,
    textTransform: "uppercase",
  },
  slide: {
    width: screenWidth / 2 - 4,
    justifyContent: "center",
    alignItems: "center",
    marginRight: 2,
  },
  image: {
    width: "100%",
    height: "100%",
  },
  noImageContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "lightgray",
    height: 290,
  },
  noImageText: {
    fontSize: 16,
    fontWeight: "bold",
  },
  priceContainer: {
    //flexDirection: isRTL?'row-reverse' :'row',
    alignItems: "center",
    marginTop: 3,
    flexWrap: "wrap",
  },
  discountContainer: {
    borderColor: "red",
    borderWidth: 1,
    padding: 3,
    borderRadius: 5,
    flexDirection: "row",
    alignItems: "center",
    marginLeft: 5,
  },
  textContainer: {
    paddingHorizontal: 4,
    marginTop: 3,
  },
  flatListContent: {
    paddingBottom: 40,
  },
  emptyItem: {
    flex: 1,
    height: 290,
    backgroundColor: "transparent",
  },
});

export default ItemList;
