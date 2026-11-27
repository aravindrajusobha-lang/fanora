const postService = require('../services/post.service');
const { sendResponse } = require('../utils/response');
const asyncHandler = require('../utils/asyncHandler');

/**
 * @desc    Create a new post
 * @route   POST /api/v1/posts
 * @access  Private (Creator role required)
 */
const createPost = asyncHandler(async (req, res) => {
  const post = await postService.createPost(req.user, req.body);
  return sendResponse(res, 201, 'Post created successfully', { post });
});

/**
 * @desc    Get feed of posts (filtered & sanitized by access engine)
 * @route   GET /api/v1/posts
 * @access  Public / Optional Auth
 */
const getPosts = asyncHandler(async (req, res) => {
  const result = await postService.getPosts(req.user, req.query);
  return sendResponse(res, 200, 'Posts feed retrieved successfully', result);
});

/**
 * @desc    Get single post by ID (sanitized by access engine)
 * @route   GET /api/v1/posts/:id
 * @access  Public / Optional Auth
 */
const getPostById = asyncHandler(async (req, res) => {
  const result = await postService.getPostById(req.params.id, req.user);
  return sendResponse(res, 200, 'Post retrieved successfully', result);
});

/**
 * @desc    Update post (ownership enforced)
 * @route   PATCH /api/v1/posts/:id
 * @access  Private (Post creator owner or Admin)
 */
const updatePost = asyncHandler(async (req, res) => {
  const post = await postService.updatePost(req.params.id, req.user, req.body);
  return sendResponse(res, 200, 'Post updated successfully', { post });
});

/**
 * @desc    Delete post (ownership enforced)
 * @route   DELETE /api/v1/posts/:id
 * @access  Private (Post creator owner or Admin)
 */
const deletePost = asyncHandler(async (req, res) => {
  const result = await postService.deletePost(req.params.id, req.user);
  return sendResponse(res, 200, result.message, result);
});

/**
 * @desc    Get all posts by a specific creator
 * @route   GET /api/v1/creators/:id/posts
 * @access  Public / Optional Auth
 */
const getCreatorPosts = asyncHandler(async (req, res) => {
  const result = await postService.getCreatorPosts(req.params.id, req.user, req.query);
  return sendResponse(res, 200, 'Creator posts retrieved successfully', result);
});

/**
 * @desc    Pay-per-post unlock
 * @route   POST /api/v1/posts/:id/unlock
 * @access  Private (Authenticated fan)
 */
const unlockPost = asyncHandler(async (req, res) => {
  const result = await postService.unlockPost(req.params.id, req.user);
  return sendResponse(res, 200, result.message, result);
});

/**
 * @desc    Get short-lived signed URLs for protected post media
 * @route   GET /api/v1/posts/:id/media
 * @access  Private (Authenticated, Access Verified)
 */
const getProtectedMedia = asyncHandler(async (req, res) => {
  const result = await postService.getProtectedMedia(req.params.id, req.user);
  return sendResponse(res, 200, 'Protected media URLs generated successfully', result);
});

/**
 * @desc    Get list of posts unlocked by current authenticated user
 * @route   GET /api/v1/posts/unlocked/me
 * @access  Private (Authenticated user)
 */
const getMyUnlockedPosts = asyncHandler(async (req, res) => {
  const result = await postService.getMyUnlockedPosts(req.user, req.query);
  return sendResponse(res, 200, 'Unlocked posts retrieved successfully', result);
});

/**
 * @desc    Add comment to a post
 * @route   POST /api/v1/posts/:id/comments
 * @access  Private (Access to post required)
 */
const addComment = asyncHandler(async (req, res) => {
  const comment = await postService.addComment(req.params.id, req.user, req.body);
  return sendResponse(res, 201, 'Comment added successfully', { comment });
});

/**
 * @desc    Get comments for a post
 * @route   GET /api/v1/posts/:id/comments
 * @access  Public / Optional Auth
 */
const getComments = asyncHandler(async (req, res) => {
  const result = await postService.getComments(req.params.id, req.user, req.query);
  return sendResponse(res, 200, 'Comments retrieved successfully', result);
});

/**
 * @desc    Toggle like on a post
 * @route   POST /api/v1/posts/:id/like
 * @access  Private (Access to post required)
 */
const toggleLike = asyncHandler(async (req, res) => {
  const result = await postService.toggleLike(req.params.id, req.user);
  return sendResponse(
    res,
    200,
    result.liked ? 'Post liked successfully' : 'Post unliked successfully',
    result
  );
});

module.exports = {
  createPost,
  getPosts,
  getPostById,
  updatePost,
  deletePost,
  getCreatorPosts,
  unlockPost,
  getProtectedMedia,
  getMyUnlockedPosts,
  addComment,
  getComments,
  toggleLike,
};
