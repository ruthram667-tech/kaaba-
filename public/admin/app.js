(() => {
  const TOKEN_KEY = 'kaaba_admin_token';
  const state = {
    token: localStorage.getItem(TOKEN_KEY) || '',
    admin: null,
    features: {},
    soundEnabled: true,
    socket: null,
    audioCtx: null,
    orders: [],
    categories: [],
    menuItems: [],
    zones: [],
    coupons: [],
    settings: null,
    knownOrderIds: new Set(),
    openFolders: new Set(),
    pollTimer: null,
  };

  const els = {
    loginView: document.getElementById('login-view'),
    appView: document.getElementById('app-view'),
    loginForm: document.getElementById('login-form'),
    loginPhone: document.getElementById('login-phone'),
    loginPassword: document.getElementById('login-password'),
    loginError: document.getElementById('login-error'),
    adminIdentity: document.getElementById('admin-identity'),
    socketBadge: document.getElementById('socket-badge'),
    soundToggleBtn: document.getElementById('sound-toggle-btn'),
    testBuzzerBtn: document.getElementById('test-buzzer-btn'),
    masterShopSwitch: document.getElementById('master-shop-switch'),
    masterShopLabel: document.getElementById('master-shop-label'),
    logoutBtn: document.getElementById('logout-btn'),
    navTabs: document.getElementById('nav-tabs'),
    toast: document.getElementById('toast'),
    ordersDateFilter: document.getElementById('orders-date-filter'),
    refreshOrdersBtn: document.getElementById('refresh-orders-btn'),
    colNew: document.getElementById('col-new'),
    colPreparing: document.getElementById('col-preparing'),
    colOut: document.getElementById('col-out'),
    colDone: document.getElementById('col-done'),
    countNew: document.getElementById('count-new'),
    countPreparing: document.getElementById('count-preparing'),
    countOut: document.getElementById('count-out'),
    countDone: document.getElementById('count-done'),
    categoriesList: document.getElementById('categories-list'),
    menuItemsList: document.getElementById('menu-items-list'),
    menuSearch: document.getElementById('menu-search'),
    expandAllFoldersBtn: document.getElementById('expand-all-folders-btn'),
    collapseAllFoldersBtn: document.getElementById('collapse-all-folders-btn'),
    newCategoryBtn: document.getElementById('new-category-btn'),
    newDishBtn: document.getElementById('new-dish-btn'),
    zonesTableBody: document.getElementById('zones-table-body'),
    newZoneBtn: document.getElementById('new-zone-btn'),
    couponsTableBody: document.getElementById('coupons-table-body'),
    newCouponBtn: document.getElementById('new-coupon-btn'),
    reportDate: document.getElementById('report-date'),
    loadReportBtn: document.getElementById('load-report-btn'),
    reportCards: document.getElementById('report-cards'),
    topDishesBody: document.getElementById('top-dishes-body'),
    settingsForm: document.getElementById('settings-form'),
    setShopOpen: document.getElementById('set-shop-open'),
    setAcceptingOrders: document.getElementById('set-accepting-orders'),
    setOpenTime: document.getElementById('set-open-time'),
    setCloseTime: document.getElementById('set-close-time'),
    setDefaultFee: document.getElementById('set-default-fee'),
    modalBackdrop: document.getElementById('modal-backdrop'),
    modalTitle: document.getElementById('modal-title'),
    modalBody: document.getElementById('modal-body'),
    modalCloseBtn: document.getElementById('modal-close-btn'),
  };

  function escapeHtml(val) {
    if (val === null || val === undefined) return '';
    return String(val)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function todayIST() {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
  }

  function formatINR(num) {
    return `₹${Number(num || 0).toFixed(2)}`;
  }

  function formatTimeIST(iso) {
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }).format(new Date(iso));
  }

  function showToast(msg) {
    els.toast.textContent = msg;
    els.toast.classList.remove('hidden');
    clearTimeout(showToast.timer);
    showToast.timer = setTimeout(() => els.toast.classList.add('hidden'), 3500);
  }

  function unlockAudio() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!state.audioCtx) {
      state.audioCtx = new AudioCtx();
    }
    if (state.audioCtx.state === 'suspended') {
      state.audioCtx.resume().catch(() => {});
    }
    return state.audioCtx;
  }

  function playBuzzer() {
    if (!state.soundEnabled) return;
    const ctx = unlockAudio();
    if (!ctx) return;

    const now = ctx.currentTime;
    // Double kitchen bell / buzzer chime
    [0, 0.25, 0.55].forEach((offset, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = idx === 2 ? 'triangle' : 'square';
      osc.frequency.setValueAtTime(idx === 2 ? 980 : 780, now + offset);
      gain.gain.setValueAtTime(0.001, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.22, now + offset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.2);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + 0.22);
    });
  }

  async function api(path, options = {}) {
    const headers = { ...(options.headers || {}) };
    if (state.token) {
      headers.Authorization = `Bearer ${state.token}`;
    }
    if (options.body && !(options.body instanceof FormData) && !headers['Content-Type']) {
      headers['Content-Type'] = 'application/json';
    }

    const res = await fetch(path, { ...options, headers });
    if (res.status === 401 && path !== '/api/admin/login') {
      logout();
      throw new Error('Session expired. Please login again.');
    }

    const contentType = res.headers.get('content-type') || '';
    const data = contentType.includes('application/json') ? await res.json() : await res.text();
    if (!res.ok) {
      const message =
        typeof data?.error === 'string'
          ? data.error
          : data?.error?.message || `Request failed (${res.status})`;
      throw new Error(message);
    }
    return data;
  }

  function openModal(title, html) {
    els.modalTitle.textContent = title;
    els.modalBody.innerHTML = html;
    els.modalBackdrop.classList.remove('hidden');
  }

  function closeModal() {
    els.modalBackdrop.classList.add('hidden');
    els.modalBody.innerHTML = '';
  }

  function logout() {
    state.token = '';
    state.admin = null;
    localStorage.removeItem(TOKEN_KEY);
    if (state.socket) {
      state.socket.disconnect();
      state.socket = null;
    }
    if (state.pollTimer) {
      clearInterval(state.pollTimer);
      state.pollTimer = null;
    }
    els.appView.classList.add('hidden');
    els.loginView.classList.remove('hidden');
  }

  async function pollNewOrders() {
    try {
      const data = await api('/api/admin/orders?status=NEW');
      const incoming = data.orders || [];
      let foundNew = false;
      for (const order of incoming) {
        if (!state.knownOrderIds.has(order.id)) {
          state.knownOrderIds.add(order.id);
          foundNew = true;
        }
      }
      if (foundNew) {
        playBuzzer();
        showToast('New order received!');
        await loadOrders();
      }
    } catch {
      // Ignore transient polling hiccups; next 10s tick will retry
    }
  }

  function startNewOrderPolling(intervalMs = 10000) {
    if (state.pollTimer) clearInterval(state.pollTimer);
    state.pollTimer = setInterval(pollNewOrders, intervalMs);
  }

  function connectSocket(enableSockets) {
    if (!enableSockets || typeof io !== 'function' || !state.token) {
      els.socketBadge.textContent = 'Polling (10s)';
      els.socketBadge.className = 'badge badge-gold';
      startNewOrderPolling(10000);
      return;
    }
    if (state.socket) state.socket.disconnect();

    let connectErrors = 0;
    state.socket = io({ auth: { token: state.token } });
    state.socket.on('connect', () => {
      connectErrors = 0;
      els.socketBadge.textContent = 'Live Connected';
      els.socketBadge.className = 'badge badge-success';
      startNewOrderPolling(30000);
    });
    state.socket.on('connect_error', () => {
      connectErrors += 1;
      if (connectErrors >= 2) {
        state.socket.disconnect();
        els.socketBadge.textContent = 'Polling (10s)';
        els.socketBadge.className = 'badge badge-gold';
        startNewOrderPolling(10000);
      }
    });
    state.socket.on('disconnect', () => {
      if (connectErrors < 2) {
        els.socketBadge.textContent = 'Reconnecting...';
        els.socketBadge.className = 'badge badge-warning';
      }
    });
    state.socket.on('order:new', (order) => {
      if (!state.knownOrderIds.has(order.id)) {
        state.knownOrderIds.add(order.id);
        playBuzzer();
        showToast(`New Order ${order.orderNumber} (${formatINR(order.total)})`);
      }
      loadOrders();
    });
    state.socket.on('order:updated', () => {
      loadOrders();
    });
  }

  function renderOrderCard(order) {
    const addr = order.addressSnapshot || order.address;
    const addrText = addr
      ? `${escapeHtml(addr.line1)}, ${escapeHtml(addr.area)} (${escapeHtml(addr.pincode)})`
      : order.orderType;

    let actionButtons = '';
    if (order.status === 'NEW') {
      actionButtons += `<button class="btn btn-success btn-sm" data-action="status" data-id="${escapeHtml(order.id)}" data-next="ACCEPTED">Accept</button>`;
      actionButtons += `<button class="btn btn-danger btn-sm" data-action="status" data-id="${escapeHtml(order.id)}" data-next="CANCELLED">Cancel</button>`;
    } else if (order.status === 'ACCEPTED') {
      actionButtons += `<button class="btn btn-primary btn-sm" data-action="status" data-id="${escapeHtml(order.id)}" data-next="PREPARING">Start Preparing</button>`;
      actionButtons += `<button class="btn btn-danger btn-sm" data-action="status" data-id="${escapeHtml(order.id)}" data-next="CANCELLED">Cancel</button>`;
    } else if (order.status === 'PREPARING') {
      actionButtons += `<button class="btn btn-gold btn-sm" data-action="status" data-id="${escapeHtml(order.id)}" data-next="OUT_FOR_DELIVERY">Out for Delivery</button>`;
      actionButtons += `<button class="btn btn-danger btn-sm" data-action="status" data-id="${escapeHtml(order.id)}" data-next="CANCELLED">Cancel</button>`;
    } else if (order.status === 'OUT_FOR_DELIVERY') {
      actionButtons += `<button class="btn btn-success btn-sm" data-action="status" data-id="${escapeHtml(order.id)}" data-next="DELIVERED">Mark Delivered</button>`;
      actionButtons += `<button class="btn btn-danger btn-sm" data-action="status" data-id="${escapeHtml(order.id)}" data-next="CANCELLED">Cancel</button>`;
    }

    actionButtons += `<button class="btn btn-outline btn-sm" data-action="print" data-id="${escapeHtml(order.id)}">Print Bill</button>`;

    const payBadgeClass =
      order.paymentStatus === 'PAID'
        ? 'badge-success'
        : order.paymentStatus === 'FAILED'
          ? 'badge-danger'
          : 'badge-warning';

    const itemsHtml = (order.items || [])
      .map((i) => `<li>${escapeHtml(i.nameSnapshot)} <strong>x${i.qty}</strong> (${formatINR(i.priceSnapshot * i.qty)})</li>`)
      .join('');

    return `
      <div class="order-card status-${escapeHtml(order.status)}">
        <div class="order-top">
          <span class="order-num">${escapeHtml(order.orderNumber)}</span>
          <span class="badge badge-gold">${escapeHtml(order.status)}</span>
        </div>
        <div class="order-meta">
          <div><strong>${escapeHtml(order.user?.name || 'Guest')}</strong> &middot; ${escapeHtml(order.user?.phone || '')}</div>
          <div>${escapeHtml(order.orderType)} &middot; ${escapeHtml(formatTimeIST(order.createdAt))} IST</div>
          <div>${addrText}</div>
          ${order.notes ? `<div><em>Note: ${escapeHtml(order.notes)}</em></div>` : ''}
        </div>
        <ul class="order-items">${itemsHtml}</ul>
        <div class="order-total-row">
          <span>${formatINR(order.total)}</span>
          <span class="badge ${payBadgeClass}">${escapeHtml(order.paymentMethod)} / ${escapeHtml(order.paymentStatus)}</span>
        </div>
        <div class="order-actions">${actionButtons}</div>
      </div>
    `;
  }

  function renderOrdersBoard() {
    const groups = { NEW: [], PREPARING: [], OUT: [], DONE: [] };
    for (const order of state.orders) {
      if (order.status === 'NEW' || order.status === 'ACCEPTED') groups.NEW.push(order);
      else if (order.status === 'PREPARING') groups.PREPARING.push(order);
      else if (order.status === 'OUT_FOR_DELIVERY') groups.OUT.push(order);
      else groups.DONE.push(order);
    }

    els.countNew.textContent = groups.NEW.length;
    els.countPreparing.textContent = groups.PREPARING.length;
    els.countOut.textContent = groups.OUT.length;
    els.countDone.textContent = groups.DONE.length;

    els.colNew.innerHTML = groups.NEW.map(renderOrderCard).join('') || '<p class="muted">No new orders</p>';
    els.colPreparing.innerHTML = groups.PREPARING.map(renderOrderCard).join('') || '<p class="muted">Nothing preparing</p>';
    els.colOut.innerHTML = groups.OUT.map(renderOrderCard).join('') || '<p class="muted">None out for delivery</p>';
    els.colDone.innerHTML = groups.DONE.map(renderOrderCard).join('') || '<p class="muted">No completed orders</p>';
  }

  async function loadOrders() {
    const dateVal = els.ordersDateFilter.value;
    const qs = dateVal ? `?date=${encodeURIComponent(dateVal)}` : '';
    const data = await api(`/api/admin/orders${qs}`);
    const orders = data.orders || [];

    if (state.knownOrderIds.size > 0) {
      const hasBrandNew = orders.some((o) => o.status === 'NEW' && !state.knownOrderIds.has(o.id));
      if (hasBrandNew) playBuzzer();
    }
    orders.forEach((o) => state.knownOrderIds.add(o.id));
    state.orders = orders;
    renderOrdersBoard();
  }

  async function printOrderBill(orderId) {
    try {
      const html = await api(`/api/admin/orders/${encodeURIComponent(orderId)}/bill`);
      const win = window.open('', '_blank', 'width=460,height=720');
      if (!win) {
        showToast('Please allow popups to print bills');
        return;
      }
      win.document.open();
      win.document.write(html.replace(' onclick="window.print()"', ''));
      win.document.close();
      const printBtn = win.document.querySelector('.actions .btn');
      if (printBtn) {
        printBtn.addEventListener('click', () => win.print());
      }
      win.focus();
    } catch (err) {
      showToast(err.message);
    }
  }

  async function loadSettings() {
    const data = await api('/api/admin/settings');
    state.settings = data.settings;
    els.masterShopSwitch.checked = state.settings.isShopOpen;
    els.masterShopLabel.textContent = state.settings.isShopOpen ? 'Shop Open' : 'Shop Closed';
    els.setShopOpen.checked = state.settings.isShopOpen;
    els.setAcceptingOrders.checked = state.settings.acceptingOrders;
    els.setOpenTime.value = state.settings.openTime;
    els.setCloseTime.value = state.settings.closeTime;
    els.setDefaultFee.value = state.settings.defaultDeliveryFee;
  }

  function renderDishCard(item) {
    return `
      <div class="dish-card">
        ${
          item.imageUrl
            ? `<img class="dish-thumb" src="${escapeHtml(item.imageUrl)}" alt="${escapeHtml(item.name)}" loading="lazy" />`
            : `<div class="dish-thumb" style="display:flex;align-items:center;justify-content:center;color:#765c53;font-size:0.8rem;">No Photo</div>`
        }
        <div class="dish-body">
          <div class="dish-title-row">
            <span>${escapeHtml(item.name)}</span>
            <span>${formatINR(item.price)}</span>
          </div>
          <div class="muted">${escapeHtml(item.category?.name || '')} &middot; ${item.isVeg ? 'VEG' : 'NON-VEG'}</div>
          <div class="muted">${escapeHtml(item.description || '')}</div>
          <div>
            <span class="badge ${item.isAvailable ? 'badge-success' : 'badge-danger'}">
              ${item.isAvailable ? 'Available' : 'Sold Out'}
            </span>
          </div>
          <div class="dish-actions">
            <button class="btn btn-outline btn-sm" data-dish-toggle="${escapeHtml(item.id)}">
              ${item.isAvailable ? 'Mark Sold Out' : 'Mark Available'}
            </button>
            <button class="btn btn-gold btn-sm" data-dish-edit="${escapeHtml(item.id)}">Edit</button>
            <button class="btn btn-danger btn-sm" data-dish-del="${escapeHtml(item.id)}">Del</button>
          </div>
        </div>
      </div>`;
  }

  function groupDishesByCategory(items) {
    const map = new Map();
    const sortedCats = [...state.categories].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
    sortedCats.forEach((cat) => map.set(cat.name, []));
    items.forEach((item) => {
      const catName = item.category?.name || 'Other Dishes';
      if (!map.has(catName)) map.set(catName, []);
      map.get(catName).push(item);
    });
    return [...map.entries()].filter(([, list]) => list.length > 0);
  }

  function renderMenu() {
    els.categoriesList.innerHTML =
      state.categories
        .map(
          (cat) => `
      <div class="cat-row">
        <div>
          <strong>${escapeHtml(cat.name)}</strong>
          <div class="muted">Order: ${cat.sortOrder} &middot; Items: ${cat._count?.items ?? 0}</div>
        </div>
        <div class="row-actions">
          <button class="btn btn-outline btn-sm" data-cat-edit="${escapeHtml(cat.id)}">Edit</button>
          <button class="btn btn-danger btn-sm" data-cat-del="${escapeHtml(cat.id)}">Del</button>
        </div>
      </div>`
        )
        .join('') || '<p class="muted">No categories yet</p>';

    const query = els.menuSearch.value.trim().toLowerCase();
    const filtered = query
      ? state.menuItems.filter(
          (m) =>
            m.name.toLowerCase().includes(query) ||
            (m.category?.name || '').toLowerCase().includes(query) ||
            (m.isVeg ? 'veg' : 'non veg non-veg').includes(query)
        )
      : state.menuItems;

    const dietGroups = [
      {
        key: 'nonveg',
        title: 'Non-Veg Menu',
        badgeClass: 'nv',
        badgeText: 'Non-Veg',
        items: filtered.filter((m) => !m.isVeg),
      },
      {
        key: 'veg',
        title: 'Veg Menu',
        badgeClass: 'veg',
        badgeText: 'Pure Veg',
        items: filtered.filter((m) => m.isVeg),
      },
    ].filter((g) => g.items.length > 0);

    if (!dietGroups.length) {
      els.menuItemsList.innerHTML = '<p class="muted">No dishes match your search</p>';
      return;
    }

    els.menuItemsList.innerHTML = dietGroups
      .map((group) => {
        const subFolders = groupDishesByCategory(group.items);
        const isDietOpen = Boolean(query) || state.openFolders.has(`diet:${group.key}`);
        const subHtml = isDietOpen
          ? subFolders
              .map(([catName, list]) => {
                const subKey = `sub:${group.key}:${catName}`;
                const isSubOpen = Boolean(query) || state.openFolders.has(subKey);
                const preview = list.slice(0, 3).map((d) => d.name).join(', ') + (list.length > 3 ? '…' : '');
                return `
                  <div class="sub-folder ${isSubOpen ? 'is-open' : ''}">
                    <button type="button" class="sub-folder-btn" data-folder-toggle="${escapeHtml(subKey)}">
                      <div class="folder-title-wrap">
                        <span>${isSubOpen ? '📂' : '📁'}</span>
                        <strong>${escapeHtml(group.badgeText)} &middot; ${escapeHtml(catName)}</strong>
                        <span class="sub-folder-preview">${escapeHtml(preview)}</span>
                      </div>
                      <div class="folder-meta">
                        <span>${list.length} ${list.length === 1 ? 'dish' : 'dishes'}</span>
                        <span>${isSubOpen ? '▾' : '▸'}</span>
                      </div>
                    </button>
                    ${isSubOpen ? `<div class="sub-folder-dishes dish-grid">${list.map(renderDishCard).join('')}</div>` : ''}
                  </div>`;
              })
              .join('')
          : '';

        return `
          <div class="diet-folder ${isDietOpen ? 'is-open' : ''}">
            <button type="button" class="diet-folder-btn" data-folder-toggle="diet:${escapeHtml(group.key)}">
              <div class="folder-title-wrap">
                <span>${isDietOpen ? '📂' : '📁'}</span>
                <strong>${escapeHtml(group.title)}</strong>
                <span class="diet-pill ${group.badgeClass}">${escapeHtml(group.badgeText)}</span>
              </div>
              <div class="folder-meta">
                <span>${subFolders.length} ${subFolders.length === 1 ? 'folder' : 'folders'} &middot; ${group.items.length} dishes</span>
                <span>${isDietOpen ? '▾' : '▸'}</span>
              </div>
            </button>
            ${isDietOpen ? `<div class="folder-body">${subHtml}</div>` : ''}
          </div>`;
      })
      .join('');
  }

  async function loadMenu() {
    const [catRes, itemRes] = await Promise.all([
      api('/api/admin/categories'),
      api('/api/admin/menu-items'),
    ]);
    state.categories = catRes.categories || [];
    state.menuItems = itemRes.items || [];
    renderMenu();
  }

  function showCategoryModal(cat = null) {
    openModal(
      cat ? 'Edit Category' : 'Add Category',
      `<form id="cat-modal-form" class="form-stack">
        <label><span>Category Name</span><input name="name" value="${escapeHtml(cat?.name || '')}" required /></label>
        <label><span>Sort Order</span><input type="number" name="sortOrder" value="${cat?.sortOrder ?? 0}" min="0" required /></label>
        <button type="submit" class="btn btn-primary">Save Category</button>
      </form>`
    );

    document.getElementById('cat-modal-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const payload = { name: fd.get('name').trim(), sortOrder: Number(fd.get('sortOrder')) };
      try {
        if (cat) await api(`/api/admin/categories/${cat.id}`, { method: 'PUT', body: JSON.stringify(payload) });
        else await api('/api/admin/categories', { method: 'POST', body: JSON.stringify(payload) });
        closeModal();
        await loadMenu();
        showToast('Category saved');
      } catch (err) {
        showToast(err.message);
      }
    });
  }

  function showDishModal(dish = null) {
    const catOptions = state.categories
      .map(
        (c) =>
          `<option value="${escapeHtml(c.id)}" ${dish?.categoryId === c.id ? 'selected' : ''}>${escapeHtml(c.name)}</option>`
      )
      .join('');

    openModal(
      dish ? 'Edit Dish' : 'Add New Dish',
      `<form id="dish-modal-form" class="form-stack">
        <label><span>Category</span><select name="categoryId" required>${catOptions}</select></label>
        <label><span>Dish Name</span><input name="name" value="${escapeHtml(dish?.name || '')}" required /></label>
        <label><span>Description</span><textarea name="description" rows="2">${escapeHtml(dish?.description || '')}</textarea></label>
        <div class="two-col">
          <label><span>Price (₹)</span><input type="number" name="price" step="0.5" min="1" value="${dish?.price ?? ''}" required /></label>
          <label><span>Sort Order</span><input type="number" name="sortOrder" min="0" value="${dish?.sortOrder ?? 0}" /></label>
        </div>
        <label><span>Dish Image URL</span><input name="imageUrl" id="dish-image-url" value="${escapeHtml(dish?.imageUrl || '')}" placeholder="https://..." /></label>
        ${
          state.features?.imageUpload
            ? `<label><span>Or Upload Dish Photo (Cloudinary)</span><input type="file" id="dish-image-file" accept="image/*" /></label>`
            : `<p class="muted">Cloudinary upload not enabled — paste an image URL above or leave blank.</p>`
        }
        <label class="checkbox-row"><input type="checkbox" name="isVeg" ${dish?.isVeg ? 'checked' : ''} /><span>Pure Veg</span></label>
        <label class="checkbox-row"><input type="checkbox" name="isAvailable" ${dish ? (dish.isAvailable ? 'checked' : '') : 'checked'} /><span>Available (uncheck for Sold Out)</span></label>
        <button type="submit" class="btn btn-primary">Save Dish</button>
      </form>`
    );

    const fileInput = document.getElementById('dish-image-file');
    if (fileInput) {
      fileInput.addEventListener('change', async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const formData = new FormData();
        formData.append('image', file);
        try {
          showToast('Uploading photo...');
          const res = await api('/api/admin/upload-image', { method: 'POST', body: formData });
          document.getElementById('dish-image-url').value = res.imageUrl;
          showToast('Photo uploaded');
        } catch (err) {
          showToast(err.message);
        }
      });
    }

    document.getElementById('dish-modal-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const payload = {
        categoryId: fd.get('categoryId'),
        name: fd.get('name').trim(),
        description: fd.get('description').trim(),
        price: Number(fd.get('price')),
        sortOrder: Number(fd.get('sortOrder') || 0),
        imageUrl: fd.get('imageUrl').trim() || null,
        isVeg: e.target.elements.isVeg.checked,
        isAvailable: e.target.elements.isAvailable.checked,
      };
      try {
        if (dish) await api(`/api/admin/menu-items/${dish.id}`, { method: 'PUT', body: JSON.stringify(payload) });
        else await api('/api/admin/menu-items', { method: 'POST', body: JSON.stringify(payload) });
        closeModal();
        await loadMenu();
        showToast('Dish saved');
      } catch (err) {
        showToast(err.message);
      }
    });
  }

  async function loadZones() {
    const data = await api('/api/admin/delivery-zones');
    state.zones = data.deliveryZones || [];
    els.zonesTableBody.innerHTML =
      state.zones
        .map(
          (z) => `
      <tr>
        <td><strong>${escapeHtml(z.areaName)}</strong></td>
        <td>${formatINR(z.deliveryFee)}</td>
        <td>${formatINR(z.minOrder)}</td>
        <td><span class="badge ${z.isActive ? 'badge-success' : 'badge-danger'}">${z.isActive ? 'Active' : 'Inactive'}</span></td>
        <td>
          <button class="btn btn-gold btn-sm" data-zone-edit="${escapeHtml(z.id)}">Edit</button>
          <button class="btn btn-danger btn-sm" data-zone-del="${escapeHtml(z.id)}">Del</button>
        </td>
      </tr>`
        )
        .join('') || '<tr><td colspan="5">No delivery zones configured</td></tr>';
  }

  function showZoneModal(zone = null) {
    openModal(
      zone ? 'Edit Delivery Zone' : 'Add Delivery Zone',
      `<form id="zone-modal-form" class="form-stack">
        <label><span>Area Name</span><input name="areaName" value="${escapeHtml(zone?.areaName || '')}" required /></label>
        <div class="two-col">
          <label><span>Delivery Fee (₹)</span><input type="number" name="deliveryFee" min="0" value="${zone?.deliveryFee ?? 20}" required /></label>
          <label><span>Min Order (₹)</span><input type="number" name="minOrder" min="0" value="${zone?.minOrder ?? 150}" required /></label>
        </div>
        <label class="checkbox-row"><input type="checkbox" name="isActive" ${zone ? (zone.isActive ? 'checked' : '') : 'checked'} /><span>Zone Active</span></label>
        <button type="submit" class="btn btn-primary">Save Zone</button>
      </form>`
    );

    document.getElementById('zone-modal-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const payload = {
        areaName: fd.get('areaName').trim(),
        deliveryFee: Number(fd.get('deliveryFee')),
        minOrder: Number(fd.get('minOrder')),
        isActive: e.target.elements.isActive.checked,
      };
      try {
        if (zone) await api(`/api/admin/delivery-zones/${zone.id}`, { method: 'PUT', body: JSON.stringify(payload) });
        else await api('/api/admin/delivery-zones', { method: 'POST', body: JSON.stringify(payload) });
        closeModal();
        await loadZones();
        showToast('Delivery zone saved');
      } catch (err) {
        showToast(err.message);
      }
    });
  }

  async function loadCoupons() {
    const data = await api('/api/admin/coupons');
    state.coupons = data.coupons || [];
    els.couponsTableBody.innerHTML =
      state.coupons
        .map(
          (c) => `
      <tr>
        <td><strong>${escapeHtml(c.code)}</strong></td>
        <td>${c.type === 'PERCENT' ? `${c.value}%` : formatINR(c.value)}</td>
        <td>${formatINR(c.minOrder)}</td>
        <td>${c.expiresAt ? escapeHtml(new Date(c.expiresAt).toLocaleDateString('en-IN')) : 'No expiry'}</td>
        <td><span class="badge ${c.isActive ? 'badge-success' : 'badge-danger'}">${c.isActive ? 'Active' : 'Inactive'}</span></td>
        <td>
          <button class="btn btn-gold btn-sm" data-coupon-edit="${escapeHtml(c.id)}">Edit</button>
          <button class="btn btn-danger btn-sm" data-coupon-del="${escapeHtml(c.id)}">Del</button>
        </td>
      </tr>`
        )
        .join('') || '<tr><td colspan="6">No coupons created</td></tr>';
  }

  function showCouponModal(coupon = null) {
    const expDate = coupon?.expiresAt ? new Date(coupon.expiresAt).toISOString().slice(0, 10) : '';
    openModal(
      coupon ? 'Edit Coupon' : 'Add Coupon',
      `<form id="coupon-modal-form" class="form-stack">
        <label><span>Code</span><input name="code" value="${escapeHtml(coupon?.code || '')}" placeholder="KAABA10" required /></label>
        <div class="two-col">
          <label>
            <span>Type</span>
            <select name="type">
              <option value="PERCENT" ${coupon?.type === 'PERCENT' ? 'selected' : ''}>PERCENT (%)</option>
              <option value="FLAT" ${coupon?.type === 'FLAT' ? 'selected' : ''}>FLAT (₹)</option>
            </select>
          </label>
          <label><span>Value</span><input type="number" name="value" min="1" step="0.5" value="${coupon?.value ?? 10}" required /></label>
        </div>
        <div class="two-col">
          <label><span>Min Order (₹)</span><input type="number" name="minOrder" min="0" value="${coupon?.minOrder ?? 200}" /></label>
          <label><span>Expires On</span><input type="date" name="expiresAt" value="${escapeHtml(expDate)}" /></label>
        </div>
        <label class="checkbox-row"><input type="checkbox" name="isActive" ${coupon ? (coupon.isActive ? 'checked' : '') : 'checked'} /><span>Coupon Active</span></label>
        <button type="submit" class="btn btn-primary">Save Coupon</button>
      </form>`
    );

    document.getElementById('coupon-modal-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const payload = {
        code: fd.get('code').trim().toUpperCase(),
        type: fd.get('type'),
        value: Number(fd.get('value')),
        minOrder: Number(fd.get('minOrder') || 0),
        expiresAt: fd.get('expiresAt') || null,
        isActive: e.target.elements.isActive.checked,
      };
      try {
        if (coupon) await api(`/api/admin/coupons/${coupon.id}`, { method: 'PUT', body: JSON.stringify(payload) });
        else await api('/api/admin/coupons', { method: 'POST', body: JSON.stringify(payload) });
        closeModal();
        await loadCoupons();
        showToast('Coupon saved');
      } catch (err) {
        showToast(err.message);
      }
    });
  }

  async function loadDailyReport() {
    const dateVal = els.reportDate.value || todayIST();
    const r = await api(`/api/admin/reports/daily?date=${encodeURIComponent(dateVal)}`);

    els.reportCards.innerHTML = `
      <div class="stat-card"><div class="stat-label">Total Orders (${escapeHtml(r.date)})</div><div class="stat-value">${r.totalOrders}</div></div>
      <div class="stat-card"><div class="stat-label">Total Revenue</div><div class="stat-value">${formatINR(r.revenue)}</div></div>
      <div class="stat-card"><div class="stat-label">COD Orders (${r.paymentBreakdown.COD.count})</div><div class="stat-value">${formatINR(r.paymentBreakdown.COD.total)}</div></div>
      <div class="stat-card"><div class="stat-label">Online Orders (${r.paymentBreakdown.ONLINE.count})</div><div class="stat-value">${formatINR(r.paymentBreakdown.ONLINE.total)}</div></div>
      <div class="stat-card"><div class="stat-label">Cancelled</div><div class="stat-value">${r.cancelledOrders}</div></div>
    `;

    els.topDishesBody.innerHTML =
      (r.topDishes || [])
        .map(
          (d) => `<tr><td>${escapeHtml(d.name)}</td><td>${d.qty}</td><td>${formatINR(d.revenue)}</td></tr>`
        )
        .join('') || '<tr><td colspan="3">No dishes ordered on this date</td></tr>';
  }

  async function bootstrapApp() {
    try {
      const me = await api('/api/admin/me');
      state.admin = me.admin;
      state.features = me.features || {};
      els.adminIdentity.textContent = `${state.admin.name} (${state.admin.role})`;
      els.loginView.classList.add('hidden');
      els.appView.classList.remove('hidden');

      const today = todayIST();
      els.ordersDateFilter.value = today;
      els.reportDate.value = today;

      await Promise.all([loadSettings(), loadOrders(), loadMenu(), loadZones(), loadCoupons(), loadDailyReport()]);
      startNewOrderPolling(10000);
      connectSocket(Boolean(me.enableSockets));
    } catch {
      logout();
    }
  }

  // Event Listeners
  els.loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    unlockAudio();
    els.loginError.classList.add('hidden');
    try {
      const res = await api('/api/admin/login', {
        method: 'POST',
        body: JSON.stringify({
          phone: els.loginPhone.value.trim(),
          password: els.loginPassword.value,
        }),
      });
      state.token = res.token;
      localStorage.setItem(TOKEN_KEY, res.token);
      await bootstrapApp();
    } catch (err) {
      els.loginError.textContent = err.message;
      els.loginError.classList.remove('hidden');
    }
  });

  els.logoutBtn.addEventListener('click', logout);
  els.modalCloseBtn.addEventListener('click', closeModal);

  els.soundToggleBtn.addEventListener('click', () => {
    unlockAudio();
    state.soundEnabled = !state.soundEnabled;
    els.soundToggleBtn.textContent = state.soundEnabled ? 'Sound: ON' : 'Sound: OFF';
  });

  els.testBuzzerBtn.addEventListener('click', () => {
    unlockAudio();
    const prev = state.soundEnabled;
    state.soundEnabled = true;
    playBuzzer();
    state.soundEnabled = prev;
  });

  els.masterShopSwitch.addEventListener('change', async () => {
    const isShopOpen = els.masterShopSwitch.checked;
    try {
      await api('/api/admin/settings', {
        method: 'PATCH',
        body: JSON.stringify({ isShopOpen }),
      });
      await loadSettings();
      showToast(isShopOpen ? 'Shop marked OPEN' : 'Shop marked CLOSED');
    } catch (err) {
      els.masterShopSwitch.checked = !isShopOpen;
      showToast(err.message);
    }
  });

  els.navTabs.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-tab]');
    if (!btn) return;
    const target = btn.dataset.tab;
    document.querySelectorAll('.tab-btn').forEach((b) => b.classList.toggle('active', b === btn));
    document.querySelectorAll('.tab-panel').forEach((p) => p.classList.toggle('hidden', p.id !== `tab-${target}`));

    if (target === 'reports') loadDailyReport().catch((err) => showToast(err.message));
  });

  els.refreshOrdersBtn.addEventListener('click', () => loadOrders().catch((err) => showToast(err.message)));
  els.ordersDateFilter.addEventListener('change', () => loadOrders().catch((err) => showToast(err.message)));

  document.getElementById('tab-orders').addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const id = btn.dataset.id;
    const action = btn.dataset.action;

    if (action === 'print') {
      await printOrderBill(id);
      return;
    }

    if (action === 'status') {
      const next = btn.dataset.next;
      try {
        await api(`/api/admin/orders/${encodeURIComponent(id)}/status`, {
          method: 'PATCH',
          body: JSON.stringify({ status: next }),
        });
        await loadOrders();
        showToast(`Order moved to ${next}`);
      } catch (err) {
        showToast(err.message);
      }
    }
  });

  els.menuSearch.addEventListener('input', renderMenu);
  els.expandAllFoldersBtn.addEventListener('click', () => {
    ['nonveg', 'veg'].forEach((dietKey) => {
      state.openFolders.add(`diet:${dietKey}`);
      const items = state.menuItems.filter((m) => (dietKey === 'veg' ? m.isVeg : !m.isVeg));
      groupDishesByCategory(items).forEach(([catName]) => {
        state.openFolders.add(`sub:${dietKey}:${catName}`);
      });
    });
    renderMenu();
  });
  els.collapseAllFoldersBtn.addEventListener('click', () => {
    state.openFolders.clear();
    renderMenu();
  });
  els.newCategoryBtn.addEventListener('click', () => showCategoryModal());
  els.newDishBtn.addEventListener('click', () => showDishModal());

  document.getElementById('tab-menu').addEventListener('click', async (e) => {
    const folderToggle = e.target.closest('[data-folder-toggle]');
    if (folderToggle) {
      const key = folderToggle.dataset.folderToggle;
      if (state.openFolders.has(key)) state.openFolders.delete(key);
      else state.openFolders.add(key);
      renderMenu();
      return;
    }
    const catEdit = e.target.closest('[data-cat-edit]');
    if (catEdit) {
      const cat = state.categories.find((c) => c.id === catEdit.dataset.catEdit);
      if (cat) showCategoryModal(cat);
      return;
    }
    const catDel = e.target.closest('[data-cat-del]');
    if (catDel && confirm('Delete this category?')) {
      try {
        await api(`/api/admin/categories/${catDel.dataset.catDel}`, { method: 'DELETE' });
        await loadMenu();
        showToast('Category deleted');
      } catch (err) {
        showToast(err.message);
      }
      return;
    }
    const dishToggle = e.target.closest('[data-dish-toggle]');
    if (dishToggle) {
      try {
        await api(`/api/admin/menu-items/${dishToggle.dataset.dishToggle}/availability`, {
          method: 'PATCH',
          body: JSON.stringify({}),
        });
        await loadMenu();
        showToast('Availability updated');
      } catch (err) {
        showToast(err.message);
      }
      return;
    }
    const dishEdit = e.target.closest('[data-dish-edit]');
    if (dishEdit) {
      const dish = state.menuItems.find((m) => m.id === dishEdit.dataset.dishEdit);
      if (dish) showDishModal(dish);
      return;
    }
    const dishDel = e.target.closest('[data-dish-del]');
    if (dishDel && confirm('Delete this menu item?')) {
      try {
        await api(`/api/admin/menu-items/${dishDel.dataset.dishDel}`, { method: 'DELETE' });
        await loadMenu();
        showToast('Dish deleted');
      } catch (err) {
        showToast(err.message);
      }
    }
  });

  els.newZoneBtn.addEventListener('click', () => showZoneModal());
  document.getElementById('tab-zones').addEventListener('click', async (e) => {
    const editBtn = e.target.closest('[data-zone-edit]');
    if (editBtn) {
      const zone = state.zones.find((z) => z.id === editBtn.dataset.zoneEdit);
      if (zone) showZoneModal(zone);
      return;
    }
    const delBtn = e.target.closest('[data-zone-del]');
    if (delBtn && confirm('Delete this delivery zone?')) {
      try {
        await api(`/api/admin/delivery-zones/${delBtn.dataset.zoneDel}`, { method: 'DELETE' });
        await loadZones();
        showToast('Zone deleted');
      } catch (err) {
        showToast(err.message);
      }
    }
  });

  els.newCouponBtn.addEventListener('click', () => showCouponModal());
  document.getElementById('tab-coupons').addEventListener('click', async (e) => {
    const editBtn = e.target.closest('[data-coupon-edit]');
    if (editBtn) {
      const coupon = state.coupons.find((c) => c.id === editBtn.dataset.couponEdit);
      if (coupon) showCouponModal(coupon);
      return;
    }
    const delBtn = e.target.closest('[data-coupon-del]');
    if (delBtn && confirm('Delete this coupon?')) {
      try {
        await api(`/api/admin/coupons/${delBtn.dataset.couponDel}`, { method: 'DELETE' });
        await loadCoupons();
        showToast('Coupon deleted');
      } catch (err) {
        showToast(err.message);
      }
    }
  });

  els.loadReportBtn.addEventListener('click', () => loadDailyReport().catch((err) => showToast(err.message)));

  els.settingsForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await api('/api/admin/settings', {
        method: 'PATCH',
        body: JSON.stringify({
          isShopOpen: els.setShopOpen.checked,
          acceptingOrders: els.setAcceptingOrders.checked,
          openTime: els.setOpenTime.value,
          closeTime: els.setCloseTime.value,
          defaultDeliveryFee: Number(els.setDefaultFee.value),
        }),
      });
      await loadSettings();
      showToast('Settings saved');
    } catch (err) {
      showToast(err.message);
    }
  });

  if (state.token) {
    bootstrapApp();
  }
})();
