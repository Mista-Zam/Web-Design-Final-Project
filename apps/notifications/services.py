import json, queue, threading
from django.db import transaction
from django.utils import timezone
from .models import Notification

_subscribers={}; _lock=threading.Lock()
def create_notification(user,*,type,title,message=None,link=None):
    row=Notification.objects.create(user=user,type=type,title=title,message=message,link=link)
    transaction.on_commit(lambda: publish(row))
    return row
def serialize(row): return {'id':row.id,'type':row.type,'title':row.title,'message':row.message,'link':row.link,'isRead':row.is_read,'createdAt':row.created_at.isoformat()}
def publish(row):
    event=json.dumps(serialize(row))
    with _lock:
        for q in list(_subscribers.get(row.user_id,[])):
            try:q.put_nowait(event)
            except queue.Full: pass
def subscribe(user_id):
    q=queue.Queue(maxsize=100)
    with _lock:_subscribers.setdefault(user_id,set()).add(q)
    def close():
      with _lock:
        _subscribers.get(user_id,set()).discard(q)
        if not _subscribers.get(user_id):_subscribers.pop(user_id,None)
    return q,close
def subscriber_count():
    with _lock:return sum(map(len,_subscribers.values()))
