/**
 * Entry point for Express server.
 * Sets up middleware, routes, and DB init.
 */
import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import path from 'path';
import { initDb } from './sql/init';
import authRoutes from './routes/auth';
import profileRoutes from './routes/profile';
import skillsRoutes from './routes/skills';
import resumeRoutes from './routes/resume';
import coursesRoutes from './routes/courses';
import recommendRoutes from './routes/recommend';
import CourseDirectoryRoutes from './routes/courseDirectory';
import pathsRoutes from './routes/paths';
import moduleExplorerRoutes from './routes/moduleExplorer';
import ragAssistantRoutes from './routes/ragAssistant';
import reviewQueueRoutes from './routes/reviewQueue';
import canvasStageRoutes from './routes/canvasStage';

const app = express();
const PORT = 4000;

const corsOrigins = (process.env.CORS_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
app.use(cors({ origin: corsOrigins.length ? corsOrigins : true, credentials: true }));
app.use(express.json());

// Serve uploaded profile pictures (resumes are private)
app.use('/static/profile_pics', express.static(process.env.PROFILE_PIC_DIR || '/data/profile_pics'));

// Routes
app.use('/api/auth', authRoutes);
app.use('/api/profile', profileRoutes);
app.use('/api/skills', skillsRoutes);
app.use('/api/resume', resumeRoutes);
app.use('/api/courses', coursesRoutes);
app.use('/api/courseDirectory', CourseDirectoryRoutes);
app.use('/api/recommendations', recommendRoutes);
app.use('/api/paths', pathsRoutes);
app.use('/api/modules', moduleExplorerRoutes);
app.use('/api/rag', ragAssistantRoutes);
app.use('/api/review', reviewQueueRoutes);
app.use('/api/canvas', canvasStageRoutes);

// Initialize DB tables on boot
initDb().then(() => {
  app.listen(PORT, () => console.log(`Backend listening on :${PORT}`));
}).catch(err => {
  console.error('DB init failed:', err);
  process.exit(1);
});
