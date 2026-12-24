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
 *
 * The horizontal category bar mirrors SooqWeb's phone bar (`showSearchBar` in
 * MarketSearch.js): at the root it starts with an "All" chip; when drilled into
 * a node with children it starts with a back chip naming the level it returns
 * to. A leaf click keeps the parent's row and highlights the leaf.
 */

export const SEARCH_ALL_CODE = '__searchAll';
export const SEARCH_BACK_CODE = '__searchBack';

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
 * Web `searchTotal()`: the server total when present, otherwise the sum of the
 * root children's counts (older responses / a zero total).
 */
export const searchTotal = () => {
  if (total > 0) return total;
  return searchChildren('').reduce((sum, n) => sum + (Number(n.count) || 0), 0);
};

/**
 * Web `searchNodeImage(node)`: level 3+ nodes often have no image of their own,
 * so borrow the nearest ancestor's image.
 */
export const searchNodeImage = (node) => {
  let n = node;
  let guard = 0;
  while (n && !n.imageName && n.parent && guard++ < 5) {
    n = searchNode(n.parent);
  }
  return n && n.imageName ? n.imageName : '';
};

/** Title fallbacks matching web `searchNodeTitle` (language is applied by CategoryList). */
const nodeTitle = (node) =>
  node ? node.title || node.arabicTitle || node.code : '';
const nodeArabicTitle = (node) =>
  node ? node.arabicTitle || node.title || node.code : '';

/** Maps facet nodes to the row shape CategoryList expects. */
const facetRows = (nodes) =>
  nodes.map((n) => [
    n.code,
    nodeTitle(n),
    searchNodeImage(n),
    '',
    n.code,
    nodeArabicTitle(n),
    n.count,
  ]);

/**
 * Maps the children of `code` to the row shape CategoryList expects:
 * [0]=code, [1]=title, [2]=imageName, [3]=imagePath (unused), [4]=id (the code,
 * for the key extractor), [5]=arabicTitle, [6]=count. Index 6 is appended, never
 * re-ordered.
 */
export const searchChildRows = (code) => facetRows(searchChildren(code));

/**
 * The row for the node itself (kept for callers that still show a single
 * selected leaf). Returns [] when the code is not in the map.
 */
export const searchSelfRow = (code) => {
  const n = searchNode(code);
  if (!n) return [];
  return [[n.code, nodeTitle(n), searchNodeImage(n), '', n.code, nodeArabicTitle(n), n.count]];
};

/**
 * The row for the horizontal search category bar at `parentCode` ('' = root),
 * exactly like SooqWeb's `showSearchBar`:
 *
 *   root:        [All (total), ...C1 children]
 *   drilled bar: [Back (parent of parentCode, or All), ...children of parentCode]
 *
 * The special rows use stable codes so ItemView can handle them as actions; the
 * back row also carries its target code at index 7.
 */
export const searchBarRows = (parentCode) => {
  const parent = parentCode || '';
  const rows = [];

  if (!parent) {
    rows.push([SEARCH_ALL_CODE, '', '', '', SEARCH_ALL_CODE, '', searchTotal()]);
  } else {
    const parentNode = searchNode(parent);
    const backTo = parentNode && parentNode.parent ? parentNode.parent : '';
    const backNode = searchNode(backTo);
    rows.push([
      SEARCH_BACK_CODE,
      nodeTitle(backNode),
      '',
      '',
      SEARCH_BACK_CODE,
      nodeArabicTitle(backNode),
      undefined,
      backTo,
    ]);
  }

  return rows.concat(facetRows(searchChildren(parent)));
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
    titles.unshift(nodeTitle(n));
    arabicTitles.unshift(nodeArabicTitle(n));
    n = n.parent ? searchNode(n.parent) : null;
  }
  return { title: titles.join('-'), arabicTitle: arabicTitles.join('-') };
};
