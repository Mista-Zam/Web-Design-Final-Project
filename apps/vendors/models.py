from django.conf import settings
from django.db import models
from django.db.models import Q

class Vendor(models.Model):
    class Status(models.TextChoices):
        PENDING='pending','Pending'; ACTIVE='active','Active'; SUSPENDED='suspended','Suspended'
    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='vendor')
    name = models.CharField(max_length=150); slug = models.SlugField(max_length=80, unique=True)
    description = models.TextField(null=True, blank=True); logo_url = models.URLField(max_length=1000, null=True, blank=True)
    location = models.CharField(max_length=150, null=True, blank=True)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.ACTIVE)
    created_at = models.DateTimeField(auto_now_add=True)
    class Meta:
        db_table='vendors'; indexes=[models.Index(fields=['status'], name='idx_vendors_status')]
        constraints=[models.CheckConstraint(condition=Q(status__in=['pending','active','suspended']),name='ck_vendor_status_valid')]
    def __str__(self): return self.name
