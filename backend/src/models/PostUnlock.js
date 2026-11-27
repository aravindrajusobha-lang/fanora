const mongoose = require('mongoose');

const postUnlockSchema = new mongoose.Schema(
  {
    post: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Post',
      required: [true, 'Post reference is required'],
      index: true,
    },
    fan: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Fan user reference is required'],
      index: true,
    },
    payment: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Payment',
      required: [true, 'Payment reference is required'],
    },
    amountPaid: {
      type: Number,
      required: [true, 'Amount paid is required'],
      min: [0, 'Amount paid cannot be negative'],
      validate: {
        validator: Number.isInteger,
        message: 'Amount paid must be an integer represented in minor units (e.g. cents)',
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
    unlockedAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: true,
  }
);

// Unique compound index: prevents paying or recording duplicate unlocks for the same post by the same user
postUnlockSchema.index({ post: 1, fan: 1 }, { unique: true });

// Index for listing a fan's unlocked purchases chronologically
postUnlockSchema.index({ fan: 1, unlockedAt: -1 });

const PostUnlock = mongoose.model('PostUnlock', postUnlockSchema);

module.exports = PostUnlock;
