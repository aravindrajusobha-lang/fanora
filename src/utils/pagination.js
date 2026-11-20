/**
 * Pagination Utility for query parsing and response formatting
 */

/**
 * Extract and sanitize pagination parameters from query
 * @param {object} query - Express req.query object
 * @param {number} [defaultLimit=10] - Default items per page
 * @param {number} [maxLimit=50] - Maximum items allowed per page
 * @returns {{ page: number, limit: number, skip: number }}
 */
const parsePagination = (query = {}, defaultLimit = 10, maxLimit = 50) => {
  let page = parseInt(query.page, 10);
  let limit = parseInt(query.limit, 10);

  if (isNaN(page) || page < 1) {
    page = 1;
  }

  if (isNaN(limit) || limit < 1) {
    limit = defaultLimit;
  } else if (limit > maxLimit) {
    limit = maxLimit;
  }

  const skip = (page - 1) * limit;

  return { page, limit, skip };
};

/**
 * Format paginated response data envelope
 * @param {Array} items - List of items for current page
 * @param {number} total - Total document count
 * @param {number} page - Current page number
 * @param {number} limit - Items per page
 * @returns {{ items: Array, pagination: { total: number, page: number, limit: number, totalPages: number, hasNextPage: boolean, hasPrevPage: boolean } }}
 */
const formatPaginatedResponse = (items, total, page, limit) => {
  const totalPages = Math.ceil(total / limit) || 1;

  return {
    items,
    pagination: {
      total,
      page,
      limit,
      totalPages,
      hasNextPage: page < totalPages,
      hasPrevPage: page > 1,
    },
  };
};

module.exports = {
  parsePagination,
  formatPaginatedResponse,
};
