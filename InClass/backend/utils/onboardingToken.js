// inclass-backend/utils/onboardingToken.js
// Short-lived "signup in progress" token.
//
// Issued by /auth/register (and by /auth/login when a signup was left
// unfinished). It proves the browser doing face enrollment is the one that
// created the account (knows the password), so nobody can enroll their own
// face onto someone else's account just by guessing a user id.
//
// It is NOT a login token: auth middleware rejects it (purpose check below),
// and it only works for the onboarding endpoints. Sent in the request body as
// `onboardingToken` (custom headers are not allowed by CORS).

const jwt = require("jsonwebtoken");

const PURPOSE = "onboarding";
const LIFETIME = process.env.ONBOARDING_TOKEN_TTL || "2h";

function issueOnboardingToken(userId) {
    return jwt.sign({ sub: String(userId), purpose: PURPOSE }, process.env.JWT_SECRET, {
        expiresIn: LIFETIME,
    });
}

/**
 * Returns true when `token` is a valid onboarding token for `userId`.
 * Never throws.
 */
function isValidOnboardingToken(token, userId) {
    if (!token || typeof token !== "string" || !process.env.JWT_SECRET) return false;
    try {
        const payload = jwt.verify(token, process.env.JWT_SECRET);
        return payload?.purpose === PURPOSE && String(payload.sub) === String(userId);
    } catch {
        return false;
    }
}

module.exports = { issueOnboardingToken, isValidOnboardingToken, ONBOARDING_PURPOSE: PURPOSE };