const { rateLimit } = require("express-rate-limit");
const { sendError } = require("../utils/http");

function makeLimiter({
  windowMinutes,
  max,
  message,
  onlyFailures = false,
  onlySuccesses = false,
  perUser = false,
}) {
  return rateLimit({
    windowMs: windowMinutes * 60 * 1000,
    limit: max,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    skipSuccessfulRequests: onlyFailures,
    skipFailedRequests: onlySuccesses,
    // perUser: count by the logged-in user's id instead of the IP address.
    // requireAuth must run BEFORE this limiter, so req.user exists.
    ...(perUser ? { keyGenerator: (req) => `user-${req.user.id}` } : {}),
    handler: (req, res) => sendError(res, 429, "RATE_LIMITED", message),
  });
}

// Wrong passwords: only failed logins count, so normal users are never blocked
const loginLimiter = makeLimiter({
  windowMinutes: 15,
  max: 20,
  onlyFailures: true,
  message: "Too many failed login attempts. Try again in a few minutes.",
});

// Endpoints that send emails
const emailLimiter = makeLimiter({
  windowMinutes: 15,
  max: 5,
  message: "Too many requests. Try again in a few minutes.",
});

// Creating accounts
const registerLimiter = makeLimiter({
  windowMinutes: 60,
  max: 30,
  message: "Too many sign-ups from this network. Try again later.",
});

// Creating posts: 10 per hour per user. Only successful posts count,
// so fixing a validation mistake never uses up the allowance.
const postLimiter = makeLimiter({
  windowMinutes: 60,
  max: 10,
  onlySuccesses: true,
  perUser: true,
  message: "You are posting too fast. Try again in a little while.",
});

// Writing comments and replies: 30 per hour per user. Only successful ones count.
const commentLimiter = makeLimiter({
  windowMinutes: 60,
  max: 30,
  onlySuccesses: true,
  perUser: true,
  message: "You are commenting too fast. Try again in a little while.",
});

// The public preview: 60 requests per minute per IP address (all requests count).
const publicLimiter = makeLimiter({
  windowMinutes: 1,
  max: 60,
  message: "Too many requests. Please try again in a minute.",
});

// Search: 60 searches per minute per logged-in user (every request counts).
const searchLimiter = makeLimiter({
  windowMinutes: 1,
  max: 60,
  perUser: true,
  message: "Too many searches. Please try again in a minute.",
});

// Voting: 200 vote actions per hour per user. Adding, switching and removing a
// vote all count; only successful ones do.
const voteLimiter = makeLimiter({
  windowMinutes: 60,
  max: 200,
  onlySuccesses: true,
  perUser: true,
  message: "You are voting too fast. Try again in a little while.",
});

// Saving and unsaving: 200 actions per hour per user, only successful ones count.
const saveLimiter = makeLimiter({
  windowMinutes: 60,
  max: 200,
  perUser: true,
  onlySuccesses: true,
  message: "Too many save actions. Please try again later.",
});

// Reporting: 10 reports per hour per user. Only successful reports count,
// so a mistake (wrong reason, already reported) does not use up your allowance.
const reportLimiter = makeLimiter({
  windowMinutes: 60,
  max: 10,
  perUser: true,
  onlySuccesses: true,
  message: "Too many reports. Please try again later.",
});

// Blocking and unblocking: 60 actions per hour per user, only successful ones count.
const blockLimiter = makeLimiter({
  windowMinutes: 60,
  max: 60,
  perUser: true,
  onlySuccesses: true,
  message: "Too many block actions. Please try again later.",
});

module.exports = { loginLimiter, emailLimiter, registerLimiter, postLimiter, commentLimiter, voteLimiter, publicLimiter, searchLimiter, saveLimiter, reportLimiter, blockLimiter, };