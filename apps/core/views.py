from django.conf import settings
from django.http import HttpResponse
from django.shortcuts import render
from django.views.decorators.http import require_GET
from .api import api, ok

@api
@require_GET
def health(request): return ok({'ok':True,'service':'viridian-exchange','time':__import__('django.utils.timezone',fromlist=['now']).now().isoformat()})

def index(request):
    response=render(request,'index.html')
    response['Content-Security-Policy']="default-src 'self'; img-src 'self' data: https:; style-src 'self' 'unsafe-inline'; script-src 'self'; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'"
    response['Permissions-Policy']='camera=(), microphone=(), geolocation=()'
    return response
