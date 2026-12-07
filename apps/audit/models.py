from django.conf import settings
from django.db import models
class AuditLog(models.Model):
    user=models.ForeignKey(settings.AUTH_USER_MODEL,null=True,blank=True,on_delete=models.SET_NULL,related_name='audit_logs')
    actor_email=models.CharField(max_length=254,null=True,blank=True); actor_role=models.CharField(max_length=20,null=True,blank=True)
    action=models.CharField(max_length=100); entity_type=models.CharField(max_length=60,null=True,blank=True); entity_id=models.BigIntegerField(null=True,blank=True)
    ip_address=models.CharField(max_length=100,null=True,blank=True); user_agent=models.CharField(max_length=300,null=True,blank=True)
    method=models.CharField(max_length=10); path=models.CharField(max_length=500); status_code=models.PositiveSmallIntegerField(); metadata=models.JSONField(null=True,blank=True); created_at=models.DateTimeField(auto_now_add=True)
    class Meta:
        db_table='audit_logs'; indexes=[models.Index(fields=['-created_at'],name='idx_audit_created'),models.Index(fields=['user','-created_at'],name='idx_audit_actor_time'),models.Index(fields=['action','-created_at'],name='idx_audit_action_time')]
