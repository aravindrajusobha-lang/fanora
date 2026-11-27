const mongoose = require('mongoose');

const liveSessionSchema = new mongoose.Schema(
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
      required: [true, 'Live session title is required'],
      trim: true,
      maxlength: [150, 'Title cannot exceed 150 characters'],
    },
    description: {
      type: String,
      default: '',
      maxlength: [2000, 'Description cannot exceed 2000 characters'],
    },
    accessLevel: {
      type: String,
      required: [true, 'Access level is required'],
      enum: {
        values: ['public', 'subscribers_only', 'tier_only'],
        message: '{VALUE} is not a valid access level',
      },
      default: 'subscribers_only',
    },
    allowedTiers: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Tier',
      },
    ],
    status: {
      type: String,
      required: [true, 'Live session status is required'],
      enum: {
        values: ['scheduled', 'live', 'ended', 'cancelled'],
        message: '{VALUE} is not a valid live session status',
      },
      default: 'scheduled',
    },
    scheduledStartTime: {
      type: Date,
      required: [true, 'Scheduled start time is required'],
    },
    actualStartTime: {
      type: Date,
      default: null,
    },
    endTime: {
      type: Date,
      default: null,
    },
    streamKey: {
      type: String,
      unique: true,
      sparse: true,
    },
    viewerCount: {
      type: Number,
      default: 0,
      min: [0, 'Viewer count cannot be negative'],
    },
    peakViewerCount: {
      type: Number,
      default: 0,
      min: [0, 'Peak viewer count cannot be negative'],
    },
    totalTipsAmount: {
      type: Number,
      default: 0,
      min: [0, 'Total tips cannot be negative'],
      validate: {
        validator: Number.isInteger,
        message: 'Total tips must be an integer represented in minor units',
      },
    },
    currency: {
      type: String,
      default: 'USD',
      uppercase: true,
      minlength: [3, 'Currency must be 3 characters'],
      maxlength: [3, 'Currency must be 3 characters'],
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
liveSessionSchema.index({ creator: 1, status: 1 });
liveSessionSchema.index({ status: 1, scheduledStartTime: 1 });

const LiveSession = mongoose.model('LiveSession', liveSessionSchema);

module.exports = LiveSession;
