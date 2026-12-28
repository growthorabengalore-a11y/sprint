import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { env } from './config/env.js';
import { errorHandler } from './middleware/auth.js';
import auth from './routes/auth.js';
import employees from './routes/employees.js';
import sprints from './routes/sprints.js';
import attendance from './routes/attendance.js';
import settings from './routes/settings.js';
import dashboard from './routes/dashboard.js';
import clients from './routes/clients.js';
import teams from './routes/teams.js';
import teamPerformance from './routes/teamPerformance.js';
import leads from './routes/leads.js';
import employeeLeadUpdates from './routes/employeeLeadUpdates.js';
import greaterRewards from './routes/greaterRewards.js';
import roles from './routes/roles.js';
import calling from './routes/calling.js';
import employeeMeetings from './routes/employeeMeetings.js';

export function createApp() {
  const app = express();
  app.set('trust proxy', 'loopback, linklocal, uniquelocal');
  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        imgSrc: ["'self'", 'data:', 'blob:'],
        frameSrc: ["'self'", 'blob:'],
      },
    },
  }));
  app.use(cors({ origin: env.frontendUrl, credentials: false }));
  app.use(express.json({ limit: '10mb' }));
  app.use(rateLimit({ windowMs: 60 * 1000, max: 300, standardHeaders: true, legacyHeaders: false }));
  // NOTE: uploads/ is deliberately NOT served statically. Images go through an authorized route only.
  app.get('/api/health', (_q, r) => r.json({ ok: true }));
  app.use('/api/auth', auth);
  app.use('/api/roles', roles);
  app.use('/api/employees', employees);
  app.use('/api/sprints', sprints);
  app.use('/api/attendance', attendance);
  app.use('/api/settings', settings);
  app.use('/api/dashboard', dashboard);
  app.use('/api/clients', clients);
  app.use('/api/teams', teams);
  app.use('/api/team-performance', teamPerformance);
  app.use('/api/leads', leads);
  app.use('/api/lead-updates', employeeLeadUpdates);
  app.use('/api/greater-rewards', greaterRewards);
  app.use('/api/calling', calling);
  app.use('/api/employee-meetings', employeeMeetings);
  app.use((_q, _r, next) => next(Object.assign(new Error('Not found'), { status: 404 })));
  app.use(errorHandler);
  return app;
}
