/**
 * An id for a new row: prefix, time, random part. The time alone was not enough:
 * two sign-ups in the same millisecond got the same id, and the second failed.
 */
const crypto = require('crypto');

module.exports = prefix => prefix + Date.now() + crypto.randomBytes(4).toString('hex');
