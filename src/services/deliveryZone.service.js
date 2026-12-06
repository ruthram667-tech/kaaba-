const prisma = require('../config/prisma');

async function listActiveDeliveryZones() {
  return prisma.deliveryZone.findMany({
    where: { isActive: true },
    orderBy: { areaName: 'asc' },
  });
}

async function listAllDeliveryZones() {
  return prisma.deliveryZone.findMany({
    orderBy: [{ isActive: 'desc' }, { areaName: 'asc' }],
  });
}

async function createDeliveryZone(data) {
  return prisma.deliveryZone.create({ data });
}

async function updateDeliveryZone(id, data) {
  return prisma.deliveryZone.update({
    where: { id },
    data,
  });
}

async function deleteDeliveryZone(id) {
  return prisma.deliveryZone.delete({ where: { id } });
}

module.exports = {
  listActiveDeliveryZones,
  listAllDeliveryZones,
  createDeliveryZone,
  updateDeliveryZone,
  deleteDeliveryZone,
};
