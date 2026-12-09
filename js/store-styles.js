/**
 * Online store — ready-made styles ("Store look" in the store manager).
 * Used by the store page (index.html) and the store manager (admin.html).
 *
 * Saved in the shop's settings as brand.style / brand.photo (inside tenants.banner_url, like the
 * brand colour). No style saved = "classic" = the store looks exactly as before: nothing is set.
 * A style only sets CSS variables (css/store-styles.css) and loads its font.
 */
(function () {
  const STYLES = [
    { id: 'classic', en: 'Classic', ar: 'كلاسيكي', color: null, font: null,
      demo: { bg: '#edf2f7', head: '#09101d', card: '#ffffff', img: '#f8fafc', r: 14, ir: 10, cover: false } },
    { id: 'restaurant', en: 'Restaurant', ar: 'مطعم', color: '#dc2626', font: 'Rubik:wght@400;500;600;700;800',
      demo: { bg: '#fbf5ee', head: '#1f1410', card: '#ffffff', img: '#f3d9c4', r: 18, ir: 14, cover: true } },
    { id: 'cafe', en: 'Café & sweets', ar: 'مقهى وحلويات', color: '#8b5e3c', font: 'El+Messiri:wght@400;500;600;700',
      demo: { bg: '#f5efe6', head: '#3b2a1e', card: '#fffaf3', img: '#e6d3bd', r: 18, ir: 16, cover: true } },
    { id: 'fashion', en: 'Fashion', ar: 'أزياء', color: '#111111', font: 'Readex+Pro:wght@300;400;500;600;700',
      demo: { bg: '#f7f7f5', head: '#111111', card: '#ffffff', img: '#e5e5e0', r: 6, ir: 4, cover: true, tall: true } },
    { id: 'grocery', en: 'Grocery & market', ar: 'سوبرماركت', color: '#16a34a', font: 'Tajawal:wght@400;500;700;800',
      demo: { bg: '#f1f8f2', head: '#0f3d22', card: '#ffffff', img: '#ffffff', r: 16, ir: 12, cover: false } },
    { id: 'electronics', en: 'Electronics', ar: 'إلكترونيات', color: '#2563eb', font: 'IBM+Plex+Sans+Arabic:wght@400;500;600;700',
      demo: { bg: '#eef2f8', head: '#0b1324', card: '#ffffff', img: '#ffffff', r: 12, ir: 10, cover: false } },
    { id: 'beauty', en: 'Beauty & gifts', ar: 'تجميل وهدايا', color: '#db2777', font: 'Almarai:wght@400;700;800',
      demo: { bg: '#fdf2f7', head: '#4a0d2c', card: '#ffffff', img: '#f9d3e4', r: 22, ir: 18, cover: true } }
  ];
  const PHOTOS = ['fit', 'fill']; // anything else = the style's own choice

  const get = (id) => STYLES.find(s => s.id === id) || null;
  function clean(brand) {
    const b = brand || {};
    const st = get(b.style);
    return { style: st && st.id !== 'classic' ? st.id : null, photo: PHOTOS.includes(b.photo) ? b.photo : null };
  }

  function loadFont(spec) {
    if (!spec || typeof document === 'undefined') return;
    const id = 'rs-style-font-' + spec.split(':')[0].replace(/\W/g, '');
    if (document.getElementById(id)) return;
    const l = document.createElement('link');
    l.id = id; l.rel = 'stylesheet';
    l.href = 'https://fonts.googleapis.com/css2?family=' + spec + '&display=swap';
    document.head.appendChild(l);
  }

  const cacheKey = () => {
    try { return 'rs_store_style_' + (new URLSearchParams(location.search).get('shop') || location.pathname); } catch (e) { return 'rs_store_style'; }
  };

  // Apply a shop's style to the page (root = <html>). Classic / nothing saved removes everything.
  function apply(brand, root) {
    root = root || document.documentElement;
    const c = clean(brand);
    if (c.style) {
      root.setAttribute('data-store-style', c.style);
      loadFont(get(c.style).font);
    } else {
      root.removeAttribute('data-store-style');
    }
    // photo display chosen by the owner wins over the style's default
    if (c.style && c.photo) root.setAttribute('data-store-photo', c.photo);
    else root.removeAttribute('data-store-photo');
    // remembered for the next visit (not from the store manager's preview: that is not saved yet)
    try { if (!/[?&]preview=1/.test(location.search)) localStorage.setItem(cacheKey(), JSON.stringify(c)); } catch (e) { }
    return c;
  }
  // Store page: paint the last known style at once (before the shop's settings arrive), no flash.
  function applyCached() {
    try { const c = JSON.parse(localStorage.getItem(cacheKey()) || 'null'); if (c && c.style) apply(c); } catch (e) { }
  }

  const api = { STYLES, PHOTOS, get, clean, apply, applyCached };
  if (typeof window !== 'undefined') window.StoreStyles = api;
  if (typeof module !== 'undefined') module.exports = api;
})();
