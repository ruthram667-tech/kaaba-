const prisma = require('../config/prisma');
const { AppError } = require('../utils/errors');

async function listUserAddresses(userId) {
  return prisma.address.findMany({
    where: { userId },
    orderBy: { createdAt: 'desc' },
  });
}

async function createAddress(userId, data) {
  return prisma.address.create({
    data: {
      ...data,
      userId,
    },
  });
}

async function updateAddress(userId, addressId, data) {
  const existing = await prisma.address.findUnique({ where: { id: addressId } });
  if (!existing || existing.userId !== userId) {
    throw new AppError(404, 'Address not found', 'ADDRESS_NOT_FOUND');
  }
  return prisma.address.update({
    where: { id: addressId },
    data,
  });
}

async function deleteAddress(userId, addressId) {
  const existing = await prisma.address.findUnique({ where: { id: addressId } });
  if (!existing || existing.userId !== userId) {
    throw new AppError(404, 'Address not found', 'ADDRESS_NOT_FOUND');
  }
  return prisma.address.delete({ where: { id: addressId } });
}

module.exports = {
  listUserAddresses,
  createAddress,
  updateAddress,
  deleteAddress,
};
