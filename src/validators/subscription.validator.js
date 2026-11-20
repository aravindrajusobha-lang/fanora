const { z } = require('zod');

const objectIdRegex = /^[0-9a-fA-F]{24}$/;

const createSubscriptionSchema = z
  .object({
    tierId: z
      .string({ required_error: 'Tier ID is required' })
      .regex(objectIdRegex, 'Invalid Tier ID format'),
    // Any client attempt to inject payment status or pricing is rejected
    status: z.never().optional(),
    priceAmount: z.never().optional(),
    currentPeriodEnd: z.never().optional(),
  })
  .strict();

const changeTierSchema = z
  .object({
    newTierId: z
      .string({ required_error: 'New Tier ID is required' })
      .regex(objectIdRegex, 'Invalid new Tier ID format'),
  })
  .strict();

module.exports = {
  createSubscriptionSchema,
  changeTierSchema,
};
