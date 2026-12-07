from django.conf import settings
from django.db import models
from django.db.models import Q
from apps.vendors.models import Vendor

class Category(models.Model):
    name=models.CharField(max_length=120, unique=True); slug=models.SlugField(max_length=80, unique=True)
    icon=models.CharField(max_length=100, null=True, blank=True); description=models.TextField(null=True, blank=True)
    class Meta: db_table='categories'

class Product(models.Model):
    class Status(models.TextChoices): ACTIVE='active','Active'; DRAFT='draft','Draft'; ARCHIVED='archived','Archived'
    vendor=models.ForeignKey(Vendor,on_delete=models.CASCADE,related_name='products')
    category=models.ForeignKey(Category,on_delete=models.PROTECT,related_name='products')
    name=models.CharField(max_length=180); slug=models.SlugField(max_length=100)
    description=models.TextField(null=True,blank=True); sku=models.CharField(max_length=100)
    price_cents=models.BigIntegerField(); compare_at_cents=models.BigIntegerField(null=True,blank=True)
    stock=models.IntegerField(default=0); low_stock_threshold=models.IntegerField(default=10); min_order_qty=models.IntegerField(default=1)
    unit=models.CharField(max_length=40,default='piece'); image_url=models.CharField(max_length=1000,null=True,blank=True)
    status=models.CharField(max_length=10,choices=Status.choices,default=Status.ACTIVE)
    created_at=models.DateTimeField(auto_now_add=True); updated_at=models.DateTimeField(auto_now=True)
    class Meta:
        db_table='products'
        constraints=[models.UniqueConstraint(fields=['vendor','sku'],name='uq_products_vendor_sku'),models.CheckConstraint(condition=Q(price_cents__gte=0),name='ck_product_price_nonnegative'),models.CheckConstraint(condition=Q(compare_at_cents__isnull=True)|Q(compare_at_cents__gte=0),name='ck_product_compare_nonnegative'),models.CheckConstraint(condition=Q(stock__gte=0),name='ck_product_stock_nonnegative'),models.CheckConstraint(condition=Q(low_stock_threshold__gte=0),name='ck_product_low_threshold_nonnegative'),models.CheckConstraint(condition=Q(min_order_qty__gte=1),name='ck_product_moq_positive'),models.CheckConstraint(condition=Q(status__in=['active','draft','archived']),name='ck_product_status_valid')]
        indexes=[models.Index(fields=['vendor'],name='idx_products_vendor'),models.Index(fields=['category'],name='idx_products_category'),models.Index(fields=['status'],name='idx_products_status'),models.Index(fields=['price_cents'],name='idx_products_price'),models.Index(fields=['name'],name='idx_products_name')]

class StockMovement(models.Model):
    class Reason(models.TextChoices): INITIAL='initial','Initial'; RESTOCK='restock','Restock'; ORDER='order','Order'; CANCELLATION='cancellation','Cancellation'; ADJUSTMENT='adjustment','Adjustment'
    product=models.ForeignKey(Product,on_delete=models.CASCADE,related_name='movements'); delta=models.IntegerField()
    reason=models.CharField(max_length=20,choices=Reason.choices); reference_type=models.CharField(max_length=40,null=True,blank=True)
    reference_id=models.BigIntegerField(null=True,blank=True); note=models.CharField(max_length=300,null=True,blank=True)
    created_at=models.DateTimeField(auto_now_add=True)
    class Meta:
        db_table='stock_movements'; indexes=[models.Index(fields=['product','-created_at'],name='idx_stock_move_prod_time')]
        constraints=[models.CheckConstraint(condition=~Q(delta=0),name='ck_stock_movement_nonzero'),models.CheckConstraint(condition=Q(reason__in=['initial','restock','order','cancellation','adjustment']),name='ck_stock_reason_valid')]

class Review(models.Model):
    product=models.ForeignKey(Product,on_delete=models.CASCADE,related_name='reviews')
    customer=models.ForeignKey(settings.AUTH_USER_MODEL,on_delete=models.CASCADE,related_name='reviews')
    order=models.ForeignKey('orders.Order',null=True,blank=True,on_delete=models.SET_NULL,related_name='reviews')
    rating=models.PositiveSmallIntegerField(); title=models.CharField(max_length=120,null=True,blank=True); body=models.CharField(max_length=1500)
    created_at=models.DateTimeField(auto_now_add=True)
    class Meta:
        db_table='reviews'; constraints=[models.UniqueConstraint(fields=['product','customer'],name='uq_review_product_customer'),models.CheckConstraint(condition=Q(rating__gte=1,rating__lte=5),name='ck_review_rating_range')]
        indexes=[models.Index(fields=['product','-created_at'],name='idx_reviews_product_time')]
