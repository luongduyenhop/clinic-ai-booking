import ast
import io
import re
import tokenize
from pathlib import Path

BACKEND_APP_DIR = Path(__file__).resolve().parents[1] / "app"

ALLOWLIST_ROUTERS_WITH_DB = {
    "admin/admin_audit.py",
    "admin/legacy_admin.py",
    "ai_triage.py",
    "cashier.py",
    "compliance.py",
    "medical.py",
    "patient.py",
    "reception.py",
}

MAX_DEEP_OR_OVERSIZED_FUNCTIONS = 66

ALLOWLIST_PLACEHOLDER_BANK_ACCOUNT_FILES = {
    "core/clinic_bootstrap_seed.py",
    "services/billing/production_cashier_service.py",
}

MAX_BACKEND_COMMENT_COUNT = 119
MAX_HISTORICAL_COMMENT_HITS = 2

DIRECT_DB_PATTERN = re.compile(r"\b(select\(|db\.execute\(|db\.commit\(|db\.flush\(|db\.add\()")
HISTORICAL_COMMENT_PATTERN = re.compile(
    r"(moved from|TODO\s+hack|FIXME\s+hack|said never do|Tương thích develop)",
    re.IGNORECASE,
)


def _iter_python_files(directory: Path) -> list[Path]:
    return sorted(p for p in directory.rglob("*.py") if p.is_file())


def _relative_to_app(path: Path) -> str:
    return str(path.relative_to(BACKEND_APP_DIR)).replace("\\", "/")


def _control_flow_depth(node: ast.AST, depth: int = 0) -> int:
    best = depth
    for child in ast.iter_child_nodes(node):
        next_depth = (
            depth + 1
            if isinstance(child, (ast.If, ast.For, ast.AsyncFor, ast.While, ast.Try, ast.With, ast.AsyncWith))
            else depth
        )
        best = max(best, _control_flow_depth(child, next_depth))
    return best


def test_routers_should_not_introduce_new_direct_db_queries():
    routers_dir = BACKEND_APP_DIR / "routers"
    found = {
        str(path.relative_to(routers_dir)).replace("\\", "/")
        for path in _iter_python_files(routers_dir)
        if DIRECT_DB_PATTERN.search(path.read_text(encoding="utf-8"))
    }
    unexpected = sorted(found - ALLOWLIST_ROUTERS_WITH_DB)
    assert not unexpected, (
        f"Router mới không được truy vấn DB trực tiếp (chuyển qua Service): {unexpected}"
    )


def test_backend_should_not_increase_deep_or_oversized_functions():
    deep_functions = []
    for path in _iter_python_files(BACKEND_APP_DIR):
        tree = ast.parse(path.read_text(encoding="utf-8"))
        for node in ast.walk(tree):
            if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
                line_count = (node.end_lineno or node.lineno) - node.lineno + 1
                depth = _control_flow_depth(node)
                if line_count >= 100 or depth >= 5:
                    deep_functions.append((_relative_to_app(path), node.lineno, node.name, line_count, depth))
    assert len(deep_functions) <= MAX_DEEP_OR_OVERSIZED_FUNCTIONS, (
        f"Số hàm quá dài (>=100 dòng) hoặc lồng sâu (>=5 tầng) tăng từ {MAX_DEEP_OR_OVERSIZED_FUNCTIONS} "
        f"lên {len(deep_functions)}: {deep_functions[:5]}"
    )


def test_backend_should_not_spread_placeholder_bank_account():
    found = {
        _relative_to_app(path)
        for path in _iter_python_files(BACKEND_APP_DIR)
        if "0901234567" in path.read_text(encoding="utf-8")
    }
    unexpected = sorted(found - ALLOWLIST_PLACEHOLDER_BANK_ACCOUNT_FILES)
    assert not unexpected, (
        f"Không hardcode STK mẫu 0901234567 thêm ở file mới: {unexpected}"
    )


def test_backend_should_not_increase_comments_or_historical_notes():
    comment_count = 0
    historical_hits = []
    for path in _iter_python_files(BACKEND_APP_DIR):
        source = path.read_text(encoding="utf-8")
        for token in tokenize.generate_tokens(io.StringIO(source).readline):
            if token.type == tokenize.COMMENT:
                comment_count += 1
                if HISTORICAL_COMMENT_PATTERN.search(token.string):
                    historical_hits.append((_relative_to_app(path), token.start[0], token.string))
    assert comment_count <= MAX_BACKEND_COMMENT_COUNT, (
        f"Số comment trong backend/app tăng vượt trần Ratchet ({comment_count} > {MAX_BACKEND_COMMENT_COUNT})"
    )
    assert len(historical_hits) <= MAX_HISTORICAL_COMMENT_HITS, (
        f"Phát hiện comment lịch sử/tạm thời mới (đã có git lưu lịch sử): {historical_hits}"
    )
