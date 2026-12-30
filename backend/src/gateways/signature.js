import crypto from 'node:crypto';

export function sign(rawBody, secret) {
  return crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
}

export function verify(rawBody, signature, secret) {
  if (typeof signature !== 'string') return false;
  const expected = Buffer.from(sign(rawBody, secret), 'hex');
  let received;
  try {
    received = Buffer.from(signature, 'hex');
  } catch {
    return false;
  }
  return expected.length === received.length && crypto.timingSafeEqual(expected, received);
}
