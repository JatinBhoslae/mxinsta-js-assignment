import dotenv from 'dotenv';
dotenv.config();

function required(key: string, fallback?: string): string {
  const v = process.env[key] ?? fallback;
  if (v === undefined) throw new Error(`Missing env var: ${key}`);
  return v;
}

export const config = {
  nodeEnv: process.env.NODE_ENV ?? 'development',
  port: parseInt(process.env.PORT ?? '4000', 10),
  isProd: process.env.NODE_ENV === 'production',

  db: {
    host: required('DB_HOST', '127.0.0.1'),
    port: parseInt(process.env.DB_PORT ?? '5432', 10),
    name: required('DB_NAME', 'mxinsta'),
    user: required('DB_USER', 'mxinsta'),
    password: required('DB_PASSWORD', ''),
    connectionString: process.env.DATABASE_URL,
    max: parseInt(process.env.DB_POOL_MAX ?? '20', 10),
  },

  jwt: {
    secret: required('JWT_SECRET', 'dev-secret-change-me'),
    expiresIn: process.env.JWT_EXPIRES_IN ?? '7d',
  },

  storage: {
    uploadDir: required('UPLOAD_DIR', './uploads'),
    baseUrl: required('STORAGE_BASE_URL', 'http://localhost:4000'),
    signedUrlSecret: required('SIGNED_URL_SECRET', 'dev-signed-secret'),
  },

  cors: {
    origin: (process.env.CORS_ORIGIN ?? 'http://localhost:8080').split(','),
  },

  secrets: {
    publish: required('PUBLISH_SECRET', 'dev-publish'),
    seed: required('SEED_SECRET', 'dev-seed'),
    demo: required('DEMO_SECRET', 'dev-demo'),
  },

  appUrl: required('APP_URL', 'http://localhost:8080'),
};

export type Config = typeof config;
