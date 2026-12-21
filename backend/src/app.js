// Main application configurations for AI Cloud Engineer backend
import express from 'express';
import cors from 'cors';
import morgan from 'morgan';
import cookieParser from 'cookie-parser';
import healthRouter from './routes/health.js';
import authRouter from './routes/auth.js';
import projectsRouter from './routes/projects.js';
import githubRouter from './routes/github.js';
import analysisRouter from './routes/analysis.js';
import infrastructureRouter from './routes/infrastructure.js';
import { requestLogger } from './middleware/logger.js';
import { errorHandler, notFoundHandler } from './middleware/error.js';

const app = express();

// Standard middleware setup
app.use(cors({
  origin: ['http://localhost:5173', 'http://127.0.0.1:5173'],
  credentials: true
}));
app.use(cookieParser());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Logging configuration
if (process.env.NODE_ENV === 'development') {
  app.use(morgan('dev'));
} else {
  app.use(morgan('combined'));
}
app.use(requestLogger);

// API Routes mounting
app.use('/api/health', healthRouter);
app.use('/api/auth', authRouter);
app.use('/api/projects', projectsRouter);
app.use('/api/github', githubRouter);
app.use('/api/projects', analysisRouter);
app.use('/api/projects', infrastructureRouter);

// Basic base route
app.get('/', (req, res) => {
  res.json({
    success: true,
    message: 'Welcome to the AI Cloud Engineer API Control Plane. Server is active.'
  });
});

// Error handling configuration
app.use(notFoundHandler);
app.use(errorHandler);

export default app;
