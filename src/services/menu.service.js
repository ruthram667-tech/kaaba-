const prisma = require('../config/prisma');
const { AppError } = require('../utils/errors');

async function getPublicMenu({ vegOnly = false, search = '' } = {}) {
  const itemWhere = {
    isAvailable: true,
    ...(vegOnly ? { isVeg: true } : {}),
    ...(search
      ? {
          OR: [
            { name: { contains: search, mode: 'insensitive' } },
            { description: { contains: search, mode: 'insensitive' } },
          ],
        }
      : {}),
  };

  const categories = await prisma.category.findMany({
    orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    include: {
      items: {
        where: itemWhere,
        orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      },
    },
  });

  // Only include categories that have matching available items when searching/filtering
  return categories.filter((c) => c.items.length > 0);
}

async function listAllCategories() {
  return prisma.category.findMany({
    orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    include: {
      _count: { select: { items: true } },
    },
  });
}

async function createCategory(data) {
  return prisma.category.create({ data });
}

async function updateCategory(id, data) {
  return prisma.category.update({
    where: { id },
    data,
  });
}

async function deleteCategory(id) {
  const itemCount = await prisma.menuItem.count({ where: { categoryId: id } });
  if (itemCount > 0) {
    throw new AppError(
      409,
      'Cannot delete a category that still has menu items. Move or delete the items first.',
      'CATEGORY_NOT_EMPTY'
    );
  }
  return prisma.category.delete({ where: { id } });
}

async function listAllMenuItems() {
  return prisma.menuItem.findMany({
    orderBy: [{ category: { sortOrder: 'asc' } }, { sortOrder: 'asc' }, { name: 'asc' }],
    include: {
      category: { select: { id: true, name: true } },
    },
  });
}

async function createMenuItem(data) {
  const category = await prisma.category.findUnique({ where: { id: data.categoryId } });
  if (!category) {
    throw new AppError(404, 'Category not found', 'CATEGORY_NOT_FOUND');
  }
  return prisma.menuItem.create({
    data,
    include: { category: { select: { id: true, name: true } } },
  });
}

async function updateMenuItem(id, data) {
  if (data.categoryId) {
    const category = await prisma.category.findUnique({ where: { id: data.categoryId } });
    if (!category) {
      throw new AppError(404, 'Category not found', 'CATEGORY_NOT_FOUND');
    }
  }
  return prisma.menuItem.update({
    where: { id },
    data,
    include: { category: { select: { id: true, name: true } } },
  });
}

async function deleteMenuItem(id) {
  return prisma.menuItem.delete({ where: { id } });
}

async function toggleMenuItemAvailability(id, isAvailable) {
  const existing = await prisma.menuItem.findUnique({ where: { id } });
  if (!existing) {
    throw new AppError(404, 'Menu item not found', 'MENU_ITEM_NOT_FOUND');
  }
  const nextValue = typeof isAvailable === 'boolean' ? isAvailable : !existing.isAvailable;
  return prisma.menuItem.update({
    where: { id },
    data: { isAvailable: nextValue },
    include: { category: { select: { id: true, name: true } } },
  });
}

module.exports = {
  getPublicMenu,
  listAllCategories,
  createCategory,
  updateCategory,
  deleteCategory,
  listAllMenuItems,
  createMenuItem,
  updateMenuItem,
  deleteMenuItem,
  toggleMenuItemAvailability,
};
