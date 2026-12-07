import secrets
from django.db import transaction
from django.db.models import Sum, F
from django.utils import timezone
from django.views.decorators.http import require_http_methods
from apps.core.api import ApiError, api, ok, require_auth, validate_string
from apps.carts.models import Cart, CartItem
from apps.products.models import Product, StockMovement
from apps.notifications.services import create_notification
from .models import Order, OrderItem, OrderEvent

TRANSITIONS={'pending':['processing','cancelled'],'processing':['shipped','cancelled'],'shipped':['completed'],'completed':[],'cancelled':[]}
def serialize_order(o):
  items=[]
  for i in o.items.select_related('product').order_by('id'):
    p=i.product;items.append({'id':i.id,'productId':p.id,'productName':p.name,'sku':p.sku,'imageUrl':p.image_url,'unit':p.unit,'unitPriceCents':i.unit_price_cents,'quantity':i.quantity,'lineTotalCents':i.unit_price_cents*i.quantity,'currentStock':p.stock,'productStatus':p.status})
  subtotal=sum(i['lineTotalCents'] for i in items)
  return {'id':o.id,'orderNumber':o.order_number,'customerId':o.customer_id,'customerName':o.customer.name,'customerCompany':o.customer.company_name,'customerEmail':o.customer.email,'vendorId':o.vendor_id,'vendorName':o.vendor.name,'vendorSlug':o.vendor.slug,'status':o.status,'subtotalCents':subtotal,'shippingCents':o.shipping_cents,'totalCents':subtotal+o.shipping_cents,'paymentMethod':o.payment_method,'shippingName':o.shipping_name,'shippingPhone':o.shipping_phone,'shippingAddress':o.shipping_address,'notes':o.notes,'createdAt':o.created_at.isoformat(),'updatedAt':o.updated_at.isoformat(),'items':items}
def get_order(request,order_id,scope='customer'):
  qs=Order.objects.select_related('customer','vendor').prefetch_related('items__product')
  if scope=='customer':qs=qs.filter(customer=request.user)
  elif scope=='vendor':qs=qs.filter(vendor=request.user.vendor)
  try:return qs.get(pk=order_id)
  except Order.DoesNotExist:raise ApiError(404,'Order not found.','NOT_FOUND')

@api
@require_http_methods(['GET','POST'])
def order_root(request):
  require_auth(request,['customer'])
  if request.method=='GET':
    qs=Order.objects.filter(customer=request.user).select_related('customer','vendor').prefetch_related('items__product').order_by('-created_at','-id')
    if request.GET.get('status'):
      if request.GET['status'] not in Order.Status.values:raise ApiError(422,'Status is invalid.','VALIDATION_ERROR')
      qs=qs.filter(status=request.GET['status'])
    return ok({'orders':[serialize_order(o) for o in qs[:100]]})
  b=request.api_body
  shipping_name=validate_string(b.get('shippingName'),'Recipient name',2,120);phone=validate_string(b.get('shippingPhone'),'Phone number',7,40)
  street=validate_string(b.get('shippingAddress'),'Street address',5,250);city=validate_string(b.get('shippingCity'),'City',2,100);province=validate_string(b.get('shippingProvince'),'Province',2,100);postal=validate_string(b.get('shippingPostalCode'),'Postal code',3,12)
  payment=b.get('paymentMethod') or 'bank_transfer'
  if payment not in Order.Payment.values:raise ApiError(422,'Payment method is invalid.','VALIDATION_ERROR',{'field':'paymentMethod'})
  notes=validate_string(b.get('notes'),'Order notes',1,1000,False) if b.get('notes') else None
  address=f'{street}, {city}, {province} {postal}'
  with transaction.atomic():
    cart=Cart.objects.select_for_update().filter(customer=request.user).first()
    lines=list(CartItem.objects.filter(cart=cart).select_related('product__vendor').order_by('product_id')) if cart else []
    if not lines:raise ApiError(400,'Your cart is empty.','EMPTY_CART')
    product_ids=[line.product_id for line in lines]
    locked={p.id:p for p in Product.objects.select_for_update().select_related('vendor').filter(id__in=product_ids).order_by('id')}
    groups={}
    for line in lines:
      p=locked.get(line.product_id)
      if not p or p.status!='active' or p.vendor.status!='active':raise ApiError(409,f'{line.product.name} is no longer available. Remove it from your cart.','PRODUCT_UNAVAILABLE')
      if line.quantity<p.min_order_qty:raise ApiError(409,f'{p.name} requires a minimum of {p.min_order_qty} {p.unit}(s).','MOQ')
      if p.stock<line.quantity:raise ApiError(409,f'Only {p.stock} {p.unit}(s) of {p.name} remain. Adjust your cart and try again.','INSUFFICIENT_STOCK')
      groups.setdefault(p.vendor_id,[]).append((line,p))
    orders=[]
    for vendor_id,pairs in groups.items():
      subtotal=sum(p.price_cents*l.quantity for l,p in pairs); shipping=0 if subtotal>=500000 else 25000
      number=f"VRD-{timezone.now().strftime('%Y%m%d')}-{secrets.token_hex(3).upper()}"
      o=Order.objects.create(order_number=number,customer=request.user,vendor_id=vendor_id,status='pending',shipping_cents=shipping,payment_method=payment,shipping_name=shipping_name,shipping_phone=phone,shipping_address=address,notes=notes)
      orders.append(o)
      for line,p in pairs:
        changed=Product.objects.filter(pk=p.pk,stock__gte=line.quantity,status='active').update(stock=F('stock')-line.quantity,updated_at=timezone.now())
        if changed!=1:raise ApiError(409,f'{p.name} just went out of stock. No orders were placed.','STOCK_CONFLICT')
        OrderItem.objects.create(order=o,product=p,unit_price_cents=p.price_cents,quantity=line.quantity)
        StockMovement.objects.create(product=p,delta=-line.quantity,reason='order',reference_type='order',reference_id=o.id,note=f'Order {o.id} checkout')
      OrderEvent.objects.create(order=o,actor=request.user,status='pending',note='Order placed and stock reserved atomically.')
      create_notification(o.vendor.user,type='order',title='New order received',message=f'{request.user.name} placed order #{o.id} ({len(pairs)} line item(s)).',link='#/vendor/orders')
    CartItem.objects.filter(cart=cart).delete()
    create_notification(request.user,type='order',title='Order placed successfully',message=f'Your checkout created {len(orders)} vendor order(s).',link='#/orders')
  orders=[get_order(request,o.id) for o in orders]
  return ok({'message':f'Order placed successfully. {len(orders)} vendor order(s) created.','orders':[serialize_order(o) for o in orders]},201)

@api
@require_http_methods(['GET'])
def order_detail(request,order_id):
  require_auth(request,['customer']);o=get_order(request,order_id)
  events=[{'id':e.id,'status':e.status,'note':e.note,'actorName':e.actor.name if e.actor else None,'createdAt':e.created_at.isoformat()} for e in o.events.select_related('actor').order_by('created_at','id')]
  return ok({'order':serialize_order(o),'events':events})

@api
@require_http_methods(['POST'])
def order_cancel(request,order_id):
  require_auth(request,['customer'])
  with transaction.atomic():
    try:o=Order.objects.select_for_update().select_related('vendor').get(pk=order_id,customer=request.user)
    except Order.DoesNotExist:raise ApiError(404,'Order not found.','NOT_FOUND')
    if o.status!='pending':raise ApiError(409,'Only pending orders can be cancelled by the buyer.','INVALID_STATUS')
    items=list(o.items.select_related('product').order_by('product_id'))
    for item in items:
      p=Product.objects.select_for_update().get(pk=item.product_id);Product.objects.filter(pk=p.pk).update(stock=F('stock')+item.quantity,updated_at=timezone.now())
      StockMovement.objects.create(product=p,delta=item.quantity,reason='cancellation',reference_type='order',reference_id=o.id,note='Buyer cancelled pending order')
    o.status='cancelled';o.save(update_fields=['status','updated_at']);OrderEvent.objects.create(order=o,actor=request.user,status='cancelled',note='Cancelled by buyer before processing.')
    create_notification(o.vendor.user,type='order_status',title='Order cancelled by buyer',message=f'Order #{o.id} was cancelled and the reserved stock was restored.',link='#/vendor/orders')
  o=get_order(request,o.id);return ok({'message':'Order cancelled and stock restored.','order':serialize_order(o)})
