const { successResponse } = require('../utils/response');

const categories = [
  { id: 'photography', name: 'Photography' },
  { id: 'art', name: 'Art' },
  { id: 'music', name: 'Music' },
  { id: 'gaming', name: 'Gaming' },
  { id: 'writing', name: 'Writing' },
  { id: 'education', name: 'Education' },
  { id: 'podcast', name: 'Podcast' },
  { id: 'video', name: 'Video' },
  { id: 'technology', name: 'Technology' },
  { id: 'lifestyle', name: 'Lifestyle' },
  { id: 'fitness', name: 'Fitness' },
  { id: 'other', name: 'Other' },
];

exports.getCategories = async (req, res) => {
  return res.json(successResponse('Categories retrieved', { categories }));
};
