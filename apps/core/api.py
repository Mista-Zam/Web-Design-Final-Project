import json
from functools import wraps
from django.http import JsonResponse

class ApiError(Exception):
    def __init__(self, status, message, code='ERROR', details=None):
        self.status=status; self.message=message; self.code=code; self.details=details

def json_body(request):
    if not request.body: return {}
    try:
        body=json.loads(request.body)
        if not isinstance(body,dict): raise ValueError()
        return body
    except (ValueError,UnicodeDecodeError):
        raise ApiError(400,'Malformed JSON request.','INVALID_JSON')

def ok(data,status=200): return JsonResponse(data,status=status,safe=isinstance(data,dict))
def error_response(error):
    if isinstance(error,ApiError): return ok({'error':error.message,'code':error.code,'details':error.details},error.status)
    return ok({'error':'An unexpected server error occurred.','code':'SERVER_ERROR','details':None},500)

def api(view):
    @wraps(view)
    def wrapped(request,*args,**kwargs):
        try:
            if request.method in ('POST','PATCH','PUT') and request.content_type == 'application/json': request.api_body=json_body(request)
            return view(request,*args,**kwargs)
        except ApiError as exc: return error_response(exc)
        except Exception:
            import logging
            logging.getLogger('django.request').exception('Unhandled API exception')
            return error_response(None)
    return wrapped

def require_auth(request, roles=None, vendor_active=False):
    if not request.user.is_authenticated: raise ApiError(401,'Please sign in to continue.','UNAUTHENTICATED')
    if roles and request.user.role not in roles: raise ApiError(403,'You do not have permission to do that.','FORBIDDEN')
    if vendor_active:
        vendor=getattr(request.user,'vendor',None)
        if request.user.role!='vendor' or vendor is None: raise ApiError(403,'A vendor account is required.','FORBIDDEN')
        if vendor.status!='active': raise ApiError(403,'This vendor account is not active.','VENDOR_INACTIVE')
        return vendor
    return None

def validate_string(value,label,min_len=1,max_len=500,required=True):
    if value is None or value=='':
        if required: raise ApiError(422,f'{label} is required.','VALIDATION_ERROR',{'field':label})
        return None
    if not isinstance(value,str): raise ApiError(422,f'{label} must be text.','VALIDATION_ERROR',{'field':label})
    value=value.strip()
    if len(value)<min_len or len(value)>max_len: raise ApiError(422,f'{label} must be {min_len}–{max_len} characters.','VALIDATION_ERROR',{'field':label})
    return value

def integer(value,label,min_value=0,max_value=2**53-1):
    try:
        if isinstance(value,bool): raise ValueError
        parsed=int(value)
        if str(parsed)!=str(value).strip() and not isinstance(value,int): raise ValueError
        if parsed<min_value or parsed>max_value: raise ValueError
        return parsed
    except (ValueError,TypeError,AttributeError): raise ApiError(422,f'{label} must be a whole number between {min_value} and {max_value}.','VALIDATION_ERROR',{'field':label})

def api_error_handler(request, exception):
    if request.path.startswith('/api/'):
        return ok({'error':'API route not found.','code':'NOT_FOUND','details':None},404)
    from django.views.defaults import page_not_found
    return page_not_found(request,exception)
