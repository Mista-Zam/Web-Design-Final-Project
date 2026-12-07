from django.core.management import call_command
from django.core.management.base import BaseCommand
class Command(BaseCommand):
    help='Prepare the complete repeatable development demo environment.'
    def handle(self,*args,**options):
        call_command('seed_demo_accounts');call_command('seed_marketplace')
