import { Router } from 'express';
import { config } from '../../config/index.js';
import { getDb } from '../db/index.js';
import { requireAuth } from '../middleware/auth.js';
import { ApiError, asyncHandler, toInt } from '../services/utils.js';
import { subscribeToNotifications } from '../services/notifications.js';

const router = Router();
router.use(requireAuth);

/**
 * Server-Sent Events stream. The browser keeps one lightweight connection
 * open and receives newly committed notifications without polling or reloads.
 */
router.get('/stream', (req, res) => {
  res.status(200);
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  const write = (chunk) => {
    if (!res.writableEnded && !res.destroyed) res.write(chunk);
  };
  write('retry: 5000\n\n');
  write(`event: ready\ndata: ${JSON.stringify({ connectedAt: new Date().toISOString() })}\n\n`);

  const unsubscribe = subscribeToNotifications(req.user.id, (notification) => {
    write(`event: notification\ndata: ${JSON.stringify(notification)}\n\n`);
  });
  const heartbeat = setInterval(() => write(': keep-alive\n\n'), config.sseHeartbeatMs);
  heartbeat.unref?.();

  let closed = false;
  const cleanup = () => {
    if (closed) return;
    closed = true;
    clearInterval(heartbeat);
    unsubscribe();
    if (!res.writableEnded) res.end();
  };
  req.on('close', cleanup);
  res.on('close', cleanup);
});

router.get('/', asyncHandler(async (req, res) => {
  const db = getDb();
  const rows = db.prepare(
    `SELECT * FROM notifications WHERE user_id = ?
     ORDER BY is_read ASC, created_at DESC, id DESC LIMIT 30`
  ).all(req.user.id);
  const unread = db.prepare(
    'SELECT COUNT(*) AS count FROM notifications WHERE user_id = ? AND is_read = 0'
  ).get(req.user.id).count;
  res.json({
    notifications: rows.map((row) => ({
      id: row.id,
      type: row.type,
      title: row.title,
      message: row.message,
      link: row.link,
      isRead: Boolean(row.is_read),
      createdAt: row.created_at,
    })),
    unread,
  });
}));

router.patch('/:id/read', asyncHandler(async (req, res) => {
  const db = getDb();
  const id = toInt(req.params.id, null);
  const info = db.prepare(
    'UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?'
  ).run(id, req.user.id);
  if (info.changes === 0) throw new ApiError(404, 'Notification not found.', 'NOT_FOUND');
  res.json({ ok: true });
}));

router.post('/read-all', asyncHandler(async (req, res) => {
  const db = getDb();
  db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0').run(req.user.id);
  res.json({ ok: true });
}));

export default router;
