from django.contrib.auth.base_user import AbstractBaseUser, BaseUserManager
from django.contrib.auth.models import PermissionsMixin
from django.db import models
from django.db.models import Q
from django.db.models.functions import Lower

class UserManager(BaseUserManager):
    use_in_migrations = True
    def create_user(self, email, password=None, **extra):
        if not email: raise ValueError('Email is required')
        user = self.model(email=self.normalize_email(email).lower(), **extra)
        if password: user.set_password(password)
        else: user.set_unusable_password()
        user.save(using=self._db)
        return user
    def create_superuser(self, email, password=None, **extra):
        extra.setdefault('role', 'admin'); extra.setdefault('is_staff', True); extra.setdefault('is_superuser', True)
        return self.create_user(email, password, **extra)

class User(AbstractBaseUser, PermissionsMixin):
    class Role(models.TextChoices):
        CUSTOMER='customer','Customer'; VENDOR='vendor','Vendor'; ADMIN='admin','Admin'
    email = models.EmailField(max_length=254, unique=True)
    name = models.CharField(max_length=100)
    role = models.CharField(max_length=10, choices=Role.choices, default=Role.CUSTOMER)
    company_name = models.CharField(max_length=150, null=True, blank=True)
    phone = models.CharField(max_length=40, null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    is_active = models.BooleanField(default=True)
    is_staff = models.BooleanField(default=False)
    objects = UserManager()
    USERNAME_FIELD = 'email'
    REQUIRED_FIELDS = ['name']
    class Meta:
        db_table = 'users'
        constraints = [models.UniqueConstraint(Lower('email'), name='uq_users_email_lower'),models.CheckConstraint(condition=Q(role__in=['customer','vendor','admin']),name='ck_users_role_valid')]
        indexes = [models.Index(fields=['role'], name='idx_users_role')]
    def __str__(self): return self.email

class LegacySessionRecord(models.Model):
    """Non-authenticating archive of pre-migration session rows."""
    token_hash=models.CharField(max_length=64,primary_key=True); user=models.ForeignKey(User,on_delete=models.CASCADE)
    csrf_token=models.CharField(max_length=200); expires_at=models.DateTimeField(); created_at=models.DateTimeField()
    class Meta: db_table='legacy_session_records'
