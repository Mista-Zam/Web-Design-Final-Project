from django.core.management import call_command
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.db.models import F
from django.utils import timezone
from apps.accounts.models import User
from apps.vendors.models import Vendor
from apps.products.models import Category, Product, StockMovement, Review
from apps.carts.models import Cart, CartItem
from apps.orders.models import Order, OrderItem, OrderEvent
from apps.notifications.models import Notification
from apps.audit.models import AuditLog

CATEGORIES=[('Seeds','seeds','seedling'),('Fertilizers','fertilizers','sprout'),('Soil & Growing Media','soil','layers'),('Crop Protection','protection','shield'),('Irrigation','irrigation','droplets'),('Nursery Supplies','nursery','flower'),('Tools & Equipment','tools','tool'),('Packaging','packaging','package')]
PRODUCTS=[
 ('Organic Vermicast 25kg','GVS-VERM-25','fertilizers',185000,82,'bag'),('Hybrid Tomato Seeds 100g','GVS-TOM-100','seeds',78500,120,'pack'),
 ('Stainless Pruning Shears','HTC-PRUNE-01','tools',125000,46,'piece'),('16L Knapsack Sprayer','HTC-SPRAY-16','protection',245000,28,'piece'),
 ('Coco Peat Grow Bag 5kg','TGS-COCO-5','soil',92000,75,'bag'),('Drip Irrigation Kit 50m','TGS-DRIP-50','irrigation',420000,18,'kit'),
 ('Seedling Tray 128 Cell','PNI-TRAY-128','nursery',48000,160,'piece'),('Produce Crate Vented 20kg','PNI-CRATE-20','packaging',138000,55,'piece')]
class Command(BaseCommand):
    help='Add repeatable agricultural catalog and demo activity without deleting or resetting records.'
    def handle(self,*args,**options):
        if not User.objects.filter(role='vendor').exists(): call_command('seed_demo_accounts')
        with transaction.atomic():
            cats={slug:Category.objects.get_or_create(slug=slug,defaults={'name':name,'icon':icon})[0] for name,slug,icon in CATEGORIES}
            vendors={v.slug:v for v in Vendor.objects.select_related('user').filter(status='active')}
            if not vendors:raise CommandError('Create active vendor demo accounts first.')
            vendor_values=list(vendors.values())
            for idx,row in enumerate(PRODUCTS):
                name,sku,cat,price,stock,unit=row;v=vendor_values[idx%len(vendor_values)]
                p,created=Product.objects.get_or_create(vendor=v,sku=sku,defaults={'category':cats[cat],'name':name,'slug':sku.lower().replace('_','-'),'description':f'{name}, selected for reliable commercial agricultural use.','price_cents':price,'stock':stock,'low_stock_threshold':10,'min_order_qty':1,'unit':unit,'status':'active'})
                if created:StockMovement.objects.create(product=p,delta=stock,reason='initial',note='Demo opening stock.')
            customers=list(User.objects.filter(role='customer').order_by('email'))
            products=list(Product.objects.filter(status='active').order_by('id'))
            for customer in customers:
                cart,_=Cart.objects.get_or_create(customer=customer)
                if products:CartItem.objects.get_or_create(cart=cart,product=products[0],defaults={'quantity':1})
                if not Notification.objects.filter(user=customer,title='Welcome to Viridian Exchange').exists():Notification.objects.create(user=customer,type='account',title='Welcome to Viridian Exchange',message='Browse agricultural supplies from trusted vendors.',link='#/shop')
            # One stable example order per vendor/customer pair. Inventory is deducted only on first creation.
            for idx,v in enumerate(vendor_values):
                if not customers:break
                p=Product.objects.filter(vendor=v,status='active').order_by('id').first()
                if not p:continue
                customer=customers[idx%len(customers)];number=f'VRD-DEMO-{v.id:03d}-{customer.id:03d}'
                order,created=Order.objects.get_or_create(order_number=number,defaults={'customer':customer,'vendor':v,'status':'completed','shipping_cents':0,'payment_method':'bank_transfer','shipping_name':customer.name,'shipping_phone':customer.phone or '+63 900 000 0000','shipping_address':'Demo address, Quezon City, Metro Manila 1100','notes':'Deterministic demonstration order.'})
                if created:
                    qty=1
                    if p.stock<=0:Product.objects.filter(pk=p.pk).update(stock=1);p.refresh_from_db()
                    OrderItem.objects.create(order=order,product=p,unit_price_cents=p.price_cents,quantity=qty)
                    Product.objects.filter(pk=p.pk,stock__gte=qty).update(stock=F('stock')-qty,updated_at=timezone.now())
                    StockMovement.objects.create(product=p,delta=-qty,reason='order',reference_type='order',reference_id=order.id,note='Demo completed order.')
                    OrderEvent.objects.create(order=order,actor=customer,status='completed',note='Demo order completed.')
                if not Review.objects.filter(product=p,customer=customer).exists():Review.objects.create(product=p,customer=customer,order=order,rating=5,title='Reliable supply',body='Consistent quality and helpful service for our farm supply needs.')
                if not Notification.objects.filter(user=v.user,title='Demo marketplace is ready').exists():Notification.objects.create(user=v.user,type='account',title='Demo marketplace is ready',message='Your catalog, inventory, and order activity are available.',link='#/vendor')
            if not AuditLog.objects.filter(action='demo.seed').exists():AuditLog.objects.create(action='demo.seed',actor_email='system@demo.local',actor_role='system',method='MANAGEMENT',path='seed_marketplace',status_code=200,metadata={'source':'development-demo'})
        self.stdout.write(self.style.SUCCESS('Marketplace demo data is ready; existing rows were preserved.'))
