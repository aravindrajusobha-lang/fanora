const mongoose = require('mongoose');

const creatorProfileSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'User reference is required'],
      unique: true,
      index: true,
    },
    pageName: {
      type: String,
      required: [true, 'Page name / handle is required'],
      unique: true,
      lowercase: true,
      trim: true,
      minlength: [3, 'Page name must be at least 3 characters'],
      maxlength: [40, 'Page name cannot exceed 40 characters'],
      match: [/^[a-z0-9-]+$/, 'Page name can only contain lowercase letters, numbers, and hyphens'],
    },
    displayName: {
      type: String,
      required: [true, 'Display name is required'],
      trim: true,
      maxlength: [60, 'Display name cannot exceed 60 characters'],
    },
    bio: {
      type: String,
      default: '',
      maxlength: [2000, 'Bio cannot exceed 2000 characters'],
    },
    category: {
      type: String,
      required: [true, 'Creator category is required'],
      enum: {
        values: [
          'art',
          'music',
          'gaming',
          'writing',
          'education',
          'podcast',
          'video',
          'technology',
          'lifestyle',
          'other',
        ],
        message: '{VALUE} is not a valid creator category',
      },
    },
    bannerUrl: {
      type: String,
      default: null,
    },
    avatarUrl: {
      type: String,
      default: null,
    },
    socialLinks: {
      twitter: { type: String, default: null },
      instagram: { type: String, default: null },
      youtube: { type: String, default: null },
      website: { type: String, default: null },
    },
    payoutSettings: {
      currency: {
        type: String,
        default: 'USD',
        uppercase: true,
        minlength: [3, 'Currency must be 3 characters (ISO 4217)'],
        maxlength: [3, 'Currency must be 3 characters (ISO 4217)'],
      },
      stripeAccountId: { type: String, default: null },
      isPayoutReady: { type: Boolean, default: false },
    },
    subscriberCount: {
      type: Number,
      default: 0,
      min: [0, 'Subscriber count cannot be negative'],
    },
    postCount: {
      type: Number,
      default: 0,
      min: [0, 'Post count cannot be negative'],
    },
    isApproved: {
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

// Indexes
creatorProfileSchema.index({ category: 1 });
creatorProfileSchema.index({ isApproved: 1, subscriberCount: -1 });
creatorProfileSchema.index({ isDeleted: 1 });

const CreatorProfile = mongoose.model('CreatorProfile', creatorProfileSchema);

module.exports = CreatorProfile;
