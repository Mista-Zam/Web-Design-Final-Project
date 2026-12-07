import time
from django.conf import settings
from django.core.cache import cache
from django.http import JsonResponse

class ApiRateLimitMiddleware:
    def __init__(self,get_response): self.get_response=get_response
    def __call__(self,request):
        path=request.path
        if not path.startswith('/api/') or request.method=='OPTIONS': return self.get_response(request)
        now=time.time(); ip=request.META.get('REMOTE_ADDR','unknown')
        sensitive=path.startswith(('/api/admin/','/api/vendor/'))
        user=getattr(request,'user',None)
        actor=f'user:{user.pk}' if sensitive and user is not None and user.is_authenticated else f'ip:{ip}'
        key=f"ve-rate:{'sensitive' if sensitive else 'api'}:{actor}"
        limit=settings.SENSITIVE_RATE_LIMIT_MAX if sensitive else settings.RATE_LIMIT_MAX
        window=settings.RATE_LIMIT_WINDOW_SECONDS
        reset_key=f'{key}:reset'
        if cache.add(key,1,window):
            count=1;reset=now+window;cache.set(reset_key,reset,window)
        else:
            try:count=cache.incr(key)
            except ValueError:cache.set(key,1,window);count=1
            reset=cache.get(reset_key,now+window)
        remaining=max(0,limit-count); seconds=max(1,int(reset-now+0.999))
        request._rate_limit=(limit,remaining,seconds)
        if count>limit:
            response=JsonResponse({'error':'Too many API requests. Please wait a moment and try again.','code':'RATE_LIMITED','details':{'retryAfterSeconds':seconds}},status=429)
            response['Retry-After']=str(seconds)
        else: response=self.get_response(request)
        for name,value in [('RateLimit-Limit',limit),('RateLimit-Remaining',remaining),('RateLimit-Reset',seconds),('X-RateLimit-Limit',limit),('X-RateLimit-Remaining',remaining)]: response[name]=str(value)
        return response
    def process_view(self,request,view_func,view_args,view_kwargs): return None
