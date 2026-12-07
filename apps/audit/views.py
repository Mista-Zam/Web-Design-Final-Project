from datetime import timedelta
from django.db.models import Avg, Count, F, Q, Sum
from django.utils import timezone
from django.views.decorators.http import require_http_methods
from apps.core.api import ApiError, api, ok, require_auth
from apps.accounts.models import User
from apps.vendors.models import Vendor
from apps.products.models import Product, Review
from apps.orders.models import Order, OrderItem
from apps.orders.views import serialize_order
from apps.products.views import vendor_data
from apps.notifications.services import create_notification
from .models import AuditLog

def admin(request):require_auth(request,['admin'])
def platform_series(days=14):
  now=timezone.localdate();start=now-timedelta(days=days-1)
  rows=OrderItem.objects.filter(order__created_at__date__gte=start).exclude(order__status='cancelled').values('order__created_at__date').annotate(revenue=Sum(F('unit_price_cents')*F('quantity')),orders=Count('order_id',distinct=True));indexed={str(r['order__created_at__date']):r for r in rows}
  return [{'date':(now-timedelta(days=n)).isoformat(),'revenueCents':(indexed.get((now-timedelta(days=n)).isoformat()) or {}).get('revenue') or 0,'orders':(indexed.get((now-timedelta(days=n)).isoformat()) or {}).get('orders') or 0} for n in range(days-1,-1,-1)]

@api
@require_http_methods(['GET'])
def admin_overview(request):
  admin(request);start=timezone.now()-timedelta(days=30);items=OrderItem.objects.filter(order__created_at__gte=start).exclude(order__status='cancelled');agg=items.aggregate(revenue=Sum(F('unit_price_cents')*F('quantity')),orders=Count('order_id',distinct=True))
  top_values=[]
  for v in Vendor.objects.all():
    vendor_items=OrderItem.objects.filter(order__vendor=v,order__created_at__gte=start).exclude(order__status='cancelled')
    a=vendor_items.aggregate(revenue=Sum(F('unit_price_cents')*F('quantity')),orders=Count('order_id',distinct=True))
    top_values.append({'id':v.id,'name':v.name,'slug':v.slug,'location':v.location,'status':v.status,'revenueCents':a['revenue'] or 0,'orders':a['orders'] or 0})
  top_values.sort(key=lambda x:x['revenueCents'],reverse=True)
  recent=Order.objects.select_related('customer','vendor').prefetch_related('items__product').order_by('-created_at','-id')[:8]
  return ok({'kpis':{'revenueCents':agg['revenue'] or 0,'orders':agg['orders'] or 0,'vendors':Vendor.objects.count(),'activeVendors':Vendor.objects.filter(status='active').count(),'pendingVendors':Vendor.objects.filter(status='pending').count(),'customers':User.objects.filter(role='customer').count()},'revenueSeries':platform_series(),'topVendors':top_values[:6],'recentOrders':[serialize_order(o) for o in recent]})

@api
@require_http_methods(['GET'])
def admin_vendors(request):
  admin(request);start=timezone.now()-timedelta(days=30);values=[]
  for v in Vendor.objects.select_related('user').order_by('-created_at'):
    qs=OrderItem.objects.filter(order__vendor=v,order__created_at__gte=start).exclude(order__status='cancelled');a=qs.aggregate(revenue=Sum(F('unit_price_cents')*F('quantity')),orders=Count('order_id',distinct=True))
    values.append({**vendor_data(v),'email':v.user.email,'orders':a['orders'] or 0,'revenueCents':a['revenue'] or 0})
  return ok({'vendors':values})

@api
@require_http_methods(['PATCH'])
def admin_vendor_status(request,vendor_id):
  admin(request);status=request.api_body.get('status')
  if status not in Vendor.Status.values:raise ApiError(422,'Status is invalid.','VALIDATION_ERROR')
  try:v=Vendor.objects.select_related('user').get(pk=vendor_id)
  except Vendor.DoesNotExist:raise ApiError(404,'Vendor not found.','NOT_FOUND')
  v.status=status;v.save(update_fields=['status']);create_notification(v.user,type='account',title=f'Vendor account {status}',message=f'Your vendor account status was changed to {status} by the platform administrator.',link='#/vendor')
  request.audit_action='vendor.status.update';return ok({'vendor':vendor_data(v),'message':f'Vendor status changed to {status}.'})

@api
@require_http_methods(['GET'])
def admin_users(request):
  admin(request);rows=User.objects.order_by('-created_at')
  return ok({'users':[{'id':u.id,'email':u.email,'name':u.name,'role':u.role,'companyName':u.company_name,'phone':u.phone,'createdAt':u.created_at.isoformat(),'orderCount':u.orders.count(),'vendorCount':int(hasattr(u,'vendor'))} for u in rows]})

@api
@require_http_methods(['GET'])
def admin_orders(request):
  admin(request);qs=Order.objects.select_related('customer','vendor').prefetch_related('items__product').order_by('-created_at','-id');status=request.GET.get('status')
  if status and status!='all':qs=qs.filter(status=status)
  return ok({'orders':[serialize_order(o) for o in qs[:100]]})

@api
@require_http_methods(['GET'])
def audit_logs(request):
  admin(request);qs=AuditLog.objects.all();q=request.GET.get('q','').strip()[:120];action=request.GET.get('action','')[:80]
  if q:qs=qs.filter(Q(action__icontains=q)|Q(actor_email__icontains=q)|Q(path__icontains=q)|Q(entity_type__icontains=q)|Q(ip_address__icontains=q))
  if action:qs=qs.filter(action=action)
  total=qs.count();limit=max(1,min(200,int(request.GET.get('limit',100))))
  summary=AuditLog.objects.aggregate(total=Count('id'),failures=Count('id',filter=Q(status_code__gte=400)),actors=Count('user_id',distinct=True),ips=Count('ip_address',distinct=True))
  logs=[]
  for x in qs.order_by('-created_at','-id')[:limit]:logs.append({'id':x.id,'actorEmail':x.actor_email,'actorRole':x.actor_role,'action':x.action,'entityType':x.entity_type,'entityId':x.entity_id,'ipAddress':x.ip_address,'userAgent':x.user_agent,'method':x.method,'path':x.path,'statusCode':x.status_code,'metadata':x.metadata,'createdAt':x.created_at.isoformat()})
  return ok({'logs':logs,'summary':{**summary,'returned':len(logs)},'pagination':{'limit':limit,'total':total}})
