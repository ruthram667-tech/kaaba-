const { asyncHandler } = require('../utils/asyncHandler');
const addressService = require('../services/address.service');

const listAddresses = asyncHandler(async (req, res) => {
  const addresses = await addressService.listUserAddresses(req.user.id);
  res.json({ addresses });
});

const createAddress = asyncHandler(async (req, res) => {
  const address = await addressService.createAddress(req.user.id, req.body);
  res.status(201).json({ address });
});

const updateAddress = asyncHandler(async (req, res) => {
  const address = await addressService.updateAddress(req.user.id, req.params.id, req.body);
  res.json({ address });
});

const deleteAddress = asyncHandler(async (req, res) => {
  await addressService.deleteAddress(req.user.id, req.params.id);
  res.json({ message: 'Address deleted' });
});

module.exports = {
  listAddresses,
  createAddress,
  updateAddress,
  deleteAddress,
};
