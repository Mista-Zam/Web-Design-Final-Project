import re
from django.core.cache import cache
from django.contrib.auth import authenticate, login, logout
from django.conf import settings
from django.db import IntegrityError, transaction
from django.http import HttpResponse
from django.middleware.csrf import get_token
from django.views.decorators.http import require_http_methods
from apps.carts.models import Cart
from apps.notifications.models import Notification
from apps.vendors.models import Vendor
from apps.core.api import ApiError, api, ok, require_auth, validate_string
from .models import User

def payload(user):
    vendor=getattr(user,'vendor',None) if user.role=='vendor' else None
    return {'user':{'id':user.id,'email':user.email,'name':user.name,'role':user.role,'companyName':user.company_name,'phone':user.phone,'createdAt':user.created_at.isoformat()},
      'vendor':({'id':vendor.id,'userId':user.id,'name':vendor.name,'slug':vendor.slug,'description':vendor.description,'logoUrl':vendor.logo_url,'location':vendor.location,'status':vendor.status,'rating':0,'reviewCount':0,'createdAt':vendor.created_at.isoformat()} if vendor else None),
      'cartCount':sum(i.quantity for i in user.cart.items.all()) if user.role=='customer' and hasattr(user,'cart') else 0,
      'unreadNotifications':Notification.objects.filter(user=user,is_read=False).count()}

def _audit(request,action,user=None,status=200):
    request.audit_action=action
    if user: request.audit_user=user
    request.audit_status=status

@api
@require_http_methods(['POST'])
def register(request):
    b=request.api_body; name=validate_string(b.get('name'),'Full name',2,100); email=validate_string(b.get('email'),'Email',3,254).lower()
    if not re.fullmatch(r'[^\s@]+@[^\s@]+\.[^\s@]{2,}',email): raise ApiError(422,'Enter a valid email address.','VALIDATION_ERROR',{'field':'email'})
    password=b.get('password','')
    if not isinstance(password,str) or len(password)<8 or len(password)>128 or not re.search('[A-Za-z]',password) or not re.search('[0-9]',password): raise ApiError(422,'Password must be 8–128 characters and contain a letter and a number.','VALIDATION_ERROR',{'field':'password'})
    role=b.get('role')
    if role not in ('customer','vendor'): raise ApiError(422,'Account type must be customer or vendor.','VALIDATION_ERROR',{'field':'role'})
    company=b.get('companyName') or None; company=validate_string(company,'Company name',1,150,False) if company is not None else None
    vendor_name=validate_string(b.get('vendorName') or company,'Vendor name',2,150) if role=='vendor' else None
    location=validate_string(b.get('vendorLocation'),'Vendor location',2,150) if role=='vendor' else None
    if User.objects.filter(email__iexact=email).exists(): raise ApiError(409,'An account with that email already exists.','EMAIL_EXISTS')
    from django.utils.text import slugify
    base=slugify(vendor_name or '')[:60] or 'vendor'; slug=base; n=2
    while Vendor.objects.filter(slug=slug).exists(): slug=f'{base}-{n}'; n+=1
    try:
      with transaction.atomic():
        user=User.objects.create_user(email,password,name=name,role=role,company_name=company)
        if role=='customer': Cart.objects.create(customer=user)
        else: Vendor.objects.create(user=user,name=vendor_name,slug=slug,description=f'{vendor_name} is a verified supplier on Viridian Exchange.',location=location,status='active')
    except IntegrityError: raise ApiError(409,'An account with that email already exists.','EMAIL_EXISTS')
    login(request,user,backend='apps.accounts.backends.LegacyAwareModelBackend'); get_token(request)
    _audit(request,'auth.register',user,201)
    return ok(payload(user),201)

@api
@require_http_methods(['POST'])
def login_view(request):
    b=request.api_body; email=validate_string(b.get('email'),'Email',3,254).lower(); password=b.get('password','')
    ip=request.META.get('REMOTE_ADDR','unknown'); key=f've-login:{ip}:{email}'
    if (cache.get(key) or 0)>=settings.LOGIN_RATE_LIMIT_MAX: raise ApiError(429,'Too many sign-in attempts. Please wait 15 minutes.','RATE_LIMITED')
    user=authenticate(request,email=email,password=password)
    if not user:
      if not cache.add(key,1,settings.LOGIN_RATE_LIMIT_WINDOW):
        try:cache.incr(key)
        except ValueError:cache.set(key,1,900)
      request.audit_action='auth.login'; request.audit_status=401
      raise ApiError(401,'Email or password is incorrect.','INVALID_CREDENTIALS')
    cache.delete(key)
    login(request,user,backend='apps.accounts.backends.LegacyAwareModelBackend'); get_token(request)
    _audit(request,'auth.login',user)
    return ok(payload(user))

@api
@require_http_methods(['POST'])
def logout_view(request):
    _audit(request,'auth.logout',request.user if request.user.is_authenticated else None)
    logout(request); response=ok({'ok':True}); response.delete_cookie('viridian_session',path='/'); return response

@api
@require_http_methods(['GET'])
def me(request): return ok(payload(request.user) if request.user.is_authenticated else {'user':None,'vendor':None,'cartCount':0,'unreadNotifications':0})

@api
@require_http_methods(['GET'])
def csrf(request): return ok({'csrfToken':get_token(request)})

@api
@require_http_methods(['PATCH'])
def profile(request):
    require_auth(request); b=request.api_body; u=request.user
    u.name=validate_string(b.get('name'),'Full name',2,100)
    u.company_name=validate_string(b.get('companyName'),'Company name',1,150,False) if b.get('companyName') else None
    u.phone=validate_string(b.get('phone'),'Phone',1,40,False) if b.get('phone') else None
    u.save(update_fields=['name','company_name','phone']); _audit(request,'profile.update',u)
    return ok(payload(u))
