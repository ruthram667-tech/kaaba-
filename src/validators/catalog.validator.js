const { z } = require('zod');

const uuidParamSchema = z.object({
  id: z.string().uuid('Invalid ID format'),
});

const addressBodySchema = z.object({
  line1: z.string().trim().min(5, 'Address line1 must be at least 5 characters').max(200),
  landmark: z.string().trim().max(120).optional().nullable(),
  area: z.string().trim().min(2, 'Area is required').max(100),
  pincode: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'Pincode must be a 6-digit Indian postal code'),
  lat: z.number().min(-90).max(90).optional().nullable(),
  lng: z.number().min(-180).max(180).optional().nullable(),
});

const categoryBodySchema = z.object({
  name: z.string().trim().min(2).max(80),
  sortOrder: z.number().int().min(0).max(10000).optional().default(0),
});

const imageUrlSchema = z
  .union([
    z.null(),
    z.string().trim().transform((val) => (val === '' ? null : val)),
  ])
  .optional()
  .refine(
    (val) => {
      if (val === undefined || val === null) return true;
      if (val.startsWith('/') && !val.startsWith('//')) {
        return /^\/[A-Za-z0-9\-._~/]+$/.test(val);
      }
      try {
        const parsed = new URL(val);
        return parsed.protocol === 'https:' || parsed.protocol === 'http:';
      } catch {
        return false;
      }
    },
    { message: 'imageUrl must be a valid URL or relative path starting with /' }
  );

const menuItemBodySchema = z.object({
  categoryId: z.string().uuid('Invalid categoryId'),
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(500).optional().default(''),
  price: z.number().positive('Price must be greater than 0').max(100000),
  imageUrl: imageUrlSchema,
  isVeg: z.boolean().optional().default(false),
  isAvailable: z.boolean().optional().default(true),
  sortOrder: z.number().int().min(0).max(10000).optional().default(0),
});

const menuItemUpdateSchema = menuItemBodySchema.partial();

const availabilityToggleSchema = z.object({
  isAvailable: z.boolean().optional(),
});

const deliveryZoneBodySchema = z.object({
  areaName: z.string().trim().min(2).max(100),
  deliveryFee: z.number().min(0).max(5000),
  minOrder: z.number().min(0).max(50000),
  isActive: z.boolean().optional().default(true),
});

const deliveryZoneUpdateSchema = deliveryZoneBodySchema.partial();

const couponBodySchema = z
  .object({
    code: z
      .string()
      .trim()
      .min(3)
      .max(30)
      .regex(/^[A-Za-z0-9_-]+$/, 'Coupon code can contain only letters, numbers, - and _')
      .transform((s) => s.toUpperCase()),
    type: z.enum(['PERCENT', 'FLAT']),
    value: z.number().positive('Coupon value must be positive'),
    minOrder: z.number().min(0).max(100000).optional().default(0),
    expiresAt: z
      .string()
      .datetime({ offset: true })
      .or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/))
      .optional()
      .nullable(),
    isActive: z.boolean().optional().default(true),
  })
  .refine((data) => !(data.type === 'PERCENT' && data.value > 100), {
    message: 'Percentage discount cannot exceed 100%',
    path: ['value'],
  });

const couponUpdateSchema = z
  .object({
    code: z
      .string()
      .trim()
      .min(3)
      .max(30)
      .regex(/^[A-Za-z0-9_-]+$/)
      .transform((s) => s.toUpperCase())
      .optional(),
    type: z.enum(['PERCENT', 'FLAT']).optional(),
    value: z.number().positive().optional(),
    minOrder: z.number().min(0).max(100000).optional(),
    expiresAt: z
      .string()
      .datetime({ offset: true })
      .or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/))
      .optional()
      .nullable(),
    isActive: z.boolean().optional(),
  });

const validateCouponSchema = z.object({
  code: z.string().trim().min(1, 'Coupon code is required').max(30).transform((s) => s.toUpperCase()),
  subtotal: z.number().nonnegative('Subtotal cannot be negative'),
});

const settingsPatchSchema = z
  .object({
    isShopOpen: z.boolean().optional(),
    acceptingOrders: z.boolean().optional(),
    openTime: z
      .string()
      .regex(/^([01]\d|2[0-3]):([0-5]\d)$/, 'openTime must be HH:mm (24h)')
      .optional(),
    closeTime: z
      .string()
      .regex(/^([01]\d|2[0-3]):([0-5]\d)$/, 'closeTime must be HH:mm (24h)')
      .optional(),
    defaultDeliveryFee: z.number().min(0).max(5000).optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Provide at least one setting to update',
  });

module.exports = {
  uuidParamSchema,
  addressBodySchema,
  categoryBodySchema,
  menuItemBodySchema,
  menuItemUpdateSchema,
  availabilityToggleSchema,
  deliveryZoneBodySchema,
  deliveryZoneUpdateSchema,
  couponBodySchema,
  couponUpdateSchema,
  validateCouponSchema,
  settingsPatchSchema,
};
