const { z } = require('zod');

const objectIdRegex = /^[0-9a-fA-F]{24}$/;

const openConversationSchema = z
  .object({
    userId: z
      .string({ required_error: 'Recipient user ID is required' })
      .regex(objectIdRegex, 'Invalid User ID format'),
  })
  .strict();

const sendMessageSchema = z
  .object({
    content: z
      .string({ required_error: 'Message content is required' })
      .trim()
      .min(1, 'Message cannot be empty')
      .max(4000, 'Message cannot exceed 4000 characters'),
    mediaUrl: z.string().url('Invalid media URL').nullable().optional(),
    clientMessageId: z.string().max(100).optional(),
  })
  .strict();

module.exports = {
  openConversationSchema,
  sendMessageSchema,
};
