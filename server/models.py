from pydantic import BaseModel, field_validator
from typing import Optional, List, Any
import json


class AuthRequest(BaseModel):
    username: str
    password: str

    @field_validator("username")
    @classmethod
    def username_not_empty(cls, v: str) -> str:
        v = v.strip()
        if len(v) < 2:
            raise ValueError("用户名至少2个字符")
        return v

    @field_validator("password")
    @classmethod
    def password_not_empty(cls, v: str) -> str:
        if len(v) < 4:
            raise ValueError("密码至少4个字符")
        return v


class EffectParam(BaseModel):
    name: str
    label: str
    min: float = 0
    max: float = 10
    step: float = 0.5
    default: float = 5
    unit: str = ""


class GeometryDef(BaseModel):
    vertices: List[float]
    attributes: List[dict]
    stride: int = 16
    vertexCount: int = 6
    drawMode: str = "TRIANGLES"


class EffectCreate(BaseModel):
    type: str
    category: str = "filter"
    icon: str = "🤖"
    color: str = "#e94560"
    inputs: List[str] = ["输入"]
    outputs: List[str] = ["输出"]
    shaderName: str = ""
    params: List[EffectParam] = []
    shader: str
    renderSrc: Optional[str] = None
    vs: Optional[str] = None
    geometry: Optional[GeometryDef] = None
    is_public: int = 1

    @field_validator("type")
    @classmethod
    def type_not_empty(cls, v: str) -> str:
        if not v.strip():
            raise ValueError("type 不能为空")
        return v.strip()

    @field_validator("shader")
    @classmethod
    def shader_not_empty(cls, v: str) -> str:
        if not v.strip():
            raise ValueError("shader 不能为空")
        return v

    @field_validator("category")
    @classmethod
    def valid_category(cls, v: str) -> str:
        if v not in ("basic", "filter", "canvas"):
            raise ValueError("category 必须是 basic/filter/canvas")
        return v


class EffectUpdate(BaseModel):
    category: Optional[str] = None
    icon: Optional[str] = None
    color: Optional[str] = None
    inputs: Optional[List[str]] = None
    outputs: Optional[List[str]] = None
    shaderName: Optional[str] = None
    params: Optional[List[EffectParam]] = None
    shader: Optional[str] = None
    renderSrc: Optional[str] = None
    vs: Optional[str] = None
    geometry: Optional[GeometryDef] = None
    is_public: Optional[int] = None


class ProjectSave(BaseModel):
    name: str = "My Project"
    data: dict
