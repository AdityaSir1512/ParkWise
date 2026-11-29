import jwt from 'jsonwebtoken';

const secret = () => {
  if (!process.env.JWT_SECRET) throw new Error('JWT_SECRET is not configured');
  return process.env.JWT_SECRET;
};

export function authenticate(req, res, next) {
  const token = req.headers.authorization?.startsWith('Bearer ')
    ? req.headers.authorization.slice(7)
    : null;
  if (!token) return res.status(401).json({ error: 'Authentication required' });
  try {
    const user = jwt.verify(token, secret());
    if (!user.id || !['PUBLIC', 'ADMIN'].includes(user.role)) {
      return res.status(401).json({ error: 'Invalid or expired token' });
    }
    req.user = user;
    return next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

export function requireRole(...roles) {
  const allowed = roles.flat();
  return (req, res, next) => {
    if (!allowed.includes(req.user?.role)) return res.status(403).json({ error: 'Insufficient permissions' });
    return next();
  };
}

export function createToken(user) {
  return jwt.sign({ id: user.id, email: user.email, role: user.role }, secret(), {
    expiresIn: process.env.JWT_EXPIRES_IN ?? '2h',
  });
}
