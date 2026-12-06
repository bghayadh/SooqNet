import React, { useState, useEffect } from "react";
import {
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import {
  FlatList,
  StatusBar,
  StyleSheet,
  Text,
  BackHandler,
  Dimensions,
  TouchableOpacity,
  ScrollView,
  View,
  Image,
  Keyboard,
  TouchableWithoutFeedback,
  Linking,
} from "react-native";
import axios from "axios";
import { useRouter } from "expo-router";
import ItemSearch from "./Item/ItemSearch";
import CategoryList from "./Item/CategoryList";
import SearchOrigin from "./Item/SearchOrigin";
import { searchChildRows } from "../Services/searchFacets";
import { ipAddress, port, webAppPath, url } from "@env";
import Navbar from "../Navigations/Navbar";
import BannerCarousel from "../Components/BannerCarousel";
import BrandHeader from "../Components/BrandHeader";
import { useTranslation } from "react-i18next"; // Importing useTranslation hook
import i18next from "i18next";
import KeyboardScreen, {
  useKeyboardVisible,
} from "../Components/KeyboardScreen";

const Category = ({ category, imageBasePath, onPress }) => (
  <TouchableOpacity
    onPress={onPress}
    style={[styles.cat, { backgroundColor: "white" }]}
  >
    <View style={styles.imageContainer}>
      <Image
        source={{ uri: imageBasePath + category[2] }}
        style={styles.image}
      />
    </View>
    <Text style={styles.title} adjustsFontSizeToFit>
      {i18next.language === "en" ? category[0] : category[4]}
    </Text>
  </TouchableOpacity>
);

const HomePage = () => {
  const keyboardVisible = useKeyboardVisible();
  const insets = useSafeAreaInsets();
  const [selectedId, setSelectedId] = useState();
  const [data, setData] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showFlatList, setShowFlatList] = useState(true);
  const [searchText, setSearchText] = useState("");
  const [searchResults, setSearchResults] = useState([]);
  const [imageBasePath, setImageBasePath] = useState("");
  // LAYOUT tab banner (see BannerService on the server): slides already resolved
  // for the current language, the media folder and the display mode.
  const [banners, setBanners] = useState([]);
  const [bannerImagesBase, setBannerImagesBase] = useState("");
  const [bannerMode, setBannerMode] = useState("full");
  const [bannerHeight, setBannerHeight] = useState(280);
  // 0 = the app follows the web banner height.
  const [bannerHeightMobile, setBannerHeightMobile] = useState(0);
  const [bannerStretch, setBannerStretch] = useState(false);
  const router = useRouter();
  const { t, i18n } = useTranslation(); // Access translation function
  const currentLang = i18next.language;

  const screenWidth = Dimensions.get("window").width;
  const itemWidth = 100 + 16;
  const numColumns = Math.floor(screenWidth / itemWidth);

  console.log("ENV URL:", url);

  useEffect(() => {
    const fetchData = async () => {
      try {
        setLoading(true);
        const response = await axios.get(url + "/getCat1DetailsAndPaths", {
          params: { lang: i18next.language },
        });

        // The relative/absolute flag is shared by every media folder; read it
        // once so the category images and the banner resolve the same way.
        const basePathDetails = response?.data?.imageBasePathDetails;
        const relPath =
          basePathDetails && basePathDetails[0] ? basePathDetails[0][1] : null;

        if (basePathDetails && basePathDetails[0]) {
          const [categoriesImagesPath] = basePathDetails[0];

          const basePath =
            relPath === "1"
              ? url + categoriesImagesPath
              : "https://" + ipAddress + ":" + port + categoriesImagesPath;

          setImageBasePath(basePath);
        }

        /* Home banner. An empty list is the normal "nothing to show" answer
           (Display Banner off, no live slide, no image) and renders nothing. */
        const bannerPath = response?.data?.bannerImagesPath || "";
        if (bannerPath) {
          setBannerImagesBase(
            relPath === "1"
              ? url + bannerPath
              : "https://" + ipAddress + ":" + port + bannerPath,
          );
        } else {
          setBannerImagesBase("");
        }
        setBanners(
          Array.isArray(response?.data?.banners) ? response.data.banners : [],
        );
        setBannerMode(response?.data?.bannerMode === "fit" ? "fit" : "full");
        setBannerHeight(Number(response?.data?.bannerHeight) || 280);
        setBannerHeightMobile(Number(response?.data?.bannerHeightMobile) || 0);
        setBannerStretch(String(response?.data?.bannerStretch) === "1");

        if (response && response.data && response.data.category1List) {
          setData(response.data.category1List);
        } else {
          setData([]);
        }
      } catch (error) {
        console.error(
          "There was an error while trying to get C1 categories in the home screen!",
          error.message,
        );
        console.log("AXIOS ERROR:", error.message);
        console.log("RESPONSE:", error?.response?.data || "No response");
        setData([]);
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, []);

  const renderCategory = ({ item }) => {
    if (item.empty) {
      return <View style={{ flex: 1, margin: 8 }} />;
    }

    return (
      <Category
        category={item}
        imageBasePath={imageBasePath}
        onPress={() => {
          setSelectedId(item);
          router.push({
            pathname: "/screens/Item/ItemView",
            params: {
              catCode: item[1],
              catTitle: item[0],
              arabicCatTitle: item[4],
              source: "category",
            },
          });
        }}
      />
    );
  };
  const adjustedData = [...data];
  while (adjustedData.length % numColumns !== 0) {
    adjustedData.push({ empty: true });
  }

  useEffect(() => {
    const backAction = () => {
      if (searchText === "") {
        // If search is cleared, exit the app
        BackHandler.exitApp();
        return true;
      }
      // Otherwise, allow the default back behavior
      return false;
    };
    const backHandler = BackHandler.addEventListener(
      "hardwareBackPress",
      backAction,
    );
    // Clean up the event listener
    return () => backHandler.remove();
  }, [searchText]);

  //Update the list of displayed items and toggles the visibility of main flatList before the search
  const handleSearchResults = (results, showCategoriesState, sourceType) => {
    setShowFlatList(showCategoriesState);
    setSearchResults(results);
  };

  /**
   * A banner slide opens the same screen a manual category tap opens, with the
   * full path code and the title chain the server resolved (so the path bar
   * reads exactly as if the shopper had drilled down by hand). A "url" link is
   * opened in the browser; an internal web path (a value starting with "/") has
   * no mobile equivalent and is ignored.
   */
  const handleBannerPress = (slide) => {
    if (!slide) return;
    const type = String(slide.linkType || "").toLowerCase();
    const value = String(slide.linkValue || "").trim();
    if (!value) return;

    if (type === "category") {
      const titles = slide.titles || {};
      const english = String(titles.en || "").trim();
      const arabic = String(titles.ar || "").trim();
      // A stale code (deleted category) resolves to no titles: ignore the link
      // rather than open an empty category page.
      if (!english) return;
      router.push({
        pathname: "/screens/Item/ItemView",
        params: {
          catCode: value,
          catTitle: english,
          arabicCatTitle: arabic || english,
          source: "category",
        },
      });
      return;
    }

    if (type === "url" && /^https?:\/\//i.test(value)) {
      Linking.openURL(value).catch(() => {
        /* an unreachable URL is never a reason to crash the home screen */
      });
    }
  };

  // Banner goes below the search and above the category grid, and scrolls with
  // the grid (a FlatList header), so it never eats the first product rows.
  const bannerHeader = banners.length ? (
    <BannerCarousel
      banners={banners}
      imagesBase={bannerImagesBase}
      mode={bannerMode}
      height={bannerHeightMobile > 0 ? bannerHeightMobile : bannerHeight}
      stretch={bannerStretch}
      onSlidePress={handleBannerPress}
    />
  ) : null;

  return (
    <TouchableWithoutFeedback
      onPress={() => {
        if (searchText === "") {
          Keyboard.dismiss(); // Dismiss the keyboard if searchText is empty
          setShowFlatList(true);
        }
      }}
    >
      <SafeAreaView style={styles.container} edges={["top"]}>
        <BrandHeader variant="home" />
        <ItemSearch
          searchText={searchText}
          setSearchText={setSearchText}
          setShowFlatList={setShowFlatList}
          onSearchResults={handleSearchResults}
        />
        <KeyboardScreen>
          {loading ? (
            <Text>{t("loadingText")}</Text>
          ) : showFlatList ? (
            <FlatList
              data={adjustedData}
              renderItem={renderCategory}
              keyExtractor={(item, index) => index.toString()}
              numColumns={numColumns}
              ListHeaderComponent={bannerHeader}
              keyboardShouldPersistTaps="handled"
              columnWrapperStyle={{
                justifyContent: "space-between",
                paddingHorizontal: 16,
                flexDirection:
                  i18next.language === "ar" ? "row-reverse" : "row", // Handle RTL layout
              }}
              contentContainerStyle={{
                flexGrow: 1,
                // Centred only when there is no banner: the banner must start
                // right under the search bar, not float in the middle.
                justifyContent: bannerHeader ? "flex-start" : "center",
                paddingBottom: keyboardVisible ? 16 : 72 + insets.bottom,
              }}
            />
          ) : (
            <SearchOrigin
              searchKey={searchText}
              catImagesPath={imageBasePath}
              onCategoryPress={(code, title, arabicTitle) => {
                router.push({
                  pathname: "/screens/Item/ItemView",
                  params: {
                    catCode: code,
                    catTitle: title,
                    arabicCatTitle: arabicTitle,
                    source: "search",
                    searchKey: searchText,
                    routeOrigin: "home",
                  },
                });
              }}
            />
          )}
        </KeyboardScreen>
        {!keyboardVisible && <Navbar activetab="home" />}
      </SafeAreaView>
    </TouchableWithoutFeedback>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    //marginTop: StatusBar.currentHeight || 0,
    backgroundColor: "#ffff",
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
  cat: {
    flex: 1,
    margin: 8,
    alignItems: "center",
    justifyContent: "flex-start",
  },
  title: {
    fontSize: 14,
    textAlign: "center",
    flexShrink: 1,
    maxWidth: 100,
    marginTop: 5,
    height: 36,
  },
  centeredContainer: {
    flex: 1,
    position: "absolute",
    top: "30%",
    backgroundColor: "white",
  },
  imageContainer: {
    width: 70,
    aspectRatio: 1,
    borderRadius: 45,
    overflow: "hidden",
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "white",
  },
  image: {
    width: "100%",
    height: "100%",
    resizeMode: "contain",
  },
});

export default HomePage;
