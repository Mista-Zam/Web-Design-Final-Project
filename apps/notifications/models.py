from django.conf import settings
from django.db import models
class Notification(models.Model):
    user=models.ForeignKey(settings.AUTH_USER_MODEL,on_delete=models.CASCADE,related_name='notifications')
    type=models.CharField(max_length=40); title=models.CharField(max_length=200); message=models.TextField(null=True,blank=True); link=models.CharField(max_length=500,null=True,blank=True)
    is_read=models.BooleanField(default=False); created_at=models.DateTimeField(auto_now_add=True)
    class Meta:
        db_table='notifications'; indexes=[models.Index(fields=['user','is_read','-created_at'],name='idx_notif_user_read_time')]
