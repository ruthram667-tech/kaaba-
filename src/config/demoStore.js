const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');
const { getISTParts } = require('../utils/time');
const { CATALOG_CATEGORIES, CATALOG_DISHES } = require('./catalogData');

function makeError(code, message) {
  const err = new Error(message);
  err.code = code;
  return err;
}

function matchesCondition(value, condition) {
  if (condition === null || typeof condition !== 'object' || condition instanceof Date) {
    if (value instanceof Date && condition instanceof Date) {
      return value.getTime() === condition.getTime();
    }
    return value === condition;
  }

  if ('in' in condition) {
    return Array.isArray(condition.in) && condition.in.includes(value);
  }
  if ('startsWith' in condition) {
    return typeof value === 'string' && value.startsWith(condition.startsWith);
  }
  if ('equals' in condition) {
    if (condition.mode === 'insensitive') {
      return String(value ?? '').toLowerCase() === String(condition.equals ?? '').toLowerCase();
    }
    return value === condition.equals;
  }
  if ('contains' in condition) {
    if (condition.mode === 'insensitive') {
      return String(value ?? '').toLowerCase().includes(String(condition.contains ?? '').toLowerCase());
    }
    return String(value ?? '').includes(String(condition.contains ?? ''));
  }
  if ('gte' in condition || 'lt' in condition || 'gt' in condition || 'lte' in condition) {
    const numVal = value instanceof Date ? value.getTime() : Number(value);
    if ('gte' in condition) {
      const cmp = condition.gte instanceof Date ? condition.gte.getTime() : Number(condition.gte);
      if (!(numVal >= cmp)) return false;
    }
    if ('gt' in condition) {
      const cmp = condition.gt instanceof Date ? condition.gt.getTime() : Number(condition.gt);
      if (!(numVal > cmp)) return false;
    }
    if ('lte' in condition) {
      const cmp = condition.lte instanceof Date ? condition.lte.getTime() : Number(condition.lte);
      if (!(numVal <= cmp)) return false;
    }
    if ('lt' in condition) {
      const cmp = condition.lt instanceof Date ? condition.lt.getTime() : Number(condition.lt);
      if (!(numVal < cmp)) return false;
    }
    return true;
  }
  return false;
}

function matchesWhere(row, where, store) {
  if (!where) return true;
  for (const [key, cond] of Object.entries(where)) {
    if (cond === undefined) continue;
    if (key === 'OR' && Array.isArray(cond)) {
      if (!cond.some((sub) => matchesWhere(row, sub, store))) return false;
      continue;
    }
    if (key === 'categoryId_name' && cond && typeof cond === 'object') {
      if (row.categoryId !== cond.categoryId || row.name !== cond.name) return false;
      continue;
    }
    if (!matchesCondition(row[key], cond)) return false;
  }
  return true;
}

function sortRows(rows, orderBy, resolveNested) {
  if (!orderBy) return rows;
  const specs = Array.isArray(orderBy) ? orderBy : [orderBy];
  return [...rows].sort((a, b) => {
    for (const spec of specs) {
      for (const [field, dirOrObj] of Object.entries(spec)) {
        let va = a[field];
        let vb = b[field];
        let dir = dirOrObj;
        if (dirOrObj && typeof dirOrObj === 'object' && resolveNested) {
          const [nestedField, nestedDir] = Object.entries(dirOrObj)[0];
          va = resolveNested(a, field)?.[nestedField];
          vb = resolveNested(b, field)?.[nestedField];
          dir = nestedDir;
        }
        const factor = dir === 'desc' ? -1 : 1;
        if (va instanceof Date) va = va.getTime();
        if (vb instanceof Date) vb = vb.getTime();
        if (va < vb) return -1 * factor;
        if (va > vb) return 1 * factor;
      }
    }
    return 0;
  });
}

function applySelect(obj, select) {
  if (!select) return { ...obj };
  const out = {};
  for (const [key, val] of Object.entries(select)) {
    if (val) out[key] = obj[key];
  }
  return out;
}

function createInitialStore() {
  const now = new Date();
  const { compactDate } = getISTParts(now);

  const categories = CATALOG_CATEGORIES.map((cat) => ({
    id: cat.id,
    name: cat.name,
    sortOrder: cat.sortOrder,
    createdAt: now,
    updatedAt: now,
  }));

  const menuItems = CATALOG_DISHES.map((dish) => ({
    id: dish.id,
    categoryId: dish.categoryId,
    name: dish.name,
    description: dish.description,
    price: dish.price,
    imageUrl: dish.imageUrl,
    isVeg: dish.isVeg,
    isAvailable: true,
    sortOrder: dish.sortOrder,
    createdAt: now,
    updatedAt: now,
  }));

  const dishBySlug = new Map(CATALOG_DISHES.map((d) => [d.slug, d]));

  const deliveryZones = [
    {
      id: '30000000-0000-4000-8000-000000000001',
      areaName: 'Kanavaipatti',
      deliveryFee: 15,
      minOrder: 100,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: '30000000-0000-4000-8000-000000000002',
      areaName: 'Batlagundu Town',
      deliveryFee: 20,
      minOrder: 150,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: '30000000-0000-4000-8000-000000000003',
      areaName: 'Dindigul Main Road & Outskirts',
      deliveryFee: 35,
      minOrder: 250,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    },
  ];

  const coupons = [
    {
      id: '40000000-0000-4000-8000-000000000001',
      code: 'KAABA10',
      type: 'PERCENT',
      value: 10,
      minOrder: 250,
      expiresAt: null,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    },
  ];

  const settings = [
    { key: 'isShopOpen', value: 'true', updatedAt: now },
    { key: 'acceptingOrders', value: 'true', updatedAt: now },
    { key: 'openTime', value: '12:00', updatedAt: now },
    { key: 'closeTime', value: '23:00', updatedAt: now },
    { key: 'defaultDeliveryFee', value: '30', updatedAt: now },
  ];

  const adminPassword = process.env.SEED_ADMIN_PASSWORD || 'KaabaOwner@2026';
  const admins = [
    {
      id: '50000000-0000-4000-8000-000000000001',
      name: process.env.SEED_ADMIN_NAME || 'KaaBa Owner',
      phone: process.env.SEED_ADMIN_PHONE || '+919025811793',
      passwordHash: bcrypt.hashSync(adminPassword, 10),
      role: 'OWNER',
      createdAt: now,
      updatedAt: now,
    },
  ];

  const demoUserId = '60000000-0000-4000-8000-000000000001';
  const demoAddrId = '70000000-0000-4000-8000-000000000001';

  const users = [
    {
      id: demoUserId,
      name: 'Karthik (Demo Customer)',
      phone: '+919876543210',
      createdAt: now,
      updatedAt: now,
    },
  ];

  const addresses = [
    {
      id: demoAddrId,
      userId: demoUserId,
      line1: '18 Anna Nagar, Dindigul Main Road',
      landmark: 'Near Jio Smart Point',
      area: 'Batlagundu Town',
      pincode: '624202',
      lat: null,
      lng: null,
      createdAt: now,
      updatedAt: now,
    },
  ];

  const order1Id = '80000000-0000-4000-8000-000000000001';
  const order2Id = '80000000-0000-4000-8000-000000000002';

  const chickenBiryani = dishBySlug.get('chicken-biryani');
  const chilliChicken = dishBySlug.get('chilli-chicken');
  const parotta = dishBySlug.get('parotta');
  const chickenGravy = dishBySlug.get('chicken-gravy');

  const orders = [
    {
      id: order1Id,
      orderNumber: `KB-${compactDate}-001`,
      userId: demoUserId,
      addressId: demoAddrId,
      deliveryZoneId: deliveryZones[1].id,
      status: 'NEW',
      orderType: 'DELIVERY',
      subtotal: chickenBiryani.price * 2 + chilliChicken.price,
      deliveryFee: 20,
      discount: 0,
      total: chickenBiryani.price * 2 + chilliChicken.price + 20,
      couponCode: null,
      paymentMethod: 'COD',
      paymentStatus: 'PENDING',
      razorpayOrderId: null,
      razorpayPaymentId: null,
      addressSnapshot: {
        line1: addresses[0].line1,
        landmark: addresses[0].landmark,
        area: addresses[0].area,
        pincode: addresses[0].pincode,
      },
      notes: 'Less spicy, extra raita',
      createdAt: new Date(now.getTime() - 4 * 60 * 1000),
      updatedAt: now,
    },
    {
      id: order2Id,
      orderNumber: `KB-${compactDate}-002`,
      userId: demoUserId,
      addressId: null,
      deliveryZoneId: null,
      status: 'PREPARING',
      orderType: 'PICKUP',
      subtotal: parotta.price + chickenGravy.price,
      deliveryFee: 0,
      discount: 0,
      total: parotta.price + chickenGravy.price,
      couponCode: null,
      paymentMethod: 'COD',
      paymentStatus: 'PENDING',
      razorpayOrderId: null,
      razorpayPaymentId: null,
      addressSnapshot: null,
      notes: 'Parcel pickup in 20 mins',
      createdAt: new Date(now.getTime() - 18 * 60 * 1000),
      updatedAt: now,
    },
  ];

  const orderItems = [
    {
      id: '90000000-0000-4000-8000-000000000001',
      orderId: order1Id,
      menuItemId: chickenBiryani.id,
      nameSnapshot: chickenBiryani.name,
      priceSnapshot: chickenBiryani.price,
      qty: 2,
    },
    {
      id: '90000000-0000-4000-8000-000000000002',
      orderId: order1Id,
      menuItemId: chilliChicken.id,
      nameSnapshot: chilliChicken.name,
      priceSnapshot: chilliChicken.price,
      qty: 1,
    },
    {
      id: '90000000-0000-4000-8000-000000000003',
      orderId: order2Id,
      menuItemId: parotta.id,
      nameSnapshot: parotta.name,
      priceSnapshot: parotta.price,
      qty: 1,
    },
    {
      id: '90000000-0000-4000-8000-000000000004',
      orderId: order2Id,
      menuItemId: chickenGravy.id,
      nameSnapshot: chickenGravy.name,
      priceSnapshot: chickenGravy.price,
      qty: 1,
    },
  ];

  return {
    users,
    addresses,
    categories,
    menuItems,
    orders,
    orderItems,
    deliveryZones,
    coupons,
    settings,
    admins,
    otps: [],
  };
}

function buildDemoPrisma(store) {
  function hydrateCategory(cat, include) {
    const res = { ...cat };
    if (include?.items) {
      let items = store.menuItems.filter((m) => m.categoryId === cat.id);
      if (include.items.where) {
        items = items.filter((m) => matchesWhere(m, include.items.where, store));
      }
      if (include.items.orderBy) {
        items = sortRows(items, include.items.orderBy);
      }
      res.items = items;
    }
    if (include?._count?.select?.items) {
      res._count = {
        items: store.menuItems.filter((m) => m.categoryId === cat.id).length,
      };
    }
    return res;
  }

  function hydrateMenuItem(item, include) {
    const res = { ...item };
    if (include?.category) {
      const cat = store.categories.find((c) => c.id === item.categoryId) || null;
      res.category = cat ? applySelect(cat, include.category.select) : null;
    }
    return res;
  }

  function hydrateOrder(order, include) {
    const res = { ...order };
    if (include?.user) {
      const user = store.users.find((u) => u.id === order.userId) || null;
      res.user = user ? applySelect(user, include.user.select) : null;
    }
    if (include?.address) {
      res.address = order.addressId
        ? store.addresses.find((a) => a.id === order.addressId) || null
        : null;
    }
    if (include?.deliveryZone) {
      res.deliveryZone = order.deliveryZoneId
        ? store.deliveryZones.find((z) => z.id === order.deliveryZoneId) || null
        : null;
    }
    if (include?.items) {
      res.items = store.orderItems.filter((oi) => oi.orderId === order.id);
    }
    return res;
  }

  const client = {
    isDemo: true,

    async $queryRaw() {
      return [{ '?column?': 1 }];
    },

    async $disconnect() {},

    async $transaction(arg) {
      if (Array.isArray(arg)) {
        return Promise.all(arg);
      }
      return arg(client);
    },

    user: {
      async findUnique({ where, select } = {}) {
        const found = store.users.find((u) => matchesWhere(u, where, store));
        return found ? applySelect(found, select) : null;
      },
      async create({ data, select } = {}) {
        if (store.users.some((u) => u.phone === data.phone)) {
          throw makeError('P2002', 'Phone already exists');
        }
        const now = new Date();
        const row = {
          id: crypto.randomUUID(),
          name: data.name || 'Guest',
          phone: data.phone,
          createdAt: now,
          updatedAt: now,
        };
        store.users.push(row);
        return applySelect(row, select);
      },
      async update({ where, data, select } = {}) {
        const row = store.users.find((u) => matchesWhere(u, where, store));
        if (!row) throw makeError('P2025', 'User not found');
        Object.assign(row, data, { updatedAt: new Date() });
        return applySelect(row, select);
      },
    },

    address: {
      async findMany({ where, orderBy } = {}) {
        const list = store.addresses.filter((a) => matchesWhere(a, where, store));
        return sortRows(list, orderBy);
      },
      async findUnique({ where } = {}) {
        return store.addresses.find((a) => matchesWhere(a, where, store)) || null;
      },
      async create({ data } = {}) {
        const now = new Date();
        const row = {
          id: crypto.randomUUID(),
          landmark: null,
          lat: null,
          lng: null,
          ...data,
          createdAt: now,
          updatedAt: now,
        };
        store.addresses.push(row);
        return { ...row };
      },
      async update({ where, data } = {}) {
        const row = store.addresses.find((a) => matchesWhere(a, where, store));
        if (!row) throw makeError('P2025', 'Address not found');
        Object.assign(row, data, { updatedAt: new Date() });
        return { ...row };
      },
      async delete({ where } = {}) {
        const idx = store.addresses.findIndex((a) => matchesWhere(a, where, store));
        if (idx === -1) throw makeError('P2025', 'Address not found');
        const [removed] = store.addresses.splice(idx, 1);
        return removed;
      },
    },

    category: {
      async findMany({ where, orderBy, include } = {}) {
        let list = store.categories.filter((c) => matchesWhere(c, where, store));
        list = sortRows(list, orderBy);
        return list.map((c) => hydrateCategory(c, include));
      },
      async findUnique({ where, include } = {}) {
        const found = store.categories.find((c) => matchesWhere(c, where, store));
        return found ? hydrateCategory(found, include) : null;
      },
      async create({ data } = {}) {
        if (store.categories.some((c) => c.name === data.name)) {
          throw makeError('P2002', 'Category already exists');
        }
        const now = new Date();
        const row = { id: crypto.randomUUID(), sortOrder: 0, ...data, createdAt: now, updatedAt: now };
        store.categories.push(row);
        return { ...row };
      },
      async update({ where, data } = {}) {
        const row = store.categories.find((c) => matchesWhere(c, where, store));
        if (!row) throw makeError('P2025', 'Category not found');
        Object.assign(row, data, { updatedAt: new Date() });
        return { ...row };
      },
      async delete({ where } = {}) {
        const idx = store.categories.findIndex((c) => matchesWhere(c, where, store));
        if (idx === -1) throw makeError('P2025', 'Category not found');
        const [removed] = store.categories.splice(idx, 1);
        return removed;
      },
    },

    menuItem: {
      async findMany({ where, orderBy, include } = {}) {
        let list = store.menuItems.filter((m) => matchesWhere(m, where, store));
        list = sortRows(list, orderBy, (row, rel) =>
          rel === 'category' ? store.categories.find((c) => c.id === row.categoryId) : null
        );
        return list.map((m) => hydrateMenuItem(m, include));
      },
      async findUnique({ where, include } = {}) {
        const found = store.menuItems.find((m) => matchesWhere(m, where, store));
        return found ? hydrateMenuItem(found, include) : null;
      },
      async count({ where } = {}) {
        return store.menuItems.filter((m) => matchesWhere(m, where, store)).length;
      },
      async create({ data, include } = {}) {
        if (store.menuItems.some((m) => m.categoryId === data.categoryId && m.name === data.name)) {
          throw makeError('P2002', 'Dish already exists in this category');
        }
        const now = new Date();
        const row = {
          id: crypto.randomUUID(),
          description: '',
          imageUrl: null,
          isVeg: false,
          isAvailable: true,
          sortOrder: 0,
          ...data,
          createdAt: now,
          updatedAt: now,
        };
        store.menuItems.push(row);
        return hydrateMenuItem(row, include);
      },
      async update({ where, data, include } = {}) {
        const row = store.menuItems.find((m) => matchesWhere(m, where, store));
        if (!row) throw makeError('P2025', 'Menu item not found');
        Object.assign(row, data, { updatedAt: new Date() });
        return hydrateMenuItem(row, include);
      },
      async delete({ where } = {}) {
        const idx = store.menuItems.findIndex((m) => matchesWhere(m, where, store));
        if (idx === -1) throw makeError('P2025', 'Menu item not found');
        const [removed] = store.menuItems.splice(idx, 1);
        return removed;
      },
    },

    order: {
      async findMany({ where, orderBy, skip, take, include } = {}) {
        let list = store.orders.filter((o) => matchesWhere(o, where, store));
        list = sortRows(list, orderBy);
        if (typeof skip === 'number' || typeof take === 'number') {
          const start = skip || 0;
          const end = typeof take === 'number' ? start + take : undefined;
          list = list.slice(start, end);
        }
        return list.map((o) => hydrateOrder(o, include));
      },
      async findFirst({ where, orderBy, select, include } = {}) {
        let list = store.orders.filter((o) => matchesWhere(o, where, store));
        list = sortRows(list, orderBy);
        const found = list[0];
        if (!found) return null;
        return select ? applySelect(found, select) : hydrateOrder(found, include);
      },
      async findUnique({ where, include } = {}) {
        const found = store.orders.find((o) => matchesWhere(o, where, store));
        return found ? hydrateOrder(found, include) : null;
      },
      async count({ where } = {}) {
        return store.orders.filter((o) => matchesWhere(o, where, store)).length;
      },
      async create({ data, include } = {}) {
        if (store.orders.some((o) => o.orderNumber === data.orderNumber)) {
          throw makeError('P2002', 'Duplicate orderNumber');
        }
        const now = new Date();
        const { items: nestedItems, ...rest } = data;
        const orderRow = {
          id: crypto.randomUUID(),
          addressId: null,
          deliveryZoneId: null,
          couponCode: null,
          razorpayOrderId: null,
          razorpayPaymentId: null,
          addressSnapshot: null,
          notes: null,
          ...rest,
          createdAt: now,
          updatedAt: now,
        };
        store.orders.push(orderRow);

        if (nestedItems?.create) {
          for (const item of nestedItems.create) {
            store.orderItems.push({
              id: crypto.randomUUID(),
              orderId: orderRow.id,
              ...item,
            });
          }
        }
        return hydrateOrder(orderRow, include);
      },
      async update({ where, data, include } = {}) {
        const row = store.orders.find((o) => matchesWhere(o, where, store));
        if (!row) throw makeError('P2025', 'Order not found');
        Object.assign(row, data, { updatedAt: new Date() });
        return hydrateOrder(row, include);
      },
    },

    deliveryZone: {
      async findMany({ where, orderBy } = {}) {
        const list = store.deliveryZones.filter((z) => matchesWhere(z, where, store));
        return sortRows(list, orderBy);
      },
      async findFirst({ where } = {}) {
        return store.deliveryZones.find((z) => matchesWhere(z, where, store)) || null;
      },
      async findUnique({ where } = {}) {
        return store.deliveryZones.find((z) => matchesWhere(z, where, store)) || null;
      },
      async create({ data } = {}) {
        if (store.deliveryZones.some((z) => z.areaName === data.areaName)) {
          throw makeError('P2002', 'Delivery zone already exists');
        }
        const now = new Date();
        const row = { id: crypto.randomUUID(), isActive: true, ...data, createdAt: now, updatedAt: now };
        store.deliveryZones.push(row);
        return { ...row };
      },
      async update({ where, data } = {}) {
        const row = store.deliveryZones.find((z) => matchesWhere(z, where, store));
        if (!row) throw makeError('P2025', 'Delivery zone not found');
        Object.assign(row, data, { updatedAt: new Date() });
        return { ...row };
      },
      async delete({ where } = {}) {
        const idx = store.deliveryZones.findIndex((z) => matchesWhere(z, where, store));
        if (idx === -1) throw makeError('P2025', 'Delivery zone not found');
        const [removed] = store.deliveryZones.splice(idx, 1);
        return removed;
      },
    },

    coupon: {
      async findMany({ where, orderBy } = {}) {
        const list = store.coupons.filter((c) => matchesWhere(c, where, store));
        return sortRows(list, orderBy);
      },
      async findUnique({ where } = {}) {
        return store.coupons.find((c) => matchesWhere(c, where, store)) || null;
      },
      async create({ data } = {}) {
        if (store.coupons.some((c) => c.code === data.code)) {
          throw makeError('P2002', 'Coupon code already exists');
        }
        const now = new Date();
        const row = {
          id: crypto.randomUUID(),
          minOrder: 0,
          expiresAt: null,
          isActive: true,
          ...data,
          createdAt: now,
          updatedAt: now,
        };
        store.coupons.push(row);
        return { ...row };
      },
      async update({ where, data } = {}) {
        const row = store.coupons.find((c) => matchesWhere(c, where, store));
        if (!row) throw makeError('P2025', 'Coupon not found');
        Object.assign(row, data, { updatedAt: new Date() });
        return { ...row };
      },
      async delete({ where } = {}) {
        const idx = store.coupons.findIndex((c) => matchesWhere(c, where, store));
        if (idx === -1) throw makeError('P2025', 'Coupon not found');
        const [removed] = store.coupons.splice(idx, 1);
        return removed;
      },
    },

    setting: {
      async findMany() {
        return store.settings.map((s) => ({ ...s }));
      },
      async upsert({ where, update, create } = {}) {
        const existing = store.settings.find((s) => s.key === where.key);
        if (existing) {
          Object.assign(existing, update, { updatedAt: new Date() });
          return { ...existing };
        }
        const row = { ...create, updatedAt: new Date() };
        store.settings.push(row);
        return { ...row };
      },
    },

    admin: {
      async findUnique({ where, select } = {}) {
        const found = store.admins.find((a) => matchesWhere(a, where, store));
        return found ? applySelect(found, select) : null;
      },
    },

    oTP: {
      async findFirst({ where, orderBy } = {}) {
        let list = store.otps.filter((o) => matchesWhere(o, where, store));
        list = sortRows(list, orderBy);
        return list[0] ? { ...list[0] } : null;
      },
      async create({ data } = {}) {
        const row = {
          id: crypto.randomUUID(),
          attempts: 0,
          createdAt: new Date(),
          ...data,
        };
        store.otps.push(row);
        return { ...row };
      },
      async update({ where, data } = {}) {
        const row = store.otps.find((o) => matchesWhere(o, where, store));
        if (!row) throw makeError('P2025', 'OTP not found');
        for (const [k, v] of Object.entries(data)) {
          if (v && typeof v === 'object' && 'increment' in v) {
            row[k] = Number(row[k] || 0) + Number(v.increment);
          } else {
            row[k] = v;
          }
        }
        return { ...row };
      },
      async deleteMany({ where } = {}) {
        const before = store.otps.length;
        store.otps = store.otps.filter((o) => !matchesWhere(o, where, store));
        return { count: before - store.otps.length };
      },
    },
  };

  return client;
}

function getDemoPrisma() {
  if (!globalThis.__kaabaDemoStore) {
    globalThis.__kaabaDemoStore = createInitialStore();
  }
  if (!globalThis.__kaabaDemoPrisma) {
    globalThis.__kaabaDemoPrisma = buildDemoPrisma(globalThis.__kaabaDemoStore);
  }
  return globalThis.__kaabaDemoPrisma;
}

module.exports = {
  getDemoPrisma,
  createInitialStore,
};
