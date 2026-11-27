const { z } = require('zod');

const categoryEnum = z.enum([
  'art',
  'photography',
  'music',
  'gaming',
  'writing',
  'education',
  'podcast',
  'video',
  'technology',
  'lifestyle',
  'fitness',
  'other',
]);

const socialLinksSchema = z
  .object({
    twitter: z.string().nullable().optional(),
    instagram: z.string().nullable().optional(),
    youtube: z.string().nullable().optional(),
    website: z.string().nullable().optional(),
  })
  .optional();

const payoutSettingsSchema = z
  .object({
    currency: z.string().length(3).toUpperCase().optional(),
    stripeAccountId: z.string().nullable().optional(),
  })
  .optional();

const becomeCreatorSchema = z.object({
  pageName: z
    .string()
    .trim()
    .toLowerCase()
    .min(3, 'Page name must be at least 3 characters')
    .max(40, 'Page name cannot exceed 40 characters')
    .regex(/^[a-z0-9-]+$/, 'Page name can only contain lowercase letters, numbers, and hyphens'),
  displayName: z
    .string()
    .trim()
    .min(1, 'Display name is required')
    .max(60, 'Display name cannot exceed 60 characters'),
  bio: z.string().max(2000, 'Bio cannot exceed 2000 characters').optional(),
  category: categoryEnum,
  bannerUrl: z.string().nullable().optional(),
  avatarUrl: z.string().nullable().optional(),
  socialLinks: socialLinksSchema,
  payoutSettings: payoutSettingsSchema,
});

const updateCreatorProfileSchema = z.object({
  displayName: z
    .string()
    .trim()
    .min(1, 'Display name cannot be empty')
    .max(60, 'Display name cannot exceed 60 characters')
    .optional(),
  bio: z.string().max(2000, 'Bio cannot exceed 2000 characters').optional(),
  category: categoryEnum.optional(),
  bannerUrl: z.string().nullable().optional(),
  avatarUrl: z.string().nullable().optional(),
  socialLinks: socialLinksSchema,
  payoutSettings: payoutSettingsSchema,
});

module.exports = {
  becomeCreatorSchema,
  updateCreatorProfileSchema,
};
