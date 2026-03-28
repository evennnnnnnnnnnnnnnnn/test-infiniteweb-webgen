// localStorage polyfill for Node.js and environments without localStorage
const localStorage = (function () {
  try {
    if (typeof globalThis !== "undefined" && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch (e) {}
  var store = {};
  return {
    getItem: function (key) {
      return Object.prototype.hasOwnProperty.call(store, key) ? store[key] : null;
    },
    setItem: function (key, value) { store[key] = String(value); },
    removeItem: function (key) { delete store[key]; },
    clear: function () { store = {}; },
    key: function (index) { return Object.keys(store)[index] || null; },
    get length() { return Object.keys(store).length; }
  };
})();

class BusinessLogic {
  constructor() {
    this._initStorage();
    this.idCounter = this._getNextIdCounter();
  }
  _initStorage() {
    // Initialize all data tables if not exist. Do not pre-generate dynamic catalog data.
    const ensure = (key, defaultValue) => {
      if (localStorage.getItem(key) == null) {
        localStorage.setItem(key, JSON.stringify(defaultValue));
      } else {
        // If corrupted, reset to default
        try { JSON.parse(localStorage.getItem(key)); } catch (e) { localStorage.setItem(key, JSON.stringify(defaultValue)); }
      }
    };

    ensure('authors', []);
    // Seed core taxonomy categories if missing (navigation scaffolding)
    if (localStorage.getItem('categories') == null) {
      const cats = [
        { code: 'books', name: 'Books', parent_code: null },
        { code: 'children', name: "Children's Books", parent_code: 'books' },
        { code: 'science_fiction', name: 'Science Fiction', parent_code: 'books' },
        { code: 'mystery_thriller', name: 'Mystery & Thriller', parent_code: 'books' }
      ];
      localStorage.setItem('categories', JSON.stringify(cats));
    } else {
      try { JSON.parse(localStorage.getItem('categories')); } catch (e) { localStorage.setItem('categories', JSON.stringify([])); }
    }

    ensure('books', []);
    ensure('book_category_maps', []);
    ensure('sellers', []);
    ensure('marketplace_offers', []);
    ensure('carts', []);
    ensure('cart_items', []);
    // Seed shipping methods if absent to allow checkout flows
    if (localStorage.getItem('shipping_methods') == null) {
      const methods = [
        { code: 'standard', name: 'Standard Shipping', cost: 5.99, estimated_days_min: 5, estimated_days_max: 8 },
        { code: 'expedited', name: 'Expedited Shipping', cost: 12.99, estimated_days_min: 2, estimated_days_max: 4 },
        { code: 'two_day', name: 'Two-Day Shipping', cost: 19.99, estimated_days_min: 2, estimated_days_max: 2 }
      ];
      localStorage.setItem('shipping_methods', JSON.stringify(methods));
    } else {
      try { JSON.parse(localStorage.getItem('shipping_methods')); } catch (e) { localStorage.setItem('shipping_methods', JSON.stringify([])); }
    }

    ensure('orders', []);
    if (localStorage.getItem('idCounter') == null) {
      localStorage.setItem('idCounter', '1000');
    }
    if (localStorage.getItem('active_cart_id') == null) {
      localStorage.setItem('active_cart_id', '');
    }
    if (localStorage.getItem('active_order_id') == null) {
      localStorage.setItem('active_order_id', '');
    }
  }
  _getFromStorage(key) { const d = localStorage.getItem(key); return d ? JSON.parse(d) : []; }
  _saveToStorage(key, data) { localStorage.setItem(key, JSON.stringify(data)); }
  _getNextIdCounter() { const c = parseInt(localStorage.getItem('idCounter') || '1000'); localStorage.setItem('idCounter', (c+1).toString()); return c+1; }
  _generateId(prefix) { return prefix + '_' + this._getNextIdCounter(); }

  // Private helpers
  _getOrCreateCart() {
    const carts = this._getFromStorage('carts');
    const cartItems = this._getFromStorage('cart_items');
    let activeId = localStorage.getItem('active_cart_id') || '';
    let cart = carts.find(c => c && c.id === activeId);
    if (!cart) {
      cart = {
        id: this._generateId('cart'),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        subtotal: 0,
        shipping_total: 0,
        grand_total: 0
      };
      carts.push(cart);
      this._saveToStorage('carts', carts);
      localStorage.setItem('active_cart_id', cart.id);
    }
    // Ensure totals are consistent with items
    const items = cartItems.filter(i => i && i.cartId === cart.id);
    let subtotal = 0, shipping = 0;
    for (const it of items) {
      const ls = (it && typeof it.line_subtotal === 'number') ? it.line_subtotal : 0;
      const lsh = (it && typeof it.line_shipping_total === 'number') ? it.line_shipping_total : 0;
      subtotal += ls;
      shipping += lsh;
    }
    cart.subtotal = Number(subtotal.toFixed(2));
    cart.shipping_total = Number(shipping.toFixed(2));
    cart.grand_total = Number((subtotal + shipping).toFixed(2));
    cart.updatedAt = new Date().toISOString();
    this._saveToStorage('carts', carts);
    return cart;
  }

  _recalculateCartTotals(cartId) {
    const carts = this._getFromStorage('carts');
    const cartItems = this._getFromStorage('cart_items');
    const cid = cartId || (localStorage.getItem('active_cart_id') || '');
    let cart = carts.find(c => c && c.id === cid);
    if (!cart) return null;
    const items = cartItems.filter(i => i && i.cartId === cart.id);
    let subtotal = 0, shipping = 0;
    for (const it of items) {
      const unitPrice = (typeof it.unit_price === 'number') ? it.unit_price : 0;
      const unitShip = (typeof it.unit_shipping_price === 'number') ? it.unit_shipping_price : 0;
      const qty = (typeof it.quantity === 'number') ? it.quantity : 0;
      it.line_subtotal = Number((unitPrice * qty).toFixed(2));
      it.line_shipping_total = Number((unitShip * qty).toFixed(2));
      subtotal += it.line_subtotal;
      shipping += it.line_shipping_total;
    }
    cart.subtotal = Number(subtotal.toFixed(2));
    cart.shipping_total = Number(shipping.toFixed(2));
    cart.grand_total = Number((subtotal + shipping).toFixed(2));
    cart.updatedAt = new Date().toISOString();
    this._saveToStorage('cart_items', cartItems);
    this._saveToStorage('carts', carts);
    return cart;
  }

  _getActiveOrder() {
    const orders = this._getFromStorage('orders');
    const activeId = localStorage.getItem('active_order_id') || '';
    const order = orders.find(o => o && o.id === activeId) || null;
    return order;
  }

  _applySearchFilters(inputBooks, filters, sort) {
    const books = Array.isArray(inputBooks) ? inputBooks.slice() : [];
    const authors = this._getFromStorage('authors');
    const categories = this._getFromStorage('categories');
    const maps = this._getFromStorage('book_category_maps');

    const safeIncludes = (text, q) => {
      if (text == null || q == null) return false;
      try {
        return String(text).toLowerCase().includes(String(q).toLowerCase());
      } catch (e) { return false; }
    };

    let filtered = books;

    if (filters && (filters.query != null) && String(filters.query).trim() !== '') {
      const q = String(filters.query).toLowerCase();
      filtered = filtered.filter(b => {
        const titleMatch = safeIncludes(b.title, q);
        const author = authors.find(a => a && a.id === b.authorId);
        const authorMatch = author ? safeIncludes(author.name, q) : false;
        return titleMatch || authorMatch;
      });
    }

    if (filters && filters.format) {
      filtered = filtered.filter(b => (b && b.format === filters.format));
    }
    if (filters && filters.availability) {
      filtered = filtered.filter(b => (b && b.availability === filters.availability));
    }
    // Publication date range
    const now = new Date();
    if (filters && filters.publication_date_range && filters.publication_date_range !== 'any_time') {
      filtered = filtered.filter(b => {
        const pd = b && b.publication_date ? new Date(b.publication_date) : null;
        if (!pd || isNaN(pd.getTime())) return false;
        const year = pd.getFullYear();
        const startOfYear = new Date(now.getFullYear(), 0, 1);
        const endOfYear = new Date(now.getFullYear(), 11, 31, 23, 59, 59, 999);
        if (filters.publication_date_range === 'last_30_days') {
          const past30 = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
          return pd >= past30 && pd <= now;
        }
        if (filters.publication_date_range === 'next_30_days') {
          const next30 = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
          return pd > now && pd <= next30;
        }
        if (filters.publication_date_range === 'next_90_days') {
          const next90 = new Date(now.getTime() + 90 * 24 * 60 * 60 * 1000);
          return pd > now && pd <= next90;
        }
        if (filters.publication_date_range === 'this_year') {
          return pd >= startOfYear && pd <= endOfYear;
        }
        if (filters.publication_date_range === 'next_year') {
          return year === (now.getFullYear() + 1);
        }
        return true;
      });
    }

    if (filters && typeof filters.max_price === 'number') {
      filtered = filtered.filter(b => (typeof b.price === 'number') && b.price <= filters.max_price);
    }
    if (filters && typeof filters.average_rating_min === 'number') {
      filtered = filtered.filter(b => (typeof b.average_rating === 'number') && b.average_rating >= filters.average_rating_min);
    }
    if (filters && filters.free_shipping_only === true) {
      filtered = filtered.filter(b => !!(b && b.is_free_shipping_eligible === true));
    }
    if (filters && filters.age_range) {
      filtered = filtered.filter(b => (b && b.age_range === filters.age_range));
    }
    if (filters && Array.isArray(filters.children_subcategories) && filters.children_subcategories.length > 0) {
      filtered = filtered.filter(b => {
        const arr = Array.isArray(b.children_subcategories) ? b.children_subcategories : [];
        // match any intersection
        return filters.children_subcategories.some(cs => arr.includes(cs));
      });
    }
    if (filters && filters.categoryCode) {
      const target = filters.categoryCode;
      filtered = filtered.filter(b => {
        const rels = maps.filter(m => m && m.bookId === b.id);
        if (rels.length === 0) return false;
        // Direct mapping
        if (rels.some(m => m.categoryCode === target)) return true;
        // Parent/child mapping awareness
        const targetCat = categories.find(c => c && c.code === target);
        if (!targetCat) return false;
        // If any mapping category has parent_code = target (child of target), allow
        return rels.some(m => {
          const cat = categories.find(c => c && c.code === m.categoryCode);
          return cat && cat.parent_code === target;
        });
      });
    }

    // Sorting
    const sortKey = sort || 'relevance';
    const safeNum = (v, d) => (typeof v === 'number' && !isNaN(v) ? v : d);
    const safeDateMs = (v) => { const d = v ? new Date(v) : null; return (d && !isNaN(d.getTime())) ? d.getTime() : 0; };

    if (sortKey === 'price_low_to_high') {
      filtered.sort((a, b) => safeNum(a.price, Infinity) - safeNum(b.price, Infinity));
    } else if (sortKey === 'price_high_to_low') {
      filtered.sort((a, b) => safeNum(b.price, -Infinity) - safeNum(a.price, -Infinity));
    } else if (sortKey === 'rating_high_to_low') {
      filtered.sort((a, b) => safeNum(b.average_rating, 0) - safeNum(a.average_rating, 0));
    } else if (sortKey === 'newest') {
      filtered.sort((a, b) => safeDateMs(b.publication_date) - safeDateMs(a.publication_date));
    } else {
      // relevance fallback: more reviews, then higher rating, then newer
      filtered.sort((a, b) => {
        const r = safeNum(b.review_count, 0) - safeNum(a.review_count, 0);
        if (r !== 0) return r;
        const rr = safeNum(b.average_rating, 0) - safeNum(a.average_rating, 0);
        if (rr !== 0) return rr;
        return safeDateMs(b.publication_date) - safeDateMs(a.publication_date);
      });
    }

    return filtered;
  }

  _applyOfferFilters(offers, filters, sort) {
    let list = Array.isArray(offers) ? offers.slice() : [];
    if (filters && filters.condition) {
      list = list.filter(o => o && o.condition === filters.condition);
    }
    const safeNum = (v, d) => (typeof v === 'number' && !isNaN(v) ? v : d);
    const sortKey = sort || 'price_plus_shipping_lowest';
    if (sortKey === 'price_plus_shipping_lowest') {
      list.sort((a, b) => safeNum(a.total_price, Infinity) - safeNum(b.total_price, Infinity));
    } else if (sortKey === 'price_plus_shipping_highest') {
      list.sort((a, b) => safeNum(b.total_price, -Infinity) - safeNum(a.total_price, -Infinity));
    } else if (sortKey === 'price_only_lowest') {
      list.sort((a, b) => safeNum(a.price, Infinity) - safeNum(b.price, Infinity));
    } else if (sortKey === 'price_only_highest') {
      list.sort((a, b) => safeNum(b.price, -Infinity) - safeNum(a.price, -Infinity));
    }
    return list;
  }

  _updateOrderTotals(order) {
    if (!order) return null;
    const carts = this._getFromStorage('carts');
    const methods = this._getFromStorage('shipping_methods');
    const cart = carts.find(c => c && c.id === order.cartId);
    const cartSubtotal = cart ? (typeof cart.subtotal === 'number' ? cart.subtotal : 0) : 0;
    const cartShipping = cart ? (typeof cart.shipping_total === 'number' ? cart.shipping_total : 0) : 0;
    const method = methods.find(m => m && m.code === order.shipping_method_code);
    const methodCost = method ? (typeof method.cost === 'number' ? method.cost : 0) : 0;
    const totalShipping = Number((cartShipping + methodCost).toFixed(2));
    const sub = Number(cartSubtotal.toFixed(2));
    order.subtotal = sub;
    order.shipping_total = totalShipping;
    order.grand_total = Number((sub + totalShipping).toFixed(2));
    return order;
  }

  // INTERFACES
  getTopCategories() {
    const categories = this._getFromStorage('categories');
    const tops = categories.filter(c => !c || c.parent_code == null ? true : (c.parent_code === null || c.parent_code === undefined));
    // Ensure JSON-serializable clone
    return tops.map(c => ({ code: c.code, name: c.name, parent_code: c.parent_code == null ? null : c.parent_code }));
  }

  getCartSummary() {
    const cartId = localStorage.getItem('active_cart_id') || '';
    if (!cartId) {
      return { cartId: '', item_count: 0, subtotal: 0, shipping_total: 0, grand_total: 0 };
    }
    const carts = this._getFromStorage('carts');
    const cart = carts.find(c => c && c.id === cartId);
    if (!cart) return { cartId: '', item_count: 0, subtotal: 0, shipping_total: 0, grand_total: 0 };
    const cartItems = this._getFromStorage('cart_items').filter(i => i && i.cartId === cartId);
    const item_count = cartItems.reduce((acc, it) => acc + (typeof it.quantity === 'number' ? it.quantity : 0), 0);
    return {
      cartId: cart.id,
      item_count,
      subtotal: typeof cart.subtotal === 'number' ? cart.subtotal : 0,
      shipping_total: typeof cart.shipping_total === 'number' ? cart.shipping_total : 0,
      grand_total: typeof cart.grand_total === 'number' ? cart.grand_total : 0
    };
  }

  getResultsSortOptions(context) {
    const options = [
      { key: 'relevance', label: 'Relevance' },
      { key: 'price_low_to_high', label: 'Price - Low to High' },
      { key: 'price_high_to_low', label: 'Price - High to Low' },
      { key: 'rating_high_to_low', label: 'Customer Rating' },
      { key: 'newest', label: 'Newest Arrivals' }
    ];
    return { options, default: 'relevance' };
  }

  getSearchFilterOptions() {
    return {
      formatOptions: [
        { value: 'paperback', label: 'Paperback' },
        { value: 'hardcover', label: 'Hardcover' },
        { value: 'board_book', label: 'Board Book' }
      ],
      availabilityOptions: [
        { value: 'in_stock', label: 'In Stock' },
        { value: 'pre_order', label: 'Pre-order' }
      ],
      publicationDateRangeOptions: [
        { value: 'any_time', label: 'Any Time' },
        { value: 'last_30_days', label: 'Last 30 days' },
        { value: 'next_30_days', label: 'Next 30 days' },
        { value: 'next_90_days', label: 'Next 90 days' },
        { value: 'this_year', label: 'This year' },
        { value: 'next_year', label: 'Next year' }
      ],
      ratingThresholdOptions: [
        { code: '4_plus', label: '4 stars & up', value: 4.0 },
        { code: '4_5_plus', label: '4.5 stars & up', value: 4.5 },
        { code: '3_plus', label: '3 stars & up', value: 3.0 }
      ],
      priceRange: { min: 0, max: 200, step: 1 },
      freeShippingToggle: { label: 'Free Shipping', defaultValue: false }
    };
  }

  getCategoryFilterOptions(categoryCode) {
    // categoryCode is accepted but the filter options are same except children-specific extras
    return {
      formatOptions: [
        { value: 'paperback', label: 'Paperback' },
        { value: 'hardcover', label: 'Hardcover' },
        { value: 'board_book', label: 'Board Book' }
      ],
      availabilityOptions: [
        { value: 'in_stock', label: 'In Stock' },
        { value: 'pre_order', label: 'Pre-order' }
      ],
      publicationDateRangeOptions: [
        { value: 'any_time', label: 'Any Time' },
        { value: 'last_30_days', label: 'Last 30 days' },
        { value: 'next_30_days', label: 'Next 30 days' },
        { value: 'next_90_days', label: 'Next 90 days' },
        { value: 'this_year', label: 'This year' },
        { value: 'next_year', label: 'Next year' }
      ],
      ratingThresholdOptions: [
        { code: '4_plus', label: '4 stars & up', value: 4.0 },
        { code: '4_5_plus', label: '4.5 stars & up', value: 4.5 },
        { code: '3_plus', label: '3 stars & up', value: 3.0 }
      ],
      priceRange: { min: 0, max: 200, step: 1 },
      freeShippingToggle: { label: 'Free Shipping', defaultValue: false },
      ageRangeOptions: ['ages_0_2','ages_3_5','ages_6_8','ages_9_12','teens','adults'],
      childrenSubcategoryOptions: ['picture_books','board_books']
    };
  }

  searchBooks(query, filters, sort, page, page_size) {
    const allBooks = this._getFromStorage('books');
    const authors = this._getFromStorage('authors');
    // Build combined filters object
    const f = Object.assign({}, filters || {}, { query: query != null ? String(query) : '' });
    const filtered = this._applySearchFilters(allBooks, f, sort || 'relevance');

    // Pagination
    const p = typeof page === 'number' && page > 0 ? page : 1;
    const ps = typeof page_size === 'number' && page_size > 0 ? page_size : 24;
    const start = (p - 1) * ps;
    const end = start + ps;
    const pageItems = filtered.slice(start, end);

    const results = pageItems.map(b => {
      const author = authors.find(a => a && a.id === b.authorId);
      const badges = [];
      if (b && b.is_free_shipping_eligible) badges.push('free_shipping');
      if (b && b.availability === 'pre_order') badges.push('pre_order');
      if ((b && typeof b.average_rating === 'number') && b.average_rating >= 4.7) badges.push('top_rated');
      return {
        book_id: b.id,
        title: b.title,
        author_name: author ? author.name : '',
        format: b.format,
        price: b.price,
        availability: b.availability,
        publication_date: b.publication_date,
        is_free_shipping_eligible: !!b.is_free_shipping_eligible,
        average_rating: b.average_rating,
        review_count: b.review_count,
        image_url: b.image_url || '',
        badges: badges
      };
    });

    return {
      results,
      pagination: {
        page: p,
        page_size: ps,
        total_results: filtered.length,
        has_more: end < filtered.length
      }
    };
  }

  listCategoryBooks(categoryCode, filters, sort, page, page_size) {
    const maps = this._getFromStorage('book_category_maps');
    const categories = this._getFromStorage('categories');
    const books = this._getFromStorage('books');

    // Determine books in the category or its direct children
    const inCatIds = new Set();
    for (const m of maps) {
      if (!m) continue;
      if (m.categoryCode === categoryCode) {
        inCatIds.add(m.bookId);
      } else {
        const cat = categories.find(c => c && c.code === m.categoryCode);
        if (cat && cat.parent_code === categoryCode) {
          inCatIds.add(m.bookId);
        }
      }
    }
    // If browsing a top-level category (no parent), include all books; otherwise, use mapped books
    const targetCat = categories.find(c => c && c.code === categoryCode) || null;
    let catBooks = (targetCat && (targetCat.parent_code == null)) ? books.slice() : books.filter(b => inCatIds.has(b.id));

    const f = Object.assign({}, filters || {}, ((targetCat && (targetCat.parent_code == null)) ? {} : { categoryCode }));
    const filtered = this._applySearchFilters(catBooks, f, sort || 'relevance');

    // Pagination
    const p = typeof page === 'number' && page > 0 ? page : 1;
    const ps = typeof page_size === 'number' && page_size > 0 ? page_size : 24;
    const start = (p - 1) * ps;
    const end = start + ps;
    const authors = this._getFromStorage('authors');

    const results = filtered.slice(start, end).map(b => {
      const author = authors.find(a => a && a.id === b.authorId);
      return {
        book_id: b.id,
        title: b.title,
        author_name: author ? author.name : '',
        format: b.format,
        price: b.price,
        availability: b.availability,
        publication_date: b.publication_date,
        is_free_shipping_eligible: !!b.is_free_shipping_eligible,
        average_rating: b.average_rating,
        review_count: b.review_count,
        image_url: b.image_url || ''
      };
    });

    return {
      results,
      pagination: {
        page: p,
        page_size: ps,
        total_results: filtered.length,
        has_more: end < filtered.length
      }
    };
  }

  getCategoryBreadcrumb(categoryCode) {
    const cats = this._getFromStorage('categories');
    const path = [];
    const seen = new Set();
    let cur = cats.find(c => c && c.code === categoryCode) || null;
    // climb to root
    while (cur && !seen.has(cur.code)) {
      path.unshift({ code: cur.code, name: cur.name });
      seen.add(cur.code);
      if (cur.parent_code == null) break;
      cur = cats.find(c => c && c.code === cur.parent_code) || null;
    }
    return path;
  }

  getProductBreadcrumb(bookId) {
    const maps = this._getFromStorage('book_category_maps');
    const categories = this._getFromStorage('categories');
    const rels = maps.filter(m => m && m.bookId === bookId);
    if (rels.length === 0) return [];
    // Prefer children > science_fiction > mystery_thriller > books fallback
    const preferredOrder = ['children','science_fiction','mystery_thriller','books'];
    let chosen = null;
    for (const pref of preferredOrder) {
      const found = rels.find(m => m.categoryCode === pref);
      if (found) { chosen = found.categoryCode; break; }
    }
    if (!chosen) { chosen = rels[0].categoryCode; }
    return this.getCategoryBreadcrumb(chosen);
  }

  getProductDetails(bookId) {
    const books = this._getFromStorage('books');
    const authors = this._getFromStorage('authors');
    const maps = this._getFromStorage('book_category_maps');
    const categories = this._getFromStorage('categories');
    const offers = this._getFromStorage('marketplace_offers');

    const b = books.find(x => x && x.id === bookId);
    if (!b) return null;
    const author = authors.find(a => a && a.id === b.authorId) || null;
    const rels = maps.filter(m => m && m.bookId === b.id);
    const cats = rels.map(m => categories.find(c => c && c.code === m.categoryCode)).filter(Boolean).map(c => ({ code: c.code, name: c.name }));
    const marketplace_offers_available = offers.some(o => o && o.bookId === b.id);

    return {
      book_id: b.id,
      title: b.title,
      author_id: b.authorId || '',
      author_name: author ? author.name : '',
      format: b.format,
      price: b.price,
      availability: b.availability,
      publication_date: b.publication_date,
      is_free_shipping_eligible: !!b.is_free_shipping_eligible,
      average_rating: b.average_rating,
      review_count: b.review_count,
      isbn_13: b.isbn_13 || '',
      image_url: b.image_url || '',
      description: b.description || '',
      categories: cats,
      marketplace_offers_available
    };
  }

  getOfferFilterOptions(bookId) {
    return {
      conditionOptions: ['new','like_new','very_good','good','acceptable'],
      sortOptions: [
        { key: 'price_plus_shipping_lowest', label: 'Price + Shipping: Lowest' },
        { key: 'price_plus_shipping_highest', label: 'Price + Shipping: Highest' },
        { key: 'price_only_lowest', label: 'Price Only: Lowest' },
        { key: 'price_only_highest', label: 'Price Only: Highest' }
      ],
      defaultSort: 'price_plus_shipping_lowest'
    };
  }

  getMarketplaceOffers(bookId, filters, sort, page, page_size) {
    const all = this._getFromStorage('marketplace_offers').filter(o => o && o.bookId === bookId);
    const sellers = this._getFromStorage('sellers');
    const filtered = this._applyOfferFilters(all, filters || {}, sort || 'price_plus_shipping_lowest');

    const p = typeof page === 'number' && page > 0 ? page : 1;
    const ps = typeof page_size === 'number' && page_size > 0 ? page_size : 20;
    const start = (p - 1) * ps;
    const end = start + ps;

    const offers = filtered.slice(start, end).map(o => {
      const seller = sellers.find(s => s && s.id === o.sellerId) || null;
      return {
        offer_id: o.id,
        book_id: o.bookId,
        condition: o.condition,
        price: o.price,
        shipping_price: o.shipping_price,
        total_price: o.total_price != null ? o.total_price : Number(((o.price || 0) + (o.shipping_price || 0)).toFixed(2)),
        seller: seller ? { seller_id: seller.id, name: seller.name, rating: seller.rating, ratings_count: seller.ratings_count } : null,
        notes: o.notes || ''
      };
    });

    return {
      offers,
      pagination: {
        page: p,
        page_size: ps,
        total_results: filtered.length,
        has_more: end < filtered.length
      }
    };
  }

  addBookToCart(bookId, quantity) {
    const qty = typeof quantity === 'number' && quantity > 0 ? quantity : 1;
    const books = this._getFromStorage('books');
    const book = books.find(b => b && b.id === bookId);
    if (!book) {
      return { success: false, message: 'Book not found', addedItem: null, cartSummary: this.getCartSummary() };
    }

    const cart = this._getOrCreateCart();
    const items = this._getFromStorage('cart_items');

    // Try to find existing line for same book (store-sold)
    let item = items.find(i => i && i.cartId === cart.id && i.bookId === bookId && !i.offerId);
    if (item) {
      item.quantity += qty;
      item.unit_price = typeof item.unit_price === 'number' ? item.unit_price : (book.price || 0);
      item.unit_shipping_price = typeof item.unit_shipping_price === 'number' ? item.unit_shipping_price : 0;
      item.is_preorder = (book.availability === 'pre_order');
    } else {
      item = {
        id: this._generateId('cartItem'),
        cartId: cart.id,
        bookId: bookId,
        offerId: null,
        unit_price: (typeof book.price === 'number' ? book.price : 0),
        unit_shipping_price: 0,
        quantity: qty,
        line_subtotal: 0,
        line_shipping_total: 0,
        is_preorder: (book.availability === 'pre_order')
      };
      items.push(item);
    }

    this._saveToStorage('cart_items', items);
    const updatedCart = this._recalculateCartTotals(cart.id);

    const addedItem = {
      cart_item_id: item.id,
      book_id: item.bookId,
      quantity: item.quantity,
      is_preorder: item.is_preorder,
      unit_price: item.unit_price,
      unit_shipping_price: item.unit_shipping_price
    };

    return {
      success: true,
      message: 'Added to cart',
      addedItem,
      cartSummary: {
        cartId: updatedCart.id,
        item_count: this._getFromStorage('cart_items').filter(i => i && i.cartId === updatedCart.id).reduce((a, it) => a + (it.quantity || 0), 0),
        subtotal: updatedCart.subtotal,
        shipping_total: updatedCart.shipping_total,
        grand_total: updatedCart.grand_total
      }
    };
  }

  addOfferToCart(offerId, quantity) {
    const qty = typeof quantity === 'number' && quantity > 0 ? quantity : 1;
    const offers = this._getFromStorage('marketplace_offers');
    const offer = offers.find(o => o && o.id === offerId);
    if (!offer) {
      return { success: false, message: 'Offer not found', addedItem: null, cartSummary: this.getCartSummary() };
    }

    const cart = this._getOrCreateCart();
    const items = this._getFromStorage('cart_items');

    // Try to find existing line for same offer
    let item = items.find(i => i && i.cartId === cart.id && i.offerId === offerId);
    if (item) {
      item.quantity += qty;
      item.unit_price = (typeof item.unit_price === 'number') ? item.unit_price : (offer.price || 0);
      item.unit_shipping_price = (typeof item.unit_shipping_price === 'number') ? item.unit_shipping_price : (offer.shipping_price || 0);
    } else {
      item = {
        id: this._generateId('cartItem'),
        cartId: cart.id,
        bookId: offer.bookId,
        offerId: offerId,
        unit_price: (typeof offer.price === 'number' ? offer.price : 0),
        unit_shipping_price: (typeof offer.shipping_price === 'number' ? offer.shipping_price : 0),
        quantity: qty,
        line_subtotal: 0,
        line_shipping_total: 0,
        is_preorder: false
      };
      items.push(item);
    }

    this._saveToStorage('cart_items', items);
    const updatedCart = this._recalculateCartTotals(cart.id);

    const addedItem = {
      cart_item_id: item.id,
      offer_id: item.offerId,
      book_id: item.bookId,
      quantity: item.quantity,
      is_preorder: item.is_preorder,
      unit_price: item.unit_price,
      unit_shipping_price: item.unit_shipping_price
    };

    return {
      success: true,
      message: 'Added to cart',
      addedItem,
      cartSummary: {
        cartId: updatedCart.id,
        item_count: this._getFromStorage('cart_items').filter(i => i && i.cartId === updatedCart.id).reduce((a, it) => a + (it.quantity || 0), 0),
        subtotal: updatedCart.subtotal,
        shipping_total: updatedCart.shipping_total,
        grand_total: updatedCart.grand_total
      }
    };
  }

  getCart() {
    const cartId = localStorage.getItem('active_cart_id') || '';
    if (!cartId) {
      return { cartId: '', createdAt: '', items: [], totals: { subtotal: 0, shipping_total: 0, grand_total: 0 }, item_count: 0 };
    }
    const carts = this._getFromStorage('carts');
    const items = this._getFromStorage('cart_items').filter(i => i && i.cartId === cartId);
    const books = this._getFromStorage('books');
    const authors = this._getFromStorage('authors');
    const offers = this._getFromStorage('marketplace_offers');

    const cart = carts.find(c => c && c.id === cartId);
    if (!cart) {
      return { cartId: '', createdAt: '', items: [], totals: { subtotal: 0, shipping_total: 0, grand_total: 0 }, item_count: 0 };
    }

    const resultItems = items.map(it => {
      const book = books.find(b => b && b.id === it.bookId) || null;
      const author = book ? (authors.find(a => a && a.id === book.authorId) || null) : null;
      const offer = it.offerId ? (offers.find(o => o && o.id === it.offerId) || null) : null;
      return {
        cart_item_id: it.id,
        book_id: it.bookId,
        title: book ? book.title : '',
        author_name: author ? author.name : '',
        format: book ? book.format : null,
        is_marketplace_offer: !!it.offerId,
        offer_id: it.offerId || null,
        offer_condition: offer ? offer.condition : null,
        is_preorder: !!it.is_preorder,
        unit_price: typeof it.unit_price === 'number' ? it.unit_price : 0,
        unit_shipping_price: typeof it.unit_shipping_price === 'number' ? it.unit_shipping_price : 0,
        quantity: typeof it.quantity === 'number' ? it.quantity : 0,
        line_subtotal: typeof it.line_subtotal === 'number' ? it.line_subtotal : 0,
        line_shipping_total: typeof it.line_shipping_total === 'number' ? it.line_shipping_total : 0
      };
    });

    const item_count = resultItems.reduce((acc, it) => acc + (it.quantity || 0), 0);

    return {
      cartId: cart.id,
      createdAt: cart.createdAt,
      items: resultItems,
      totals: {
        subtotal: typeof cart.subtotal === 'number' ? cart.subtotal : 0,
        shipping_total: typeof cart.shipping_total === 'number' ? cart.shipping_total : 0,
        grand_total: typeof cart.grand_total === 'number' ? cart.grand_total : 0
      },
      item_count
    };
  }

  updateCartItemQuantity(cartItemId, quantity) {
    const qty = typeof quantity === 'number' ? quantity : 0;
    const items = this._getFromStorage('cart_items');
    const item = items.find(i => i && i.id === cartItemId);
    if (!item) {
      return { success: false, message: 'Cart item not found', cart: { cartId: '', item_count: 0, totals: { subtotal: 0, shipping_total: 0, grand_total: 0 } } };
    }
    if (qty <= 0) {
      // remove item
      const idx = items.findIndex(i => i && i.id === cartItemId);
      if (idx >= 0) items.splice(idx, 1);
      this._saveToStorage('cart_items', items);
    } else {
      item.quantity = qty;
      this._saveToStorage('cart_items', items);
    }
    const updatedCart = this._recalculateCartTotals(item.cartId);
    const cartItems = this._getFromStorage('cart_items').filter(i => i && i.cartId === item.cartId);
    const item_count = cartItems.reduce((acc, it) => acc + (it.quantity || 0), 0);
    return {
      success: true,
      message: 'Cart updated',
      cart: {
        cartId: updatedCart ? updatedCart.id : '',
        item_count,
        totals: {
          subtotal: updatedCart ? updatedCart.subtotal : 0,
          shipping_total: updatedCart ? updatedCart.shipping_total : 0,
          grand_total: updatedCart ? updatedCart.grand_total : 0
        }
      }
    };
  }

  removeCartItem(cartItemId) {
    const items = this._getFromStorage('cart_items');
    const idx = items.findIndex(i => i && i.id === cartItemId);
    let cartId = '';
    if (idx >= 0) {
      cartId = items[idx].cartId;
      items.splice(idx, 1);
      this._saveToStorage('cart_items', items);
      this._recalculateCartTotals(cartId);
    }
    const summary = this.getCartSummary();
    return {
      success: idx >= 0,
      message: idx >= 0 ? 'Item removed' : 'Item not found',
      cartSummary: summary
    };
  }

  startGuestCheckout() {
    const cart = this._getOrCreateCart();
    // create new order linked to cart
    const orders = this._getFromStorage('orders');
    const order = {
      id: this._generateId('order'),
      cartId: cart.id,
      status: 'checkout_started',
      checkout_mode: 'guest',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      subtotal: cart.subtotal || 0,
      shipping_total: cart.shipping_total || 0,
      grand_total: (cart.grand_total || ((cart.subtotal || 0) + (cart.shipping_total || 0)))
    };
    orders.push(order);
    this._saveToStorage('orders', orders);
    localStorage.setItem('active_order_id', order.id);

    return {
      order: {
        order_id: order.id,
        status: order.status,
        checkout_mode: order.checkout_mode,
        cartId: order.cartId,
        subtotal: order.subtotal,
        shipping_total: order.shipping_total,
        grand_total: order.grand_total
      }
    };
  }

  getCheckoutState() {
    const order = this._getActiveOrder();
    if (!order) return { order: null };
    return {
      order: {
        order_id: order.id,
        status: order.status,
        checkout_mode: order.checkout_mode,
        shipping_first_name: order.shipping_first_name || '',
        shipping_last_name: order.shipping_last_name || '',
        shipping_address1: order.shipping_address1 || '',
        shipping_address2: order.shipping_address2 || '',
        shipping_city: order.shipping_city || '',
        shipping_state: order.shipping_state || '',
        shipping_postal_code: order.shipping_postal_code || '',
        email: order.email || '',
        phone: order.phone || '',
        shipping_method_code: order.shipping_method_code || null,
        subtotal: typeof order.subtotal === 'number' ? order.subtotal : 0,
        shipping_total: typeof order.shipping_total === 'number' ? order.shipping_total : 0,
        grand_total: typeof order.grand_total === 'number' ? order.grand_total : 0
      }
    };
  }

  submitShippingInfo(shipping) {
    const orders = this._getFromStorage('orders');
    let order = this._getActiveOrder();
    if (!order) {
      // If no active order, start a new one.
      const started = this.startGuestCheckout();
      order = orders.find(o => o && o.id === (started && started.order ? started.order.order_id : '')) || null;
    }
    if (!order) return { order: null };

    order.shipping_first_name = (shipping && shipping.first_name) || '';
    order.shipping_last_name = (shipping && shipping.last_name) || '';
    order.shipping_address1 = (shipping && shipping.address1) || '';
    order.shipping_address2 = (shipping && shipping.address2) || '';
    order.shipping_city = (shipping && shipping.city) || '';
    order.shipping_state = (shipping && shipping.state) || '';
    order.shipping_postal_code = (shipping && shipping.postal_code) || '';
    order.email = (shipping && shipping.email) || '';
    order.phone = (shipping && shipping.phone) || '';
    order.status = 'shipping_info_provided';
    order.updatedAt = new Date().toISOString();

    this._saveToStorage('orders', orders);

    return {
      order: {
        order_id: order.id,
        status: order.status,
        shipping_first_name: order.shipping_first_name,
        shipping_last_name: order.shipping_last_name,
        shipping_address1: order.shipping_address1,
        shipping_address2: order.shipping_address2 || '',
        shipping_city: order.shipping_city,
        shipping_state: order.shipping_state,
        shipping_postal_code: order.shipping_postal_code,
        email: order.email,
        phone: order.phone
      }
    };
  }

  getAvailableShippingMethods() {
    // Return from storage, ensure structure
    const methods = this._getFromStorage('shipping_methods');
    return methods.map(m => ({
      code: m.code,
      name: m.name,
      cost: m.cost,
      estimated_days_min: m.estimated_days_min,
      estimated_days_max: m.estimated_days_max
    }));
  }

  selectShippingMethod(shippingMethodCode) {
    const orders = this._getFromStorage('orders');
    const methods = this._getFromStorage('shipping_methods');
    const method = methods.find(m => m && m.code === shippingMethodCode);
    let order = this._getActiveOrder();
    if (!order) {
      // Start checkout if needed
      const started = this.startGuestCheckout();
      order = orders.find(o => o && o.id === (started && started.order ? started.order.order_id : '')) || null;
    }
    if (!order) return { order: null };

    order.shipping_method_code = method ? method.code : null;
    order.status = 'shipping_selected';
    order.updatedAt = new Date().toISOString();
    this._updateOrderTotals(order);

    this._saveToStorage('orders', orders);

    return {
      order: {
        order_id: order.id,
        status: order.status,
        shipping_method_code: order.shipping_method_code || null,
        subtotal: typeof order.subtotal === 'number' ? order.subtotal : 0,
        shipping_total: typeof order.shipping_total === 'number' ? order.shipping_total : 0,
        grand_total: typeof order.grand_total === 'number' ? order.grand_total : 0
      }
    };
  }

  continueToPayment() {
    const orders = this._getFromStorage('orders');
    let order = this._getActiveOrder();
    if (!order) {
      const started = this.startGuestCheckout();
      order = orders.find(o => o && o.id === (started && started.order ? started.order.order_id : '')) || null;
    }
    if (!order) return { order: null };
    order.status = 'payment_pending';
    order.updatedAt = new Date().toISOString();
    this._saveToStorage('orders', orders);
    return { order: { order_id: order.id, status: order.status } };
  }
}

// Export block (REQUIRED - do not omit)
if (typeof window !== 'undefined') {
  window.BusinessLogic = BusinessLogic;
  window.WebsiteSDK = new BusinessLogic();
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = BusinessLogic;
}
