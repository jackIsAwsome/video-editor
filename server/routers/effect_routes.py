import json
from fastapi import APIRouter, HTTPException, Depends, Query
from models import EffectCreate, EffectUpdate
from database import get_db
from routers.auth_routes import get_current_user

router = APIRouter()


def _effect_row_to_dict(row) -> dict:
    return {
        "id": row["id"],
        "user_id": row["user_id"],
        "type": row["type_name"],
        "category": row["category"],
        "icon": row["icon"],
        "color": row["color"],
        "inputs": json.loads(row["inputs"]),
        "outputs": json.loads(row["outputs"]),
        "shaderName": row["shader_name"],
        "params": json.loads(row["params"]),
        "shader": row["shader"],
        "renderSrc": row["render_src"],
        "vs": row["vs"],
        "geometry": json.loads(row["geometry"]) if row["geometry"] else None,
        "is_public": bool(row["is_public"]),
        "created_at": row["created_at"],
        "updated_at": row["updated_at"],
    }


def _insert_effect(conn, user_id: int, effect: EffectCreate) -> int:
    shader_name = effect.shaderName or effect.type.lower()
    cursor = conn.execute(
        """INSERT INTO effects (user_id, type_name, category, icon, color, inputs, outputs,
           shader_name, params, shader, render_src, vs, geometry, is_public)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        (
            user_id, effect.type, effect.category, effect.icon, effect.color,
            json.dumps(effect.inputs, ensure_ascii=False),
            json.dumps(effect.outputs, ensure_ascii=False),
            shader_name,
            json.dumps([p.model_dump() for p in effect.params], ensure_ascii=False),
            effect.shader,
            effect.renderSrc,
            effect.vs,
            json.dumps(effect.geometry.model_dump(), ensure_ascii=False) if effect.geometry else None,
            effect.is_public,
        ),
    )
    return cursor.lastrowid


@router.post("")
def create_effect(effect: EffectCreate, user: dict = Depends(get_current_user)):
    conn = get_db()
    try:
        existing = conn.execute(
            "SELECT id FROM effects WHERE user_id = ? AND type_name = ?",
            (user["id"], effect.type),
        ).fetchone()
        if existing:
            return {"ok": False, "msg": f"你已经上传过名为 '{effect.type}' 的特效了"}
        eid = _insert_effect(conn, user["id"], effect)
        conn.commit()
        row = conn.execute("SELECT * FROM effects WHERE id = ?", (eid,)).fetchone()
        return {"ok": True, "msg": "特效上传成功", "effect": _effect_row_to_dict(row)}
    finally:
        conn.close()


@router.get("/mine")
def get_my_effects(user: dict = Depends(get_current_user)):
    conn = get_db()
    try:
        rows = conn.execute(
            "SELECT * FROM effects WHERE user_id = ? ORDER BY updated_at DESC",
            (user["id"],),
        ).fetchall()
        return {"ok": True, "effects": [_effect_row_to_dict(r) for r in rows]}
    finally:
        conn.close()


@router.get("/marketplace")
def get_marketplace(
    search: str = Query("", max_length=100),
    sort: str = Query("newest"),
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
):
    conn = get_db()
    try:
        where = "WHERE is_public = 1"
        params = []
        if search:
            where += " AND (type_name LIKE ? OR shader_name LIKE ?)"
            params.extend([f"%{search}%", f"%{search}%"])

        count_row = conn.execute(
            f"SELECT COUNT(*) as cnt FROM effects {where}", params
        ).fetchone()
        total = count_row["cnt"]

        order = "created_at DESC" if sort == "newest" else "updated_at DESC"
        offset = (page - 1) * limit
        rows = conn.execute(
            f"SELECT e.*, u.username FROM effects e JOIN users u ON e.user_id = u.id {where} ORDER BY {order} LIMIT ? OFFSET ?",
            params + [limit, offset],
        ).fetchall()
        effects = []
        for r in rows:
            d = _effect_row_to_dict(r)
            d["username"] = r["username"]
            effects.append(d)
        return {
            "ok": True,
            "effects": effects,
            "total": total,
            "page": page,
            "limit": limit,
        }
    finally:
        conn.close()


@router.get("/{effect_id}")
def get_effect(effect_id: int):
    conn = get_db()
    try:
        row = conn.execute(
            "SELECT * FROM effects WHERE id = ? AND is_public = 1", (effect_id,)
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="特效不存在")
        return {"ok": True, "effect": _effect_row_to_dict(row)}
    finally:
        conn.close()


@router.put("/{effect_id}")
def update_effect(effect_id: int, body: EffectUpdate, user: dict = Depends(get_current_user)):
    conn = get_db()
    try:
        row = conn.execute(
            "SELECT * FROM effects WHERE id = ? AND user_id = ?",
            (effect_id, user["id"]),
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="特效不存在或无权修改")

        updates = {}
        if body.category is not None:
            updates["category"] = body.category
        if body.icon is not None:
            updates["icon"] = body.icon
        if body.color is not None:
            updates["color"] = body.color
        if body.inputs is not None:
            updates["inputs"] = json.dumps(body.inputs, ensure_ascii=False)
        if body.outputs is not None:
            updates["outputs"] = json.dumps(body.outputs, ensure_ascii=False)
        if body.shaderName is not None:
            updates["shader_name"] = body.shaderName
        if body.params is not None:
            updates["params"] = json.dumps([p.model_dump() for p in body.params], ensure_ascii=False)
        if body.shader is not None:
            updates["shader"] = body.shader
        if body.renderSrc is not None:
            updates["render_src"] = body.renderSrc
        if body.vs is not None:
            updates["vs"] = body.vs
        if body.geometry is not None:
            updates["geometry"] = json.dumps(body.geometry.model_dump(), ensure_ascii=False)
        if body.is_public is not None:
            updates["is_public"] = body.is_public

        if updates:
            updates["updated_at"] = None  # triggers DEFAULT datetime('now')... let's set explicitly
            set_clause = ", ".join(f"{k} = ?" for k in updates.keys())
            # Use explicit datetime for updated_at
            import datetime as _dt
            updates["updated_at"] = _dt.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
            values = list(updates.values()) + [effect_id]
            conn.execute(f"UPDATE effects SET {set_clause} WHERE id = ?", values)
            conn.commit()

        row = conn.execute("SELECT * FROM effects WHERE id = ?", (effect_id,)).fetchone()
        return {"ok": True, "effect": _effect_row_to_dict(row)}
    finally:
        conn.close()


@router.delete("/{effect_id}")
def delete_effect(effect_id: int, user: dict = Depends(get_current_user)):
    conn = get_db()
    try:
        row = conn.execute(
            "SELECT * FROM effects WHERE id = ? AND user_id = ?",
            (effect_id, user["id"]),
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="特效不存在或无权删除")
        conn.execute("DELETE FROM effects WHERE id = ?", (effect_id,))
        conn.commit()
        return {"ok": True, "msg": "特效已删除"}
    finally:
        conn.close()


@router.post("/{effect_id}/download")
def download_effect(effect_id: int, user: dict = Depends(get_current_user)):
    """Copy a marketplace effect into the current user's collection."""
    conn = get_db()
    try:
        row = conn.execute(
            "SELECT * FROM effects WHERE id = ? AND is_public = 1", (effect_id,)
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="特效不存在")

        existing = conn.execute(
            "SELECT id FROM effects WHERE user_id = ? AND type_name = ?",
            (user["id"], row["type_name"]),
        ).fetchone()
        if existing:
            return {"ok": False, "msg": f"你已经拥有名为 '{row['type_name']}' 的特效了"}

        conn.execute(
            """INSERT INTO effects (user_id, type_name, category, icon, color, inputs, outputs,
               shader_name, params, shader, render_src, vs, geometry, is_public)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (
                user["id"], row["type_name"], row["category"], row["icon"], row["color"],
                row["inputs"], row["outputs"], row["shader_name"], row["params"],
                row["shader"], row["render_src"], row["vs"], row["geometry"], 1,
            ),
        )
        conn.commit()
        return {"ok": True, "effect": _effect_row_to_dict(row), "msg": "特效已下载到你的收藏"}
    finally:
        conn.close()
