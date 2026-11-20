const mongoose = require('mongoose');

const tipSchema = new mongoose.Schema(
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
      default: null,
    },
    payment: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Payment',
      default: null,
      index: true,
    },
    paymentIntentId: {
      type: String,
      default: null,
      sparse: true,
      index: true,
    },
    status: {
      type: String,
      required: [true, 'Tip status is required'],
      enum: {
        values: ['pending', 'succeeded', 'failed'],
        message: '{VALUE} is not a valid tip status',
      },
      default: 'pending',
    },
    isPaid: {
      type: Boolean,
      default: false,
    },
    amount: {
      type: Number,
      required: [true, 'Tip amount is required'],
      min: [100, 'Minimum tip amount is 100 minor units (e.g. $1.00)'],
      max: [1000000, 'Maximum tip amount is 1,000,000 minor units (e.g. $10,000.00)'],
      validate: {
        validator: Number.isInteger,
        message: 'Tip amount must be an integer represented in minor units',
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
    message: {
      type: String,
      default: '',
      maxlength: [500, 'Tip message cannot exceed 500 characters'],
    },
    isPublic: {
      type: Boolean,
      default: true,
    },
    liveSession: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'LiveSession',
      default: null,
    },
    isAnonymous: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
  }
);

// Indexes
tipSchema.index({ creator: 1, createdAt: -1 });
tipSchema.index({ fan: 1, createdAt: -1 });
tipSchema.index({ liveSession: 1, createdAt: -1 });

const Tip = mongoose.model('Tip', tipSchema);

module.exports = Tip;
