import test from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import { createToken } from '../src/middleware/auth.js';

test('createToken includes only the safe user claims', () => {
  process.env.JWT_SECRET = 'test-secret';
  const token = createToken({ id: 7, email: 'user@example.com', role: 'PUBLIC' });
  assert.deepEqual(jwt.verify(token, 'test-secret'), {
    id: 7,
    email: 'user@example.com',
    role: 'PUBLIC',
    iat: jwt.decode(token).iat,
    exp: jwt.decode(token).exp,
  });
});

