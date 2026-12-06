const express = require('express');
const orderController = require('../controllers/order.controller');
const { authenticateCustomer } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const { createOrderSchema } = require('../validators/order.validator');
const { uuidParamSchema } = require('../validators/catalog.validator');

const router = express.Router();

router.use(authenticateCustomer);

router.post('/', validate({ body: createOrderSchema }), orderController.createOrder);
router.get('/my', orderController.getMyOrders);
router.get('/:id', validate({ params: uuidParamSchema }), orderController.getOrderById);

module.exports = router;
