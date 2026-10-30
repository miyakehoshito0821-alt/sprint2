"""Declarative base shared by every table (04 §0)."""

import datetime
import uuid
from typing import Annotated

from sqlalchemy import TIMESTAMP, MetaData, func, text
from sqlalchemy.orm import DeclarativeBase, mapped_column

# Constraint names follow 04 (uq_users_email, ck_sessions_confirmation, ...).
NAMING_CONVENTION = {
    "ix": "ix_%(column_0_label)s",
    "uq": "uq_%(table_name)s_%(column_0_name)s",
    "ck": "ck_%(table_name)s_%(constraint_name)s",
    "fk": "fk_%(table_name)s_%(column_0_name)s_%(referred_table_name)s",
    "pk": "pk_%(table_name)s",
}

# 04 §0: every primary key is a uuid, defaulting to PostgreSQL 18's uuidv7().
UuidPk = Annotated[uuid.UUID, mapped_column(primary_key=True, server_default=text("uuidv7()"))]
# 04 §3: created_at / updated_at are timestamptz NOT NULL DEFAULT now().
CreatedAt = Annotated[datetime.datetime, mapped_column(server_default=func.now())]


class Base(DeclarativeBase):
    metadata = MetaData(naming_convention=NAMING_CONVENTION)
    type_annotation_map = {datetime.datetime: TIMESTAMP(timezone=True)}
