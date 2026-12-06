/**
 * In-memory store for the search category map (the mobile twin of the web
 * market's `window.__searchFacets`).
 *
 * The server (GET /GetCategory1BySearchKey) returns `searchFacets` - every
 * category the search touches, at every level, each with its prefix `count` -
 * plus `searchFacetTotal`. The search screens read the map from here so the
 * category row and its counters come from ONE source and are never re-stamped
 * on a drill (the bug the web market paid for: re-stamping a row's text wiped
 * its image).
 *
 * A facet row is `{ code, parent, level, title, arabicTitle, imageName, count }`
 * where `code` is the full dash-joined path (e.g. "MEN-SBP-SHO") and `parent`
 * is the parent's full code (null for a C1 node).
 */

let facets = [];
let total = 0;

/** Called once per search, right after the response arrives. */
export const setSearchFacets = (list, facetTotal) => {
  facets = Array.isArray(list) ? list : [];
  total = Number(facetTotal) || 0;
};

export const getSearchFacets = () => facets;
export const getSearchTotal = () => total;

export const clearSearchFacets = () => {
  facets = [];
  total = 0;
};

/** The node with this full code, or null. */
export const searchNode = (code) => {
  if (!code) return null;
  for (let i = 0; i < facets.length; i++) {
    if (facets[i].code === code) return facets[i];
  }
  return null;
};

/** The direct children of `code` (pass '' / null for the C1 level). */
export const searchChildren = (code) => {
  const parent = code || '';
  return facets.filter((n) => (n.parent || '') === parent);
};

/**
 * Maps the children of `code` to the row shape CategoryList expects:
 * [0]=code, [1]=title, [2]=imageName, [3]=imagePath (unused), [4]=id (the code,
 * for the key extractor), [5]=arabicTitle, [6]=count. Index 6 is appended, never
 * re-ordered.
 */
export const searchChildRows = (code) =>
  searchChildren(code).map((n) => [
    n.code,
    n.title,
    n.imageName,
    '',
    n.code,
    n.arabicTitle,
    n.count,
  ]);

/**
 * The row for the node itself (used when a search reaches a LEAF category, so
 * the category bar keeps showing that last category, selected, instead of going
 * blank). Returns [] when the code is not in the map.
 */
export const searchSelfRow = (code) => {
  const n = searchNode(code);
  if (!n) return [];
  return [[n.code, n.title, n.imageName, '', n.code, n.arabicTitle, n.count]];
};

/**
 * The full title chain from the root to `code` (for the search path bar),
 * dash-joined the same way ItemView joins category titles. Returns the node's
 * own title when the chain cannot be resolved.
 */
export const searchChainTitles = (code) => {
  const titles = [];
  const arabicTitles = [];
  let n = searchNode(code);
  let guard = 0;
  while (n && guard++ < 6) {
    titles.unshift(n.title || '');
    arabicTitles.unshift(n.arabicTitle || n.title || '');
    n = n.parent ? searchNode(n.parent) : null;
  }
  return { title: titles.join('-'), arabicTitle: arabicTitles.join('-') };
};