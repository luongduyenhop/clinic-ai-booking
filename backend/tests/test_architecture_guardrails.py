import ast
import io
import re
import tokenize
from pathlib import Path

BACKEND_APP_DIR = Path(__file__).resolve().parents[1] / "app"

ALLOWLIST_ROUTERS_WITH_DB: set[str] = set()

MAX_DEEP_OR_OVERSIZED_FUNCTIONS = 58

ALLOWLIST_PLACEHOLDER_BANK_ACCOUNT_FILES = {
    "core/clinic_bootstrap_seed.py",
    "core/config.py",
}

MAX_BACKEND_COMMENT_COUNT = 2
MAX_HISTORICAL_COMMENT_HITS = 0

CLINIC_TIME_OWNER_FILES = {"core/clinic_time.py", "core/config.py"}
CLINIC_TZ_DEFINITION_PATTERN = re.compile(r"timezone\(\s*timedelta\(\s*hours\s*=|ZoneInfo\(|CLINIC_UTC_OFFSET_HOURS")
NAIVE_NOW_PATTERN = re.compile(r"\b(datetime\.now\(\)|datetime\.utcnow\(\)|datetime\.today\(\)|date\.today\(\))")
MAX_NAIVE_NOW_CALLS = 25

ROUTE_METHODS = {"get", "post", "put", "patch", "delete"}
MAX_LOGIN_ONLY_ROUTES_PER_FILE = {
    "appointment.py": 11,
    "auth.py": 5,
    "clinical.py": 35,
    "compliance.py": 5,
    "notification.py": 4,
    "patient.py": 10,
    "reception.py": 1,
    "subclinical.py": 1,
}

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


def _is_route_handler(node: ast.AST) -> bool:
    return isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)) and any(
        isinstance(dec, ast.Call) and isinstance(dec.func, ast.Attribute) and dec.func.attr in ROUTE_METHODS
        for dec in node.decorator_list
    )


def _is_login_only_dependency(default: ast.AST | None) -> bool:
    return (
        isinstance(default, ast.Call)
        and isinstance(default.func, ast.Name)
        and default.func.id == "Depends"
        and bool(default.args)
        and isinstance(default.args[0], ast.Name)
        and default.args[0].id == "get_current_user"
    )


def count_login_only_routes(routers_dir: Path) -> dict[str, int]:
    counts: dict[str, int] = {}
    for path in _iter_python_files(routers_dir):
        tree = ast.parse(path.read_text(encoding="utf-8"))
        hits = sum(
            1
            for node in ast.walk(tree)
            if _is_route_handler(node)
            and any(_is_login_only_dependency(d) for d in [*node.args.defaults, *node.args.kw_defaults])
        )
        if hits:
            counts[str(path.relative_to(routers_dir)).replace("\\", "/")] = hits
    return counts


def find_clinic_tz_definitions(app_dir: Path) -> list[tuple[str, int, str]]:
    found = []
    for path in _iter_python_files(app_dir):
        rel = str(path.relative_to(app_dir)).replace("\\", "/")
        if rel in CLINIC_TIME_OWNER_FILES:
            continue
        for lineno, line in enumerate(path.read_text(encoding="utf-8").splitlines(), start=1):
            if CLINIC_TZ_DEFINITION_PATTERN.search(line):
                found.append((rel, lineno, line.strip()))
    return found


def count_naive_now_calls(app_dir: Path) -> int:
    return sum(len(NAIVE_NOW_PATTERN.findall(path.read_text(encoding="utf-8"))) for path in _iter_python_files(app_dir))


def test_clinic_timezone_has_one_owner():
    found = find_clinic_tz_definitions(BACKEND_APP_DIR)
    assert not found, (
        "Múi giờ phòng khám chỉ được định nghĩa ở app/core/clinic_time.py. "
        "Dùng clinic_tz(), clinic_now(), clinic_today() hoặc clinic_day_range() từ app.core.clinic_time "
        f"thay cho timezone(timedelta(hours=...)) tự viết: {found}"
    )


def test_backend_should_not_increase_naive_now_calls():
    count = count_naive_now_calls(BACKEND_APP_DIR)
    assert count <= MAX_NAIVE_NOW_CALLS, (
        f"Số lời gọi datetime.now()/date.today()/utcnow() không múi giờ tăng từ {MAX_NAIVE_NOW_CALLS} lên {count}. "
        "Server chạy UTC nên ngày/giờ sẽ lệch 7 tiếng: dùng clinic_now() hoặc clinic_today() "
        "cho giờ phòng khám, utc_now() cho mốc lưu DB (app.core.clinic_time)."
    )


def test_routes_should_not_add_login_only_auth():
    counts = count_login_only_routes(BACKEND_APP_DIR / "routers")
    grown = {
        file: (MAX_LOGIN_ONLY_ROUTES_PER_FILE.get(file, 0), count)
        for file, count in counts.items()
        if count > MAX_LOGIN_ONLY_ROUTES_PER_FILE.get(file, 0)
    }
    assert not grown, (
        "Endpoint mới chỉ dùng Depends(get_current_user): chỉ kiểm tra đăng nhập, không kiểm tra vai trò. "
        "Dùng require_roles(...), _require_admin, require_reception_staff hoặc dependency vai trò của module. "
        f"(file: (trần, hiện tại)) {grown}"
    )
