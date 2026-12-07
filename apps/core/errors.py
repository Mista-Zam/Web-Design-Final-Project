from django.http import JsonResponse
def csrf_failure(request, reason=''):
    return JsonResponse({'error':'Your security token is missing or invalid. Refresh and try again.','code':'CSRF_INVALID','details':None},status=403)
