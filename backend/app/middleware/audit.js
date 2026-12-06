import { getDb } from '../db/index.js';

const MAX_METADATA_LENGTH = 2000;
const MAX_USER_AGENT_LENGTH = 300;

function safeMetadata(req) {
  const metadata = {};
  if (req.params && Object.keys(req.params).length) metadata.params = req.params;
  if (req.query && Object.keys(req.query).length) metadata.query = req.query;
  if (typeof req.body?.email === 'string') metadata.email = req.body.email.slice(0, 200);
  try {
    return JSON.stringify(metadata).slice(0, MAX_METADATA_LENGTH);
  } catch {
    return null;
  }
}

/**
 * Append an audit record when a sensitive route finishes. The middleware is
 * intentionally response-aware so failed attempts (validation, permission, or
 * CSRF errors) are also captured with their HTTP status code.
 */
export function auditLog(action, { entityType = null, entityIdParam = null } = {}) {
  return function auditMiddleware(req, res, next) {
    res.on('finish', () => {
      try {
        const actor = res.locals.auditUser || req.user || null;
        const entityId = entityIdParam && req.params?.[entityIdParam] !== undefined
          ? Number.parseInt(req.params[entityIdParam], 10)
          : null;
        getDb().prepare(
          `INSERT INTO audit_logs
             (user_id, actor_email, actor_role, action, entity_type, entity_id,
              ip_address, user_agent, method, path, status_code, metadata)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          actor?.id || null,
          actor?.email || null,
          actor?.role || null,
          action,
          entityType,
          Number.isFinite(entityId) ? entityId : null,
          String(req.ip || '').slice(0, 100),
          String(req.get('user-agent') || '').slice(0, MAX_USER_AGENT_LENGTH),
          req.method,
          String(req.originalUrl || req.path || '').slice(0, 500),
          res.statusCode,
          safeMetadata(req)
        );
      } catch (error) {
        console.error('Could not write audit log:', error);
      }
    });
    next();
  };
}
