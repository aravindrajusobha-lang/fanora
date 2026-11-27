const express = require('express');
const postController = require('../controllers/post.controller');
const {
  authenticate,
  optionalAuthenticate,
  authorize,
  requireOwnership,
} = require('../middleware/auth');
const validate = require('../middleware/validate');
const {
  createPostSchema,
  updatePostSchema,
  createCommentSchema,
} = require('../validators/post.validator');
const Post = require('../models/Post');

const router = express.Router();

// 1. Create a new post (Creator role required)
router.post(
  '/',
  authenticate,
  authorize('creator', 'admin'),
  validate(createPostSchema, 'body'),
  postController.createPost
);

// 2. Unlocked posts list for authenticated user (Must precede /:id)
router.get('/unlocked/me', authenticate, postController.getMyUnlockedPosts);

// 3. Feed of posts (Filtered and sanitized by access engine)
router.get('/', optionalAuthenticate, postController.getPosts);

// 4. Single post detail (Sanitized according to viewer access)
router.get('/:id', optionalAuthenticate, postController.getPostById);

// 5. Update post (Creator ownership enforced)
router.patch(
  '/:id',
  authenticate,
  authorize('creator', 'admin'),
  requireOwnership(Post, 'id', 'creator'),
  validate(updatePostSchema, 'body'),
  postController.updatePost
);

// 6. Delete post (Creator ownership enforced)
router.delete(
  '/:id',
  authenticate,
  authorize('creator', 'admin'),
  requireOwnership(Post, 'id', 'creator'),
  postController.deletePost
);

// 7. Pay-per-post unlock
router.post('/:id/unlock', authenticate, postController.unlockPost);

// 8. Protected media signed URLs
router.get('/:id/media', authenticate, postController.getProtectedMedia);

// 9. Comments
router.post(
  '/:id/comments',
  authenticate,
  validate(createCommentSchema, 'body'),
  postController.addComment
);
router.get('/:id/comments', optionalAuthenticate, postController.getComments);

// 10. Like / Unlike toggle
router.post('/:id/like', authenticate, postController.toggleLike);

module.exports = router;
