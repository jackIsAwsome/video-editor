from fastapi import APIRouter, HTTPException, Depends
from models import AuthRequest
from database import get_db
from auth import hash_password, verify_password, create_token, decode_token
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials

router = APIRouter()
security = HTTPBearer(auto_error=False)


def get_current_user(credentials: HTTPAuthorizationCredentials | None = Depends(security)) -> dict:
    if credentials is None:
        raise HTTPException(status_code=401, detail="请先登录")
    payload = decode_token(credentials.credentials)
    if payload is None:
        raise HTTPException(status_code=401, detail="登录已过期，请重新登录")
    return {"id": payload["sub"], "username": payload["username"], "role": payload.get("role", "user")}


@router.post("/register")
def register(body: AuthRequest):
    conn = get_db()
    try:
        existing = conn.execute(
            "SELECT id FROM users WHERE username = ?", (body.username,)
        ).fetchone()
        if existing:
            return {"ok": False, "msg": "用户名已存在"}
        # First registered user becomes admin
        user_count = conn.execute("SELECT COUNT(*) FROM users").fetchone()[0]
        role = "admin" if user_count == 0 else "user"
        hashed = hash_password(body.password)
        conn.execute(
            "INSERT INTO users (username, password, role) VALUES (?, ?, ?)",
            (body.username, hashed, role),
        )
        conn.commit()
        user = conn.execute(
            "SELECT id, username, role FROM users WHERE username = ?", (body.username,)
        ).fetchone()
        token = create_token(user["id"], user["username"], user["role"])
        return {"ok": True, "msg": "注册成功", "token": token, "user": {"id": user["id"], "username": user["username"], "role": user["role"]}}
    finally:
        conn.close()


@router.post("/login")
def login(body: AuthRequest):
    conn = get_db()
    try:
        user = conn.execute(
            "SELECT id, username, password, role FROM users WHERE username = ?",
            (body.username,),
        ).fetchone()
        if user is None:
            return {"ok": False, "msg": "用户名或密码错误"}
        if not verify_password(body.password, user["password"]):
            return {"ok": False, "msg": "用户名或密码错误"}
        token = create_token(user["id"], user["username"], user["role"])
        return {"ok": True, "msg": "登录成功", "token": token, "user": {"id": user["id"], "username": user["username"], "role": user["role"]}}
    finally:
        conn.close()


@router.get("/me")
def me(user: dict = Depends(get_current_user)):
    return {"ok": True, "user": user}
