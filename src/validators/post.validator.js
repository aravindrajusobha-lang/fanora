const { z } = require('zod');

const objectIdRegex = /^[0-9a-fA-F]{24}$/;

const mediaItemSchema = z.object({
  url: z.string().min(1, 'Media URL is required'),
  type: z.enum(['image', 'video', 'audio', 'document']).default('image'),
  caption: z.string().max(300).optional().default(''),
  thumbnailUrl: z.string().nullable().optional().default(null),
});

const createPostSchema = z.object({
  title: z
    .string({ required_error: 'Post title is required' })
    .trim()
    .min(1, 'Title cannot be empty')
    .max(200, 'Title cannot exceed 200 characters'),
  body: z.string().optional(),
  content: z.string().optional(),
  previewText: z.string().max(1000).optional(),
  media: z.array(mediaItemSchema).optional().default([]),
  visibility: z
    .enum(['public', 'tier', 'tier_only', 'pay_per_post'])
    .default('public'),
  requiredTier: z.string().regex(objectIdRegex, 'Invalid tier ID format').nullable().optional(),
  allowedTiers: z.array(z.string().regex(objectIdRegex, 'Invalid tier ID format')).optional().default([]),
  minTierOrder: z.number().int().min(0).optional().default(0),
  payPerPostPrice: z.number().int().min(0).optional().default(0),
  currency: z.string().length(3).optional().default('USD'),
  status: z.enum(['draft', 'scheduled', 'published']).optional().default('published'),
  scheduledFor: z.string().datetime().nullable().optional(),
}).refine((data) => Boolean(data.body || data.content), {
  message: 'Either body or content is required',
  path: ['body'],
});

const updatePostSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  body: z.string().optional(),
  content: z.string().optional(),
  previewText: z.string().max(1000).optional(),
  media: z.array(mediaItemSchema).optional(),
  visibility: z.enum(['public', 'tier', 'tier_only', 'pay_per_post']).optional(),
  requiredTier: z.string().regex(objectIdRegex, 'Invalid tier ID format').nullable().optional(),
  allowedTiers: z.array(z.string().regex(objectIdRegex, 'Invalid tier ID format')).optional(),
  minTierOrder: z.number().int().min(0).optional(),
  payPerPostPrice: z.number().int().min(0).optional(),
  currency: z.string().length(3).optional(),
  status: z.enum(['draft', 'scheduled', 'published']).optional(),
  scheduledFor: z.string().datetime().nullable().optional(),
});

const createCommentSchema = z.object({
  text: z
    .string({ required_error: 'Comment text is required' })
    .trim()
    .min(1, 'Comment text cannot be empty')
    .max(1000, 'Comment cannot exceed 1000 characters'),
});

module.exports = {
  createPostSchema,
  updatePostSchema,
  createCommentSchema,
};
