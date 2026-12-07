from django.conf import settings
from django.db import models
from django.db.models import Q
from apps.products.models import Product
from apps.vendors.models import Vendor

class Order(models.Model):
    class Status(models.TextChoices): PENDING='pending','Pending'; PROCESSING='processing','Processing'; SHIPPED='shipped','Shipped'; COMPLETED='completed','Completed'; CANCELLED='cancelled','Cancelled'
    class Payment(models.TextChoices): BANK='bank_transfer','Bank transfer'; COD='cash_on_delivery','Cash on delivery'
    order_number=models.CharField(max_length=40,unique=True); customer=models.ForeignKey(settings.AUTH_USER_MODEL,on_delete=models.PROTECT,related_name='orders')
    vendor=models.ForeignKey(Vendor,on_delete=models.PROTECT,related_name='orders'); status=models.CharField(max_length=12,choices=Status.choices,default=Status.PENDING)
    shipping_cents=models.BigIntegerField(default=0); payment_method=models.CharField(max_length=20,choices=Payment.choices,default=Payment.BANK)
    shipping_name=models.CharField(max_length=120); shipping_phone=models.CharField(max_length=40); shipping_address=models.CharField(max_length=500); notes=models.CharField(max_length=1000,null=True,blank=True)
    created_at=models.DateTimeField(auto_now_add=True); updated_at=models.DateTimeField(auto_now=True)
    class Meta:
        db_table='orders'; constraints=[models.CheckConstraint(condition=Q(shipping_cents__gte=0),name='ck_order_shipping_nonnegative'),models.CheckConstraint(condition=Q(status__in=['pending','processing','shipped','completed','cancelled']),name='ck_order_status_valid'),models.CheckConstraint(condition=Q(payment_method__in=['bank_transfer','cash_on_delivery']),name='ck_order_payment_valid')]
        indexes=[models.Index(fields=['customer','-created_at'],name='idx_orders_customer_time'),models.Index(fields=['vendor','-created_at'],name='idx_orders_vendor_time'),models.Index(fields=['status'],name='idx_orders_status'),models.Index(fields=['created_at'],name='idx_orders_created')]

class OrderItem(models.Model):
    order=models.ForeignKey(Order,on_delete=models.CASCADE,related_name='items'); product=models.ForeignKey(Product,on_delete=models.PROTECT,related_name='order_items')
    unit_price_cents=models.BigIntegerField(); quantity=models.IntegerField()
    class Meta:
        db_table='order_items'; constraints=[models.UniqueConstraint(fields=['order','product'],name='uq_order_product'),models.CheckConstraint(condition=Q(unit_price_cents__gte=0),name='ck_order_item_price_nonnegative'),models.CheckConstraint(condition=Q(quantity__gt=0),name='ck_order_item_quantity_positive')]
        indexes=[models.Index(fields=['order'],name='idx_order_items_order'),models.Index(fields=['product'],name='idx_order_items_product')]

class OrderEvent(models.Model):
    order=models.ForeignKey(Order,on_delete=models.CASCADE,related_name='events'); actor=models.ForeignKey(settings.AUTH_USER_MODEL,null=True,blank=True,on_delete=models.SET_NULL,related_name='order_events')
    status=models.CharField(max_length=20); note=models.TextField(null=True,blank=True); created_at=models.DateTimeField(auto_now_add=True)
    class Meta:
        db_table='order_events'; indexes=[models.Index(fields=['order','created_at'],name='idx_order_events_order_time')]
        constraints=[models.CheckConstraint(condition=Q(status__in=['pending','processing','shipped','completed','cancelled']),name='ck_order_event_status_valid')]
