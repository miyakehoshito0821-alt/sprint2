"""Shared test setup.

Every test points the app at `<DATABASE_NAME>_test`, so nothing ever touches the development
database. Only tests/integration actually connects (see tests/integration/conftest.py).
"""

import os

from app.config import Settings

# Settings and the engine are built lazily and cached, so switching the name here (and clearing
# the caches in the integration fixtures) is enough to point the whole app at the test database.
BASE_SETTINGS = Settings()
os.environ["DATABASE_NAME"] = f"{BASE_SETTINGS.database_name}_test"
# A fictional signing key used only by the tests (N-08).
os.environ["JWT_SECRET_KEY"] = "test-only-jwt-signing-key-0123456789abcdef"
