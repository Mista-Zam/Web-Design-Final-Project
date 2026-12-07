#!/usr/bin/env python
import os
import sys
import django

if not ((5, 2) <= django.VERSION[:2] < (5, 3)):
    raise SystemExit(
        f"Viridian Exchange requires Django 5.2.x; found {django.get_version()}. "
        "Activate the project virtual environment or run .\\.venv\\Scripts\\python.exe."
    )

if __name__ == '__main__':
    os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'config.settings')
    from django.core.management import execute_from_command_line
    execute_from_command_line(sys.argv)
