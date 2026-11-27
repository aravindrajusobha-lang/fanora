/**
 * Middleware factory for validating incoming request payloads with Zod schemas
 * @param {import('zod').ZodSchema} schema - Zod validation schema
 * @param {'body' | 'query' | 'params'} [source='body'] - Request segment to validate
 */
const validate = (schema, source = 'body') => (req, res, next) => {
  const result = schema.safeParse(req[source]);

  if (!result.success) {
    return next(result.error);
  }

  // Replace raw input with cleaned/coerced schema data
  req[source] = result.data;
  next();
};

module.exports = validate;
