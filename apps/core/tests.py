import hashlib, json
from unittest import skipUnless
from django.db import connection
from django.test import TestCase, TransactionTestCase, Client
from django.contrib.auth.hashers import check_password
from apps.accounts.models import User
from apps.vendors.models import Vendor
from apps.products.models import Category, Product, StockMovement
from apps.carts.models import Cart, CartItem
from apps.orders.models import Order, OrderItem
from apps.notifications.models import Notification

class MarketplaceApiTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.customer=User.objects.create_user('buyer@example.com','buyerpass123',name='Buyer One',role='customer')
        cls.vendor_user=User.objects.create_user('seller@example.com','sellerpass123',name='Seller One',role='vendor')
        cls.vendor=Vendor.objects.create(user=cls.vendor_user,name='Green Valley Supply',slug='green-valley-supply',status='active')
        cls.vendor_user2=User.objects.create_user('seller2@example.com','sellerpass123',name='Seller Two',role='vendor')
        cls.vendor2=Vendor.objects.create(user=cls.vendor_user2,name='TerraGrow',slug='terragrow',status='active')
        cls.admin=User.objects.create_user('admin@example.com','adminpass123',name='Admin',role='admin',is_staff=True)
        cls.category=Category.objects.create(name='Seeds',slug='seeds')
        cls.p1=Product.objects.create(vendor=cls.vendor,category=cls.category,name='Tomato Seeds',slug='tomato-seeds',sku='GVS-TOM-1',price_cents=10000,stock=10)
        cls.p2=Product.objects.create(vendor=cls.vendor2,category=cls.category,name='Pepper Seeds',slug='pepper-seeds',sku='TGS-PEP-1',price_cents=20000,stock=8)
        cls.cart=Cart.objects.create(customer=cls.customer)

    def login_client(self,user):
        client=Client();client.force_login(user);client.get('/api/auth/csrf');return client
    def post_json(self,client,path,data,method='post'):
        import json
        return getattr(client,method)(path,data=json.dumps(data),content_type='application/json')

    def test_health_catalog_and_error_envelope(self):
        r=self.client.get('/api/health');self.assertEqual(r.status_code,200);self.assertTrue(r.json()['ok'])
        products=self.client.get('/api/products?inStock=true&limit=48').json()
        self.assertEqual(len(products['items']),2);self.assertEqual(products['pagination']['total'],2)
        missing=self.client.get('/api/products/999');self.assertEqual(missing.status_code,404);self.assertEqual(missing.json()['code'],'NOT_FOUND')

    def test_registration_creates_customer_cart_and_session(self):
        r=self.post_json(self.client,'/api/auth/register',{'name':'New Buyer','email':'newbuyer@example.com','password':'newbuyer123','role':'customer','companyName':'Farm Retail'})
        self.assertEqual(r.status_code,201,r.content);self.assertEqual(r.json()['user']['role'],'customer')
        self.assertTrue(Cart.objects.filter(customer__email='newbuyer@example.com').exists())
        self.assertIn('viridian_session',r.cookies)

    def test_csrf_and_legacy_password_upgrade(self):
        salt='00112233445566778899aabbccddeeff';plain='legacyPass123'
        derived=hashlib.pbkdf2_hmac('sha256',plain.encode(),salt.encode(),310000,dklen=32).hex()
        user=User.objects.create(email='legacy@example.com',password=f'pbkdf2$310000${salt}${derived}',name='Legacy',role='customer')
        c=Client(enforce_csrf_checks=True);csrf=c.get('/api/auth/csrf').json()['csrfToken']
        import json
        missing=c.post('/api/auth/login',data=json.dumps({'email':'legacy@example.com','password':plain}),content_type='application/json')
        self.assertEqual(missing.status_code,403)
        login=c.post('/api/auth/login',data=json.dumps({'email':'legacy@example.com','password':plain}),content_type='application/json',HTTP_X_CSRF_TOKEN=csrf)
        self.assertEqual(login.status_code,200);self.assertEqual(login.json()['user']['role'],'customer')
        user.refresh_from_db();self.assertTrue(check_password(plain,user.password));self.assertNotIn('pbkdf2$',user.password)
        self.assertIn('viridian_session',login.cookies)

    def test_role_scoping_cart_multi_vendor_checkout_and_cancel(self):
        buyer=self.login_client(self.customer);vendor=self.login_client(self.vendor_user)
        self.assertEqual(vendor.get('/api/admin/overview').status_code,403)
        CartItem.objects.create(cart=self.cart,product=self.p1,quantity=2);CartItem.objects.create(cart=self.cart,product=self.p2,quantity=1)
        csrf=buyer.cookies['viridian_csrf'].value
        response=self.post_json(buyer,'/api/orders',{'shippingName':'Buyer One','shippingPhone':'+63 917 555 0100','shippingAddress':'123 Farm Road','shippingCity':'Quezon City','shippingProvince':'Metro Manila','shippingPostalCode':'1100','paymentMethod':'bank_transfer'},'post')
        self.assertEqual(response.status_code,201,response.content)
        payload=response.json();self.assertEqual(len(payload['orders']),2);self.assertEqual(CartItem.objects.filter(cart=self.cart).count(),0)
        self.p1.refresh_from_db();self.assertEqual(self.p1.stock,8)
        order_id=payload['orders'][0]['id'];order=Order.objects.get(pk=order_id);line=OrderItem.objects.get(order=order)
        self.assertEqual(line.unit_price_cents,10000)
        cancelled=self.post_json(buyer,f'/api/orders/{order_id}/cancel',{},'post');self.assertEqual(cancelled.status_code,200)
        self.p1.refresh_from_db();self.assertEqual(self.p1.stock,10)
        self.assertTrue(StockMovement.objects.filter(product=self.p1,reason='cancellation').exists())

    def test_checkout_failure_rolls_back_all_vendor_orders(self):
        CartItem.objects.create(cart=self.cart,product=self.p1,quantity=2)
        self.p2.stock=0;self.p2.save(update_fields=['stock'])
        CartItem.objects.create(cart=self.cart,product=self.p2,quantity=1)
        c=self.login_client(self.customer)
        response=self.post_json(c,'/api/orders',{'shippingName':'Buyer One','shippingPhone':'12345678','shippingAddress':'123 Farm Road','shippingCity':'Quezon City','shippingProvince':'Metro Manila','shippingPostalCode':'1100'},'post')
        self.assertEqual(response.status_code,409);self.assertEqual(Order.objects.count(),0);self.assertEqual(CartItem.objects.filter(cart=self.cart).count(),2)
        self.p1.refresh_from_db();self.assertEqual(self.p1.stock,10)

    def test_demo_seeders_are_repeatable_and_non_destructive(self):
        from django.core.management import call_command
        from io import StringIO
        # Existing account data is never rewritten by the seeder.
        old_hash=self.customer.password
        call_command('seed_demo_environment',stdout=StringIO());first=(User.objects.count(),Vendor.objects.count(),Product.objects.count(),Order.objects.count())
        call_command('seed_demo_environment',stdout=StringIO());second=(User.objects.count(),Vendor.objects.count(),Product.objects.count(),Order.objects.count())
        self.assertEqual(first,second);self.customer.refresh_from_db();self.assertEqual(self.customer.password,old_hash)
        self.assertTrue(User.objects.filter(email='admin@demo.com',role='admin').exists())

    def test_vendor_admin_notification_and_frontend_shell_routes(self):
        from django.core.management import call_command
        from io import StringIO
        call_command('seed_demo_environment',stdout=StringIO())
        vendor=User.objects.get(email='vendor@demo.com');admin=User.objects.get(email='admin@demo.com')
        vc=self.login_client(vendor);ac=self.login_client(admin)
        for path in ['/api/vendor/overview','/api/vendor/products','/api/vendor/inventory','/api/vendor/orders','/api/vendor/analytics?range=12m','/api/vendor/profile']:
            self.assertEqual(vc.get(path).status_code,200,path)
        for path in ['/api/admin/overview','/api/admin/vendors','/api/admin/users','/api/admin/orders','/api/admin/audit-logs']:
            self.assertEqual(ac.get(path).status_code,200,path)
        self.assertEqual(vc.get('/api/notifications').status_code,200)
        self.assertEqual(self.client.get('/').status_code,200)

class PostgresCheckoutLockingTests(TransactionTestCase):
    @skipUnless(connection.vendor=='postgresql','PostgreSQL server is not configured in this environment.')
    def test_concurrent_stock_reservations_cannot_oversell(self):
        from concurrent.futures import ThreadPoolExecutor
        from threading import Barrier
        from django.db import close_old_connections, connections, transaction
        from django.db.models import F
        customer=User.objects.create_user('pgbuyer@example.com','password123',name='Buyer',role='customer')
        seller=User.objects.create_user('pgseller@example.com','password123',name='Seller',role='vendor')
        vendor=Vendor.objects.create(user=seller,name='Seller',slug='pg-seller')
        category=Category.objects.create(name='PG Seeds',slug='pg-seeds')
        product=Product.objects.create(vendor=vendor,category=category,name='One unit',slug='one-unit',sku='PG-ONE',price_cents=100,stock=1)
        barrier=Barrier(2)
        def reserve():
            close_old_connections();barrier.wait()
            try:
                with transaction.atomic():
                    locked=Product.objects.select_for_update().get(pk=product.pk)
                    if locked.stock<1:return False
                    Product.objects.filter(pk=locked.pk,stock__gte=1).update(stock=F('stock')-1)
                    return True
            finally:
                connections['default'].close()
        with ThreadPoolExecutor(max_workers=2) as pool:results=list(pool.map(lambda _:reserve(),range(2)))
        product.refresh_from_db();self.assertEqual(sum(results),1);self.assertEqual(product.stock,0)

class NotificationDeliveryTests(TestCase):
    def test_notifications_publish_after_commit_to_their_user_only(self):
        from apps.notifications.services import create_notification, subscribe, subscriber_count
        first=User.objects.create_user('first@example.com','pass1234',name='First',role='customer')
        second=User.objects.create_user('second@example.com','pass1234',name='Second',role='customer')
        q1,close1=subscribe(first.id);q2,close2=subscribe(second.id)
        try:
            with self.captureOnCommitCallbacks(execute=True):
                create_notification(first,type='order',title='Private order update')
            event=json.loads(q1.get_nowait())
            self.assertEqual(event['title'],'Private order update')
            self.assertTrue(q2.empty())
        finally:close1();close2()
        self.assertEqual(subscriber_count(),0)


