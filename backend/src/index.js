import dotenv from 'dotenv';
import app from './app.js';
import { connectDB } from './config/db.js';
import mongoose from 'mongoose';

// Load environmental variables
dotenv.config();

const PORT = process.env.PORT || 5000;

const startServer = async () => {
  // 1. Database Connection
  await connectDB();

  // 2. Start HTTP Server listening
  const server = app.listen(PORT, () => {
    console.log(`====================================================`);
    console.log(`  AI Cloud Engineer Backend running in [${process.env.NODE_ENV || 'development'}] mode`);
    console.log(`  Local Address: http://localhost:${PORT}`);
    console.log(`====================================================`);
  });

  // 3. Graceful Termination Handling
  const gracefulShutdown = (signal) => {
    console.log(`\nReceived ${signal}. Shutting down server gracefully...`);
    
    server.close(async () => {
      console.log('HTTP Server closed.');
      try {
        await mongoose.connection.close();
        console.log('Database connection pool cleanly closed.');
        process.exit(0);
      } catch (err) {
        console.error(`Error closing database connection pool: ${err.message}`);
        process.exit(1);
      }
    });

    // Enforce termination if graceful shutdown hangs
    setTimeout(() => {
      console.error('Graceful shutdown timed out. Enforcing immediate exit.');
      process.exit(1);
    }, 10000);
  };

  process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
  process.on('SIGINT', () => gracefulShutdown('SIGINT'));
};

startServer().catch((error) => {
  console.error(`Fatal startup failure: ${error.message}`);
  process.exit(1);
});
