from fastapi import APIRouter, HTTPException, Depends
from database import get_db
from routers.auth_routes import get_current_user

router = APIRouter()


def require_admin(user: dict = Depends(get_current_user)) -> dict:
    if user.get("role") != "admin":
        raise HTTPException(status_code=403, detail="需要管理员权限")
    return user


@router.get("/users")
def list_users(admin: dict = Depends(require_admin)):
    conn = get_db()
    try:
        rows = conn.execute("""
            SELECT u.id, u.username, u.role, u.created_at,
                   (SELECT COUNT(*) FROM effects e WHERE e.user_id = u.id) AS effect_count,
                   (SELECT COUNT(*) FROM projects p WHERE p.user_id = u.id) AS project_count
            FROM users u
            ORDER BY u.id
        """).fetchall()
        users = []
        for r in rows:
            users.append({
                "id": r["id"],
                "username": r["username"],
                "role": r["role"],
                "created_at": r["created_at"],
                "effect_count": r["effect_count"],
                "project_count": r["project_count"],
            })
        return {"ok": True, "users": users}
    finally:
        conn.close()
