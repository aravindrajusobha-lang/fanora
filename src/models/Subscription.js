const mongoose = require('mongoose');

const subscriptionSchema = new mongoose.Schema(
  {
    fan: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Fan user reference is required'],
      index: true,
    },
    creator: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Creator user reference is required'],
      index: true,
    },
    creatorProfile: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'CreatorProfile',
      required: [true, 'CreatorProfile reference is required'],
      index: true,
    },
    tier: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Tier',
      required: [true, 'Tier reference is required'],
      index: true,
    },
    status: {
      type: String,
      required: [true, 'Subscription status is required'],
      enum: {
        values: ['pending', 'active', 'past_due', 'canceled', 'cancelled', 'expired'],
        message: '{VALUE} is not a valid subscription status',
      },
      default: 'pending',
    },
    priceAmount: {
      type: Number,
      required: [true, 'Price amount is required'],
      min: [0, 'Subscription price cannot be negative'],
      validate: {
        validator: Number.isInteger,
        message: 'Subscription price must be an integer represented in minor units (e.g. cents)',
      },
    },
    currency: {
      type: String,
      required: [true, 'Currency is required'],
      default: 'USD',
      uppercase: true,
      minlength: [3, 'Currency must be 3 characters'],
      maxlength: [3, 'Currency must be 3 characters'],
    },
    currentPeriodStart: {
      type: Date,
      required: [true, 'Current period start date is required'],
    },
    currentPeriodEnd: {
      type: Date,
      required: [true, 'Current period end date is required'],
    },
    cancelAtPeriodEnd: {
      type: Boolean,
      default: false,
    },
    cancelledAt: {
      type: Date,
      default: null,
    },
    paymentMethodId: {
      type: String,
      default: null,
    },
    gatewaySubscriptionId: {
      type: String,
      default: null,
      sparse: true,
      index: true,
    },
    isDeleted: {
      type: Boolean,
      default: false,
    },
    deletedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

// Compound index for fast lookup of a fan's relationship with a creator
subscriptionSchema.index({ fan: 1, creator: 1 });

// Compound index for automated billing, expiration, and renewal workers
subscriptionSchema.index({ status: 1, currentPeriodEnd: 1 });

// Tier subscriber aggregation index
subscriptionSchema.index({ tier: 1, status: 1 });

const Subscription = mongoose.model('Subscription', subscriptionSchema);

module.exports = Subscription;
