const openapiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'KaaBa Family Restaurant API',
    version: '1.0.0',
    description:
      'Single-restaurant food delivery, pickup, bulk order, Razorpay payment, and admin panel API for KaaBa Family Restaurant, Batlagundu, Tamil Nadu.',
  },
  servers: [
    { url: '/', description: 'Current host' },
  ],
  components: {
    securitySchemes: {
      CustomerBearer: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description: 'Customer JWT obtained from POST /api/auth/verify-otp',
      },
      AdminBearer: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description: 'Admin JWT obtained from POST /api/admin/login',
      },
    },
  },
  paths: {
    '/api/health': {
      get: {
        tags: ['System'],
        summary: 'Health check',
        responses: { 200: { description: 'Service and database healthy' } },
      },
    },
    '/api/settings/public': {
      get: {
        tags: ['Public'],
        summary: 'Get shop open/closed status, hours, and restaurant contact details',
        responses: { 200: { description: 'Public settings' } },
      },
    },
    '/api/menu': {
      get: {
        tags: ['Public'],
        summary: 'Get categories with available menu items',
        parameters: [
          { name: 'veg', in: 'query', schema: { type: 'string', enum: ['true', 'false'] } },
          { name: 'search', in: 'query', schema: { type: 'string' } },
        ],
        responses: { 200: { description: 'Menu categories and items' } },
      },
    },
    '/api/delivery-zones': {
      get: {
        tags: ['Public'],
        summary: 'List active delivery zones with fees and minimum orders',
        responses: { 200: { description: 'Delivery zones list' } },
      },
    },
    '/api/coupons/validate': {
      post: {
        tags: ['Public'],
        summary: 'Validate a coupon code against an order subtotal',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['code', 'subtotal'],
                properties: {
                  code: { type: 'string', example: 'KAABA10' },
                  subtotal: { type: 'number', example: 450 },
                },
              },
            },
          },
        },
        responses: { 200: { description: 'Discount calculation' }, 400: { description: 'Invalid or ineligible coupon' } },
      },
    },
    '/api/auth/send-otp': {
      post: {
        tags: ['Customer Auth'],
        summary: 'Send 6-digit login OTP (rate limited: 3 per 10 mins per phone)',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['phone'],
                properties: { phone: { type: 'string', example: '+919025811793' } },
              },
            },
          },
        },
        responses: { 200: { description: 'OTP sent' }, 429: { description: 'Rate limit exceeded' } },
      },
    },
    '/api/auth/verify-otp': {
      post: {
        tags: ['Customer Auth'],
        summary: 'Verify OTP and receive customer JWT',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['phone', 'otp'],
                properties: {
                  phone: { type: 'string', example: '+919025811793' },
                  otp: { type: 'string', example: '123456' },
                  name: { type: 'string', example: 'Karthik' },
                },
              },
            },
          },
        },
        responses: { 200: { description: 'JWT token and user profile' }, 401: { description: 'Invalid or expired OTP' } },
      },
    },
    '/api/addresses': {
      get: {
        tags: ['Addresses'],
        security: [{ CustomerBearer: [] }],
        summary: 'List saved customer addresses',
        responses: { 200: { description: 'Addresses array' } },
      },
      post: {
        tags: ['Addresses'],
        security: [{ CustomerBearer: [] }],
        summary: 'Create a delivery address',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['line1', 'area', 'pincode'],
                properties: {
                  line1: { type: 'string', example: '14 Gandhi Nagar' },
                  landmark: { type: 'string', example: 'Near Jio Smart Point' },
                  area: { type: 'string', example: 'Batlagundu Town' },
                  pincode: { type: 'string', example: '624202' },
                  lat: { type: 'number' },
                  lng: { type: 'number' },
                },
              },
            },
          },
        },
        responses: { 201: { description: 'Created address' } },
      },
    },
    '/api/addresses/{id}': {
      put: {
        tags: ['Addresses'],
        security: [{ CustomerBearer: [] }],
        summary: 'Update address',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { 200: { description: 'Updated address' } },
      },
      delete: {
        tags: ['Addresses'],
        security: [{ CustomerBearer: [] }],
        summary: 'Delete address',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { 200: { description: 'Deleted' } },
      },
    },
    '/api/orders': {
      post: {
        tags: ['Orders'],
        security: [{ CustomerBearer: [] }],
        summary: 'Create an order (server recalculates all prices, delivery fee, and coupons)',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['paymentMethod', 'items'],
                properties: {
                  orderType: { type: 'string', enum: ['DELIVERY', 'PICKUP', 'BULK'] },
                  paymentMethod: { type: 'string', enum: ['COD', 'ONLINE'] },
                  addressId: { type: 'string', format: 'uuid' },
                  deliveryZoneId: { type: 'string', format: 'uuid' },
                  couponCode: { type: 'string' },
                  notes: { type: 'string' },
                  items: {
                    type: 'array',
                    items: {
                      type: 'object',
                      required: ['menuItemId', 'qty'],
                      properties: {
                        menuItemId: { type: 'string', format: 'uuid' },
                        qty: { type: 'integer', minimum: 1 },
                      },
                    },
                  },
                },
              },
            },
          },
        },
        responses: { 201: { description: 'Order created (plus razorpay details for ONLINE)' } },
      },
    },
    '/api/orders/my': {
      get: {
        tags: ['Orders'],
        security: [{ CustomerBearer: [] }],
        summary: 'Get authenticated customer order history',
        responses: { 200: { description: 'Customer orders' } },
      },
    },
    '/api/orders/{id}': {
      get: {
        tags: ['Orders'],
        security: [{ CustomerBearer: [] }],
        summary: 'Get customer order details and live status',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { 200: { description: 'Order details' }, 404: { description: 'Order not found' } },
      },
    },
    '/api/payments/razorpay/create': {
      post: {
        tags: ['Payments'],
        security: [{ CustomerBearer: [] }],
        summary: 'Create or retrieve Razorpay order for an ONLINE order',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['orderId'],
                properties: { orderId: { type: 'string', format: 'uuid' } },
              },
            },
          },
        },
        responses: { 200: { description: 'Razorpay order payload' } },
      },
    },
    '/api/payments/razorpay/webhook': {
      post: {
        tags: ['Payments'],
        summary: 'Razorpay webhook endpoint (verifies x-razorpay-signature)',
        responses: { 200: { description: 'Webhook processed' }, 400: { description: 'Invalid signature' } },
      },
    },
    '/api/admin/login': {
      post: {
        tags: ['Admin'],
        summary: 'Admin login (OWNER or STAFF)',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['phone', 'password'],
                properties: {
                  phone: { type: 'string', example: '+919025811793' },
                  password: { type: 'string' },
                },
              },
            },
          },
        },
        responses: { 200: { description: 'Admin JWT and profile' } },
      },
    },
    '/api/admin/orders': {
      get: {
        tags: ['Admin'],
        security: [{ AdminBearer: [] }],
        summary: 'List orders filtered by status and IST date (YYYY-MM-DD)',
        parameters: [
          { name: 'status', in: 'query', schema: { type: 'string' } },
          { name: 'date', in: 'query', schema: { type: 'string', example: '2026-12-06' } },
        ],
        responses: { 200: { description: 'Orders list' } },
      },
    },
    '/api/admin/orders/{id}/status': {
      patch: {
        tags: ['Admin'],
        security: [{ AdminBearer: [] }],
        summary: 'Transition order status (enforces valid state flow)',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['status'],
                properties: {
                  status: {
                    type: 'string',
                    enum: ['ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED'],
                  },
                },
              },
            },
          },
        },
        responses: { 200: { description: 'Updated order' }, 400: { description: 'Invalid transition' } },
      },
    },
    '/api/admin/orders/{id}/bill': {
      get: {
        tags: ['Admin'],
        security: [{ AdminBearer: [] }],
        summary: 'Printable HTML bill and Kitchen Order Ticket (KOT)',
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } },
          { name: 'format', in: 'query', schema: { type: 'string', enum: ['html', 'json'] } },
        ],
        responses: { 200: { description: 'HTML receipt or JSON bill data' } },
      },
    },
    '/api/admin/menu-items': {
      get: { tags: ['Admin Menu'], security: [{ AdminBearer: [] }], summary: 'List all menu items', responses: { 200: { description: 'Menu items' } } },
      post: { tags: ['Admin Menu'], security: [{ AdminBearer: [] }], summary: 'Create menu item (OWNER)', responses: { 201: { description: 'Created' } } },
    },
    '/api/admin/menu-items/{id}/availability': {
      patch: { tags: ['Admin Menu'], security: [{ AdminBearer: [] }], summary: 'Toggle sold-out switch', parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'Updated' } } },
    },
    '/api/admin/upload-image': {
      post: { tags: ['Admin Menu'], security: [{ AdminBearer: [] }], summary: 'Upload dish photo to Cloudinary (OWNER)', responses: { 200: { description: 'Uploaded image URL' } } },
    },
    '/api/admin/settings': {
      get: { tags: ['Admin Settings'], security: [{ AdminBearer: [] }], summary: 'Get shop settings', responses: { 200: { description: 'Settings' } } },
      patch: { tags: ['Admin Settings'], security: [{ AdminBearer: [] }], summary: 'Update shop open/closed, hours, default delivery fee (OWNER)', responses: { 200: { description: 'Updated settings' } } },
    },
    '/api/admin/reports/daily': {
      get: {
        tags: ['Admin Reports'],
        security: [{ AdminBearer: [] }],
        summary: 'Daily sales summary report (IST)',
        parameters: [{ name: 'date', in: 'query', schema: { type: 'string' } }],
        responses: { 200: { description: 'Daily metrics' } },
      },
    },
    '/api/admin/reports/range': {
      get: {
        tags: ['Admin Reports'],
        security: [{ AdminBearer: [] }],
        summary: 'Date range sales report (OWNER)',
        parameters: [
          { name: 'from', in: 'query', required: true, schema: { type: 'string' } },
          { name: 'to', in: 'query', required: true, schema: { type: 'string' } },
        ],
        responses: { 200: { description: 'Range metrics' } },
      },
    },
  },
};

module.exports = openapiSpec;
