import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

function loadEnvFile(filePath) {
  const result = {};
  if (!fs.existsSync(filePath)) return result;
  for (const rawLine of fs.readFileSync(filePath, 'utf8').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    const value = line.slice(eq + 1).trim();
    result[key] = value;
  }
  return result;
}

const rootEnv = loadEnvFile(path.resolve(process.cwd(), '../.env'));
const localEnv = loadEnvFile(path.resolve(process.cwd(), '.env'));
const env = { ...process.env, ...rootEnv, ...localEnv };

function parseJdbcUrl(url) {
  // jdbc:mysql://host:port/database?params
  const match = /^jdbc:mysql:\/\/([^:/]+)(?::(\d+))?\/([^?]+)/.exec(url || '');
  if (!match) throw new Error('无法解析 DB_URL，需为 jdbc:mysql://host:port/database 格式');
  return {
    host: match[1],
    port: Number(match[2] || 3306),
    database: match[3],
  };
}

export function loadConfig() {
  const db = parseJdbcUrl(env.DB_URL);
  const jwtSecret = env.JWT_SECRET;
  if (!jwtSecret) throw new Error('缺少 JWT_SECRET，请检查项目根目录 .env');
  if (!env.DB_USERNAME || !env.DB_PASSWORD) {
    throw new Error('缺少 DB_USERNAME 或 DB_PASSWORD，请检查项目根目录 .env');
  }

  // JJWT 的 signWith(key) 按密钥字节长度自动选择 HMAC 算法，这里保持完全一致，
  // 避免新旧 token 因算法不同而校验失败。
  const secretBytes = Buffer.byteLength(jwtSecret, 'utf8');
  const jwtAlgorithm = secretBytes >= 64 ? 'HS512' : secretBytes >= 48 ? 'HS384' : 'HS256';

  const internalToken = env.COLLAB_INTERNAL_TOKEN
    || crypto.createHash('sha256').update(`collab-admin:${jwtSecret}`).digest('hex');

  return {
    port: Number(env.COLLAB_PORT || 1234),
    adminPort: Number(env.COLLAB_ADMIN_PORT || 1235),
    adminHost: env.COLLAB_ADMIN_HOST || '127.0.0.1',
    db: { ...db, user: env.DB_USERNAME, password: env.DB_PASSWORD },
    jwt: { secret: jwtSecret, algorithm: jwtAlgorithm },
    internalToken,
    allowedOrigins: (env.APP_ALLOWED_ORIGINS || 'http://localhost:3000,http://localhost:5173')
      .split(',')
      .map(s => s.trim())
      .filter(Boolean),
  };
}
