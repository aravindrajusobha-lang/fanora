const mongoose = require('mongoose');

const tierSchema = new mongoose.Schema(
  {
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
    title: {
      type: String,
      required: [true, 'Tier title is required'],
      trim: true,
      maxlength: [80, 'Tier title cannot exceed 80 characters'],
    },
    description: {
      type: String,
      required: [true, 'Tier description is required'],
      maxlength: [1000, 'Tier description cannot exceed 1000 characters'],
    },
    priceAmount: {
      type: Number,
      required: [true, 'Tier price amount is required'],
      min: [0, 'Tier price cannot be negative'],
      validate: {
        validator: Number.isInteger,
        message: 'Tier price amount must be an integer represented in minor units (e.g. cents)',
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
    billingInterval: {
      type: String,
      required: [true, 'Billing interval is required'],
      enum: {
        values: ['monthly', 'yearly'],
        message: '{VALUE} is not a valid billing interval (monthly or yearly)',
      },
      default: 'monthly',
    },
    benefits: {
      type: [String],
      default: [],
    },
    maxSubscribers: {
      type: Number,
      default: null,
      min: [1, 'Max subscribers must be at least 1 when specified'],
    },
    currentSubscribers: {
      type: Number,
      default: 0,
      min: [0, 'Current subscribers count cannot be negative'],
    },
    order: {
      type: Number,
      default: 0,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    isArchived: {
      type: Boolean,
      default: false,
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

// Compound index for listing active, available tiers for a creator
tierSchema.index({ creatorProfile: 1, isActive: 1, isDeleted: 1, isArchived: 1, order: 1 });
tierSchema.index({ priceAmount: 1 });

const Tier = mongoose.model('Tier', tierSchema);

module.exports = Tier;
