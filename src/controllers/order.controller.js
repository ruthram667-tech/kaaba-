const { asyncHandler } = require('../utils/asyncHandler');
const orderService = require('../services/order.service');

const createOrder = asyncHandler(async (req, res) => {
  const result = await orderService.createOrder(req.user.id, req.body);
  res.status(201).json(result);
});

const getMyOrders = asyncHandler(async (req, res) => {
  const result = await orderService.getCustomerOrders(req.user.id, {
    page: req.query.page,
    limit: req.query.limit,
  });
  res.json(result);
});

const getOrderById = asyncHandler(async (req, res) => {
  const order = await orderService.getCustomerOrderById(req.user.id, req.params.id);
  res.json({ order });
});

module.exports = {
  createOrder,
  getMyOrders,
  getOrderById,
};
