"""Backend app package."""

import os

# Ensures SQLAlchemy runs cleanly in pure-Python mode on environments with strict DLL/WDAC policies
os.environ.setdefault("DISABLE_SQLALCHEMY_CEXT", "1")

