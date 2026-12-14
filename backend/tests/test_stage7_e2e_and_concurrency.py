from datetime import date
import pytest
from sqlalchemy import select

from app.core.exceptions import (
    ConflictException,
    ForbiddenException,
)
from app.models.production_models import (
    DiagnosisICD10Production,
    EncounterDiagnosisProduction,
    EncounterProduction,
    PatientAllergyProduction,
    PatientProduction,
    ServiceProduction,
    UserProduction,
)
from app.models.user import BacSi, NguoiDung, TaiKhoan, VaiTroEnum
from app.schemas.clinical import VitalsCreateRequest
from app.services.clinical.clinical_service import clinical_service


async def _create_test_staff(db, suffix):
    email = f"staff_{suffix}@clinic.local"
    user_prod = UserProduction(
        username=f"dr_{suffix}",
        hashed_password="hash_password",
        full_name=f"Bac Si Nguyen Van {suffix.upper()}",
        email=email,
        role="DOCTOR",
    )
    db.add(user_prod)
    await db.flush()

    nguoi_dung = NguoiDung(
        ho_ten=user_prod.full_name,
        email=email,
        so_dien_thoai=f"097{suffix[:7].ljust(7, '1')}",
        gioi_tinh="Nam",
    )
    db.add(nguoi_dung)
    await db.flush()

    tai_khoan = TaiKhoan(
        nguoi_dung_id=nguoi_dung.id,
        email=nguoi_dung.email,
        mat_khau_hash="hash_password",
        vai_tro=VaiTroEnum.BAC_SI.value,
        is_active=True,
    )
    db.add(tai_khoan)
    await db.flush()

    bac_si = BacSi(
        nguoi_dung_id=nguoi_dung.id,
        hoc_vi="Bác sĩ",
        chung_chi_hanh_nghe=f"CCHN-{suffix.upper()}",
        is_active=True,
    )
    db.add(bac_si)
    await db.flush()

    return user_prod, tai_khoan


async def _get_or_create_icd10(db, code, name_vi):
    stmt = select(DiagnosisICD10Production).where(DiagnosisICD10Production.code == code)
    icd = (await db.execute(stmt)).scalar_one_or_none()
    if not icd:
        icd = DiagnosisICD10Production(
            code=code,
            chapter_code="X",
            name_vi=name_vi,
            is_active=True,
        )
        db.add(icd)
        await db.flush()
    return icd


async def _get_or_create_service(db, code, name, category, price, department):
    stmt = select(ServiceProduction).where(ServiceProduction.service_code == code)
    svc = (await db.execute(stmt)).scalar_one_or_none()
    if not svc:
        svc = ServiceProduction(
            service_code=code,
            service_name=name,
            category=category,
            unit_price=price,
            department=department,
            is_active=True,
        )
        db.add(svc)
        await db.flush()
    return svc


@pytest.mark.asyncio
async def test_stage7_emr_immutability_and_tamper_proofing(db_session):
    doctor_prod, doctor_user = await _create_test_staff(db_session, "lock03")

    patient = PatientProduction(
        patient_code="BN-LOCK-003",
        full_name="VU THI LOAN",
        date_of_birth=date(1993, 2, 14),
        gender="FEMALE",
        phone_number="0944556677",
        address="Dong Da, Ha Noi",
    )
    db_session.add(patient)
    await db_session.flush()

    encounter = EncounterProduction(
        encounter_code="ENC-LOCK-003",
        patient_id=patient.id,
        doctor_id=doctor_prod.id,
        queue_number=1,
        clinic_room_number="PK-105",
        status="IN_CONSULTATION",
        chief_complaint="Đau lưng mãn tính",
    )
    db_session.add(encounter)
    await db_session.flush()

    icd_m54 = await _get_or_create_icd10(db_session, "M54.5", "Đau lưng vùng thắt lưng")
    db_session.add(
        EncounterDiagnosisProduction(
            encounter_id=encounter.id,
            icd10_code=icd_m54.code,
            is_primary=True,
            clinical_notes="Hội chứng đau cột sống thắt lưng",
        )
    )
    await db_session.flush()

    seal_res = await clinical_service.seal_and_sign_encounter(
        encounter.id, doctor_user, db_session
    )
    assert seal_res.status == "COMPLETED_LOCKED"
    assert seal_res.is_locked is True
    assert len(seal_res.record_hash) == 64

    with pytest.raises(ConflictException) as exc_info:
        await clinical_service.seal_and_sign_encounter(
            encounter.id, doctor_user, db_session
        )
    assert "đã được ký số" in str(exc_info.value)

    tamper_vitals = VitalsCreateRequest(
        systolic_bp=120.0,
        diastolic_bp=80.0,
        heart_rate=72.0,
        body_temperature=36.8,
    )
    with pytest.raises(ForbiddenException) as exc_info:
        await clinical_service.record_encounter_vitals(
            encounter.id, tamper_vitals, doctor_user, db_session
        )
    assert "Invariant EMR-1" in str(exc_info.value)


@pytest.mark.asyncio
async def test_stage7_drug_allergy_interception_in_e2e_flow(db_session):
    patient = PatientProduction(
        patient_code="BN-ALLERGY-STAGE7",
        full_name="PHAM VAN ALLERGY",
        date_of_birth=date(1989, 8, 18),
        gender="MALE",
        phone_number="0912999888",
        address="Hai Duong",
    )
    db_session.add(patient)
    await db_session.flush()

    allergy = PatientAllergyProduction(
        patient_id=patient.id,
        active_ingredient_name="Amoxicillin",
        allergy_type="DRUG",
        severity="SEVERE",
        reaction_description="Sốc phản vệ độ 2",
    )
    db_session.add(allergy)
    await db_session.commit()

    check_conflict = await clinical_service.check_drug_allergy_conflict(
        patient.id, "Amoxicillin 500mg (Augmentin)", db_session
    )
    assert check_conflict.has_conflict is True
    assert check_conflict.is_blocked is True
    assert "Amoxicillin" in check_conflict.details

    check_safe = await clinical_service.check_drug_allergy_conflict(
        patient.id, "Paracetamol 500mg", db_session
    )
    assert check_safe.has_conflict is False
    assert check_safe.is_blocked is False
