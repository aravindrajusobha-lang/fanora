const mongoose = require('mongoose');

const aiConversationSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'User reference is required'],
      index: true,
    },
    creator: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    title: {
      type: String,
      default: 'New AI Conversation',
      trim: true,
      maxlength: [100, 'Title cannot exceed 100 characters'],
    },
    messages: [
      {
        role: {
          type: String,
          required: true,
          enum: ['system', 'user', 'assistant'],
        },
        content: {
          type: String,
          required: true,
        },
        timestamp: {
          type: Date,
          default: Date.now,
        },
        tokens: {
          type: Number,
          default: 0,
        },
      },
    ],
    personaSettings: {
      personaName: {
        type: String,
        default: 'Creator AI Companion',
      },
      systemPrompt: {
        type: String,
        default: 'You are an intelligent AI assistant and creator companion.',
      },
      temperature: {
        type: Number,
        default: 0.7,
        min: 0,
        max: 2,
      },
    },
    isArchived: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
  }
);

// Indexes
aiConversationSchema.index({ user: 1, updatedAt: -1 });
aiConversationSchema.index({ creator: 1 });

const AIConversation = mongoose.model('AIConversation', aiConversationSchema);

module.exports = AIConversation;
