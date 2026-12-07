import hashlib, hmac
from django.contrib.auth.backends import ModelBackend
from django.contrib.auth.hashers import check_password
from django.db.models.functions import Lower
from .models import User

class LegacyAwareModelBackend(ModelBackend):
    """Verify legacy pbkdf2$iterations$salt$hex hashes and upgrade on login."""
    def authenticate(self, request, username=None, password=None, email=None, **kwargs):
        identity = (email or username or kwargs.get('email') or '').strip().lower()
        if not identity or not isinstance(password,str): return None
        try: user = User.objects.get(email__iexact=identity)
        except User.DoesNotExist:
            # Perform a dummy hash to reduce timing differences for unknown accounts.
            check_password(password, 'pbkdf2_sha256$1000000$dummy$invalid')
            return None
        encoded = user.password
        valid = False
        if encoded.startswith('pbkdf2$'):
            try:
                _, rounds, salt, expected = encoded.split('$', 3)
                actual = hashlib.pbkdf2_hmac('sha256', password.encode(), salt.encode(), int(rounds), dklen=32).hex()
                valid = hmac.compare_digest(actual, expected.lower())
                if valid:
                    user.set_password(password)
                    user.save(update_fields=['password'])
            except (ValueError, TypeError):
                valid = False
        else:
            valid = check_password(password, encoded)
        if valid and self.user_can_authenticate(user): return user
        return None
