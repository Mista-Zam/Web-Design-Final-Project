/**
 * In-process pub/sub for Server-Sent Events (SSE).
 *
 * Each authenticated browser connection subscribes with its user id. When a
 * notification row is committed, every open stream for that user receives the
 * serialized event immediately — no polling and no page refresh.
 */
const subscribers = new Map();

export function serializeNotification(row) {
  if (!row) return null;
  return {
    id: row.id,
    type: row.type,
    title: row.title,
    message: row.message,
    link: row.link,
    isRead: Boolean(row.is_read),
    createdAt: row.created_at,
  };
}

export function subscribeToNotifications(userId, listener) {
  const key = Number(userId);
  if (!subscribers.has(key)) subscribers.set(key, new Set());
  subscribers.get(key).add(listener);
  return () => {
    const listeners = subscribers.get(key);
    if (!listeners) return;
    listeners.delete(listener);
    if (!listeners.size) subscribers.delete(key);
  };
}

export function publishNotification(userId, notification) {
  const listeners = subscribers.get(Number(userId));
  if (!listeners || !notification) return;
  for (const listener of [...listeners]) {
    try {
      listener(notification);
    } catch (error) {
      console.error('SSE notification listener failed:', error);
    }
  }
}

export function notificationSubscriberCount() {
  let count = 0;
  for (const listeners of subscribers.values()) count += listeners.size;
  return count;
}
