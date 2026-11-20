const { z } = require('zod');

const createTierSchema = z.object({
  title: z
    .string({ required_error: 'Tier title is required' })
    .trim()
    .min(1, 'Tier title cannot be empty')
    .max(80, 'Tier title cannot exceed 80 characters'),
  description: z
    .string({ required_error: 'Tier description is required' })
    .trim()
    .min(1, 'Tier description cannot be empty')
    .max(1000, 'Tier description cannot exceed 1000 characters'),
  priceAmount: z
    .number({ required_error: 'Price amount is required' })
    .int('Price amount must be an integer represented in minor units (e.g. cents)')
    .min(0, 'Tier price cannot be negative'),
  currency: z
    .string()
    .length(3, 'Currency must be 3 characters (ISO 4217)')
    .default('USD')
    .transform((val) => val.toUpperCase()),
  billingInterval: z
    .enum(['monthly', 'yearly'], {
      errorMap: () => ({ message: 'Billing interval must be monthly or yearly' }),
    })
    .default('monthly'),
  benefits: z
    .array(
      z
        .string()
        .trim()
        .min(1, 'Benefit item cannot be empty')
        .max(200, 'Benefit cannot exceed 200 characters')
    )
    .default([]),
  maxSubscribers: z
    .number()
    .int('Max subscribers must be an integer')
    .min(1, 'Max subscribers must be at least 1')
    .nullable()
    .optional(),
  order: z.number().int().min(0).optional(),
});

const updateTierSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, 'Tier title cannot be empty')
    .max(80, 'Tier title cannot exceed 80 characters')
    .optional(),
  description: z
    .string()
    .trim()
    .min(1, 'Tier description cannot be empty')
    .max(1000, 'Tier description cannot exceed 1000 characters')
    .optional(),
  priceAmount: z
    .number()
    .int('Price amount must be an integer represented in minor units (e.g. cents)')
    .min(0, 'Tier price cannot be negative')
    .optional(),
  currency: z
    .string()
    .length(3, 'Currency must be 3 characters (ISO 4217)')
    .transform((val) => val.toUpperCase())
    .optional(),
  billingInterval: z
    .enum(['monthly', 'yearly'], {
      errorMap: () => ({ message: 'Billing interval must be monthly or yearly' }),
    })
    .optional(),
  benefits: z
    .array(
      z
        .string()
        .trim()
        .min(1, 'Benefit item cannot be empty')
        .max(200, 'Benefit cannot exceed 200 characters')
    )
    .optional(),
  maxSubscribers: z
    .number()
    .int('Max subscribers must be an integer')
    .min(1, 'Max subscribers must be at least 1')
    .nullable()
    .optional(),
  isActive: z.boolean().optional(),
  isArchived: z.boolean().optional(),
  order: z.number().int().min(0).optional(),
});

const reorderTiersSchema = z
  .object({
    tierIds: z
      .array(z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid tier ID format in tierIds list'))
      .min(1, 'At least one tier ID is required in tierIds')
      .optional(),
    tiers: z
      .array(
        z.object({
          id: z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid tier ID format in tiers item'),
          order: z.number().int().min(0, 'Order must be non-negative'),
        })
      )
      .min(1, 'At least one tier order item is required')
      .optional(),
  })
  .refine((data) => Boolean(data.tierIds || data.tiers), {
    message: 'Either tierIds array or tiers array must be provided for reordering',
  });

module.exports = {
  createTierSchema,
  updateTierSchema,
  reorderTiersSchema,
};
