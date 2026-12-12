from typing import Sequence, Union
import sqlalchemy as sa
from alembic import op

revision: str = "020_unique_gateway_tx_ref_index"
down_revision: Union[str, None] = "019_align_demo_runtime"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

INDEX_NAME = "uq_giao_dich_ma_tham_chieu_cong_tt"
TABLE_NAME = "giao_dich_thanh_toan"
COLUMN_NAME = "ma_tham_chieu_cong_thanh_toan"
PG_PREDICATE = (
    "ma_tham_chieu_cong_thanh_toan IS NOT NULL "
    "AND btrim(ma_tham_chieu_cong_thanh_toan) <> ''"
)
SQLITE_PREDICATE = (
    "ma_tham_chieu_cong_thanh_toan IS NOT NULL "
    "AND trim(ma_tham_chieu_cong_thanh_toan) <> ''"
)


def upgrade() -> None:
    bind = op.get_bind()

    if bind.dialect.name == "postgresql":
        duplicates = bind.execute(
            sa.text(
                f"""
                SELECT
                    {COLUMN_NAME},
                    COUNT(*) AS so_lan,
                    ARRAY_AGG(id ORDER BY id) AS ids
                FROM {TABLE_NAME}
                WHERE {PG_PREDICATE}
                GROUP BY {COLUMN_NAME}
                HAVING COUNT(*) > 1
                """
            )
        ).fetchall()
        if duplicates:
            sample = ", ".join(f"{row[0]} (count={row[1]}, ids={row[2]})" for row in duplicates[:10])
            raise RuntimeError(
                f"Phát hiện {len(duplicates)} giá trị {COLUMN_NAME} bị trùng trong {TABLE_NAME}: {sample}. "
                "Đã dừng migration; không tự ý xóa hoặc sửa dữ liệu."
            )

        with op.get_context().autocommit_block():
            op.execute(
                sa.text(
                    f"CREATE UNIQUE INDEX CONCURRENTLY IF NOT EXISTS {INDEX_NAME} "
                    f"ON {TABLE_NAME} ({COLUMN_NAME}) "
                    f"WHERE {PG_PREDICATE}"
                )
            )

        index_state = bind.execute(
            sa.text(
                """
                SELECT i.indisvalid, i.indisready
                FROM pg_index i
                JOIN pg_class c ON c.oid = i.indexrelid
                WHERE c.relname = :index_name
                """
            ),
            {"index_name": INDEX_NAME},
        ).first()
        if not index_state or not index_state[0] or not index_state[1]:
            raise RuntimeError(
                f"Index {INDEX_NAME} không ở trạng thái hợp lệ (indisvalid/indisready={index_state})."
            )
        return

    duplicates = bind.execute(
        sa.text(
            f"""
            SELECT {COLUMN_NAME}, COUNT(*) AS so_lan
            FROM {TABLE_NAME}
            WHERE {SQLITE_PREDICATE}
            GROUP BY {COLUMN_NAME}
            HAVING COUNT(*) > 1
            """
        )
    ).fetchall()
    if duplicates:
        sample = ", ".join(f"{row[0]} (count={row[1]})" for row in duplicates[:10])
        raise RuntimeError(
            f"Phát hiện {len(duplicates)} giá trị {COLUMN_NAME} bị trùng trong {TABLE_NAME}: {sample}."
        )

    existing_indexes = {idx["name"] for idx in sa.inspect(bind).get_indexes(TABLE_NAME)}
    if INDEX_NAME not in existing_indexes:
        op.create_index(
            INDEX_NAME,
            TABLE_NAME,
            [COLUMN_NAME],
            unique=True,
            postgresql_where=sa.text(PG_PREDICATE),
            sqlite_where=sa.text(SQLITE_PREDICATE),
        )


def downgrade() -> None:
    bind = op.get_bind()

    if bind.dialect.name == "postgresql":
        with op.get_context().autocommit_block():
            op.execute(sa.text(f"DROP INDEX CONCURRENTLY IF EXISTS {INDEX_NAME}"))
        return

    existing_indexes = {idx["name"] for idx in sa.inspect(bind).get_indexes(TABLE_NAME)}
    if INDEX_NAME in existing_indexes:
        op.drop_index(INDEX_NAME, table_name=TABLE_NAME)
