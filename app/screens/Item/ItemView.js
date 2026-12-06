import React, { useState, useEffect, useRef } from "react";
import {
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import {
  View,
  StyleSheet,
  Text,
  BackHandler,
  Keyboard,
  TouchableWithoutFeedback,
  TouchableOpacity,
  ScrollView,
  Animated,
} from "react-native";
import ItemList from "./ItemList";
import CategoryList from "./CategoryList";
import axios from "axios";
import { useLocalSearchParams } from "expo-router";
import { useRouter } from "expo-router";
import ItemSearch from "./ItemSearch";
import ItemFilter from "./ItemFilter";
import CategoryPath from "./CategoryPath";
import SearchOrigin from "./SearchOrigin";
import { searchChildRows, searchChainTitles, searchChildren, searchSelfRow } from "../../Services/searchFacets";
import { ipAddress, port, webAppPath, url } from "@env";
import Navbar from "../../Navigations/Navbar";
import i18next from "i18next";
import KeyboardScreen, {
  useKeyboardVisible,
} from "../../Components/KeyboardScreen";
import { getAppSettings } from "../../Services/appSettings";

function ItemView() {
  const keyboardVisible = useKeyboardVisible();
  const insets = useSafeAreaInsets();
  const {
    catCode,
    catTitle,
    arabicCatTitle,
    source: initialSource,
    searchKey,
    savedFullCatCode: routeSavedFullCatCode,
    routeOrigin,
  } = useLocalSearchParams();
  const [source, setSource] = useState(initialSource || "category"); // Use 'category' as a default if no initial value
  const [itemData, setItemData] = useState([]);
  const [catData, setCatData] = useState([]);
  const [loading, setLoading] = useState(true);
  const [fullCatCode, setFullCatCode] = useState(catCode || ""); // Initialize with catCode
  const [lastCatLevel, setLastCatLevel] = useState(false);
  // True when the category row is the C1 list itself (C1-only market, or after the
  // Home chip). Always taken from the server response, never set locally.
  const [isRootList, setIsRootList] = useState(false);
  // Bumped when the shopper taps the category that is already selected in the C1
  // list: the early return below would otherwise make that tap a dead one.
  const [reloadNonce, setReloadNonce] = useState(0);
  const [showFlatList, setShowFlatList] = useState(true);
  const [searchResults, setSearchResults] = useState([]);
  const [searchText, setSearchText] = useState(searchKey);
  const savedFullCatCode = useRef(
    source === "search" && routeSavedFullCatCode
      ? routeSavedFullCatCode
      : fullCatCode,
  ); // Conditionally initialize savedFullCatCode with routeSavedFullCatCode if source is "search"
  // The Home chip already fetched the C1 list + default category; the effect consumes
  // this instead of re-issuing the same request when the code changes (or the tap is
  // a re-load of the code that is already selected).
  const pendingRootResponse = useRef(null);
  const router = useRouter();
  const [selectedSort, setSelectedSort] = useState(null);
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [sizeOptions, setSizeOptions] = useState([]);
  const [selectedSizes, setSelectedSizes] = useState([]);
  const [colorsOptions, setColorsOptions] = useState([]);
  const [selectedColors, setSelectedColors] = useState([]);
  const [selectedPriceRange, setSelectedPriceRange] = useState([0, 0]);
  const [maxPrice, setMaxPrice] = useState(0);
  const priceRangeCustomized = useRef(false);
  const [fullCatTitles, setFullCatTitles] = useState(catTitle);
  const [fullArabicCatTitles, setFullArabicCatTitles] =
    useState(arabicCatTitle);

  const [itemImagesPath, setItemImagesPath] = useState("");
  const [catImagesPath, setCatImagesPath] = useState("");
  const [currency, setCurrency] = useState("");
  const lang = i18next.language;
  const isRTL = lang === "ar"; // Check if the language is Arabic

  // Collapsing region = category PATH + FILTERS only. The search bar and the
  // sub-categories row stay fixed; this region slides up (native transform,
  // clipped at the categories' bottom edge) while scrolling down and reappears
  // while scrolling up. Native driver => no per-frame layout => no vibration.
  const collapse = useRef(new Animated.Value(0)).current; // 0 = shown, 1 = hidden
  const lastScrollY = useRef(0);
  const collapseTarget = useRef(0);
  const [catHeight, setCatHeight] = useState(0);
  const [collapseHeight, setCollapseHeight] = useState(0);
  const catMeasured = useRef(false);

  const animateCollapse = (toValue) => {
    if (collapseTarget.current === toValue) return;
    collapseTarget.current = toValue;
    Animated.timing(collapse, {
      toValue,
      duration: 200,
      useNativeDriver: true,
    }).start();
  };

  const handleCatLayout = (e) => {
    if (catMeasured.current) return;
    const h = e.nativeEvent.layout.height;
    if (h > 0) {
      catMeasured.current = true;
      setCatHeight(h);
    }
  };

  // Re-measured on every layout change (e.g. the Price panel expanding) so the
  // wrapper is tall enough to show it. The collapse uses translateY (a transform),
  // which does not change layout, so this never feeds back during the animation.
  const handleCollapseLayout = (e) => {
    const h = e.nativeEvent.layout.height;
    if (h > 0 && h !== collapseHeight) {
      setCollapseHeight(h);
    }
  };

  const handleGridScroll = (e) => {
    const y = e.nativeEvent.contentOffset.y;
    const prev = lastScrollY.current;
    lastScrollY.current = y;
    if (y <= 8) {
      animateCollapse(0); // back at the top: always show the header
      return;
    }
    const delta = y - prev;
    if (delta > 6) animateCollapse(1);
    else if (delta < -6) animateCollapse(0);
  };

  const collapseTranslateY = collapse.interpolate({
    inputRange: [0, 1],
    outputRange: [0, -collapseHeight],
  });

  // A filter dropdown must never be clipped/hidden: reveal the region while one
  // is open.
  useEffect(() => {
    if (isDropdownOpen) animateCollapse(0);
  }, [isDropdownOpen]);

  useEffect(() => {
    //Set the value of previous cat before searching each time the searchKey change
    if (searchText === "" && savedFullCatCode.current) {
      setFullCatCode(savedFullCatCode.current);
    }
  }, [searchText]);

  // Currency code for the price filter chip (from SYSTEM_SETTINGS via app settings).
  useEffect(() => {
    let active = true;
    getAppSettings()
      .then((settings) => {
        if (active && settings && settings.currency) {
          setCurrency(settings.currency);
        }
      })
      .catch(() => {
        /* non-fatal: chip falls back to the localized "Price" label */
      });
    return () => {
      active = false;
    };
  }, []);

  // Shared by the category effect and the Home chip: everything a (re)load resets.
  const resetViewState = () => {
    collapse.setValue(0); // re-show the header on every (re)load
    collapseTarget.current = 0;
    lastScrollY.current = 0;
    priceRangeCustomized.current = false;
    setMaxPrice(0);
    setSelectedPriceRange([0, 0]);
  };

  // Single mapping of a /SooqNetGetCatItem response into state (items, category row,
  // price bounds, media bases, filter options). Indexes are append-only.
  const applyCategoryResponse = (data) => {
    setItemData(data?.category1List || []);
    const fetchedMaxPrice = Math.max(0, Math.ceil(Number(data?.maxPrice) || 0));
    setMaxPrice(fetchedMaxPrice);
    setSelectedPriceRange([0, fetchedMaxPrice]);
    // Handle category data
    setCatData(data?.subCategory1List || []);
    // Set lastCatLevel from server response
    setLastCatLevel(data?.lastCatLevel || false);
    setIsRootList(data?.isRootList === true);

    const itemImageBasePath =
      data?.relativePath === "1"
        ? url + data?.itemImagesPath
        : "https://" +
          ipAddress +
          ":" +
          port +
          data?.itemImagesPath;
    setItemImagesPath(itemImageBasePath);

    const catImageBasePath =
      data?.relativePath === "1"
        ? url + data?.catImagesPath
        : "https://" +
          ipAddress +
          ":" +
          port +
          data?.catImagesPath;
    setCatImagesPath(catImageBasePath);

    const sortedSizeOptions = sortSizes(data?.sizeOptions || []); // Sort sizeOptions from smallest to largest
    setSizeOptions(sortedSizeOptions);
    setColorsOptions(data?.colorsOptions);
  };

  useEffect(() => {
    const fetchData = async () => {
      if (!fullCatCode) return; // Prevent fetch if no category code

      try {
        setLoading(true);
        resetViewState();
        console.log("ipAddress " + ipAddress);
        // The Home chip already has this response; use it instead of asking twice.
        let data = pendingRootResponse.current;
        pendingRootResponse.current = null;
        if (!data) {
          const response = await axios.get(url + "/SooqNetGetCatItem", {
            params: { catID: fullCatCode, source, searchKey },
          });
          data = response?.data;
        }
        applyCategoryResponse(data);
      } catch (error) {
        console.error("Error fetching data:", error.message);
        setItemData([]);
        setCatData([]);
        setItemImagesPath("");
        setCatImagesPath("");
        setSizeOptions([]);
        setColorsOptions([]);
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, [fullCatCode, source, searchKey, reloadNonce]);

  // Function to handle category selection
  const handleCategoryPress = (newCatCode, newCatTitle, newArabicCatTitle) => {
    setSelectedSort(null);
    setSelectedSizes([]);
    setSelectedColors([]);
    priceRangeCustomized.current = false;
    setSelectedPriceRange([0, 0]);

    // Search rows carry the FULL path code (e.g. "MEN-SBP"), not a single
    // segment, so they must be assigned directly - appending would produce a
    // doubled code like "MEN-MEN-SBP" and an empty result. The title chain for
    // the path bar is rebuilt from the facet store.
    if (source === "search") {
      const chain = searchChainTitles(newCatCode);
      setFullCatCode(newCatCode);
      setFullCatTitles(chain.title || newCatTitle || "");
      setFullArabicCatTitles(chain.arabicTitle || newArabicCatTitle || "");
      return;
    }

    const codes = fullCatCode.split("-");
    const titles = fullCatTitles.split("-");
    const arabictitles = fullArabicCatTitles?.split("-") || [];

    if (lastCatLevel && codes.length > 0) {
      // Replace the last category if lastCatLevel is true
      if (codes[codes.length - 1] === newCatCode) {
        // Tapping the category that is already selected. In the C1 list (a C1-only
        // market, or after the Home chip) this is the only way to open it, so the
        // query is re-run; on any deeper level it stays a no-op.
        if (isRootList) setReloadNonce((n) => n + 1);
        return;
      } else {
        // Replace the last category with the new category
        codes[codes.length - 1] = newCatCode;
      }
      if (titles[titles.length - 1] === newCatTitle) {
        // If the new category is the same as the last one, do nothing
        return;
      } else {
        // Replace the last category with the new category
        titles[titles.length - 1] = newCatTitle;
        arabictitles.length > 0 &&
          (arabictitles[arabictitles.length - 1] = newArabicCatTitle);
      }
    } else {
      // Combine with dash if not empty
      codes.push(newCatCode);
      titles.push(newCatTitle);
      arabictitles.push(newArabicCatTitle);
    }

    const combinedCatCode = codes.join("-"); // Join back into a single string
    const combinedCatTitle = titles.join("-"); // Join back into a single string
    const combinedArabicCatTitle = arabictitles.join("-"); // Join back into a single string

    setFullCatCode(combinedCatCode); // This will trigger the useEffect to fetch data
    setFullCatTitles(combinedCatTitle);
    setFullArabicCatTitles(combinedArabicCatTitle);
  };

  /**
   * The Home chip of the category row (not the navbar Home, which leaves for the
   * Home screen). It asks the server for the C1 list plus the default category -
   * SYSTEM_SETTINGS.DEFALUT_MARKET_CAT, or the first C1 when none is configured -
   * so the app never guesses the code. The response already carries the C1 row,
   * the default category's items and its resolved titles.
   */
  const handleHomePress = async () => {
    setSelectedSort(null);
    setSelectedSizes([]);
    setSelectedColors([]);
    resetViewState();
    setLoading(true);
    try {
      const response = await axios.get(url + "/SooqNetGetCatItem", {
        params: { root: 1, source: "category" },
      });
      const data = response?.data;
      if (data?.resolvedCatCode) {
        // Hand the response to the effect (one request, not two) and make sure the
        // effect runs even when the resolved code is the one already selected.
        pendingRootResponse.current = data;
        setFullCatCode(data.resolvedCatCode);
        setFullCatTitles(data.resolvedCatTitle || "");
        setFullArabicCatTitles(data.resolvedArabicCatTitle || "");
        setReloadNonce((n) => n + 1);
        // Loading stays on: the effect owns the rest of this load. Clearing it here
        // would paint one frame with the previous category row (the "blink").
      } else {
        // No visible C1 at all: nothing to navigate to, just show the empty page.
        applyCategoryResponse(data);
        setLoading(false);
      }
    } catch (error) {
      // A failed Home press keeps the current view; it must never blank the page.
      console.error("Error loading the home category:", error.message);
      setLoading(false);
    }
  };

  /**
   * The Home chip during a SEARCH (not the navbar Home). It returns to the
   * origin results - the C1 search row built from the facet store - so the
   * shopper can start the drill again from the top, exactly like the web
   * market's "All" reset. No request: the row comes from the store.
   */
  const handleSearchHome = () => {
    setSelectedSort(null);
    setSelectedSizes([]);
    setSelectedColors([]);
    resetViewState();
    setShowFlatList(false); // origin (C1) search row
  };

  const handlePathPress = (newCatCode, newCatTitle, newArabicCatTitle) => {
    priceRangeCustomized.current = false;
    setSelectedPriceRange([0, 0]);
    setFullCatCode(newCatCode); // This updates the fullCatCode, triggering a re-fetch of data
    setFullCatTitles(newCatTitle);
    setFullArabicCatTitles(newArabicCatTitle);
  };

  // BackHandler to manage back button behavior
  useEffect(() => {
    console.log("BackHandler");
    const backAction = async () => {
      setSelectedSort(null);
      setSelectedSizes([]);
      setSelectedColors([]);
      priceRangeCustomized.current = false;
      setSelectedPriceRange([0, 0]);

      // The origin (C1) search row is the top of the search drill: Back leaves
      // ItemView instead of being consumed here (which used to strand the
      // shopper with no Home button and a dead Back button).
      if (!showFlatList) {
        router.back();
        return true;
      }

      const codes = fullCatCode.split("-");
      const titles = fullCatTitles.split("-");
      const arabictitles = fullArabicCatTitles.split("-");

      if (codes.length > 1) {
        const updatedCatTitle = titles.slice(0, -1).join("-"); // Remove the last category Title
        setFullCatTitles(updatedCatTitle);

        const updatedArabicCatTitle = arabictitles.slice(0, -1).join("-"); // Remove the last category Title
        setFullArabicCatTitles(updatedArabicCatTitle);

        const updatedCatCode = codes.slice(0, -1).join("-"); // Remove the last category code
        setFullCatCode(updatedCatCode);
        return true;
      } else {
        if (source === "search") {
          // Back at the C1 level of a search: return to the search category row.
          // The row and its counters come from the facet store (populated by
          // ItemSearch), so there is nothing to re-fetch and nothing to re-stamp.
          console.log("Backhandler, the source is search");
          setShowFlatList(false);
          setLoading(false);
          return true; // Indicate we handled the back action
        } else {
          //navigation.navigate('screens/HomePage'); // Navigate to HomePage screen
          router.back();
        }
      }
      // return false;
    };

    const backHandler = BackHandler.addEventListener(
      "hardwareBackPress",
      backAction,
    );
    return () => backHandler.remove(); // Clean up the event listener
  }, [fullCatCode, searchKey, source, showFlatList]);

  const handleSizeChange = (sizes) => {
    setSelectedSizes(sizes);
    fetchItems(selectedSort, sizes, selectedColors, selectedPriceRange);
  };

  const handleRangeChange = (priceRange) => {
    priceRangeCustomized.current = true;
    setSelectedPriceRange(priceRange);
    fetchItems(selectedSort, selectedSizes, selectedColors, priceRange);
  };

  // Sorting function for sizeOptions
  const sortSizes = (sizes) => {
    // Separate numeric and alphabetic sizes
    const numericSizes = sizes.filter((size) => /^\d/.test(size));
    const alphabeticSizes = sizes.filter((size) => /^[a-zA-Z]/.test(size));

    if (numericSizes.length > 0) {
      numericSizes.sort((a, b) => {
        const [aMain, aSub] = a.split("/").map(Number);
        const [bMain, bSub] = b.split("/").map(Number);
        return aMain - bMain || (aSub || 0) - (bSub || 0);
      });
    }
    // Define custom order for alphabetic sizes
    const sizeOrder = ["XS", "S", "M", "L", "XL", "XXL", "XXXL", "XXXXL"];
    alphabeticSizes.sort((a, b) => sizeOrder.indexOf(a) - sizeOrder.indexOf(b));

    return [...alphabeticSizes, ...numericSizes];
  };

  const handleColorChange = (updatedColors) => {
    setSelectedColors(updatedColors);
    fetchItems(selectedSort, selectedSizes, updatedColors, selectedPriceRange);
  };
  const fetchItems = async (
    sortOption,
    sizes = [],
    colors = [],
    price = [],
  ) => {
    setLoading(true);
    setIsDropdownOpen(false); // Close the overlay when fetching items

    try {
      const response = await axios.get(url + "/GetSooqNetFilteredItems", {
        params: {
          sort: sortOption,
          catID: fullCatCode,
          sizes: sizes.join(","),
          colors: colors.join(","),
          price: price.join(","),
          source: source,
          searchKey: searchKey,
        },
      });
      setItemData(response?.data?.category1List || []);
      const fetchedMaxPrice = Math.max(
        0,
        Math.ceil(Number(response?.data?.maxPrice) || 0),
      );
      setMaxPrice(fetchedMaxPrice);
      if (!priceRangeCustomized.current) {
        setSelectedPriceRange([0, fetchedMaxPrice]);
      } else {
        setSelectedPriceRange((currentRange) => [
          Math.min(currentRange[0], fetchedMaxPrice),
          Math.min(currentRange[1], fetchedMaxPrice),
        ]);
      }
      const itemImageBasePath =
        response?.data?.relativePath === "1"
          ? url + response?.data?.itemImagesPath
          : "https://" +
            ipAddress +
            ":" +
            port +
            response?.data?.itemImagesPath;
      setItemImagesPath(itemImageBasePath);

      const catImageBasePath =
        response?.data?.relativePath === "1"
          ? url + response?.data?.catImagesPath
          : "https://" + ipAddress + ":" + port + response?.data?.catImagesPath;
      setCatImagesPath(catImageBasePath);
    } catch (error) {
      console.error("Error fetching items:", error);
    } finally {
      setLoading(false);
    }
  };

  const handleSortChange = (sortOption) => {
    setSelectedSort(sortOption);
    fetchItems(sortOption, selectedSizes, selectedColors, selectedPriceRange);
  };

  //Update the list of displayed items and toggles the visibility of main flatList before the search
  const handleSearchResults = (results, showCategories, sourceType) => {
    setShowFlatList(showCategories);
    setSearchResults(results);

    if (sourceType === "category") {
      setSource("category");
      setSearchText(() => {
        return "";
      });
      setFullCatCode(savedFullCatCode.current);

      if (routeOrigin === "home") {
        router.navigate("/"); // Return to the home route
      }
    } else {
      savedFullCatCode.current = fullCatCode; // Save `fullCatCode` before search
    }
  };
  // Search category row: show the children of the current node; when the node
  // is a LEAF (no children in the result set) keep showing the node itself and
  // mark it selected - the same "stay on the last level, selected" behaviour as
  // normal category navigation and the web search.
  const searchChildrenList = source === "search" ? searchChildren(fullCatCode) : [];
  const searchIsLeaf = source === "search" && searchChildrenList.length === 0;
  const rowData = source === "search"
    ? (searchIsLeaf ? searchSelfRow(fullCatCode) : searchChildRows(fullCatCode))
    : catData;
  const rowSelectedId = source === "search"
    ? (searchIsLeaf ? fullCatCode : undefined)
    : fullCatCode.split("-").pop();
  const rowLastCatLevel = source === "search" ? searchIsLeaf : lastCatLevel;

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: "white" }]}>
      <TouchableWithoutFeedback
        onPress={() => {
          if (searchText === "") {
            Keyboard.dismiss();
            setShowFlatList(true);
          }
        }}
        accessible={false} // Prevent accessibility conflicts
      >
        <View>
          <ItemSearch
            searchText={searchText}
            setSearchText={setSearchText}
            setShowFlatList={setShowFlatList}
            onSearchResults={handleSearchResults}
          />
        </View>
      </TouchableWithoutFeedback>
      <KeyboardScreen>
        {loading ? (
          <Text>Loading...</Text>
        ) : showFlatList ? (
          <View style={styles.listContainer}>
            {isDropdownOpen && (
              <TouchableWithoutFeedback>
                <View style={styles.overlay} />
              </TouchableWithoutFeedback>
            )}
            <View onLayout={handleCatLayout}>
              <CategoryList
                data={rowData}
                catImagesPath={catImagesPath}
                onCategoryPress={handleCategoryPress}
                lastCatLevel={rowLastCatLevel}
                selectedId={rowSelectedId}
                showHome={!isRootList}
                isRootList={isRootList}
                onHomePress={source === "search" ? handleSearchHome : handleHomePress}
              />
            </View>

            <Animated.View
              style={[
                styles.collapseWrapper,
                { top: catHeight, height: collapseHeight > 0 ? collapseHeight : undefined },
                collapseHeight > 0 && !isDropdownOpen && styles.collapseWrapperClip,
              ]}
              pointerEvents="box-none"
            >
              <Animated.View
                style={[
                  styles.collapseInner,
                  { transform: [{ translateY: collapseTranslateY }] },
                ]}
                onLayout={handleCollapseLayout}
              >
                <CategoryPath
                  fullCatCode={fullCatCode}
                  fullCatTitle={fullCatTitles}
                  fullArabicCatTitle={fullArabicCatTitles}
                  categories={catData}
                  onCategoryPress={handlePathPress}
                />
                <View>
                  <ItemFilter
                    onSortChange={handleSortChange}
                    selectedSort={selectedSort}
                    onDropdownToggle={setIsDropdownOpen}
                    sizeOptions={sizeOptions}
                    selectedSizes={selectedSizes}
                    onSizeChange={handleSizeChange}
                    colorsOptions={colorsOptions}
                    selectedColors={selectedColors}
                    onColorChange={handleColorChange}
                    onRangeChange={handleRangeChange}
                    selectedPriceRange={selectedPriceRange}
                    maxPrice={maxPrice}
                    currency={currency}
                  />
                </View>
              </Animated.View>
            </Animated.View>
            <ItemList
              data={itemData}
              itemImagesPath={itemImagesPath}
              onScroll={handleGridScroll}
              headerHeight={collapseHeight}
            />
          </View>
        ) : (
          <SearchOrigin
            searchKey={searchText}
            catImagesPath={catImagesPath}
            onCategoryPress={(code, title, arabicTitle) => {
              const chain = searchChainTitles(code);
              setFullCatCode(code);
              setFullCatTitles(chain.title || title || "");
              setFullArabicCatTitles(chain.arabicTitle || arabicTitle || "");
              setShowFlatList(true); // open the category browser for the tapped node
            }}
          />
        )}
      </KeyboardScreen>
      {!keyboardVisible && <Navbar activetab="" />}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  listContainer: {
    flex: 1,
    paddingHorizontal: 8,
    paddingTop: 0,
    paddingBottom: 2,
  },
  collapseWrapper: {
    position: "absolute",
    left: 0,
    right: 0,
    zIndex: 200,
  },
  collapseWrapperClip: {
    overflow: "hidden",
  },
  collapseInner: {
    backgroundColor: "white",
    paddingHorizontal: 8,
  },
  resultsContainer: {
    marginTop: 50,
    paddingHorizontal: 20,
  },
  searchRowContainer: {
    marginTop: 8,
  },
  resultItem: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#e0e0e0",
  },
  resultText: {
    fontSize: 16,
    color: "black",
  },
  resultCount: {
    fontSize: 16,
    color: "gray",
  },
  overlay: {
    ...StyleSheet.absoluteFillObject, // Covers entire screen
    backgroundColor: "rgba(0, 0, 0, 0.5)", // Semi-transparent black
    zIndex: 100, // Below `ItemFilter` but above other content
  },
});

export default ItemView;
