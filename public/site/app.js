(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var state = { menu: [], settings: null, zones: [], cart: {}, token: null, user: null, cat: 'all', diet: 'all', openFolders: {}, view: 'cart', otpSent: false, demoOtp: null, orderType: 'DELIVERY' };
  var inr = function (n) { return '₹' + Math.round(Number(n) * 100) / 100; };

  function store(op, key, val) {
    try {
      if (op === 'get') return window.localStorage.getItem(key);
      if (op === 'set') window.localStorage.setItem(key, val);
      if (op === 'del') window.localStorage.removeItem(key);
    } catch (e) { /* storage may be blocked */ }
    return null;
  }
  function h(tag, attrs, kids) {
    var el = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      if (k === 'class') el.className = attrs[k];
      else if (k === 'text') el.textContent = attrs[k];
      else if (k.indexOf('on') === 0) el.addEventListener(k.slice(2), attrs[k]);
      else if (attrs[k] !== false && attrs[k] != null) el.setAttribute(k, attrs[k]);
    });
    [].concat(kids || []).forEach(function (c) { if (c != null) el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return el;
  }
  function toast(msg) {
    var t = $('toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toast.t); toast.t = setTimeout(function () { t.classList.remove('show'); }, 3200);
  }
  function api(path, opts) {
    opts = opts || {};
    var headers = { 'Content-Type': 'application/json' };
    if (state.token) headers.Authorization = 'Bearer ' + state.token;
    return fetch(path, { method: opts.method || 'GET', headers: headers, body: opts.body ? JSON.stringify(opts.body) : undefined })
      .then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (data) {
          if (!r.ok) {
            if (r.status === 401) logout(true);
            var msg = data.error || data.message || 'Something went wrong';
            if (data.details && data.details.length) msg += ': ' + data.details.map(function (d) { return d.message || d; }).join(', ');
            throw new Error(msg);
          }
          return data;
        });
      });
  }

  /* ---------- menu ---------- */
  function allItems() { return state.menu.reduce(function (a, c) { return a.concat(c.items || []); }, []); }
  function findItem(id) { return allItems().filter(function (i) { return i.id === id; })[0]; }

  function renderDietTabs() {
    var box = $('dietTabs');
    if (!box) return;
    box.textContent = '';
    var items = allItems();
    var nvCount = items.filter(function (i) { return !i.isVeg; }).length;
    var vegCount = items.filter(function (i) { return i.isVeg; }).length;
    var opts = [
      { id: 'all', label: 'All (' + items.length + ')' },
      { id: 'nonveg', label: 'Non-Veg (' + nvCount + ')', cls: 'nv' },
      { id: 'veg', label: 'Veg (' + vegCount + ')', cls: 'veg' }
    ];
    opts.forEach(function (o) {
      box.appendChild(h('button', {
        type: 'button',
        class: (o.cls ? o.cls + ' ' : '') + (state.diet === o.id ? 'on' : ''),
        text: o.label,
        onclick: function () {
          state.diet = o.id;
          if (state.cat !== 'all') {
            var stillValid = state.menu.some(function (c) {
              return c.id === state.cat && (c.items || []).some(function (it) {
                return o.id === 'all' || (o.id === 'veg' ? it.isVeg : !it.isVeg);
              });
            });
            if (!stillValid) state.cat = 'all';
          }
          if (o.id === 'nonveg') {
            state.openFolders['diet:nonveg'] = true;
            openFirstSubFolder('nonveg');
          } else if (o.id === 'veg') {
            state.openFolders['diet:veg'] = true;
            openFirstSubFolder('veg');
          }
          renderDietTabs();
          renderTabs();
          renderMenu();
        }
      }));
    });
  }
  function openFirstSubFolder(dietKey) {
    for (var idx = 0; idx < state.menu.length; idx++) {
      var c = state.menu[idx];
      var hasMatch = (c.items || []).some(function (it) { return dietKey === 'veg' ? it.isVeg : !it.isVeg; });
      if (hasMatch) {
        state.openFolders['sub:' + dietKey + ':' + c.id] = true;
        break;
      }
    }
  }
  function renderTabs() {
    var tabs = $('tabs'); tabs.textContent = '';
    var mk = function (id, label) {
      tabs.appendChild(h('button', { class: state.cat === id ? 'on' : '', text: label, onclick: function () { state.cat = id; renderTabs(); renderMenu(); } }));
    };
    mk('all', 'All Categories');
    state.menu.forEach(function (c) {
      var hasDietItems = (c.items || []).some(function (i) {
        return state.diet === 'all' || (state.diet === 'veg' ? i.isVeg : !i.isVeg);
      });
      if (hasDietItems) mk(c.id, c.name);
    });
  }
  function renderMenu() {
    var box = $('menuBox'); box.textContent = '';
    var q = $('search').value.trim().toLowerCase();
    var forceOpen = Boolean(q) || state.cat !== 'all';
    var dietGroups = [
      { key: 'nonveg', label: 'Non-Veg Menu', badge: 'Non-Veg', cls: 'nv', match: function (i) { return !i.isVeg; } },
      { key: 'veg', label: 'Veg Menu', badge: 'Pure Veg', cls: 'veg', match: function (i) { return i.isVeg; } }
    ].filter(function (g) {
      return state.diet === 'all' || state.diet === g.key;
    });

    var totalShown = 0;
    dietGroups.forEach(function (group) {
      var subFolders = [];
      var groupTotal = 0;
      state.menu.forEach(function (c) {
        if (state.cat !== 'all' && state.cat !== c.id) return;
        var items = (c.items || []).filter(function (i) {
          return group.match(i) && (!q || (i.name + ' ' + (i.description || '') + ' ' + c.name).toLowerCase().indexOf(q) > -1);
        });
        if (!items.length) return;
        groupTotal += items.length;
        totalShown += items.length;
        subFolders.push({ cat: c, items: items });
      });
      if (!subFolders.length) return;

      var dietKey = 'diet:' + group.key;
      var isDietOpen = forceOpen || state.diet === group.key || Boolean(state.openFolders[dietKey]);
      var dietBtn = h('button', {
        type: 'button',
        class: 's-folder-btn',
        'aria-expanded': isDietOpen ? 'true' : 'false',
        onclick: function () {
          state.openFolders[dietKey] = !isDietOpen;
          if (!isDietOpen) openFirstSubFolder(group.key);
          renderMenu();
        }
      }, [
        h('span', { class: 's-folder-title' }, [
          h('span', { text: isDietOpen ? '📂' : '📁' }),
          h('strong', { text: group.label }),
          h('span', { class: 's-badge ' + group.cls, text: group.badge })
        ]),
        h('span', { class: 's-folder-meta', text: subFolders.length + ' folders · ' + groupTotal + ' dishes ' + (isDietOpen ? '▾' : '▸') })
      ]);

      var children = [dietBtn];
      if (isDietOpen) {
        var body = h('div', { class: 's-folder-body' });
        subFolders.forEach(function (sf) {
          var subKey = 'sub:' + group.key + ':' + sf.cat.id;
          var isSubOpen = forceOpen || Boolean(state.openFolders[subKey]);
          var preview = sf.items.slice(0, 3).map(function (it) { return it.name; }).join(', ') + (sf.items.length > 3 ? '…' : '');
          var subBtn = h('button', {
            type: 'button',
            class: 's-sub-btn',
            'aria-expanded': isSubOpen ? 'true' : 'false',
            onclick: function () {
              state.openFolders[subKey] = !isSubOpen;
              renderMenu();
            }
          }, [
            h('span', { class: 's-sub-title' }, [
              h('span', { text: isSubOpen ? '📂' : '📁' }),
              h('strong', { text: sf.cat.name }),
              h('span', { class: 's-sub-preview', text: preview })
            ]),
            h('span', { class: 's-folder-meta', text: sf.items.length + (sf.items.length === 1 ? ' item ' : ' items ') + (isSubOpen ? '▾' : '▸') })
          ]);
          var subKids = [subBtn];
          if (isSubOpen) {
            subKids.push(h('div', { class: 'menu-grid' }, sf.items.map(itemCard)));
          }
          body.appendChild(h('div', { class: 's-sub' + (isSubOpen ? ' open' : '') }, subKids));
        });
        children.push(body);
      }
      box.appendChild(h('div', { class: 's-folder' + (isDietOpen ? ' open' : '') }, children));
    });

    if (!totalShown) box.appendChild(h('p', { class: 'muted', text: 'No dishes found. Try a different search or filter.' }));
  }
  function itemCard(i) {
    var q = state.cart[i.id] || 0;
    var ctl = q
      ? h('div', { class: 'qty' }, [
          h('button', { 'aria-label': 'Remove one ' + i.name, text: '−', onclick: function () { setQty(i.id, q - 1); } }),
          h('span', { text: String(q) }),
          h('button', { 'aria-label': 'Add one ' + i.name, text: '+', onclick: function () { setQty(i.id, q + 1); } })
        ])
      : h('button', { class: 'add', text: 'Add', onclick: function () { setQty(i.id, 1); } });
    var media = i.imageUrl
      ? h('div', { class: 'item-media' }, [
          h('img', {
            class: 'item-img',
            src: i.imageUrl,
            alt: i.name,
            loading: 'lazy',
            onerror: function () {
              if (this.parentElement) this.parentElement.hidden = true;
            }
          })
        ])
      : null;
    return h('div', { class: 'item' }, [
      media,
      h('div', { class: 'item-body' }, [
        h('h4', {}, [h('span', { class: 'dot' + (i.isVeg ? '' : ' nv'), title: i.isVeg ? 'Veg' : 'Non-veg' }), i.name]),
        h('p', { text: i.description || '' }),
        h('div', { class: 'item-foot' }, [
          h('span', { class: 'price', text: inr(i.price) }),
          ctl
        ])
      ])
    ]);
  }
  function setQty(id, q) {
    if (q <= 0) delete state.cart[id]; else state.cart[id] = Math.min(q, 100);
    saveCart(); renderMenu(); updateCount(); if (!$('drawer').hidden) renderDrawer();
  }
  function saveCart() { store('set', 'kaaba_cart', JSON.stringify(state.cart)); }
  function cartLines() {
    return Object.keys(state.cart).map(function (id) { var it = findItem(id); return it ? { item: it, qty: state.cart[id] } : null; }).filter(Boolean);
  }
  function subtotal() { return cartLines().reduce(function (s, l) { return s + Number(l.item.price) * l.qty; }, 0); }
  function updateCount() { $('cartCount').textContent = String(cartLines().reduce(function (s, l) { return s + l.qty; }, 0)); }

  /* ---------- drawer ---------- */
  function openDrawer(view) { state.view = view || 'cart'; $('drawer').hidden = false; $('scrim').hidden = false; renderDrawer(); }
  function closeDrawer() { $('drawer').hidden = true; $('scrim').hidden = true; }
  function renderDrawer() {
    var b = $('dBody'); b.textContent = '';
    var v = state.view;
    $('dTitle').textContent = v === 'login' ? 'Login' : v === 'checkout' ? 'Checkout' : v === 'done' ? 'Order placed' : 'Your order';
    if (v === 'login') return viewLogin(b);
    if (v === 'checkout') return viewCheckout(b);
    if (v === 'done') return viewDone(b);
    viewCart(b);
  }
  function viewCart(b) {
    var lines = cartLines();
    if (!lines.length) { b.appendChild(h('p', { class: 'muted', text: 'Your cart is empty. Add dishes from the menu.' })); return; }
    lines.forEach(function (l) {
      b.appendChild(h('div', { class: 'row' }, [
        h('div', {}, [h('b', { text: l.item.name }), h('div', { class: 'muted', text: inr(l.item.price) + ' each' })]),
        h('div', { class: 'qty' }, [
          h('button', { text: '−', 'aria-label': 'Remove one', onclick: function () { setQty(l.item.id, l.qty - 1); } }),
          h('span', { text: String(l.qty) }),
          h('button', { text: '+', 'aria-label': 'Add one', onclick: function () { setQty(l.item.id, l.qty + 1); } })
        ])
      ]));
    });
    b.appendChild(h('div', { class: 'sum' }, [h('div', { class: 'tot' }, [h('span', { text: 'Subtotal' }), h('span', { text: inr(subtotal()) })])]));
    b.appendChild(h('button', { class: 'btn', style: 'width:100%', text: 'Continue to checkout', onclick: function () { state.view = state.token ? 'checkout' : 'login'; renderDrawer(); } }));
  }
  function viewLogin(b) {
    var phone = h('input', { type: 'tel', id: 'lPhone', placeholder: '10-digit mobile number', autocomplete: 'tel', inputmode: 'numeric' });
    var err = h('div', { class: 'err', role: 'alert' });
    b.appendChild(h('p', { class: 'muted', text: 'Login with your mobile number to place your order.' }));
    b.appendChild(h('label', { text: 'Mobile number' }, [phone]));
    if (!state.otpSent) {
      b.appendChild(h('button', { class: 'btn', style: 'width:100%;margin-top:12px', text: 'Send OTP', onclick: function () {
        err.textContent = '';
        api('/api/auth/send-otp', { method: 'POST', body: { phone: phone.value } }).then(function (r) {
          state.otpSent = true; state.phone = phone.value; state.demoOtp = r.demoMode ? r.demoOtp : null; renderDrawer();
        }).catch(function (e) { err.textContent = e.message; });
      } }));
    } else {
      phone.value = state.phone || ''; phone.readOnly = true;
      var otp = h('input', { type: 'text', inputmode: 'numeric', maxlength: '6', placeholder: 'OTP', autocomplete: 'one-time-code' });
      var name = h('input', { type: 'text', placeholder: 'Your name', autocomplete: 'name' });
      b.appendChild(h('label', { text: 'OTP' }, [otp]));
      b.appendChild(h('label', { text: 'Your name (first time only)' }, [name]));
      if (state.demoOtp) b.appendChild(h('div', { class: 'note', text: 'Demo mode: SMS is not connected yet. Use OTP ' + state.demoOtp + '.' }));
      b.appendChild(h('button', { class: 'btn', style: 'width:100%;margin-top:12px', text: 'Verify and continue', onclick: function () {
        err.textContent = '';
        var body = { phone: state.phone, otp: otp.value }; if (name.value.trim().length > 1) body.name = name.value.trim();
        api('/api/auth/verify-otp', { method: 'POST', body: body }).then(function (r) {
          state.token = r.token; state.user = r.user; store('set', 'kaaba_token', r.token); store('set', 'kaaba_user', JSON.stringify(r.user || {}));
          state.otpSent = false; syncUser(); toast('Logged in'); state.view = cartLines().length ? 'checkout' : 'cart'; renderDrawer();
        }).catch(function (e) { err.textContent = e.message; });
      } }));
      b.appendChild(h('button', { class: 'ghost', style: 'width:100%;margin-top:8px', text: 'Change number', onclick: function () { state.otpSent = false; renderDrawer(); } }));
    }
    b.appendChild(err);
  }
  function viewCheckout(b) {
    var lines = cartLines();
    if (!lines.length) { state.view = 'cart'; return renderDrawer(); }
    var err = h('div', { class: 'err', role: 'alert' });
    var zoneSel = h('select', { id: 'zone' }, state.zones.map(function (z) { return h('option', { value: z.id, text: z.areaName + ' (delivery ' + inr(z.deliveryFee) + ', min ' + inr(z.minOrder) + ')' }); }));
    var line1 = h('input', { type: 'text', placeholder: 'House no, street', autocomplete: 'street-address' });
    var landmark = h('input', { type: 'text', placeholder: 'Landmark (optional)' });
    var area = h('input', { type: 'text', placeholder: 'Area', value: 'Batlagundu' });
    var pin = h('input', { type: 'text', inputmode: 'numeric', maxlength: '6', placeholder: 'Pincode', value: '624202' });
    var notes = h('textarea', { rows: '2', placeholder: 'Notes for the kitchen (optional)' });
    var coupon = h('input', { type: 'text', placeholder: 'Coupon code (optional)' });
    var couponMsg = h('div', { class: 'muted' });
    var sum = h('div', { class: 'sum' });
    var addrBox = h('div');
    var bulk = h('div');

    function zone() { return state.zones.filter(function (z) { return z.id === zoneSel.value; })[0]; }
    function fee() { return state.orderType === 'DELIVERY' && zone() ? Number(zone().deliveryFee) : 0; }
    function paint() {
      sum.textContent = '';
      sum.appendChild(h('div', {}, [h('span', { text: 'Subtotal' }), h('span', { text: inr(subtotal()) })]));
      sum.appendChild(h('div', {}, [h('span', { text: 'Delivery fee' }), h('span', { text: inr(fee()) })]));
      sum.appendChild(h('div', { class: 'tot' }, [h('span', { text: 'Estimated total' }), h('span', { text: inr(subtotal() + fee()) })]));
      addrBox.style.display = state.orderType === 'DELIVERY' ? '' : 'none';
    }
    var seg = h('div', { class: 'seg' }, [['DELIVERY', 'Delivery'], ['PICKUP', 'Pickup']].map(function (o) {
      return h('button', { class: state.orderType === o[0] ? 'on' : '', text: o[1], onclick: function (e) {
        state.orderType = o[0]; [].forEach.call(seg.children, function (c) { c.classList.remove('on'); }); e.target.classList.add('on'); paint();
      } });
    }));
    b.appendChild(h('p', { class: 'muted', text: 'Hi ' + ((state.user && state.user.name) || 'there') + ' (' + ((state.user && state.user.phone) || '') + ')' }));
    b.appendChild(h('label', { text: 'Order type' }, [seg]));
    addrBox.appendChild(h('label', { text: 'Delivery zone' }, [zoneSel]));
    addrBox.appendChild(h('label', { text: 'Address' }, [line1]));
    addrBox.appendChild(landmark); addrBox.appendChild(area); addrBox.appendChild(pin);
    b.appendChild(addrBox);
    b.appendChild(h('label', { text: 'Coupon' }, [coupon, couponMsg]));
    b.appendChild(h('button', { class: 'ghost', style: 'margin-top:6px', text: 'Check coupon', onclick: function () {
      if (!coupon.value.trim()) return;
      api('/api/coupons/validate', { method: 'POST', body: { code: coupon.value.trim(), subtotal: subtotal() } })
        .then(function () { couponMsg.className = 'ok'; couponMsg.textContent = 'Coupon is valid. The discount is applied when you place the order.'; })
        .catch(function (e) { couponMsg.className = 'err'; couponMsg.textContent = e.message; });
    } }));
    b.appendChild(h('label', { text: 'Notes' }, [notes]));
    b.appendChild(h('div', { class: 'note', text: 'Payment: Cash on delivery or pay at pickup.' }));
    b.appendChild(sum); b.appendChild(bulk);
    b.appendChild(h('button', { class: 'btn', style: 'width:100%', text: 'Place order', onclick: function (e) {
      var btn = e.target; err.textContent = ''; btn.disabled = true;
      var items = lines.map(function (l) { return { menuItemId: l.item.id, qty: l.qty }; });
      var make = state.orderType === 'DELIVERY'
        ? api('/api/addresses', { method: 'POST', body: { line1: line1.value, landmark: landmark.value || null, area: area.value, pincode: pin.value } }).then(function (r) { return (r.address || r).id; })
        : Promise.resolve(null);
      make.then(function (addressId) {
        var body = { orderType: state.orderType, paymentMethod: 'COD', items: items };
        if (addressId) body.addressId = addressId;
        if (state.orderType === 'DELIVERY' && zone()) body.deliveryZoneId = zone().id;
        if (coupon.value.trim()) body.couponCode = coupon.value.trim();
        if (notes.value.trim()) body.notes = notes.value.trim();
        return api('/api/orders', { method: 'POST', body: body });
      }).then(function (r) {
        state.placed = r.order; state.cart = {}; saveCart(); updateCount(); renderMenu(); state.view = 'done'; renderDrawer();
      }).catch(function (e) { err.textContent = e.message; btn.disabled = false; });
    } }));
    b.appendChild(err);
    zoneSel.addEventListener('change', paint); paint();
  }
  function viewDone(b) {
    var o = state.placed || {};
    b.appendChild(h('div', { class: 'done' }, [
      h('h3', { text: 'Thank you!' }),
      h('p', { text: 'Your order ' + (o.orderNumber || '') + ' is placed.' }),
      h('p', { class: 'price', text: o.total != null ? 'Total ' + inr(o.total) + ' (pay on delivery)' : '' }),
      h('p', { class: 'muted', text: 'We will call you on ' + ((state.user && state.user.phone) || 'your number') + ' if we need anything. For quick help call +91 90258 11793.' }),
      h('button', { class: 'btn', text: 'Back to menu', onclick: closeDrawer })
    ]));
  }

  /* ---------- user ---------- */
  function syncUser() { $('userBtn').textContent = state.token ? ((state.user && state.user.name) || 'Logout') + ' · Logout' : 'Login'; }
  function logout(silent) {
    state.token = null; state.user = null; store('del', 'kaaba_token'); store('del', 'kaaba_user'); syncUser();
    if (!silent) toast('Logged out');
  }

  /* ---------- init ---------- */
  function init() {
    state.token = store('get', 'kaaba_token');
    try { state.user = JSON.parse(store('get', 'kaaba_user') || 'null'); } catch (e) { state.user = null; }
    try { state.cart = JSON.parse(store('get', 'kaaba_cart') || '{}') || {}; } catch (e) { state.cart = {}; }
    syncUser(); updateCount();
    $('cartBtn').onclick = function () { openDrawer('cart'); };
    $('dClose').onclick = closeDrawer; $('scrim').onclick = closeDrawer;
    $('userBtn').onclick = function () { if (state.token) logout(); else openDrawer('login'); };
    $('search').addEventListener('input', renderMenu);
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeDrawer(); });

    api('/api/menu').then(function (r) {
      state.menu = r.categories || []; $('stItems').textContent = String(allItems().length);
      Object.keys(state.cart).forEach(function (id) { if (!findItem(id)) delete state.cart[id]; });
      state.openFolders['diet:nonveg'] = true;
      openFirstSubFolder('nonveg');
      updateCount(); renderDietTabs(); renderTabs(); renderMenu();
    }).catch(function (e) { $('menuBox').textContent = ''; $('menuBox').appendChild(h('p', { class: 'err', text: 'Could not load the menu: ' + e.message + '. Please call +91 90258 11793 to order.' })); });

    api('/api/settings/public').then(function (s) {
      state.settings = s; $('stOpen').textContent = s.openTime; $('stClose').textContent = s.closeTime;
      $('openLine').textContent = 'Open daily ' + s.openTime + ' to ' + s.closeTime;
      if (!s.isCurrentlyOpenNow && s.closedReason) { var c = $('closed'); c.textContent = s.closedReason; c.hidden = false; }
    }).catch(function () {});
    api('/api/delivery-zones').then(function (r) { state.zones = r.deliveryZones || []; }).catch(function () {});
  }
  init();
})();
