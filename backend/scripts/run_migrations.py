import asyncio
from pathlib import Path
from alembic import command
from alembic.config import Config
from alembic.migration import MigrationContext
from alembic.script import ScriptDirectory
from sqlalchemy import inspect, text
from sqlalchemy.engine import Connection, make_url
from sqlalchemy.ext.asyncio import create_async_engine
from sqlalchemy.pool import NullPool
from app.core.config import settings

DEPLOYMENT_LOCK = 8241082026018
DEMO_SCHEMA_COMMENT = "clinic-ai-dedicated-demo"


def require_demo_database(connection: Connection) -> None:
    marker = connection.scalar(text("SELECT obj_description(to_regclass('alembic_version'), 'pg_class')"))
    if marker != DEMO_SCHEMA_COMMENT:
        raise RuntimeError("This PostgreSQL database was not initialized as a dedicated demo database")


def _commit_if_in_transaction(connection: Connection) -> None:
    if connection.in_transaction():
        connection.commit()


def upgrade(connection: Connection) -> str:
    backend_dir = Path(__file__).resolve().parents[1]
    config = Config(str(backend_dir / "alembic.ini"))
    config.set_main_option("script_location", str(backend_dir / "alembic"))
    config.attributes["connection"] = connection
    head = ScriptDirectory.from_config(config).get_current_head()
    if head is None:
        raise RuntimeError("No repository migration head was found")
    migration = MigrationContext.configure(connection)
    if migration.get_current_revision() is None:
        inspector = inspect(connection)
        has_existing_data = (
            set(inspector.get_table_names()) - {"alembic_version"}
            or inspector.get_view_names()
            or inspector.get_materialized_view_names()
        )
        if has_existing_data:
            raise RuntimeError("Cannot bootstrap a nonempty database without an Alembic revision")
        if not settings.is_demo:
            raise RuntimeError("Empty-database initialization is available only in demo mode")
        import app.models as registered_models
        import app.models.content as registered_content_models
        from app.core.database import Base
        from app.models.bff_store import HeThongTrangThaiBff

        _ = (registered_models, registered_content_models, HeThongTrangThaiBff)
        Base.metadata.create_all(connection)
        _commit_if_in_transaction(connection)
        command.stamp(config, head)
        connection.execute(text("COMMENT ON TABLE alembic_version IS 'clinic-ai-dedicated-demo'"))
        _commit_if_in_transaction(connection)
    else:
        if settings.is_demo:
            require_demo_database(connection)
        _commit_if_in_transaction(connection)
        command.upgrade(config, "head")
    if migration.get_current_revision() != head:
        raise RuntimeError("Database revision does not match the repository head")
    _commit_if_in_transaction(connection)
    return head


async def run_migrations() -> str:
    database_url = make_url(settings.async_database_url)
    if database_url.drivername != "postgresql+asyncpg":
        raise RuntimeError("Deployment migrations require a PostgreSQL asyncpg connection")
    engine = create_async_engine(database_url, poolclass=NullPool)
    try:
        async with engine.connect() as raw_lock_conn:
            lock_conn = await raw_lock_conn.execution_options(isolation_level="AUTOCOMMIT")
            await lock_conn.execute(text("SET lock_timeout = '60s'"))
            await lock_conn.execute(text("SELECT pg_advisory_lock(:lock)"), {"lock": DEPLOYMENT_LOCK})
            try:
                async with engine.connect() as migration_conn:
                    await migration_conn.execute(text("SET lock_timeout = '60s'"))
                    if migration_conn.in_transaction():
                        await migration_conn.commit()
                    return await migration_conn.run_sync(upgrade)
            finally:
                await lock_conn.execute(text("SELECT pg_advisory_unlock(:lock)"), {"lock": DEPLOYMENT_LOCK})
    finally:
        await engine.dispose()


if __name__ == "__main__":
    print(f"Database migrated to {asyncio.run(run_migrations())}")
