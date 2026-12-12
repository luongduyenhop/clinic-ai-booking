import React from 'react'
import { Dropdown } from 'antd'
import { ClinicIcon } from '../../common/ClinicIcon'
import { EXAM_STEPS } from './examHelpers'

export default function ExamActionBar({
    step,
    locked,
    formikValues,
    encounter,
    onPrevStep,
    onNextStep,
    onComplete,
    onQuickCopyZaloText,
    onPrintPrescription,
    onPrintMedicalRecord,
    onOpenPrintModal,
}) {
    const diagnosesCount = (formikValues.danh_sach_chan_doan || []).length
    const medsCount = (formikValues.danh_sach_thuoc || []).length
    const ordersCount = (encounter?.danh_sach_chi_dinh || []).filter(
        (order) => order.trang_thai !== 'da_huy'
    ).length

    const printMenuItems = [
        {
            key: 'print-rx',
            label: 'In đơn thuốc',
            icon: <ClinicIcon name="Printer" size={14} />,
            onClick: () => (onPrintPrescription || onOpenPrintModal)?.(),
        },
        {
            key: 'print-emr',
            label: 'In phiếu khám và bệnh án',
            icon: <ClinicIcon name="FileText" size={14} />,
            onClick: () => (onPrintMedicalRecord || onOpenPrintModal)?.(),
        },
        {
            key: 'copy-zalo',
            label: 'Sao chép gửi Zalo / SMS',
            icon: <ClinicIcon name="Copy" size={14} />,
            onClick: () => onQuickCopyZaloText?.(),
        },
    ]

    return (
        <div className="border-t border-clinic-border bg-clinic-surface px-4 py-2.5 flex flex-wrap items-center justify-between gap-2.5 rounded-b-md">
            <div className="flex items-center gap-2">
                <span className="text-caption font-semibold text-clinic-navy tabular-nums">
                    ICD-10: {diagnosesCount} · Thuốc: {medsCount} · CLS: {ordersCount}
                </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
                <Dropdown menu={{ items: printMenuItems }} trigger={['click']} placement="topRight">
                    <button
                        type="button"
                        className="medpro-btn-outline rounded-md px-3 py-1.5 text-caption font-semibold cursor-pointer inline-flex items-center gap-1.5"
                    >
                        <ClinicIcon name="Printer" size={14} />
                        <span>In và chia sẻ</span>
                        <ClinicIcon name="CaretDown" size={12} />
                    </button>
                </Dropdown>

                {step > 1 && (
                    <button
                        type="button"
                        onClick={onPrevStep}
                        className="medpro-btn-outline rounded-md px-3.5 py-1.5 text-caption font-semibold cursor-pointer"
                    >
                        <ClinicIcon name="ArrowLeft" size={14} />
                        <span>Quay lại</span>
                    </button>
                )}

                {step < 4 && (
                    <button
                        type="button"
                        onClick={onNextStep}
                        className="medpro-btn-primary rounded-md px-3.5 py-1.5 text-caption font-semibold cursor-pointer"
                    >
                        <span>Tiếp theo: {EXAM_STEPS[step]}</span>
                        <ClinicIcon name="ArrowRight" size={14} />
                    </button>
                )}

                {!locked && step === 4 && (
                    <button
                        type="button"
                        onClick={onComplete}
                        className="medpro-btn-primary rounded-md px-3.5 py-1.5 text-caption font-semibold cursor-pointer"
                        title="Hoàn tất khám và khóa bệnh án"
                    >
                        <ClinicIcon name="LockKey" size={14} />
                        <span>Hoàn tất và khóa bệnh án</span>
                    </button>
                )}
            </div>
        </div>
    )
}
