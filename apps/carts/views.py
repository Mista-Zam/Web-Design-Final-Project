from django.db import transaction
from django.db.models import Avg, Count
from django.views.decorators.http import require_http_methods
from apps.core.api import ApiError, api, ok, require_auth, integer
from apps.products.models import Product, Review
from apps.vendors.models import Vendor
from .models import Cart, CartItem

def build_cart(user):
    cart,_=Cart.objects.get_or_create(customer=user); items=list(cart.items.select_related('product__vendor','product__category').order_by('product__vendor__name','id'))
    groups={}; item_count=0
    for line in items:
      p=line.product; v=p.vendor; key=v.id
      if key not in groups: groups[key]={'vendor':{'id':v.id,'name':v.name,'slug':v.slug,'location':v.location,'rating':float(Review.objects.filter(product__vendor=v).aggregate(a=Avg('rating'))['a'] or 0)},'items':[],'subtotalCents':0,'shippingCents':0,'totalCents':0}
      total=p.price_cents*line.quantity; warning=None
      if p.status!='active' or v.status!='active': warning='This product is no longer available.'
      elif p.stock<=0: warning='Out of stock. Remove this item to continue.'
      elif line.quantity>p.stock: warning=f'Only {p.stock} {p.unit}(s) left in stock.'
      groups[key]['items'].append({'id':line.id,'productId':p.id,'name':p.name,'sku':p.sku,'imageUrl':p.image_url,'unitPriceCents':p.price_cents,'quantity':line.quantity,'lineTotalCents':total,'stock':p.stock,'lowStockThreshold':p.low_stock_threshold,'minOrderQty':p.min_order_qty,'unit':p.unit,'productStatus':p.status,'stockStatus':'out' if p.stock<=0 else 'low' if p.stock<=p.low_stock_threshold else 'in','warning':warning})
      groups[key]['subtotalCents']+=total; item_count+=line.quantity
    values=list(groups.values())
    for g in values:g['shippingCents']=0 if g['subtotalCents']>=500000 else 25000;g['totalCents']=g['subtotalCents']+g['shippingCents']
    summary={'subtotalCents':sum(g['subtotalCents'] for g in values),'shippingCents':sum(g['shippingCents'] for g in values),'totalCents':sum(g['totalCents'] for g in values),'itemCount':item_count,'vendorCount':len(values)}
    return {'id':cart.id,'groups':values,'summary':summary}

@api
@require_http_methods(['GET','DELETE'])
def cart_root(request):
    require_auth(request,['customer'])
    if request.method=='DELETE': CartItem.objects.filter(cart__customer=request.user).delete()
    return ok({'cart':build_cart(request.user)})

@api
@require_http_methods(['POST'])
def cart_add(request):
    require_auth(request,['customer']); b=request.api_body; pid=integer(b.get('productId'),'Product',1); qty=integer(b.get('quantity',1),'Quantity',1,999)
    with transaction.atomic():
      try:p=Product.objects.select_for_update().select_related('vendor').get(pk=pid)
      except Product.DoesNotExist:raise ApiError(404,'This product is not available.','PRODUCT_UNAVAILABLE')
      if p.status!='active' or p.vendor.status!='active':raise ApiError(404,'This product is not available.','PRODUCT_UNAVAILABLE')
      if qty<p.min_order_qty:raise ApiError(422,f'Minimum order quantity is {p.min_order_qty} {p.unit}(s).','MOQ')
      if p.stock<=0:raise ApiError(409,'This product is out of stock.','OUT_OF_STOCK')
      cart,_=Cart.objects.get_or_create(customer=request.user); line=CartItem.objects.filter(cart=cart,product=p).first(); total=qty+(line.quantity if line else 0)
      if total>p.stock:raise ApiError(409,f'Only {p.stock} {p.unit}(s) are available. You already have {line.quantity if line else 0} in your cart.','INSUFFICIENT_STOCK')
      if line:line.quantity=total;line.save(update_fields=['quantity','updated_at'])
      else:CartItem.objects.create(cart=cart,product=p,quantity=qty)
    return ok({'cart':build_cart(request.user)},201)

@api
@require_http_methods(['PATCH','DELETE'])
def cart_item(request,item_id):
    require_auth(request,['customer'])
    try:line=CartItem.objects.select_related('product__vendor').get(pk=item_id,cart__customer=request.user)
    except CartItem.DoesNotExist:raise ApiError(404,'Cart item not found.','NOT_FOUND')
    if request.method=='DELETE':line.delete();return ok({'cart':build_cart(request.user)})
    qty=integer(request.api_body.get('quantity'),'Quantity',1,999);p=line.product
    if p.status!='active' or p.vendor.status!='active':raise ApiError(409,'This product is no longer available.','PRODUCT_UNAVAILABLE')
    if qty<p.min_order_qty:raise ApiError(422,f'Minimum order quantity is {p.min_order_qty} {p.unit}(s).','MOQ')
    if qty>p.stock:raise ApiError(409,f'Only {p.stock} {p.unit}(s) are available.','INSUFFICIENT_STOCK')
    line.quantity=qty;line.save(update_fields=['quantity','updated_at']);line.cart.save(update_fields=['updated_at'])
    return ok({'cart':build_cart(request.user)})
