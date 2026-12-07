from django.db import IntegrityError
from django.db.models import Avg, Count, F, Q, Sum
from django.views.decorators.http import require_http_methods
from apps.core.api import ApiError, api, ok, require_auth, validate_string, integer
from apps.orders.models import Order, OrderItem
from apps.vendors.models import Vendor
from .models import Category, Product, Review

def prod_data(p):
    rating=p.reviews.aggregate(r=Avg('rating'),n=Count('id')); vr=Review.objects.filter(product__vendor_id=p.vendor_id).aggregate(r=Avg('rating'),n=Count('id'))
    return {'id':p.id,'vendorId':p.vendor_id,'vendorName':p.vendor.name,'vendorSlug':p.vendor.slug,'vendorLocation':p.vendor.location,'vendorRating':float(vr['r'] or 0),
      'categoryId':p.category_id,'categoryName':p.category.name,'categorySlug':p.category.slug,'name':p.name,'slug':p.slug,'description':p.description,'sku':p.sku,
      'priceCents':p.price_cents,'compareAtCents':p.compare_at_cents,'stock':p.stock,'lowStockThreshold':p.low_stock_threshold,'minOrderQty':p.min_order_qty,'unit':p.unit,
      'rating':float(rating['r'] or 0),'reviewCount':rating['n'],'imageUrl':p.image_url,'status':p.status,'createdAt':p.created_at.isoformat(),'updatedAt':p.updated_at.isoformat(),
      'stockStatus':'out' if p.stock<=0 else 'low' if p.stock<=p.low_stock_threshold else 'in'}
def vendor_data(v):
    a=Review.objects.filter(product__vendor=v).aggregate(r=Avg('rating'),n=Count('id'))
    return {'id':v.id,'userId':v.user_id,'name':v.name,'slug':v.slug,'description':v.description,'logoUrl':v.logo_url,'location':v.location,'status':v.status,'rating':float(a['r'] or 0),'reviewCount':a['n'],'createdAt':v.created_at.isoformat(), 'productCount':v.products.filter(status='active').count()}
def active_products(): return Product.objects.select_related('vendor','category').filter(status='active',vendor__status='active')

@api
@require_http_methods(['GET'])
def categories(request):
    values=[]
    for c in Category.objects.order_by('name'):
        count=active_products().filter(category=c).count()
        if count or not Product.objects.filter(category=c).exists(): values.append({'id':c.id,'name':c.name,'slug':c.slug,'icon':c.icon,'description':c.description,'productCount':count})
    return ok({'categories':values})

@api
@require_http_methods(['GET'])
def vendor_list(request):
    rows=Vendor.objects.filter(status='active').order_by('name')
    return ok({'vendors':[vendor_data(v) for v in rows]})

@api
@require_http_methods(['GET'])
def vendor_detail(request,slug):
    try:v=Vendor.objects.get(slug=slug,status='active')
    except Vendor.DoesNotExist: raise ApiError(404,'Vendor not found.','NOT_FOUND')
    products=active_products().filter(vendor=v).order_by('-created_at')[:24]
    cats=Category.objects.filter(products__vendor=v,products__status='active').annotate(product_count=Count('products')).distinct().order_by('name')
    return ok({'vendor':vendor_data(v),'products':[prod_data(p) for p in products], 'categories':[{'id':c.id,'name':c.name,'slug':c.slug,'icon':c.icon,'productCount':c.product_count} for c in cats]})

@api
@require_http_methods(['GET'])
def product_list(request):
    qs=active_products(); q=request.GET.get('q','').strip()[:100]
    if q: qs=qs.filter(Q(name__icontains=q)|Q(description__icontains=q)|Q(sku__icontains=q)|Q(vendor__name__icontains=q))
    cats=[x for x in request.GET.get('category','').split(',') if x][:30]; vendors=[x for x in request.GET.get('vendor','').split(',') if x][:30]
    if cats: qs=qs.filter(category__slug__in=cats)
    if vendors: qs=qs.filter(vendor__slug__in=vendors)
    def cents(key):
        raw=request.GET.get(key)
        try:return round(float(raw)*100) if raw not in (None,'') and float(raw)>=0 else None
        except (TypeError,ValueError): return None
    low,high=cents('minPrice'),cents('maxPrice')
    if low is not None:qs=qs.filter(price_cents__gte=low)
    if high is not None:qs=qs.filter(price_cents__lte=high)
    try: rating=float(request.GET.get('minRating','0'))
    except ValueError: rating=0
    if rating>0: qs=qs.annotate(avg_rating=Avg('reviews__rating')).filter(avg_rating__gte=min(5,max(0,rating)))
    if request.GET.get('inStock') in ('true','1'):qs=qs.filter(stock__gt=0)
    sort=request.GET.get('sort','featured'); allowed={'price_asc':('price_cents','name'),'price_desc':('-price_cents','name'),'newest':('-created_at',),'name':('name',),'rating':('-avg_rating','-id'),'featured':('-review_count','-avg_rating','-created_at')}
    qs=qs.annotate(avg_rating=Avg('reviews__rating'),review_count=Count('reviews'))
    qs=qs.order_by(*allowed.get(sort,allowed['featured']))
    try:page=max(1,min(10000,int(request.GET.get('page','1'))));limit=max(1,min(48,int(request.GET.get('limit','12'))))
    except ValueError:page,limit=1,12
    total=qs.count(); rows=list(qs[(page-1)*limit:page*limit]);
    cats_out=[]
    for c in Category.objects.order_by('name'):
        count=active_products().filter(category=c).count()
        if count or not Product.objects.filter(category=c).exists():cats_out.append({'slug':c.slug,'name':c.name,'count':count})
    vendors_out=[]
    for v in Vendor.objects.filter(status='active').order_by('name'):
        vendors_out.append({'slug':v.slug,'name':v.name,'count':v.products.filter(status='active').count()})
    prices=active_products().aggregate(lo=__import__('django.db.models',fromlist=['Min']).Min('price_cents'),hi=__import__('django.db.models',fromlist=['Max']).Max('price_cents'))
    return ok({'items':[prod_data(p) for p in rows],'pagination':{'page':page,'limit':limit,'total':total,'pages':max(1,(total+limit-1)//limit)},'facets':{'categories':cats_out,'vendors':vendors_out,'priceRange':{'minCents':prices['lo'] or 0,'maxCents':prices['hi'] or 0}}})

@api
@require_http_methods(['GET'])
def product_detail(request,product_id):
    try:p=Product.objects.select_related('vendor','category').get(pk=product_id)
    except Product.DoesNotExist:raise ApiError(404,'Product not found.','NOT_FOUND')
    if p.status!='active' and not (request.user.is_authenticated and (request.user.role=='admin' or (request.user.role=='vendor' and getattr(request.user,'vendor',None) and request.user.vendor_id==p.vendor_id))):raise ApiError(404,'Product not found.','NOT_FOUND')
    reviews=list(p.reviews.select_related('customer').order_by('-created_at')[:20]); counts={i:Review.objects.filter(product=p,rating=i).count() for i in range(1,6)}
    eligible=None
    if request.user.is_authenticated and request.user.role=='customer': eligible=OrderItem.objects.filter(product=p,order__customer=request.user,order__status='completed').order_by('-order__created_at').values_list('order_id',flat=True).first()
    related=active_products().filter(category=p.category).exclude(pk=p.pk).order_by('-created_at')[:4]
    return ok({'product':prod_data(p),'reviews':[{'id':r.id,'rating':r.rating,'title':r.title,'body':r.body,'createdAt':r.created_at.isoformat(),'customerName':r.customer.name,'customerCompany':r.customer.company_name} for r in reviews], 'ratingCounts':counts,'canReview':bool(eligible and not Review.objects.filter(product=p,customer=request.user).exists()),'reviewOrderId':eligible,'related':[prod_data(x) for x in related]})

@api
@require_http_methods(['POST'])
def review_create(request,product_id):
    require_auth(request,['customer']);
    try:p=Product.objects.get(pk=product_id,status='active')
    except Product.DoesNotExist:raise ApiError(404,'Product not found.','NOT_FOUND')
    b=request.api_body
    try:rating=integer(b.get('rating'),'Rating',1,5)
    except ApiError:raise ApiError(422,'Rating must be a whole number between 1 and 5.','VALIDATION_ERROR',{'field':'Rating'})
    body=validate_string(b.get('body'),'Review',5,1500); title=validate_string(b.get('title'),'Review title',1,120,False) if b.get('title') else None
    order=Order.objects.filter(customer=request.user,status='completed',items__product=p).order_by('-created_at').first()
    if not order:raise ApiError(403,'Only verified buyers with a completed order can review this product.','NOT_VERIFIED')
    try:r=Review.objects.create(product=p,customer=request.user,order=order,rating=rating,title=title,body=body)
    except IntegrityError:raise ApiError(409,'You have already reviewed this product.','ALREADY_REVIEWED')
    from apps.notifications.services import create_notification
    create_notification(p.vendor.user,type='review',title='New verified review',message=f'{request.user.name} reviewed {p.name}.',link=f'#/product/{p.id}')
    return ok({'id':r.id,'message':'Review published.'},201)
