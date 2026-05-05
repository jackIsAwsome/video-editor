import os
import secrets

_secret_file = os.path.join(os.path.dirname(__file__), ".jwt_secret")
if os.environ.get("JWT_SECRET"):
    JWT_SECRET = os.environ["JWT_SECRET"]
elif os.path.exists(_secret_file):
    JWT_SECRET = open(_secret_file).read().strip()
else:
    JWT_SECRET = secrets.token_hex(32)
    with open(_secret_file, "w") as f:
        f.write(JWT_SECRET)
JWT_ALGORITHM = "HS256"
JWT_EXPIRE_DAYS = 7

DB_PATH = os.environ.get("DB_PATH", os.path.join(os.path.dirname(__file__), "data.db"))

DEV_MODE = os.environ.get("DEV_MODE", "").lower() in ("1", "true", "yes")
