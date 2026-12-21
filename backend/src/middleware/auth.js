import jwt from 'jsonwebtoken';
import User from '../models/User.js';

export const protect = async (req, res, next) => {
  let token;

  // Retrieve token from HTTP-only cookie
  if (req.cookies && req.cookies.token) {
    token = req.cookies.token;
  }

  // Check if token exists
  if (!token) {
    return res.status(401).json({
      success: false,
      message: 'Access denied. Authentication token is missing.',
    });
  }

  try {
    // Verify the JWT signature
    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    // Retrieve user and attach to request context (excluding password)
    const user = await User.findById(decoded.id).select('-password');
    if (!user) {
      return res.status(401).json({
        success: false,
        message: 'Access denied. User associated with this token no longer exists.',
      });
    }

    req.user = user;
    next();
  } catch (error) {
    console.error(`JWT validation error: ${error.message}`);
    return res.status(401).json({
      success: false,
      message: 'Access denied. Authentication token is invalid or expired.',
    });
  }
};
