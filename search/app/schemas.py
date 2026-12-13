from typing import Annotated

from pydantic import BaseModel, Field

Tenant = Annotated[str, Field(pattern=r"^[a-z][a-z0-9-]{2,31}$")]
Course = Annotated[str, Field(pattern=r"^[a-zA-Z0-9_-]{1,80}$")]


class Organization(BaseModel):
    tenant_id: Tenant


class Search(Organization):
    q: str = Field(min_length=1, max_length=100)
    precio_min: float = Field(default=0, ge=0)
    precio_max: float = Field(default=100000, ge=0)
