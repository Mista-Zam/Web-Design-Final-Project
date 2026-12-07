from django.core.management.base import BaseCommand
from apps.accounts.models import User
from apps.vendors.models import Vendor
from apps.carts.models import Cart

ACCOUNTS=[
 ('admin@demo.com','Platform Admin','admin','Viridian Exchange',None,None),
 ('vendor@demo.com','Maya Reyes','vendor','Green Valley Supply','Green Valley Supply','Laguna'),
 ('vendor2@demo.com','Luis Santos','vendor','Harvest Tools Co.','Harvest Tools Co.','Bulacan'),
 ('vendor3@demo.com','Ana Cruz','vendor','TerraGrow Solutions','TerraGrow Solutions','Davao'),
 ('vendor4@demo.com','Paolo Garcia','vendor','PackNest Industrial','PackNest Industrial','Cebu'),
 ('customer@demo.com','Ana Villanueva','customer','Acme Retail Co.',None,None),
 ('customer2@demo.com','Miguel Santos','customer','Farmers Choice',None,None),
 ('customer3@demo.com','Liza Ramos','customer','AgriMart',None,None),
 ('customer4@demo.com','Noel Garcia','customer','Rural Supply Hub',None,None),
 ('customer5@demo.com','Cora Dela Cruz','customer','Harvest Retail',None,None),
 ('customer6@demo.com','Ramon Lim','customer','Greenfield Stores',None,None),
]
class Command(BaseCommand):
    help='Create the documented development demo accounts without overwriting existing users.'
    def handle(self,*args,**options):
        created=0
        for email,name,role,company,vendor_name,location in ACCOUNTS:
            user,was_created=User.objects.get_or_create(email=email.lower(),defaults={'name':name,'role':role,'company_name':company,'password':'','is_active':True,'is_staff':role=='admin'})
            if was_created:
                user.set_password('demo1234');user.save(update_fields=['password']);created+=1
            if user.role!=role:
                self.stderr.write(self.style.WARNING(f'Preserved existing role for {email}; expected {role}.'))
            if role=='vendor' and user.role=='vendor':
                slug={'vendor@demo.com':'green-valley-supply','vendor2@demo.com':'harvest-tools-co','vendor3@demo.com':'terragrow-solutions','vendor4@demo.com':'packnest-industrial'}[email]
                if Vendor.objects.filter(slug=slug).exclude(user=user).exists():
                    slug=f'{slug}-demo'
                Vendor.objects.get_or_create(user=user,defaults={'name':vendor_name,'slug':slug,'location':location,'status':'active','description':f'{vendor_name} supplies agricultural businesses.'})
            if role=='customer' and user.role=='customer':Cart.objects.get_or_create(customer=user)
        self.stdout.write(self.style.SUCCESS(f'Demo accounts ready. Created {created}; preserved all existing accounts.'))
