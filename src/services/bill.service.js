const prisma = require('../config/prisma');
const { RESTAURANT_INFO } = require('../config/env');
const { AppError } = require('../utils/errors');
const { formatINR, roundCurrency } = require('../utils/money');
const { formatISTDateTime } = require('../utils/time');

function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

async function getOrderForBill(orderId) {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: {
      user: { select: { id: true, name: true, phone: true } },
      address: true,
      deliveryZone: true,
      items: true,
    },
  });

  if (!order) {
    throw new AppError(404, 'Order not found', 'ORDER_NOT_FOUND');
  }
  return order;
}

function renderPrintableBillHtml(order) {
  const address = order.addressSnapshot || order.address;
  const formattedTime = formatISTDateTime(order.createdAt);

  const itemRows = order.items
    .map((item) => {
      const lineTotal = roundCurrency(item.priceSnapshot * item.qty);
      return `
        <tr>
          <td>${escapeHtml(item.nameSnapshot)}</td>
          <td class="num">${item.qty}</td>
          <td class="num">${escapeHtml(formatINR(item.priceSnapshot))}</td>
          <td class="num">${escapeHtml(formatINR(lineTotal))}</td>
        </tr>`;
    })
    .join('');

  const kotRows = order.items
    .map(
      (item) => `
      <tr>
        <td>${escapeHtml(item.nameSnapshot)}</td>
        <td class="num"><strong>x${item.qty}</strong></td>
      </tr>`
    )
    .join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Bill - ${escapeHtml(order.orderNumber)} | ${escapeHtml(RESTAURANT_INFO.name)}</title>
  <style>
    * { box-sizing: border-box; }
    body {
      font-family: 'Courier New', Courier, monospace;
      color: #2b140d;
      background: #fbf6ee;
      margin: 0;
      padding: 20px;
    }
    .sheet {
      max-width: 380px;
      margin: 0 auto;
      background: #fff;
      border: 1px solid #c08f55;
      padding: 16px;
    }
    .center { text-align: center; }
    .brand { font-size: 18px; font-weight: bold; color: #5a1f1a; margin: 0 0 4px; }
    .sub { font-size: 11px; line-height: 1.4; margin: 0 0 8px; }
    .divider { border-top: 1px dashed #2b140d; margin: 10px 0; }
    .meta { font-size: 12px; line-height: 1.5; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; }
    th, td { padding: 4px 2px; text-align: left; vertical-align: top; }
    th { border-bottom: 1px solid #2b140d; }
    .num { text-align: right; white-space: nowrap; }
    .totals td { padding: 3px 2px; }
    .grand td { font-size: 14px; font-weight: bold; border-top: 1px solid #2b140d; padding-top: 6px; }
    .kot-title { font-size: 14px; font-weight: bold; text-align: center; background: #fbf6ee; padding: 4px; border: 1px solid #2b140d; }
    .notes { font-size: 12px; background: #fbf6ee; padding: 6px; border-left: 3px solid #5a1f1a; margin-top: 8px; }
    .actions { text-align: center; margin-bottom: 14px; }
    .btn {
      background: #5a1f1a;
      color: #fbf6ee;
      border: none;
      padding: 10px 18px;
      font-size: 14px;
      cursor: pointer;
      border-radius: 4px;
    }
    @media print {
      body { background: #fff; padding: 0; }
      .sheet { border: none; max-width: 100%; width: 80mm; padding: 4px; }
      .actions { display: none; }
    }
  </style>
</head>
<body>
  <div class="actions">
    <button class="btn" type="button" onclick="window.print()">Print Customer Bill &amp; KOT</button>
  </div>
  <div class="sheet">
    <div class="center">
      <h1 class="brand">${escapeHtml(RESTAURANT_INFO.name)}</h1>
      <p class="sub">
        ${escapeHtml(RESTAURANT_INFO.address)}<br/>
        Ph: ${escapeHtml(RESTAURANT_INFO.phones.join(' | '))}
      </p>
    </div>

    <div class="divider"></div>
    <div class="meta">
      <div><strong>Order #:</strong> ${escapeHtml(order.orderNumber)}</div>
      <div><strong>Date:</strong> ${escapeHtml(formattedTime)} IST</div>
      <div><strong>Type:</strong> ${escapeHtml(order.orderType)} | <strong>Status:</strong> ${escapeHtml(order.status)}</div>
      <div><strong>Payment:</strong> ${escapeHtml(order.paymentMethod)} (${escapeHtml(order.paymentStatus)})</div>
      <div><strong>Customer:</strong> ${escapeHtml(order.user?.name || 'Guest')} (${escapeHtml(order.user?.phone || '')})</div>
      ${
        address
          ? `<div><strong>Address:</strong> ${escapeHtml(address.line1)}${
              address.landmark ? `, ${escapeHtml(address.landmark)}` : ''
            }, ${escapeHtml(address.area)} - ${escapeHtml(address.pincode)}</div>`
          : ''
      }
    </div>

    <div class="divider"></div>
    <table>
      <thead>
        <tr>
          <th>Item</th>
          <th class="num">Qty</th>
          <th class="num">Rate</th>
          <th class="num">Amt</th>
        </tr>
      </thead>
      <tbody>
        ${itemRows}
      </tbody>
    </table>

    <div class="divider"></div>
    <table class="totals">
      <tr>
        <td>Subtotal</td>
        <td class="num">${escapeHtml(formatINR(order.subtotal))}</td>
      </tr>
      ${
        order.discount > 0
          ? `<tr><td>Discount${order.couponCode ? ` (${escapeHtml(order.couponCode)})` : ''}</td><td class="num">-${escapeHtml(formatINR(order.discount))}</td></tr>`
          : ''
      }
      <tr>
        <td>Delivery Fee</td>
        <td class="num">${escapeHtml(formatINR(order.deliveryFee))}</td>
      </tr>
      <tr class="grand">
        <td>GRAND TOTAL</td>
        <td class="num">${escapeHtml(formatINR(order.total))}</td>
      </tr>
    </table>

    ${order.notes ? `<div class="notes"><strong>Notes:</strong> ${escapeHtml(order.notes)}</div>` : ''}

    <div class="divider"></div>
    <p class="center sub">Thank you for dining with KaaBa Family Restaurant!</p>

    <div class="divider"></div>
    <div class="kot-title">KITCHEN ORDER TICKET (KOT)</div>
    <div class="meta" style="margin-top:6px;">
      <div><strong>Order #:</strong> ${escapeHtml(order.orderNumber)} (${escapeHtml(order.orderType)})</div>
      <div><strong>Time:</strong> ${escapeHtml(formattedTime)}</div>
    </div>
    <table style="margin-top:6px;">
      <thead>
        <tr><th>Dish</th><th class="num">Qty</th></tr>
      </thead>
      <tbody>
        ${kotRows}
      </tbody>
    </table>
    ${order.notes ? `<div class="notes"><strong>Kitchen Note:</strong> ${escapeHtml(order.notes)}</div>` : ''}
  </div>
</body>
</html>`;
}

module.exports = {
  getOrderForBill,
  renderPrintableBillHtml,
};
