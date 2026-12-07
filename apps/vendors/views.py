from datetime import timedelta, date
from django.db import transaction
from django.db.models import Avg, Count, F, Q, Sum
from django.db.models.functions import TruncMonth
from django.utils import timezone
from django.utils.text import slugify
from django.views.decorators.http import require_http_methods
from apps.core.api import ApiError, api, ok, require_auth, validate_string, integer
from apps.products.models import Category, Product, Review, StockMovement
from apps.products.views import prod_data, vendor_data
from apps.orders.models import Order, OrderItem, OrderEvent
from apps.orders.views import serialize_order, get_order, TRANSITIONS
from apps.notifications.services import create_notification

def vendor_for(request):return require_auth(request,['vendor'],True)
def date_start(days):return timezone.now()-timedelta(days=days)
def series(vendor,days):
  start=date_start(days-1); rows=OrderItem.objects.filter(order__vendor=vendor,order__created_at__gte=start).exclude(order__status='cancelled').values('order__created_at__date').annotate(revenue=Sum(F('unit_price_cents')*F('quantity')),orders=Count('order_id',distinct=True),units=Sum('quantity'))
  indexed={str(x['order__created_at__date']):x for x in rows};out=[]
  for n in range(days-1,-1,-1):
    d=(timezone.localdate()-timedelta(days=n)).isoformat();r=indexed.get(d,{})
    out.append({'date':d,'revenueCents':r.get('revenue') or 0,'orders':r.get('orders') or 0,'units':r.get('units') or 0})
  return out
def monthly_series(vendor,months=12):
  today=timezone.localdate(); base=today.year*12+today.month-1; start_index=base-months+1; start=date(start_index//12,start_index%12+1,1)
  rows=OrderItem.objects.filter(order__vendor=vendor,order__created_at__date__gte=start).exclude(order__status='cancelled').annotate(bucket=TruncMonth('order__created_at')).values('bucket').annotate(revenue=Sum(F('unit_price_cents')*F('quantity')),orders=Count('order_id',distinct=True),units=Sum('quantity'))
  index={r['bucket'].strftime('%Y-%m'):r for r in rows};out=[]
  for n in range(months-1,-1,-1):
    idx=base-n;d=date(idx//12,idx%12+1,1)
    key=d.strftime('%Y-%m');r=index.get(key,{})
    out.append({'date':key,'revenueCents':r.get('revenue') or 0,'orders':r.get('orders') or 0,'units':r.get('units') or 0})
  return out
def category_list():return [{'id':c.id,'name':c.name,'slug':c.slug} for c in Category.objects.order_by('name')]
def get_vendor_product(vendor,pid):
  try:return Product.objects.select_related('vendor','category').get(pk=pid,vendor=vendor)
  except Product.DoesNotExist:raise ApiError(404,'Product not found.','NOT_FOUND')

@api
@require_http_methods(['GET'])
def vendor_overview(request):
  v=vendor_for(request); start=date_start(30);items=OrderItem.objects.filter(order__vendor=v,order__created_at__gte=start).exclude(order__status='cancelled')
  agg=items.aggregate(revenue=Sum(F('unit_price_cents')*F('quantity')),orders=Count('order_id',distinct=True),units=Sum('quantity'));rev=agg['revenue'] or 0;orders=agg['orders'] or 0
  recent=Order.objects.filter(vendor=v).select_related('customer','vendor').prefetch_related('items__product').order_by('-created_at')[:6]
  low=Product.objects.filter(vendor=v,status='active',stock__lte=F('low_stock_threshold')).select_related('vendor','category').order_by('stock','name')[:6]
  top=items.values('product_id','product__name','product__sku','product__image_url').annotate(units=Sum('quantity'),revenue=Sum(F('unit_price_cents')*F('quantity'))).order_by('-revenue')[:5]
  return ok({'vendor':vendor_data(v),'kpis':{'revenueCents':rev,'orders':orders,'units':agg['units'] or 0,'pendingOrders':Order.objects.filter(vendor=v,status__in=['pending','processing']).count(),'lowStock':Product.objects.filter(vendor=v,status='active',stock__lte=F('low_stock_threshold')).count(),'averageOrderCents':round(rev/orders) if orders else 0,'unreadNotifications':request.user.notifications.filter(is_read=False).count()},'revenueSeries':series(v,14),'recentOrders':[serialize_order(o) for o in recent],'lowStockProducts':[prod_data(p) for p in low],'topProducts':[{'id':x['product_id'],'name':x['product__name'],'sku':x['product__sku'],'imageUrl':x['product__image_url'],'units':x['units'],'revenueCents':x['revenue']} for x in top]})

@api
@require_http_methods(['GET','POST'])
def vendor_products(request):
  v=vendor_for(request)
  if request.method=='GET':
    qs=Product.objects.filter(vendor=v).select_related('vendor','category').order_by('-updated_at','name');q=request.GET.get('q','').strip();status=request.GET.get('status')
    if q:qs=qs.filter(Q(name__icontains=q)|Q(sku__icontains=q))
    if status and status!='all':qs=qs.filter(status=status)
    return ok({'products':[prod_data(p) for p in qs],'categories':category_list()})
  b=request.api_body; name=validate_string(b.get('name'),'Product name',2,180);sku=validate_string(b.get('sku'),'SKU',2,60).upper()
  if Product.objects.filter(vendor=v,sku=sku).exists():raise ApiError(409,'You already have a product with that SKU.','SKU_EXISTS')
  try:cat=Category.objects.get(pk=integer(b.get('categoryId'),'Category',1))
  except Category.DoesNotExist:raise ApiError(422,'Choose a valid category.','VALIDATION_ERROR',{'field':'categoryId'})
  cents=_price(b.get('price'));stock=integer(b.get('stock',0),'Stock',0,1000000);unit=validate_string(b.get('unit') or 'piece','Unit',1,24);status=b.get('status','active')
  if status not in ('active','draft'):raise ApiError(422,'Status is invalid.','VALIDATION_ERROR')
  with transaction.atomic():
    p=Product.objects.create(vendor=v,category=cat,name=name,slug=slugify(name),description=b.get('description') or None,sku=sku,price_cents=cents,compare_at_cents=_price(b['compareAt']) if b.get('compareAt') not in (None,'') else None,stock=stock,low_stock_threshold=integer(b.get('lowStockThreshold',10),'Low-stock threshold',0,1000000),min_order_qty=integer(b.get('minOrderQty',1),'Minimum order quantity',1,10000),unit=unit,image_url=_image(b.get('imageUrl')),status=status)
    if stock:StockMovement.objects.create(product=p,delta=stock,reason='initial',note='Opening stock entered with product creation.')
  request.audit_action='product.create';request.audit_user=request.user
  return ok({'product':prod_data(p),'message':'Product created.'},201)

def _price(value):
  try:n=float(value)
  except (ValueError,TypeError):raise ApiError(422,'Price must be a valid amount.','VALIDATION_ERROR',{'field':'Price'})
  if n<0.01 or n>10000000:raise ApiError(422,'Price must be a valid amount.','VALIDATION_ERROR',{'field':'Price'})
  return round(n*100)
def _image(value):
  if not value:return None
  from urllib.parse import urlparse
  if value.startswith('/static/images/') and '..' not in value:return value
  parsed=urlparse(value)
  if parsed.scheme in ('http','https') and parsed.netloc:return value
  raise ApiError(422,'Image URL must use http, https, or a local image path.','VALIDATION_ERROR',{'field':'Image URL'})

@api
@require_http_methods(['PATCH','DELETE'])
def vendor_product(request,product_id):
  v=vendor_for(request);p=get_vendor_product(v,product_id)
  if request.method=='DELETE':
    p.status='archived';p.save(update_fields=['status','updated_at']);p.cart_items.all().delete();request.audit_action='product.archive';return ok({'message':'Product archived.','product':prod_data(p)})
  b=request.api_body
  for key,attr,label,lo,hi in [('name','name','Product name',2,180),('sku','sku','SKU',2,60),('unit','unit','Unit',1,24)]:
    if key in b:setattr(p,attr,validate_string(b[key],label,lo,hi))
  if 'sku' in b:p.sku=p.sku.upper()
  if 'name' in b:p.slug=slugify(p.name)
  if 'categoryId' in b:
    try:p.category=Category.objects.get(pk=integer(b['categoryId'],'Category',1))
    except Category.DoesNotExist:raise ApiError(422,'Choose a valid category.','VALIDATION_ERROR',{'field':'categoryId'})
  if 'price' in b:p.price_cents=_price(b['price'])
  if 'compareAt' in b:p.compare_at_cents=_price(b['compareAt']) if b['compareAt'] else None
  if 'stock' in b:p.stock=integer(b['stock'],'Stock',0,1000000)
  if 'lowStockThreshold' in b:p.low_stock_threshold=integer(b['lowStockThreshold'],'Low-stock threshold',0,1000000)
  if 'minOrderQty' in b:p.min_order_qty=integer(b['minOrderQty'],'Minimum order quantity',1,10000)
  if 'description' in b:p.description=b['description'] or None
  if 'imageUrl' in b:p.image_url=_image(b['imageUrl'])
  if 'status' in b and b['status'] in ('active','draft','archived'):p.status=b['status']
  elif 'status' in b:raise ApiError(422,'Status is invalid.','VALIDATION_ERROR',{'field':'status'})
  with transaction.atomic():
    if Product.objects.filter(vendor=v,sku=p.sku).exclude(pk=p.pk).exists():raise ApiError(409,'You already have a product with that SKU.','SKU_EXISTS')
    before=p.stock;p.save()
    if p.stock!=before:StockMovement.objects.create(product=p,delta=p.stock-before,reason='adjustment',note='Stock changed while editing product details.')
    if p.status=='archived':p.cart_items.all().delete()
  request.audit_action='product.update';return ok({'product':prod_data(p),'message':'Product updated.'})

@api
@require_http_methods(['GET'])
def vendor_inventory(request):
  v=vendor_for(request);qs=Product.objects.filter(vendor=v).exclude(status='archived').select_related('vendor','category');q=request.GET.get('q','').strip();f=request.GET.get('filter','all')
  if q:qs=qs.filter(Q(name__icontains=q)|Q(sku__icontains=q))
  if f=='low':qs=qs.filter(stock__gt=0,stock__lte=F('low_stock_threshold'))
  elif f=='out':qs=qs.filter(stock__lte=0)
  data=Product.objects.filter(vendor=v).exclude(status='archived').aggregate(skus=Count('id'),units=Sum('stock'),value=Sum(F('stock')*F('price_cents')))
  base=Product.objects.filter(vendor=v,status__in=['active','draft']).aggregate(low=Count('id',filter=Q(stock__gt=0,stock__lte=F('low_stock_threshold'))),out=Count('id',filter=Q(stock__lte=0)))
  moves=StockMovement.objects.filter(product__vendor=v).select_related('product').order_by('-created_at','-id')[:30]
  return ok({'products':[prod_data(p) for p in qs.order_by('stock','name')],'summary':{'skus':data['skus'],'units':data['units'] or 0,'stockValueCents':data['value'] or 0,'lowStock':base['low'],'outOfStock':base['out']},'movements':[{'id':m.id,'productId':m.product_id,'productName':m.product.name,'sku':m.product.sku,'unit':m.product.unit,'delta':m.delta,'reason':m.reason,'referenceType':m.reference_type,'referenceId':m.reference_id,'note':m.note,'createdAt':m.created_at.isoformat()} for m in moves]})

@api
@require_http_methods(['POST'])
def inventory_adjust(request,product_id):
  v=vendor_for(request);b=request.api_body;delta=integer(b.get('delta'),'Adjustment',-1000000,1000000)
  if not delta:raise ApiError(422,'Adjustment cannot be zero.','VALIDATION_ERROR',{'field':'delta'})
  with transaction.atomic():
    p=Product.objects.select_for_update().filter(pk=product_id,vendor=v).first()
    if not p:raise ApiError(404,'Product not found.','NOT_FOUND')
    if p.stock+delta<0:raise ApiError(422,f'Cannot remove {abs(delta)} units. Only {p.stock} are on hand.','NEGATIVE_STOCK')
    p.stock+=delta;p.save(update_fields=['stock','updated_at']);StockMovement.objects.create(product=p,delta=delta,reason='restock' if delta>0 else 'adjustment',note=b.get('note') or None)
  request.audit_action='inventory.adjust';return ok({'message':f'Stock updated to {p.stock}.','product':prod_data(p)})

@api
@require_http_methods(['GET'])
def vendor_orders(request):
  v=vendor_for(request);qs=Order.objects.filter(vendor=v).select_related('customer','vendor').prefetch_related('items__product');status=request.GET.get('status');q=request.GET.get('q','').strip()
  if status and status!='all':qs=qs.filter(status=status)
  if q:qs=qs.filter(Q(order_number__icontains=q)|Q(customer__name__icontains=q)|Q(customer__company_name__icontains=q))
  counts={s:Order.objects.filter(vendor=v,status=s).count() for s in Order.Status.values};counts['all']=sum(counts.values())
  return ok({'orders':[serialize_order(o) for o in qs.order_by('-created_at','-id')[:100]],'counts':counts})

@api
@require_http_methods(['GET'])
def vendor_order(request,order_id):
  v=vendor_for(request);o=get_order(request,order_id,'vendor')
  events=[{'id':e.id,'status':e.status,'note':e.note,'actorName':e.actor.name if e.actor else None,'createdAt':e.created_at.isoformat()} for e in o.events.select_related('actor').order_by('created_at','id')]
  return ok({'order':serialize_order(o),'events':events})

@api
@require_http_methods(['PATCH'])
def vendor_order_status(request,order_id):
  v=vendor_for(request);b=request.api_body;status=b.get('status');note=b.get('note') or None
  with transaction.atomic():
    try:o=Order.objects.select_for_update().get(pk=order_id,vendor=v)
    except Order.DoesNotExist:raise ApiError(404,'Order not found.','NOT_FOUND')
    if status not in TRANSITIONS.get(o.status,[]):raise ApiError(409,f'An order in "{o.status}" status cannot be moved to "{status}".','INVALID_TRANSITION')
    if status=='cancelled':
      for i in o.items.select_related('product').order_by('product_id'):
        p=Product.objects.select_for_update().get(pk=i.product_id);Product.objects.filter(pk=p.pk).update(stock=F('stock')+i.quantity,updated_at=timezone.now());StockMovement.objects.create(product=p,delta=i.quantity,reason='cancellation',reference_type='order',reference_id=o.id,note='Vendor cancelled order')
    o.status=status;o.save(update_fields=['status','updated_at']);OrderEvent.objects.create(order=o,actor=request.user,status=status,note=note)
    create_notification(o.customer,type='order_status',title=f'Order #{o.id} is now {status}',message='The vendor cancelled this order. Any reserved stock was restored.' if status=='cancelled' else 'Your order status was updated by the vendor.',link='#/orders')
  request.audit_action='order.status.update';return ok({'message':f'Order moved to {status}.','order':serialize_order(get_order(request,o.id,'vendor'))})

@api
@require_http_methods(['GET'])
def vendor_analytics(request):
  v=vendor_for(request);r=request.GET.get('range','30d'); days={'7d':7,'30d':30,'90d':90}.get(r)
  if r not in ('7d','30d','90d','12m'):raise ApiError(422,'Range is invalid.','VALIDATION_ERROR')
  start=date_start(days-1) if days else timezone.now()-timedelta(days=365)
  qs=OrderItem.objects.filter(order__vendor=v,order__created_at__gte=start).exclude(order__status='cancelled')
  agg=qs.aggregate(revenue=Sum(F('unit_price_cents')*F('quantity')),orders=Count('order_id',distinct=True),units=Sum('quantity'));rev=agg['revenue'] or 0;orders=agg['orders'] or 0
  tops=qs.values('product_id','product__name','product__sku','product__image_url').annotate(units=Sum('quantity'),revenue=Sum(F('unit_price_cents')*F('quantity'))).order_by('-revenue')[:8]
  cats=qs.values('product__category_id','product__category__name','product__category__slug').annotate(units=Sum('quantity'),revenue=Sum(F('unit_price_cents')*F('quantity'))).order_by('-revenue')
  breakdown={s:Order.objects.filter(vendor=v,status=s,created_at__gte=start).count() for s in Order.Status.values}
  return ok({'range':r,'granularity':'monthly' if r=='12m' else 'daily','series':monthly_series(v) if r=='12m' else series(v,days),'totals':{'revenueCents':rev,'orders':orders,'units':agg['units'] or 0,'averageOrderCents':round(rev/orders) if orders else 0,'customers':Order.objects.filter(vendor=v,created_at__gte=start).values('customer_id').distinct().count()},'topProducts':[{'id':x['product_id'],'name':x['product__name'],'sku':x['product__sku'],'imageUrl':x['product__image_url'],'units':x['units'],'revenueCents':x['revenue']} for x in tops],'categories':[{'id':x['product__category_id'],'name':x['product__category__name'],'slug':x['product__category__slug'],'units':x['units'],'revenueCents':x['revenue']} for x in cats],'statusBreakdown':breakdown})

@api
@require_http_methods(['GET','PATCH'])
def vendor_profile(request):
  v=vendor_for(request)
  if request.method=='GET':return ok({'vendor':vendor_data(v)})
  b=request.api_body
  if 'name' in b:v.name=validate_string(b['name'],'Vendor name',2,150)
  if 'description' in b:v.description=b['description'] or None
  if 'location' in b:v.location=validate_string(b['location'],'Location',2,150)
  if 'logoUrl' in b:v.logo_url=_image(b['logoUrl'])
  v.save();request.audit_action='vendor.profile.update';return ok({'vendor':vendor_data(v),'message':'Vendor profile updated.'})
