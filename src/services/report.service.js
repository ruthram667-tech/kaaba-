const prisma = require('../config/prisma');
const { getISTDayRange, getISTCustomRange } = require('../utils/time');
const { roundCurrency } = require('../utils/money');

function aggregateOrdersReport(orders, metadata) {
  const activeOrders = orders.filter((o) => o.status !== 'CANCELLED');
  const cancelledOrders = orders.filter((o) => o.status === 'CANCELLED');

  let revenue = 0;
  let paidRevenue = 0;
  let pendingRevenue = 0;
  let totalDiscounts = 0;
  let totalDeliveryFees = 0;

  const paymentBreakdown = {
    COD: { count: 0, total: 0 },
    ONLINE: { count: 0, total: 0, paidCount: 0, paidTotal: 0 },
  };

  const orderTypeBreakdown = {
    DELIVERY: { count: 0, total: 0 },
    PICKUP: { count: 0, total: 0 },
    BULK: { count: 0, total: 0 },
  };

  const dishStats = new Map();

  for (const order of activeOrders) {
    revenue += order.total;
    totalDiscounts += order.discount;
    totalDeliveryFees += order.deliveryFee;

    if (order.paymentStatus === 'PAID') {
      paidRevenue += order.total;
    } else if (order.paymentStatus === 'PENDING') {
      pendingRevenue += order.total;
    }

    if (order.paymentMethod === 'COD') {
      paymentBreakdown.COD.count += 1;
      paymentBreakdown.COD.total += order.total;
    } else if (order.paymentMethod === 'ONLINE') {
      paymentBreakdown.ONLINE.count += 1;
      paymentBreakdown.ONLINE.total += order.total;
      if (order.paymentStatus === 'PAID') {
        paymentBreakdown.ONLINE.paidCount += 1;
        paymentBreakdown.ONLINE.paidTotal += order.total;
      }
    }

    if (orderTypeBreakdown[order.orderType]) {
      orderTypeBreakdown[order.orderType].count += 1;
      orderTypeBreakdown[order.orderType].total += order.total;
    }

    for (const item of order.items || []) {
      const key = item.nameSnapshot;
      const prev = dishStats.get(key) || { name: key, qty: 0, revenue: 0 };
      prev.qty += item.qty;
      prev.revenue += item.priceSnapshot * item.qty;
      dishStats.set(key, prev);
    }
  }

  const topDishes = [...dishStats.values()]
    .map((d) => ({ ...d, revenue: roundCurrency(d.revenue) }))
    .sort((a, b) => b.qty - a.qty || b.revenue - a.revenue)
    .slice(0, 15);

  return {
    ...metadata,
    totalOrders: activeOrders.length,
    cancelledOrders: cancelledOrders.length,
    revenue: roundCurrency(revenue),
    paidRevenue: roundCurrency(paidRevenue),
    pendingRevenue: roundCurrency(pendingRevenue),
    totalDiscounts: roundCurrency(totalDiscounts),
    totalDeliveryFees: roundCurrency(totalDeliveryFees),
    paymentBreakdown: {
      COD: {
        count: paymentBreakdown.COD.count,
        total: roundCurrency(paymentBreakdown.COD.total),
      },
      ONLINE: {
        count: paymentBreakdown.ONLINE.count,
        total: roundCurrency(paymentBreakdown.ONLINE.total),
        paidCount: paymentBreakdown.ONLINE.paidCount,
        paidTotal: roundCurrency(paymentBreakdown.ONLINE.paidTotal),
      },
    },
    orderTypeBreakdown: {
      DELIVERY: {
        count: orderTypeBreakdown.DELIVERY.count,
        total: roundCurrency(orderTypeBreakdown.DELIVERY.total),
      },
      PICKUP: {
        count: orderTypeBreakdown.PICKUP.count,
        total: roundCurrency(orderTypeBreakdown.PICKUP.total),
      },
      BULK: {
        count: orderTypeBreakdown.BULK.count,
        total: roundCurrency(orderTypeBreakdown.BULK.total),
      },
    },
    topDishes,
  };
}

async function getDailyReport(dateStr) {
  const { dateStr: resolvedDate, start, end } = getISTDayRange(dateStr);
  const orders = await prisma.order.findMany({
    where: { createdAt: { gte: start, lt: end } },
    include: { items: true },
  });

  return aggregateOrdersReport(orders, {
    period: 'daily',
    date: resolvedDate,
    timezone: 'Asia/Kolkata',
  });
}

async function getRangeReport(from, to) {
  const { start, end } = getISTCustomRange(from, to);
  const orders = await prisma.order.findMany({
    where: { createdAt: { gte: start, lt: end } },
    include: { items: true },
  });

  return aggregateOrdersReport(orders, {
    period: 'range',
    from,
    to,
    timezone: 'Asia/Kolkata',
  });
}

module.exports = {
  aggregateOrdersReport,
  getDailyReport,
  getRangeReport,
};
