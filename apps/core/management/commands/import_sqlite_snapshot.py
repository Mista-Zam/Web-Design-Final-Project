"""Import a confirmed SQLite snapshot into an empty Django database.

The command uses SQLite's online backup API, which includes committed WAL state,
and never opens the source for writing. It deliberately refuses a non-empty target.
"""
import json, sqlite3
from datetime import datetime, timezone as dt_timezone
from pathlib import Path
from django.core.management.base import BaseCommand, CommandError
from django.db import connection, transaction
from django.utils.dateparse import parse_datetime
from apps.accounts.models import User, LegacySessionRecord
from apps.vendors.models import Vendor
from apps.products.models import Category, Product, StockMovement, Review
from apps.carts.models import Cart, CartItem
from apps.orders.models import Order, OrderItem, OrderEvent
from apps.notifications.models import Notification
from apps.audit.models import AuditLog

def dt(value):
    parsed=parse_datetime(value) if value else None
    if parsed is None:return datetime.now(dt_timezone.utc)
    return parsed if parsed.tzinfo else parsed.replace(tzinfo=dt_timezone.utc)

class Command(BaseCommand):
    help='Import a user-confirmed SQLite backup into an empty Django database (never auto-run).'
    def add_arguments(self,parser):parser.add_argument('sqlite_path',type=Path)
    def handle(self,*args,**opts):
        path=opts['sqlite_path'].resolve()
        if not path.is_file():raise CommandError('SQLite snapshot does not exist.')
        # A read-only connection plus backup() gets a consistent image including WAL commits.
        uri=path.as_uri()+'?mode=ro'
        try:
            source=sqlite3.connect(uri,uri=True); memory=sqlite3.connect(':memory:');source.backup(memory);source.close()
        except sqlite3.Error as exc:raise CommandError(f'Could not read a consistent SQLite snapshot: {exc}')
        memory.row_factory=sqlite3.Row
        fk_issues=list(memory.execute('pragma foreign_key_check'))
        if fk_issues:
            memory.close();raise CommandError(f'Source snapshot has {len(fk_issues)} foreign-key violation(s); import stopped.')
        tables={r['name'] for r in memory.execute("select name from sqlite_master where type='table'")}
        expected={'users','vendors','categories','products','stock_movements','carts','cart_items','orders','order_items','order_events','reviews','sessions','notifications','audit_logs'}
        if not expected.issubset(tables):raise CommandError('Snapshot is missing required Viridian tables.')
        target_models=[User,Vendor,Category,Product,StockMovement,Cart,CartItem,Order,OrderItem,OrderEvent,Review,LegacySessionRecord,Notification,AuditLog]
        populated=[m._meta.db_table for m in target_models if m.objects.exists()]
        if populated:raise CommandError('Import target must be empty; existing rows found in: '+', '.join(populated))
        counts={}
        try:
          with transaction.atomic():
            data=list(memory.execute('select * from users'))
            User.objects.bulk_create([User(id=r['id'],email=r['email'],password=r['password_hash'],name=r['name'],role=r['role'],company_name=r['company_name'],phone=r['phone'],created_at=dt(r['created_at']),is_active=True,is_staff=r['role']=='admin') for r in data]);counts['users']=len(data)
            data=list(memory.execute('select * from vendors'))
            Vendor.objects.bulk_create([Vendor(id=r['id'],user_id=r['user_id'],name=r['name'],slug=r['slug'],description=r['description'],logo_url=r['logo_url'],location=r['location'],status=r['status'],created_at=dt(r['created_at'])) for r in data]);counts['vendors']=len(data)
            data=list(memory.execute('select * from categories'))
            Category.objects.bulk_create([Category(id=r['id'],name=r['name'],slug=r['slug'],icon=r['icon'],description=r['description']) for r in data]);counts['categories']=len(data)
            data=list(memory.execute('select * from products'))
            Product.objects.bulk_create([Product(id=r['id'],vendor_id=r['vendor_id'],category_id=r['category_id'],name=r['name'],slug=r['slug'],description=r['description'],sku=r['sku'],price_cents=r['price_cents'],compare_at_cents=r['compare_at_cents'],stock=r['stock'],low_stock_threshold=r['low_stock_threshold'],min_order_qty=r['min_order_qty'],unit=r['unit'],image_url=r['image_url'],status=r['status'],created_at=dt(r['created_at']),updated_at=dt(r['updated_at'])) for r in data]);counts['products']=len(data)
            data=list(memory.execute('select * from carts'))
            Cart.objects.bulk_create([Cart(id=r['id'],customer_id=r['customer_id'],updated_at=dt(r['updated_at'])) for r in data]);counts['carts']=len(data)
            data=list(memory.execute('select * from cart_items'))
            CartItem.objects.bulk_create([CartItem(id=r['id'],cart_id=r['cart_id'],product_id=r['product_id'],quantity=r['quantity'],created_at=dt(r['created_at']),updated_at=dt(r['updated_at'])) for r in data]);counts['cart_items']=len(data)
            data=list(memory.execute('select * from orders'))
            Order.objects.bulk_create([Order(id=r['id'],order_number=r['order_number'],customer_id=r['customer_id'],vendor_id=r['vendor_id'],status=r['status'],shipping_cents=r['shipping_cents'],payment_method=r['payment_method'],shipping_name=r['shipping_name'],shipping_phone=r['shipping_phone'],shipping_address=r['shipping_address'],notes=r['notes'],created_at=dt(r['created_at']),updated_at=dt(r['updated_at'])) for r in data]);counts['orders']=len(data)
            data=list(memory.execute('select * from order_items'))
            OrderItem.objects.bulk_create([OrderItem(id=r['id'],order_id=r['order_id'],product_id=r['product_id'],unit_price_cents=r['unit_price_cents'],quantity=r['quantity']) for r in data]);counts['order_items']=len(data)
            data=list(memory.execute('select * from order_events'))
            OrderEvent.objects.bulk_create([OrderEvent(id=r['id'],order_id=r['order_id'],actor_id=r['actor_id'],status=r['status'],note=r['note'],created_at=dt(r['created_at'])) for r in data]);counts['order_events']=len(data)
            data=list(memory.execute('select * from stock_movements'))
            StockMovement.objects.bulk_create([StockMovement(id=r['id'],product_id=r['product_id'],delta=r['delta'],reason=r['reason'],reference_type=r['reference_type'],reference_id=r['reference_id'],note=r['note'],created_at=dt(r['created_at'])) for r in data]);counts['stock_movements']=len(data)
            data=list(memory.execute('select * from reviews'))
            Review.objects.bulk_create([Review(id=r['id'],product_id=r['product_id'],customer_id=r['customer_id'],order_id=r['order_id'],rating=r['rating'],title=r['title'],body=r['body'],created_at=dt(r['created_at'])) for r in data]);counts['reviews']=len(data)
            data=list(memory.execute('select * from sessions'))
            LegacySessionRecord.objects.bulk_create([LegacySessionRecord(token_hash=r['token_hash'],user_id=r['user_id'],csrf_token=r['csrf_token'],expires_at=dt(r['expires_at']),created_at=dt(r['created_at'])) for r in data]);counts['sessions_archived']=len(data)
            data=list(memory.execute('select * from notifications'))
            Notification.objects.bulk_create([Notification(id=r['id'],user_id=r['user_id'],type=r['type'],title=r['title'],message=r['message'],link=r['link'],is_read=bool(r['is_read']),created_at=dt(r['created_at'])) for r in data]);counts['notifications']=len(data)
            data=list(memory.execute('select * from audit_logs'))
            def meta(value):
                try:return json.loads(value) if value else None
                except (ValueError,TypeError):return {'legacy':str(value)[:2000]}
            AuditLog.objects.bulk_create([AuditLog(id=r['id'],user_id=r['user_id'],actor_email=r['actor_email'],actor_role=r['actor_role'],action=r['action'],entity_type=r['entity_type'],entity_id=r['entity_id'],ip_address=r['ip_address'],user_agent=r['user_agent'],method=r['method'],path=r['path'],status_code=r['status_code'],metadata=meta(r['metadata']),created_at=dt(r['created_at'])) for r in data]);counts['audit_logs']=len(data)
            with connection.cursor() as cursor:
              if connection.vendor=='postgresql':
                for sql in connection.ops.sequence_reset_sql(no_style(),target_models):cursor.execute(sql)
              cursor.execute('SET CONSTRAINTS ALL IMMEDIATE') if connection.vendor=='postgresql' else None
            # Source row counts are compared to inserted counts, not demo fixtures.
            for table,number in counts.items():
                source_table='sessions' if table=='sessions_archived' else table
                if memory.execute(f'select count(*) from "{source_table}"').fetchone()[0]!=number:raise CommandError(f'Count mismatch for {source_table}')
            from django.db.models import F, Sum
            source_subtotal=memory.execute('select coalesce(sum(oi.unit_price_cents*oi.quantity),0) from order_items oi').fetchone()[0]
            target_subtotal=OrderItem.objects.aggregate(v=Sum(F('unit_price_cents')*F('quantity')))['v'] or 0
            if source_subtotal!=target_subtotal:raise CommandError('Order line total reconciliation failed.')
            source_inventory=memory.execute('select count(*),coalesce(sum(stock),0) from products').fetchone()
            target_inventory=Product.objects.aggregate(n=__import__('django.db.models',fromlist=['Count']).Count('id'),stock=Sum('stock'))
            if source_inventory[0]!=target_inventory['n'] or source_inventory[1]!=(target_inventory['stock'] or 0):raise CommandError('Product inventory reconciliation failed.')
        except Exception:
            raise
        finally:memory.close()
        self.stdout.write(self.style.SUCCESS('Import completed into an empty target: '+', '.join(f'{k}={v}' for k,v in counts.items())))

from django.core.management.base import no_style
