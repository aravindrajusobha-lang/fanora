const mongoose = require('mongoose');

const paymentSchema = new mongoose.Schema(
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
    type: {
      type: String,
      required: [true, 'Payment type is required'],
      enum: {
        values: ['subscription', 'tip', 'post_unlock'],
        message: '{VALUE} is not a valid payment type',
      },
    },
    relatedId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
    },
    amount: {
      type: Number,
      required: [true, 'Total payment amount is required'],
      min: [0, 'Payment amount cannot be negative'],
      validate: {
        validator: Number.isInteger,
        message: 'Amount must be an integer represented in minor units (e.g. cents)',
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
    platformFee: {
      type: Number,
      required: [true, 'Platform fee amount is required'],
      default: 0,
      min: [0, 'Platform fee cannot be negative'],
      validate: {
        validator: Number.isInteger,
        message: 'Platform fee must be an integer represented in minor units',
      },
    },
    creatorEarnings: {
      type: Number,
      required: [true, 'Creator earnings amount is required'],
      default: 0,
      min: [0, 'Creator earnings cannot be negative'],
      validate: {
        validator: Number.isInteger,
        message: 'Creator earnings must be an integer represented in minor units',
      },
    },
    status: {
      type: String,
      required: [true, 'Payment status is required'],
      enum: {
        values: ['pending', 'succeeded', 'failed', 'refunded'],
        message: '{VALUE} is not a valid payment status',
      },
      default: 'pending',
    },
    paymentGateway: {
      type: String,
      required: [true, 'Payment gateway is required'],
      enum: {
        values: ['sandbox', 'stripe', 'paypal'],
        message: '{VALUE} is not a supported payment gateway',
      },
      default: 'sandbox',
    },
    gatewayTransactionId: {
      type: String,
      sparse: true,
      index: true,
    },
    failureReason: {
      type: String,
      default: null,
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
  },
  {
    timestamps: true,
  }
);

// Indexes
paymentSchema.index({ fan: 1, createdAt: -1 });
paymentSchema.index({ creator: 1, createdAt: -1 });
paymentSchema.index({ status: 1, createdAt: -1 });

const Payment = mongoose.model('Payment', paymentSchema);

module.exports = Payment;
module.exports.Transaction = Payment;
