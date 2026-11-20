const mongoose = require('mongoose');

const webhookEventSchema = new mongoose.Schema(
  {
    eventId: {
      type: String,
      required: [true, 'Event ID is required'],
      trim: true,
    },
    provider: {
      type: String,
      required: [true, 'Webhook provider is required'],
      enum: {
        values: ['sandbox', 'stripe', 'paypal'],
        message: '{VALUE} is not a supported webhook provider',
      },
      default: 'sandbox',
    },
    eventType: {
      type: String,
      required: [true, 'Webhook event type is required'],
      trim: true,
    },
    payload: {
      type: mongoose.Schema.Types.Mixed,
      required: [true, 'Webhook payload is required'],
    },
    status: {
      type: String,
      required: [true, 'Processing status is required'],
      enum: {
        values: ['pending', 'processed', 'failed'],
        message: '{VALUE} is not a valid processing status',
      },
      default: 'pending',
    },
    processedAt: {
      type: Date,
      default: null,
    },
    errorMessage: {
      type: String,
      default: null,
    },
    retryCount: {
      type: Number,
      default: 0,
      min: [0, 'Retry count cannot be negative'],
    },
  },
  {
    timestamps: true,
  }
);

// Idempotency Compound Unique Index: Prevents the same event from the same provider from being processed twice
webhookEventSchema.index({ eventId: 1, provider: 1 }, { unique: true });

// Worker queue indexing for pending or failed webhook events
webhookEventSchema.index({ status: 1, createdAt: 1 });

const WebhookEvent = mongoose.model('WebhookEvent', webhookEventSchema);

module.exports = WebhookEvent;
