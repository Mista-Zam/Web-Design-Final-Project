import asyncio, json, queue
from django.conf import settings
from django.http import StreamingHttpResponse
from django.views.decorators.http import require_http_methods
from apps.core.api import ApiError, api, ok, require_auth
from .models import Notification
from .services import serialize, subscribe

@api
@require_http_methods(['GET'])
def notification_list(request):
    require_auth(request); rows=Notification.objects.filter(user=request.user).order_by('is_read','-created_at','-id')[:30]
    return ok({'notifications':[serialize(row) for row in rows],'unread':Notification.objects.filter(user=request.user,is_read=False).count()})

@api
@require_http_methods(['PATCH'])
def notification_read(request,notification_id):
    require_auth(request); count=Notification.objects.filter(pk=notification_id,user=request.user).update(is_read=True)
    if not count: raise ApiError(404,'Notification not found.','NOT_FOUND')
    return ok({'ok':True})

@api
@require_http_methods(['POST'])
def notification_read_all(request):
    require_auth(request); Notification.objects.filter(user=request.user,is_read=False).update(is_read=True); return ok({'ok':True})

@api
@require_http_methods(['GET'])
def notification_stream(request):
    require_auth(request)
    q,close=subscribe(request.user.id)
    async def events():
      try:
        yield 'retry: 5000\n\nevent: ready\ndata: '+json.dumps({'connectedAt':__import__('django.utils.timezone',fromlist=['now']).now().isoformat()})+'\n\n'
        while True:
          try: data=await asyncio.to_thread(q.get,True,settings.SSE_HEARTBEAT_SECONDS); yield 'event: notification\ndata: '+data+'\n\n'
          except queue.Empty: yield ': keep-alive\n\n'
      finally: close()
    response=StreamingHttpResponse(events(),content_type='text/event-stream; charset=utf-8')
    response['Cache-Control']='no-cache, no-transform'; response['X-Accel-Buffering']='no'
    return response
