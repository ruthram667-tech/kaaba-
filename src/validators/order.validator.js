const { z } = require('zod');

const orderItemInputSchema = z.object({
  menuItemId: z.string().uuid('Invalid menuItemId'),
  qty: z.number().int().min(1, 'Quantity must be at least 1').max(100, 'Maximum 100 per item'),
});

const createOrderSchema = z.object({
  orderType: z.enum(['DELIVERY', 'PICKUP', 'BULK']).default('DELIVERY'),
  paymentMethod: z.enum(['COD', 'ONLINE']).default('COD'),
  addressId: z.string().uuid('Invalid addressId').optional().nullable(),
  deliveryZoneId: z.string().uuid('Invalid deliveryZoneId').optional().nullable(),
  couponCode: z
    .string()
    .trim()
    .max(30)
    .transform((s) => (s ? s.toUpperCase() : undefined))
    .optional()
    .nullable(),
  notes: z.string().trim().max(500).optional().nullable(),
  items: z
    .array(orderItemInputSchema)
    .min(1, 'Order must contain at least one item')
    .max(50, 'Too many distinct items in one order'),
});

const createRazorpayOrderSchema = z.object({
  orderId: z.string().uuid('Invalid orderId'),
});

const updateOrderStatusSchema = z.object({
  status: z.enum([
    'NEW',
    'ACCEPTED',
    'PREPARING',
    'OUT_FOR_DELIVERY',
    'DELIVERED',
    'CANCELLED',
  ]),
});

const adminOrdersQuerySchema = z.object({
  status: z.string().trim().optional(),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'date must be YYYY-MM-DD')
    .optional(),
});

const dailyReportQuerySchema = z.object({
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'date must be YYYY-MM-DD')
    .optional(),
});

const rangeReportQuerySchema = z
  .object({
    from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'from must be YYYY-MM-DD'),
    to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'to must be YYYY-MM-DD'),
  })
  .refine((d) => d.from <= d.to, {
    message: 'from date must be before or equal to to date',
    path: ['to'],
  });

module.exports = {
  createOrderSchema,
  createRazorpayOrderSchema,
  updateOrderStatusSchema,
  adminOrdersQuerySchema,
  dailyReportQuerySchema,
  rangeReportQuerySchema,
};
