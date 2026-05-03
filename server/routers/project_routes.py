import json
import datetime as _dt
from fastapi import APIRouter, HTTPException, Depends
from models import ProjectSave
from database import get_db
from routers.auth_routes import get_current_user

router = APIRouter()


@router.get("")
def list_projects(user: dict = Depends(get_current_user)):
    conn = get_db()
    try:
        rows = conn.execute(
            "SELECT id, name, updated_at FROM projects WHERE user_id = ? ORDER BY updated_at DESC",
            (user["id"],),
        ).fetchall()
        return {"ok": True, "projects": [dict(r) for r in rows]}
    finally:
        conn.close()


@router.get("/{project_id}")
def get_project(project_id: int, user: dict = Depends(get_current_user)):
    conn = get_db()
    try:
        row = conn.execute(
            "SELECT * FROM projects WHERE id = ? AND user_id = ?",
            (project_id, user["id"]),
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="工程不存在")
        return {
            "ok": True,
            "project": {
                "id": row["id"],
                "name": row["name"],
                "data": json.loads(row["data"]),
                "updated_at": row["updated_at"],
            },
        }
    finally:
        conn.close()


@router.post("")
def save_project(body: ProjectSave, user: dict = Depends(get_current_user)):
    conn = get_db()
    try:
        now = _dt.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        data_json = json.dumps(body.data, ensure_ascii=False)
        existing = conn.execute(
            "SELECT id FROM projects WHERE user_id = ? AND name = ?",
            (user["id"], body.name),
        ).fetchone()
        if existing:
            conn.execute(
                "UPDATE projects SET data = ?, updated_at = ? WHERE id = ?",
                (data_json, now, existing["id"]),
            )
            pid = existing["id"]
        else:
            cursor = conn.execute(
                "INSERT INTO projects (user_id, name, data, updated_at) VALUES (?, ?, ?, ?)",
                (user["id"], body.name, data_json, now),
            )
            pid = cursor.lastrowid
        conn.commit()
        row = conn.execute("SELECT id, name, updated_at FROM projects WHERE id = ?", (pid,)).fetchone()
        return {"ok": True, "project": dict(row), "msg": "工程已保存"}
    finally:
        conn.close()


@router.delete("/{project_id}")
def delete_project(project_id: int, user: dict = Depends(get_current_user)):
    conn = get_db()
    try:
        row = conn.execute(
            "SELECT id FROM projects WHERE id = ? AND user_id = ?",
            (project_id, user["id"]),
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="工程不存在")
        conn.execute("DELETE FROM projects WHERE id = ?", (project_id,))
        conn.commit()
        return {"ok": True, "msg": "工程已删除"}
    finally:
        conn.close()
