import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_URL: z.string().url(),
  JWT_SECRET: z.string().min(24),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  WA_AUTH_DIR: z.string().default('auth_sessions'),
  FRONTEND_DIST_DIR: z.string().default(''),
});

export const config = schema.parse(process.env);
