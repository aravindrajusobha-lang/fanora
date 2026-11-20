const mongoose = require('mongoose');

const postSchema = new mongoose.Schema(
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
      required: [true, 'Post title is required'],
      trim: true,
      maxlength: [200, 'Title cannot exceed 200 characters'],
    },
    content: {
      type: String,
      default: '',
    },
    body: {
      type: String,
      default: '',
    },
    previewText: {
      type: String,
      default: '',
      maxlength: [1000, 'Preview text cannot exceed 1000 characters'],
    },
    media: [
      {
        url: { type: String, required: true },
        type: {
          type: String,
          required: true,
          enum: ['image', 'video', 'audio', 'document'],
        },
        caption: { type: String, default: '' },
        thumbnailUrl: { type: String, default: null },
      },
    ],
    visibility: {
      type: String,
      required: [true, 'Visibility type is required'],
      enum: {
        values: ['public', 'tier', 'tier_only', 'pay_per_post'],
        message: '{VALUE} is not a valid visibility setting',
      },
      default: 'public',
    },
    requiredTier: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Tier',
      default: null,
    },
    allowedTiers: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Tier',
      },
    ],
    minTierOrder: {
      type: Number,
      default: 0,
      min: [0, 'Minimum tier order rank cannot be negative'],
    },
    payPerPostPrice: {
      type: Number,
      default: 0,
      min: [0, 'Pay-per-post price cannot be negative'],
      validate: {
        validator: Number.isInteger,
        message: 'Pay-per-post price must be an integer represented in minor units (e.g. cents)',
      },
    },
    currency: {
      type: String,
      default: 'USD',
      uppercase: true,
      minlength: [3, 'Currency must be 3 characters'],
      maxlength: [3, 'Currency must be 3 characters'],
    },
    status: {
      type: String,
      enum: ['draft', 'scheduled', 'published'],
      default: 'published',
    },
    scheduledFor: {
      type: Date,
      default: null,
    },
    isPublished: {
      type: Boolean,
      default: true,
    },
    publishedAt: {
      type: Date,
      default: Date.now,
    },
    likes: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
      },
    ],
    likeCount: {
      type: Number,
      default: 0,
      min: [0, 'Like count cannot be negative'],
    },
    commentCount: {
      type: Number,
      default: 0,
      min: [0, 'Comment count cannot be negative'],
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

// Compound index for paginated creator feed
postSchema.index({ creatorProfile: 1, isPublished: 1, publishedAt: -1 });
postSchema.index({ creator: 1, publishedAt: -1 });
postSchema.index({ visibility: 1 });
postSchema.index({ isDeleted: 1 });

// Pre-save synchronization hook
postSchema.pre('save', function (next) {
  if (this.body && !this.content) {
    this.content = this.body;
  } else if (this.content && !this.body) {
    this.body = this.content;
  }

  // Sync status and isPublished
  if (this.status === 'published') {
    this.isPublished = true;
  } else if (this.status === 'draft') {
    this.isPublished = false;
  }

  // Default previewText from content if empty
  if (!this.previewText && this.body) {
    this.previewText = this.body.slice(0, 150);
  }

  if (typeof next === 'function') {
    next();
  }
});

const Post = mongoose.model('Post', postSchema);

module.exports = Post;
