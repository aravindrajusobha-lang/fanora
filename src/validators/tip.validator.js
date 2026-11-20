const { z } = require('zod');

const objectIdRegex = /^[0-9a-fA-F]{24}$/;

const MIN_TIP_AMOUNT = 100; // $1.00 in minor units
const MAX_TIP_AMOUNT = 1000000; // $10,000.00 in minor units

const createTipSchema = z
  .object({
    creatorId: z
      .string({ required_error: 'Creator ID is required' })
      .regex(objectIdRegex, 'Invalid Creator ID format'),
    amount: z
      .number({ required_error: 'Tip amount is required' })
      .int('Tip amount must be an integer represented in minor units (e.g. cents)')
      .min(MIN_TIP_AMOUNT, `Minimum tip amount is ${MIN_TIP_AMOUNT} minor units ($1.00)`)
      .max(MAX_TIP_AMOUNT, `Maximum tip amount is ${MAX_TIP_AMOUNT} minor units ($10,000.00)`),
    currency: z
      .string()
      .length(3, 'Currency must be 3 characters')
      .default('USD')
      .transform((val) => val.toUpperCase()),
    message: z
      .string()
      .trim()
      .max(500, 'Message cannot exceed 500 characters')
      .optional()
      .default(''),
    isAnonymous: z.boolean().optional().default(false),
    isPublic: z.boolean().optional().default(true),
    // Status forgery rejection: Client cannot pass payment status or paid flag
    status: z.never().optional(),
    isPaid: z.never().optional(),
    payment: z.never().optional(),
  })
  .strict();

module.exports = {
  createTipSchema,
  MIN_TIP_AMOUNT,
  MAX_TIP_AMOUNT,
};
