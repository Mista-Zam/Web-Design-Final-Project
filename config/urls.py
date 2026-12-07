from django.contrib import admin
from django.urls import path, re_path
from apps.core import views as core_views
from apps.accounts import views as account_views
from apps.products import views as product_views
from apps.carts import views as cart_views
from apps.orders import views as order_views
from apps.vendors import views as vendor_views
from apps.notifications import views as notification_views
from apps.audit import views as audit_views

handler404 = 'apps.core.api.api_error_handler'

urlpatterns = [
    path('admin/', admin.site.urls),
    path('api/health', core_views.health),
    path('api/auth/register', account_views.register), path('api/auth/login', account_views.login_view),
    path('api/auth/logout', account_views.logout_view), path('api/auth/me', account_views.me),
    path('api/auth/csrf', account_views.csrf), path('api/auth/profile', account_views.profile),
    path('api/categories', product_views.categories), path('api/vendors', product_views.vendor_list),
    path('api/vendors/<slug:slug>', product_views.vendor_detail), path('api/products', product_views.product_list),
    path('api/products/<int:product_id>', product_views.product_detail), path('api/products/<int:product_id>/reviews', product_views.review_create),
    path('api/cart', cart_views.cart_root), path('api/cart/items', cart_views.cart_add),
    path('api/cart/items/<int:item_id>', cart_views.cart_item),
    path('api/orders', order_views.order_root), path('api/orders/<int:order_id>', order_views.order_detail),
    path('api/orders/<int:order_id>/cancel', order_views.order_cancel),
    path('api/vendor/overview', vendor_views.vendor_overview), path('api/vendor/products', vendor_views.vendor_products),
    path('api/vendor/products/<int:product_id>', vendor_views.vendor_product), path('api/vendor/inventory', vendor_views.vendor_inventory),
    path('api/vendor/inventory/<int:product_id>/adjust', vendor_views.inventory_adjust),
    path('api/vendor/orders', vendor_views.vendor_orders), path('api/vendor/orders/<int:order_id>', vendor_views.vendor_order),
    path('api/vendor/orders/<int:order_id>/status', vendor_views.vendor_order_status),
    path('api/vendor/analytics', vendor_views.vendor_analytics), path('api/vendor/profile', vendor_views.vendor_profile),
    path('api/admin/overview', audit_views.admin_overview), path('api/admin/vendors', audit_views.admin_vendors),
    path('api/admin/vendors/<int:vendor_id>/status', audit_views.admin_vendor_status),
    path('api/admin/users', audit_views.admin_users), path('api/admin/orders', audit_views.admin_orders),
    path('api/admin/audit-logs', audit_views.audit_logs), path('api/notifications', notification_views.notification_list),
    path('api/notifications/stream', notification_views.notification_stream),
    path('api/notifications/<int:notification_id>/read', notification_views.notification_read),
    path('api/notifications/read-all', notification_views.notification_read_all),
    re_path(r'^(?!api/|admin/|static/).*$', core_views.index),
]
