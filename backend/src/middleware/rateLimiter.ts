import rateLimit from 'express-rate-limit';

/** Generous enough for legitimate use (repeated test uploads while iterating),
 * tight enough to blunt naive abuse of an endpoint that fans out to a paid AI API. */
export const uploadRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many uploads from this IP. Please try again in a few minutes.' },
});
