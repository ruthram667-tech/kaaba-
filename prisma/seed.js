require('dotenv').config();
const bcrypt = require('bcryptjs');
const { PrismaClient } = require('@prisma/client');
const { normalizePhone } = require('../src/utils/phone');

const prisma = new PrismaClient();

const CATEGORIES = [
  { name: 'Biryani', sortOrder: 1 },
  { name: 'Starters', sortOrder: 2 },
  { name: 'Parotta and Gravy', sortOrder: 3 },
  { name: 'Meals', sortOrder: 4 },
  { name: 'Seafood', sortOrder: 5 },
];

const DISHES = [
  // Biryani (3)
  {
    category: 'Biryani',
    name: 'KaaBa Special Chicken Dum Biryani',
    description: 'Slow-cooked seeraga samba basmati biryani served with raita and brinjal gravy.',
    price: 220,
    isVeg: false,
    sortOrder: 1,
  },
  {
    category: 'Biryani',
    name: 'Mutton Dum Biryani',
    description: 'Tender Batlagundu-style spiced mutton layered with fragrant biryani rice.',
    price: 310,
    isVeg: false,
    sortOrder: 2,
  },
  {
    category: 'Biryani',
    name: 'Mushroom & Paneer Veg Biryani',
    description: 'Aromatic vegetable dum biryani with roasted cashews and ghee.',
    price: 170,
    isVeg: true,
    sortOrder: 3,
  },

  // Starters (3)
  {
    category: 'Starters',
    name: 'Chicken 65 (Boneless)',
    description: 'Crispy South Indian deep-fried boneless chicken tossed with curry leaves.',
    price: 190,
    isVeg: false,
    sortOrder: 1,
  },
  {
    category: 'Starters',
    name: 'Pepper Chicken Fry',
    description: 'Nattu-style freshly cracked black pepper chicken roast.',
    price: 210,
    isVeg: false,
    sortOrder: 2,
  },
  {
    category: 'Starters',
    name: 'Gobi 65',
    description: 'Crispy spiced cauliflower florets fried with garlic and curry leaves.',
    price: 130,
    isVeg: true,
    sortOrder: 3,
  },

  // Parotta and Gravy (3)
  {
    category: 'Parotta and Gravy',
    name: 'Madurai Bun Parotta (2 Pcs) with Salna',
    description: 'Flaky, soft layered bun parotta paired with spicy chicken/veg salna.',
    price: 80,
    isVeg: true,
    sortOrder: 1,
  },
  {
    category: 'Parotta and Gravy',
    name: 'Chicken Kothu Parotta',
    description: 'Minced parotta griddled on iron tawa with eggs, chicken, onions and salna.',
    price: 175,
    isVeg: false,
    sortOrder: 2,
  },
  {
    category: 'Parotta and Gravy',
    name: 'Chettinad Chicken Gravy',
    description: 'Rich roasted coconut and spice gravy cooked the traditional Chettinad way.',
    price: 200,
    isVeg: false,
    sortOrder: 3,
  },

  // Meals (1)
  {
    category: 'Meals',
    name: 'South Indian Non-Veg Meals',
    description: 'Steamed rice, chicken kulambu, mutton chukka, rasam, curd, poriyal and appalam.',
    price: 210,
    isVeg: false,
    sortOrder: 1,
  },

  // Seafood (2)
  {
    category: 'Seafood',
    name: 'Nethili Fish Fry',
    description: 'Crispy golden anchovies marinated in chilli, turmeric and lemon.',
    price: 185,
    isVeg: false,
    sortOrder: 1,
  },
  {
    category: 'Seafood',
    name: 'Vanjaram (Seer Fish) Tawa Fry',
    description: 'Fresh seer fish slice pan-seared with KaaBa signature masala.',
    price: 290,
    isVeg: false,
    sortOrder: 2,
  },
];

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
      update: { sortOrder: cat.sortOrder },
      create: cat,
    });
    categoryMap.set(cat.name, saved.id);
  }

  // 2. 12 Sample Dishes
  for (const dish of DISHES) {
    const categoryId = categoryMap.get(dish.category);
    await prisma.menuItem.upsert({
      where: {
        categoryId_name: {
          categoryId,
          name: dish.name,
        },
      },
      update: {
        description: dish.description,
        price: dish.price,
        isVeg: dish.isVeg,
        sortOrder: dish.sortOrder,
      },
      create: {
        categoryId,
        name: dish.name,
        description: dish.description,
        price: dish.price,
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
      update: {
        deliveryFee: zone.deliveryFee,
        minOrder: zone.minOrder,
        isActive: zone.isActive,
      },
      create: zone,
    });
  }

  // 4. Settings
  for (const setting of DEFAULT_SETTINGS) {
    await prisma.setting.upsert({
      where: { key: setting.key },
      update: { value: setting.value },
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
