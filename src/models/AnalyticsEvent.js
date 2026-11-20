const mongoose = require('mongoose');

const analyticsEventSchema = new mongoose.Schema(
  {
    eventType: {
      type: String,
      required: [true, 'Event type is required'],
      trim: true,
    },
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    creator: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    creatorProfile: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'CreatorProfile',
      default: null,
    },
    entityType: {
      type: String,
      default: null,
    },
    entityId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    timestamp: {
      type: Date,
      default: Date.now,
      required: true,
    },
  },
  {
    timestamps: false,
  }
);

// TTL Index: automatically expire analytics event documents after 180 days (15,552,000 seconds)
analyticsEventSchema.index({ timestamp: 1 }, { expireAfterSeconds: 15552000 });

// Compound index for creator analytics aggregation
analyticsEventSchema.index({ creator: 1, eventType: 1, timestamp: -1 });
analyticsEventSchema.index({ eventType: 1, timestamp: -1 });

const AnalyticsEvent = mongoose.model('AnalyticsEvent', analyticsEventSchema);

module.exports = AnalyticsEvent;
