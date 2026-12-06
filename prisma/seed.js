require('dotenv').config();
const bcrypt = require('bcryptjs');
const prisma = require('../src/config/prisma');
const { normalizePhone } = require('../src/utils/phone');
const { CATALOG_CATEGORIES, CATALOG_DISHES } = require('../src/config/catalogData');

const CATEGORIES = CATALOG_CATEGORIES.map(({ name, sortOrder }) => ({ name, sortOrder }));

const DELIVERY_ZONES = [
  { areaName: 'Kanavaipatti', deliveryFee: 15, minOrder: 100, isActive: true },
  { areaName: 'Batlagundu Town', deliveryFee: 20, minOrder: 150, isActive: true },
  { areaName: 'Dindigul Main Road & Outskirts', deliveryFee: 35, minOrder: 250, isActive: true },
];

const DEFAULT_SETTINGS = [
  { key: 'isShopOpen', value: 'true' },
  { key: 'acceptingOrders', value: 'true' },
  { key: 'openTime', value: '12:00' },
  { key: 'closeTime', value: '23:00' },
  { key: 'defaultDeliveryFee', value: '30' },
];

async function main() {
  console.log('Seeding KaaBa Family Restaurant database...');

  // 1. Categories
  const categoryMap = new Map();
  for (const cat of CATEGORIES) {
    const saved = await prisma.category.upsert({
      where: { name: cat.name },
      update: {},
      create: cat,
    });
    categoryMap.set(cat.name, saved.id);
  }

  // 2. 28 Dishes with Original Photos
  for (const dish of CATALOG_DISHES) {
    const categoryId = categoryMap.get(dish.category);
    await prisma.menuItem.upsert({
      where: {
        categoryId_name: {
          categoryId,
          name: dish.name,
        },
      },
      update: {
        imageUrl: dish.imageUrl,
      },
      create: {
        categoryId,
        name: dish.name,
        description: dish.description,
        price: dish.price,
        imageUrl: dish.imageUrl,
        isVeg: dish.isVeg,
        isAvailable: true,
        sortOrder: dish.sortOrder,
      },
    });
  }

  // 3. 3 Delivery Zones
  for (const zone of DELIVERY_ZONES) {
    await prisma.deliveryZone.upsert({
      where: { areaName: zone.areaName },
      update: {},
      create: zone,
    });
  }

  // 4. Settings
  for (const setting of DEFAULT_SETTINGS) {
    await prisma.setting.upsert({
      where: { key: setting.key },
      update: {},
      create: setting,
    });
  }

  // 5. Sample Promo Coupon
  await prisma.coupon.upsert({
    where: { code: 'KAABA10' },
    update: {},
    create: {
      code: 'KAABA10',
      type: 'PERCENT',
      value: 10,
      minOrder: 250,
      isActive: true,
    },
  });

  // 6. 1 Owner Admin
  const adminPhone = normalizePhone(process.env.SEED_ADMIN_PHONE || '+919025811793');
  const adminPassword = process.env.SEED_ADMIN_PASSWORD || 'KaabaOwner@2026';
  const adminName = process.env.SEED_ADMIN_NAME || 'KaaBa Owner';
  const passwordHash = await bcrypt.hash(adminPassword, 12);

  await prisma.admin.upsert({
    where: { phone: adminPhone },
    update: { name: adminName, role: 'OWNER' },
    create: {
      name: adminName,
      phone: adminPhone,
      passwordHash,
      role: 'OWNER',
    },
  });

  console.log('Seed complete: 5 categories, 12 dishes, 3 delivery zones, settings, coupon KAABA10, and 1 OWNER admin.');
}

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
