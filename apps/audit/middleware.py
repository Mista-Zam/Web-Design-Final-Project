from apps.audit.models import AuditLog

AUDITED={
 ('POST','/api/auth/register'):'auth.register',('POST','/api/auth/login'):'auth.login',('POST','/api/auth/logout'):'auth.logout',('PATCH','/api/auth/profile'):'profile.update',
 ('POST','/api/vendor/products'):'product.create',('PATCH','/api/vendor/products/{id}'):'product.update',('DELETE','/api/vendor/products/{id}'):'product.archive',
 ('POST','/api/vendor/inventory/{id}/adjust'):'inventory.adjust',('PATCH','/api/vendor/orders/{id}/status'):'order.status.update',('PATCH','/api/vendor/profile'):'vendor.profile.update',('PATCH','/api/admin/vendors/{id}/status'):'vendor.status.update'}
class AuditMiddleware:
    def __init__(self,get_response): self.get_response=get_response
    def __call__(self,request):
        response=self.get_response(request)
        if request.path.startswith('/api/') and response.status_code>=400 and 'application/json' not in response.get('Content-Type',''):
            from django.http import JsonResponse
            code='METHOD_NOT_ALLOWED' if response.status_code==405 else 'NOT_FOUND' if response.status_code==404 else 'SERVER_ERROR' if response.status_code>=500 else 'ERROR'
            message='Method not allowed.' if response.status_code==405 else 'API route not found.' if response.status_code==404 else 'An unexpected server error occurred.'
            response=JsonResponse({'error':message,'code':code,'details':None},status=response.status_code)
        if request.path.startswith('/api/'):
            action=getattr(request,'audit_action',None)
            if not action:
                for (method,path),value in AUDITED.items():
                    if request.method==method and self._matches(path,request.path): action=value; break
            if action:
                try:
                    user=getattr(request,'audit_user',None) or (request.user if getattr(request.user,'is_authenticated',False) else None)
                    body=getattr(request,'api_body',{}) or {}
                    metadata={'query':dict(request.GET), 'email':str(body.get('email',''))[:200]} if body else {'query':dict(request.GET)}
                    AuditLog.objects.create(user=user,actor_email=(getattr(user,'email',None) or str(body.get('email',''))[:254] or None),actor_role=getattr(user,'role',None),action=action,
                      entity_type='vendor' if action.startswith('vendor.status') else 'product' if action.startswith(('product.','inventory.')) else 'order' if action.startswith('order.') else None,
                      entity_id=next((int(x) for x in request.path.split('/') if x.isdigit()),None),ip_address=request.META.get('REMOTE_ADDR','')[:100],user_agent=request.META.get('HTTP_USER_AGENT','')[:300],
                      method=request.method,path=request.get_full_path()[:500],status_code=getattr(request,'audit_status',response.status_code),metadata=metadata)
                except Exception:
                    import logging; logging.getLogger(__name__).exception('Could not write audit record')
        response['X-Content-Type-Options']='nosniff'; response['X-Frame-Options']='DENY'; response['Referrer-Policy']='strict-origin-when-cross-origin'
        response['Permissions-Policy']='camera=(), microphone=(), geolocation=()'
        response['Content-Security-Policy']="default-src 'self'; img-src 'self' data: https:; style-src 'self' 'unsafe-inline'; script-src 'self'; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'"
        return response
    @staticmethod
    def _matches(pattern,path):
        if '{id}' not in pattern: return pattern==path
        before,after=pattern.split('{id}')
        return path.startswith(before) and path.endswith(after) and path[len(before):len(path)-len(after) if after else None].isdigit()
