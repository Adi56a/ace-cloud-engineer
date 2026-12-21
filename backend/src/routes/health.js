import express from 'express';
import mongoose from 'mongoose';

const router = express.Router();

router.get('/', (req, res) => {
  const dbStates = {
    0: 'disconnected',
    1: 'connected',
    2: 'connecting',
    3: 'disconnecting',
    99: 'uninitialized'
  };

  const connectionState = mongoose.connection.readyState;
  const dbStatus = dbStates[connectionState] || 'unknown';

  const systemStatus = {
    success: true,
    status: 'healthy',
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
    environment: process.env.NODE_ENV || 'development',
    services: {
      database: {
        status: dbStatus,
        connected: connectionState === 1
      },
      api: {
        status: 'online'
      }
    },
    system: {
      nodeVersion: process.version,
      platform: process.platform,
      memoryUsage: process.memoryUsage()
    }
  };

  // If database is not connected, return 503 service unavailable
  if (connectionState !== 1) {
    return res.status(503).json({
      ...systemStatus,
      status: 'degraded',
      message: 'MongoDB connection is not ready'
    });
  }

  res.status(200).json(systemStatus);
});

export default router;
