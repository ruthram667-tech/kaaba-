const express = require('express');
const addressController = require('../controllers/address.controller');
const { authenticateCustomer } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const { addressBodySchema, uuidParamSchema } = require('../validators/catalog.validator');

const router = express.Router();

router.use(authenticateCustomer);

router.get('/', addressController.listAddresses);
router.post('/', validate({ body: addressBodySchema }), addressController.createAddress);
router.put(
  '/:id',
  validate({ params: uuidParamSchema, body: addressBodySchema }),
  addressController.updateAddress
);
router.delete('/:id', validate({ params: uuidParamSchema }), addressController.deleteAddress);

module.exports = router;
