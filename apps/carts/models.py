from django.conf import settings
from django.db import models
from django.db.models import Q
from apps.products.models import Product

class Cart(models.Model):
    customer=models.OneToOneField(settings.AUTH_USER_MODEL,on_delete=models.CASCADE,related_name='cart')
    updated_at=models.DateTimeField(auto_now=True)
    class Meta: db_table='carts'
class CartItem(models.Model):
    cart=models.ForeignKey(Cart,on_delete=models.CASCADE,related_name='items'); product=models.ForeignKey(Product,on_delete=models.CASCADE,related_name='cart_items')
    quantity=models.IntegerField(); created_at=models.DateTimeField(auto_now_add=True); updated_at=models.DateTimeField(auto_now=True)
    class Meta:
        db_table='cart_items'; constraints=[models.UniqueConstraint(fields=['cart','product'],name='uq_cart_product'),models.CheckConstraint(condition=Q(quantity__gt=0),name='ck_cart_quantity_positive')]
        indexes=[models.Index(fields=['cart'],name='idx_cart_items_cart')]
