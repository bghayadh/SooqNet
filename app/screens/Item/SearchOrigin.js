import React, { useEffect, useState } from 'react';
import { View, StyleSheet } from 'react-native';
import axios from 'axios';
import { ipAddress, port, webAppPath, url } from '@env';
import CategoryList from './CategoryList';
import ItemList from './ItemList';
import {
  SEARCH_ALL_CODE,
  SEARCH_BACK_CODE,
  searchBarRows,
} from '../../Services/searchFacets';

/** Joins a base folder and a relative sub-path with exactly one slash. */
const joinBase = (base, sub) => {
  const b = String(base || '').replace(/\/+$/, '');
  const s = String(sub || '');
  if (!s) return b;
  return b + (s.startsWith('/') ? s : '/' + s);
};

/** The absolute media base for a SooqNetGetCatItem response folder. */
const mediaBase = (data, folder) => {
  const rel = data && data.relativePath;
  // Exactly the ItemView rule: relative deployment => the app's own host,
  // otherwise the configured ip:port over https.
  if (rel === '1' || rel === 1) {
    return joinBase(url + webAppPath, folder);
  }
  return joinBase('https://' + ipAddress + ':' + port, folder);
};

/**
 * The search ORIGIN page: the C1 category row (with counters) followed by ALL
 * the products the search returned.
 *
 * Shared by HomePage (the first result page) and ItemView (after the Home chip
 * or Back-to-origin), so both look the same: categories + counters on top, the
 * full result grid below. The products come from
 * `/SooqNetGetCatItem?catID=AllCatOptions&source=search` (the "all results"
 * branch), and the category row/counters come from the facet store - so nothing
 * is re-stamped on a drill.
 *
 * The item grid is mounted ONLY once its image base is known, so a card never
 * renders with an empty `itemImagesPath` (which is what made the products show
 * without images).
 */
const SearchOrigin = ({ searchKey, catImagesPath, onCategoryPress }) => {
  const [items, setItems] = useState([]);
  const [itemImagesPath, setItemImagesPath] = useState('');
  const [catImages, setCatImages] = useState(catImagesPath || '');

  useEffect(() => {
    setCatImages(catImagesPath || '');
  }, [catImagesPath]);

  useEffect(() => {
    let active = true;
    if (!searchKey) {
      setItems([]);
      setItemImagesPath('');
      return;
    }
    (async () => {
      try {
        const res = await axios.get(url + '/SooqNetGetCatItem', {
          params: { catID: 'AllCatOptions', source: 'search', searchKey },
        });
        if (!active) return;
        const data = res?.data || {};
        const list = Array.isArray(data.category1List) ? data.category1List : [];
        // Set the base and the items together, so the grid's first render has it.
        setItemImagesPath(mediaBase(data, data.itemImagesPath));
        setItems(list);
        if (!catImagesPath && data.catImagesPath) {
          setCatImages(mediaBase(data, data.catImagesPath));
        }
      } catch (e) {
        if (active) {
          setItems([]);
          setItemImagesPath('');
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [searchKey]);

  return (
    <View style={styles.container}>
      <View>
        <CategoryList
          data={searchBarRows('')}
          catImagesPath={catImages}
          onCategoryPress={(code, title, arabicTitle) => {
            // "All" is already the active origin view; only real categories drill in.
            if (code === SEARCH_ALL_CODE || code === SEARCH_BACK_CODE) return;
            onCategoryPress(code, title, arabicTitle);
          }}
          lastCatLevel
          selectedId={SEARCH_ALL_CODE}
          showHome={false}
          isRootList={false}
          onHomePress={() => {}}
        />
      </View>
      {itemImagesPath ? (
        <ItemList data={items} itemImagesPath={itemImagesPath} headerHeight={0} />
      ) : (
        <View style={styles.waiting} />
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  waiting: {
    flex: 1,
  },
});

export default SearchOrigin;