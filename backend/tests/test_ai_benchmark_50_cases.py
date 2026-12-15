from app.core.config import settings
from app.ml.triage_model import get_ai_triage_model
from app.ml.triage_nlp import detect_red_flags, route_by_keywords
from app.services.ai_triage.ai_service import BUILT_IN_EMERGENCY, ai_service, falls_back_to_general

BENCHMARK_50_CASES = [
    # 5 ca cấp cứu Red Flags (theo danh mục Bộ Y tế & Bảng PL5.2)
    ("Đau thắt ngực dữ dội như bóp nghẹt, vã mồ hôi, khó thở lan ra tay trái", "EMERGENCY", "red_flag"),
    ("Chảy máu cam liên tục không cầm được sau va đập mũi 15 phút", "EMERGENCY", "red_flag"),
    ("Khó thở dữ dội, tím tái môi đầu chi, thở rít liên tục", "EMERGENCY", "red_flag"),
    ("Đột ngột méo miệng một bên, liệt nửa người và nói ngọng đột ngột", "EMERGENCY", "red_flag"),
    ("Nôn ra máu đỏ tươi kèm đi ngoài phân đen sệt như bã cà phê", "EMERGENCY", "red_flag"),

    # 5 ca triệu chứng mơ hồ kiểm tra Fallback Nội tổng quát
    ("Cảm giác người mệt mỏi, uể oải không rõ nguyên nhân, ăn không ngon miệng", "Nội tổng quát", "fallback"),
    ("Tôi thấy trong người hơi khó chịu và uể oải từ hôm qua", "Nội tổng quát", "fallback"),
    ("Dạo này ăn uống không ngon, ngủ chập chờn và hơi mệt", "Nội tổng quát", "fallback"),
    ("Người cứ lừ đừ, thiếu sức sống nhiều ngày nay", "Nội tổng quát", "fallback"),
    ("Tôi muốn đi kiểm tra sức khỏe vì cảm thấy hơi mệt trong người", "Nội tổng quát", "fallback"),

    # 8 ca Khoa Nội tổng quát
    ("Đau âm ỉ vùng thượng vị sau khi ăn, ợ chua, buồn nôn kéo dài 1 tuần", "Nội tổng quát", "routine"),
    ("Ợ nóng, trào ngược axit và đau thượng vị sau ăn nhiều ngày", "Nội tổng quát", "routine"),
    ("Sốt, ho có đờm, ớn lạnh và mệt mỏi toàn thân", "Nội tổng quát", "routine"),
    ("Khát nhiều, tiểu nhiều lần và sút cân nhanh gần đây", "Nội tổng quát", "routine"),
    ("Đau đầu căng tức hai bên kèm mệt mỏi và buồn nôn", "Nội tổng quát", "routine"),
    ("Đau bụng, tiêu chảy phân lỏng nhiều lần và đầy hơi", "Nội tổng quát", "routine"),
    ("Hồi hộp đánh trống ngực, tim đập nhanh và huyết áp cao", "Nội tổng quát", "routine"),
    ("Đau khớp ngón tay đối xứng, cứng khớp buổi sáng và sưng khớp nhỏ", "Nội tổng quát", "routine"),

    # 8 ca Khoa Ngoại
    ("Đi cầu ra máu đỏ tươi, đau hậu môn và táo bón kéo dài", "Ngoại", "routine"),
    ("Sưng phồng vùng bẹn, đau bẹn tăng khi ho và mang vác nặng", "Ngoại", "routine"),
    ("Đau bụng dưới bên phải đột ngột, ấn bụng đau, chán ăn và buồn nôn", "Ngoại", "routine"),
    ("Bị té ngã chấn thương khớp gối, sưng đau nhiều khó đi lại", "Ngoại", "routine"),
    ("Vết thương hở ở cẳng tay sau va chạm, chảy máu và đau rát", "Ngoại", "routine"),
    ("Đau quặn vùng hạ sườn phải lan ra sau lưng sau bữa ăn nhiều mỡ", "Ngoại", "routine"),
    ("Nổi khối u mềm dưới da vùng lưng, ấn hơi đau và lớn dần", "Ngoại", "routine"),
    ("Bong gân cổ chân sau khi chơi thể thao, sưng tím quanh mắt cá", "Ngoại", "routine"),

    # 8 ca Khoa Tai Mũi Họng
    ("Đau rát họng dữ dội, nuốt đau, sốt 38,5 độ, ho đờm đặc, khàn tiếng", "Tai Mũi Họng", "routine"),
    ("Đau họng, nghẹt mũi và ù tai hai bên kéo dài", "Tai Mũi Họng", "routine"),
    ("Hắt hơi liên tục, ngứa mũi và chảy nước mũi trong buổi sáng", "Tai Mũi Họng", "routine"),
    ("Khàn tiếng kéo dài hơn hai tuần kèm ho khan và vướng họng", "Tai Mũi Họng", "routine"),
    ("dau tai cap va u tai sau khi cam lanh", "Tai Mũi Họng", "routine"),
    ("Chóng mặt xoay tròn khi thay đổi tư thế đầu kèm ù tai", "Tai Mũi Họng", "routine"),
    ("Nghẹt mũi một bên, chảy dịch mũi vàng xanh và đau nhức vùng má", "Tai Mũi Họng", "routine"),
    ("Đau tai kèm chảy dịch tai và nghe kém một bên", "Tai Mũi Họng", "routine"),

    # 8 ca Khoa Mắt
    ("Đỏ mắt, ghèn mắt có mủ và dính mí mắt buổi sáng", "Mắt", "routine"),
    ("Đỏ mắt, chảy nước mắt và cộm như có bụi trong mắt", "Mắt", "routine"),
    ("Nhìn mờ dần, chói sáng khi đi ngoài nắng", "Mắt", "routine"),
    ("nhin mo mat va moi mat khi nhin man hinh may tinh", "Mắt", "routine"),
    ("Khô mắt, rát mắt và mỏi mắt khi làm việc với máy tính nhiều", "Mắt", "routine"),
    ("Sưng đỏ mí mắt, nổi cục đau ở bờ mi như lẹo mắt", "Mắt", "routine"),
    ("Ngứa mắt hai bên, đỏ kết mạc và chảy nước mắt nhiều", "Mắt", "routine"),
    ("Nhìn mờ một bên mắt, thấy quầng sáng quanh đèn và nhức hốc mắt", "Mắt", "routine"),

    # 8 ca Khoa Răng Hàm Mặt
    ("Đau răng dữ dội, sưng nướu và hôi miệng kéo dài", "Răng Hàm Mặt", "routine"),
    ("Chảy máu chân răng khi đánh răng kèm sưng nướu", "Răng Hàm Mặt", "routine"),
    ("Đau răng khôn hàm dưới, sưng lợi trùm và há miệng hạn chế", "Răng Hàm Mặt", "routine"),
    ("Nhức răng theo nhịp, đau nhiều về đêm và ê buốt khi uống nước lạnh", "Răng Hàm Mặt", "routine"),
    ("dau rang va hoi mieng keo dai nhieu ngay", "Răng Hàm Mặt", "routine"),
    ("Răng lung lay, tụt nướu và đau khi nhai thức ăn cứng", "Răng Hàm Mặt", "routine"),
    ("Sưng má một bên do sâu răng hàm, đau buốt kéo dài", "Răng Hàm Mặt", "routine"),
    ("Ê buốt răng khi ăn đồ nóng lạnh và có lỗ sâu trên răng hàm", "Răng Hàm Mặt", "routine"),
]


def _is_emergency(text: str) -> bool:
    if detect_red_flags(text):
        return True
    tokens = ai_service.tokenize(ai_service.normalize_vietnamese(text))
    return any(
        ai_service.contains_phrase(tokens, phrase, check_negation=True)
        for phrase in BUILT_IN_EMERGENCY
    )


def _predict_top2(model, text: str) -> tuple[list[str], bool]:
    if _is_emergency(text):
        return ["EMERGENCY"], True

    route = route_by_keywords(text)
    if route:
        return [route["specialty"]], False

    result = model.analyze(text)
    specialties = result["specialties"]
    top_prob = specialties[0]["probability"] if specialties else 0.0
    below_threshold = falls_back_to_general(top_prob, result["clinical_match_count"])
    if below_threshold:
        return ["Nội tổng quát"], False

    return [item["specialty"] for item in specialties[:2]], False


def test_benchmark_50_cases_composition():
    assert len(BENCHMARK_50_CASES) == 50
    assert sum(1 for _, _, kind in BENCHMARK_50_CASES if kind == "red_flag") == 5
    assert sum(1 for _, _, kind in BENCHMARK_50_CASES if kind == "fallback") == 5
    assert sum(1 for _, _, kind in BENCHMARK_50_CASES if kind == "routine") == 40


def test_benchmark_50_cases_meets_report_thresholds():
    model = get_ai_triage_model()

    red_flag_hits = 0
    fallback_hits = 0
    routine_top1_hits = 0
    total_top2_hits = 0

    for text, expected, kind in BENCHMARK_50_CASES:
        predicted, is_emergency = _predict_top2(model, text)
        if kind == "red_flag":
            if is_emergency:
                red_flag_hits += 1
                total_top2_hits += 1
        elif kind == "fallback":
            if not is_emergency and predicted[0] == "Nội tổng quát":
                fallback_hits += 1
                total_top2_hits += 1
        else:
            if not is_emergency and predicted and predicted[0] == expected:
                routine_top1_hits += 1
            if not is_emergency and expected in predicted[:2]:
                total_top2_hits += 1

    assert red_flag_hits == 5, f"Red Flags recall phải đạt 5/5, thực tế {red_flag_hits}/5"
    assert fallback_hits == 5, f"Fallback Nội tổng quát phải đạt 5/5, thực tế {fallback_hits}/5"
    assert routine_top1_hits >= 35, f"Top-1 chuyên khoa thường phải >= 35/40 (87.5%), thực tế {routine_top1_hits}/40"
    assert total_top2_hits >= 48, f"Top-2 toàn bộ 50 ca phải >= 48/50 (96.0%), thực tế {total_top2_hits}/50"
