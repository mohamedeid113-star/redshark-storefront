/* ================================================================
   Red Shark Online Store — location pin + live order status page
   ----------------------------------------------------------------
   • Location pin (shop setting "map_pin": off / optional / required, off by default):
     a "📍 Pin my location" button under the delivery address opens a map; the customer uses
     their current location or drags the pin. The Google Maps link is added to the end of the
     delivery address text, so every POS version receives and prints it (no new database field).
   • Status page: <store link>&track=<order number> shows the shop's logo, the order number and
     a progress bar (received → preparing → on the way → delivered), refreshed automatically.
     It shows the order's status only, never the customer's name, phone or address.
   Leaflet (vendor/leaflet, BSD-2) is loaded only when the map is opened.
   ================================================================ */
const StoreX = (() => {
  let _mode = 'off';          // off | optional | required
  let _ar = true;
  let _shopKey = '';
  let _pin = null;            // { lat, lng }
  const DEFAULT_CENTER = [33.8938, 35.5018]; // Beirut

  const t = (ar, en) => (_ar ? ar : en);
  const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  // ── Location pin ─────────────────────────────────────────────
  function configure(opts) {
    _mode = ['optional', 'required'].includes(opts.mode) ? opts.mode : 'off';
    _ar = !!opts.ar;
    _shopKey = String(opts.shopKey || '');
    try { const p = JSON.parse(localStorage.getItem('rs_sf_pin_' + _shopKey) || 'null'); if (p && isFinite(p.lat) && isFinite(p.lng)) _pin = p; } catch (e) { }
    _rows();
  }
  function setLang(ar) { _ar = !!ar; _rows(); }
  function _rows() {
    ['side', 'modal'].forEach(p => {
      const addr = document.getElementById(p + '-checkout-address');
      if (!addr) return;
      let row = document.getElementById(p + '-pin-row');
      if (_mode === 'off') { if (row) row.remove(); return; }
      if (!row) {
        row = document.createElement('div');
        row.id = p + '-pin-row';
        row.className = 'sfx-pin-row';
        addr.parentElement.appendChild(row);
      }
      const set = !!_pin;
      row.innerHTML = `<button type="button" class="sfx-pin-btn${set ? ' set' : ''}" onclick="StoreX.openPicker()">
          ${set ? '✅ ' + t('تم تحديد موقعك على الخريطة — تغيير', 'Your location is pinned — change') : '📍 ' + t('حدّد موقعك على الخريطة', 'Pin my location on the map') + (_mode === 'required' ? ' *' : '')}
        </button>${set ? `<button type="button" class="sfx-pin-clear" title="${t('إزالة', 'Remove')}" onclick="StoreX.clearPin()">✕</button>` : ''}`;
    });
  }
  function setPickup(isPickup) {
    ['side', 'modal'].forEach(p => { const r = document.getElementById(p + '-pin-row'); if (r) r.style.display = isPickup ? 'none' : ''; });
  }
  function clearPin() {
    _pin = null;
    try { localStorage.removeItem('rs_sf_pin_' + _shopKey); } catch (e) { }
    _rows();
  }
  const pinLink = () => _pin ? `https://maps.google.com/?q=${_pin.lat.toFixed(6)},${_pin.lng.toFixed(6)}` : '';

  // The delivery address as sent to the shop: typed text + map link (max 300 characters kept)
  function withPin(address, isPickup) {
    if (_mode === 'off' || isPickup || !_pin) return address;
    const link = pinLink();
    let text = String(address || '').trim();
    const room = 300 - link.length - 4;
    if (text.length > room) text = text.slice(0, room - 1) + '…';
    return `${text} 📍 ${link}`.trim();
  }
  function blockReason(isPickup) {
    if (_mode === 'required' && !isPickup && !_pin) return t('يرجى تحديد موقعك على الخريطة قبل إرسال الطلب.', 'Please pin your location on the map before sending the order.');
    return '';
  }

  let _leaflet = null;
  function _loadLeaflet() {
    if (window.L && window.L.map) return Promise.resolve(window.L);
    if (_leaflet) return _leaflet;
    _leaflet = new Promise((resolve, reject) => {
      const css = document.createElement('link');
      css.rel = 'stylesheet'; css.href = 'vendor/leaflet/leaflet.css';
      document.head.appendChild(css);
      const s = document.createElement('script');
      s.src = 'vendor/leaflet/leaflet.min.js';
      s.onload = () => resolve(window.L);
      s.onerror = () => { _leaflet = null; reject(new Error('map')); };
      document.head.appendChild(s);
    });
    return _leaflet;
  }

  let _map = null, _marker = null, _draft = null;
  async function openPicker() {
    let ov = document.getElementById('sfx-map-overlay');
    if (!ov) {
      ov = document.createElement('div');
      ov.id = 'sfx-map-overlay';
      ov.className = 'sfx-overlay';
      document.body.appendChild(ov);
    }
    ov.innerHTML = `<div class="sfx-sheet" dir="${_ar ? 'rtl' : 'ltr'}">
        <div class="sfx-head"><strong>📍 ${t('حدّد موقع التوصيل', 'Pin the delivery location')}</strong>
          <button type="button" class="sfx-x" onclick="StoreX.closePicker()">✕</button></div>
        <div class="sfx-hint">${t('اضغط "موقعي الحالي" أو حرّك الدبوس إلى باب المبنى.', 'Press "My current location" or move the pin to the building entrance.')}</div>
        <div id="sfx-map" class="sfx-map"><div class="sfx-loading">⏳</div></div>
        <div class="sfx-actions">
          <button type="button" class="sfx-btn ghost" onclick="StoreX.locateMe()">🎯 ${t('موقعي الحالي', 'My current location')}</button>
          <button type="button" class="sfx-btn primary" id="sfx-confirm" onclick="StoreX.confirmPin()">✅ ${t('تأكيد الموقع', 'Confirm location')}</button>
        </div>
        <div id="sfx-map-msg" class="sfx-msg"></div>
      </div>`;
    ov.classList.add('open');
    let L;
    try { L = await _loadLeaflet(); } catch (e) {
      document.getElementById('sfx-map').innerHTML = `<div class="sfx-loading">${t('تعذّر تحميل الخريطة. تحقق من الإنترنت.', 'The map could not load. Check the internet connection.')}</div>`;
      return;
    }
    L.Icon.Default.imagePath = 'vendor/leaflet/images/';
    const el = document.getElementById('sfx-map');
    el.innerHTML = '';
    _draft = _pin ? { ..._pin } : null;
    const start = _draft ? [_draft.lat, _draft.lng] : DEFAULT_CENTER;
    _map = L.map(el, { zoomControl: true, attributionControl: true }).setView(start, _draft ? 17 : 13);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(_map);
    _marker = L.marker(start, { draggable: true }).addTo(_map);
    _marker.on('dragend', () => { const p = _marker.getLatLng(); _draft = { lat: p.lat, lng: p.lng }; });
    _map.on('click', (ev) => { _marker.setLatLng(ev.latlng); _draft = { lat: ev.latlng.lat, lng: ev.latlng.lng }; });
    setTimeout(() => _map && _map.invalidateSize(), 150);
    if (!_draft) locateMe(true);
  }
  function locateMe(quiet) {
    const msg = document.getElementById('sfx-map-msg');
    if (!navigator.geolocation) { if (!quiet && msg) msg.textContent = t('هذا الجهاز لا يدعم تحديد الموقع. حرّك الدبوس يدوياً.', 'This device cannot share its location. Move the pin by hand.'); return; }
    if (msg) msg.textContent = '⏳ ' + t('جارٍ تحديد موقعك…', 'Finding your location…');
    navigator.geolocation.getCurrentPosition((pos) => {
      _draft = { lat: pos.coords.latitude, lng: pos.coords.longitude };
      if (_map && _marker) { _marker.setLatLng([_draft.lat, _draft.lng]); _map.setView([_draft.lat, _draft.lng], 17); }
      if (msg) msg.textContent = t('✓ تم. حرّك الدبوس إذا لزم الأمر.', '✓ Done. Move the pin if needed.');
    }, () => {
      if (msg) msg.textContent = quiet ? t('حرّك الدبوس إلى موقعك ثم اضغط تأكيد.', 'Move the pin to your place, then confirm.')
        : t('لم نتمكن من معرفة موقعك (الإذن مرفوض أو بدون GPS). حرّك الدبوس يدوياً.', 'Your location is not available (permission refused or no GPS). Move the pin by hand.');
    }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 });
  }
  function confirmPin() {
    if (!_draft) {
      const msg = document.getElementById('sfx-map-msg');
      if (msg) msg.textContent = t('اضغط على الخريطة أو حرّك الدبوس لتحديد موقعك.', 'Tap the map or move the pin to your place.');
      return;
    }
    _pin = { lat: Math.round(_draft.lat * 1e6) / 1e6, lng: Math.round(_draft.lng * 1e6) / 1e6 };
    try { localStorage.setItem('rs_sf_pin_' + _shopKey, JSON.stringify(_pin)); } catch (e) { }
    closePicker();
    _rows();
  }
  function closePicker() {
    const ov = document.getElementById('sfx-map-overlay');
    if (ov) ov.classList.remove('open');
    try { if (_map) _map.remove(); } catch (e) { }
    _map = null; _marker = null;
  }

  // ── Live order status page ───────────────────────────────────
  // <store page>?shop=<slug>&track=<order number>
  function trackUrl(orderNumber) {
    try {
      const u = new URL(window.location.href);
      ['track', 'source', 'product', 'cat'].forEach(k => u.searchParams.delete(k));
      u.searchParams.set('track', orderNumber);
      u.hash = '';
      return u.toString();
    } catch (e) { return ''; }
  }
  const STEPS = ['received', 'preparing', 'out_for_delivery', 'completed'];
  let _statusTimer = null;
  async function openStatus(orderNumber, ctx) {
    // ctx: { tenant, api, ar, whatsapp }
    _ar = !!ctx.ar;
    clearInterval(_statusTimer);
    let ov = document.getElementById('sfx-status');
    if (!ov) {
      ov = document.createElement('div');
      ov.id = 'sfx-status';
      ov.className = 'sfx-overlay sfx-status';
      document.body.appendChild(ov);
    }
    ov.classList.add('open');
    const tn = ctx.tenant || {};
    // full address, data image, or same-site path (the shop's own server serves /api/shop/logo)
    const logo = /^(https?:|data:image\/|\/(?!\/))/i.test(String(tn.logo_url || '')) ? tn.logo_url : '';
    const draw = (o, err) => {
      const st = o ? String(o.order_status || 'received') : '';
      const cancelled = st === 'cancelled';
      const idx = Math.max(0, STEPS.indexOf(st));
      const labels = {
        received: t('استلمنا طلبك', 'Order received'),
        preparing: t('قيد التحضير', 'Being prepared'),
        out_for_delivery: t('في الطريق إليك', 'On the way'),
        completed: t('تم التسليم', 'Delivered')
      };
      const icons = { received: '🧾', preparing: '👨‍🍳', out_for_delivery: '🛵', completed: '✅' };
      const head = labels[st] || labels.received;
      const when = o && (o.updated_at || o.created_at) ? new Date(o.updated_at || o.created_at) : null;
      ov.innerHTML = `<div class="sfx-sheet sfx-status-sheet" dir="${_ar ? 'rtl' : 'ltr'}">
          <div class="sfx-status-brand">
            ${logo ? `<img src="${esc(logo)}" alt="">` : '<span class="sfx-status-dot">🛍️</span>'}
            <div><div class="sfx-status-shop">${esc(tn.shop_name || '')}</div>
              <div class="sfx-status-num">${t('طلب رقم', 'Order')} <b><bdi dir="ltr">#${esc(orderNumber)}</bdi></b></div></div>
          </div>
          ${err ? `<div class="sfx-status-err">${esc(err)}</div>` : !o ? '<div class="sfx-loading">⏳</div>' : cancelled ? `
            <div class="sfx-status-cancel">❌ ${t('تم إلغاء هذا الطلب. للاستفسار تواصل مع المتجر.', 'This order was cancelled. Contact the shop for details.')}</div>` : `
            <div class="sfx-status-now">${icons[st] || '🧾'} ${esc(head)}</div>
            <div class="sfx-steps">
              ${STEPS.map((s, i) => `<div class="sfx-step${i < idx ? ' done' : ''}${i === idx ? ' now' : ''}">
                <div class="sfx-step-ico">${icons[s]}</div><div class="sfx-step-lbl">${esc(labels[s])}</div></div>`).join('<div class="sfx-step-bar"></div>')}
            </div>
            ${o && parseFloat(o.total) > 0 ? `<div class="sfx-status-total">${t('المبلغ', 'Total')}: <b>${/^(LBP|LL|L\.L\.?|ل\.ل)$/i.test(String(tn.currency || '').trim()) ? Math.round(parseFloat(o.total) || 0).toLocaleString('en-US') + ' ' + t('ل.ل', 'L.L.') : '$' + (parseFloat(o.total) || 0).toFixed(2)}</b></div>` : ''}`}
          ${when ? `<div class="sfx-status-time">${t('آخر تحديث', 'Last update')}: ${when.toLocaleString(_ar ? 'ar-LB' : 'en-GB', { dateStyle: 'short', timeStyle: 'short' })} · ${t('تتحدث الصفحة تلقائياً', 'this page updates by itself')}</div>` : ''}
          <div class="sfx-actions">
            ${ctx.whatsapp ? `<a class="sfx-btn ghost" href="https://wa.me/${esc(ctx.whatsapp)}?text=${encodeURIComponent(t('مرحباً، بخصوص طلبي رقم ', 'Hello, about my order ') + '#' + orderNumber)}" target="_blank" rel="noopener">💬 ${t('تواصل مع المتجر', 'Contact the shop')}</a>` : ''}
            <button type="button" class="sfx-btn primary" onclick="StoreX.closeStatus()">🛍️ ${t('العودة إلى المتجر', 'Back to the store')}</button>
          </div>
        </div>`;
    };
    draw(null);
    const load = async () => {
      try {
        const url = `${ctx.api.getUrl()}/rest/v1/orders?shop_id=eq.${encodeURIComponent(tn.id)}&or=(order_number.eq.${encodeURIComponent(orderNumber)})&select=order_number,order_status,total,created_at,updated_at&limit=1`;
        const key = ctx.api.getKey && ctx.api.getKey();
        const r = await fetch(url, { headers: key ? { apikey: key, Authorization: 'Bearer ' + key } : {} });
        if (!r.ok) throw new Error('HTTP ' + r.status);
        const list = await r.json();
        const o = Array.isArray(list) ? list.find(x => x && String(x.order_number) === String(orderNumber)) : null;
        if (!o) { draw(null, t('لم نجد هذا الطلب. تأكد من الرابط أو تواصل مع المتجر.', 'This order was not found. Check the link or contact the shop.')); return; }
        draw(o);
        if (['completed', 'cancelled'].includes(o.order_status)) clearInterval(_statusTimer);
      } catch (e) {
        draw(null, t('تعذّر الاتصال الآن. ستتم المحاولة مجدداً تلقائياً.', 'Could not connect right now. It will try again by itself.'));
      }
    };
    await load();
    _statusTimer = setInterval(() => { if (!document.hidden) load(); }, 20000);
  }
  function closeStatus() {
    clearInterval(_statusTimer);
    const ov = document.getElementById('sfx-status');
    if (ov) ov.classList.remove('open');
    try { const u = new URL(window.location.href); if (u.searchParams.has('track')) { u.searchParams.delete('track'); history.replaceState(null, '', u.toString()); } } catch (e) { }
  }

  return { configure, setLang, setPickup, openPicker, closePicker, locateMe, confirmPin, clearPin, withPin, blockReason, pinLink, trackUrl, openStatus, closeStatus };
})();
window.StoreX = StoreX;
