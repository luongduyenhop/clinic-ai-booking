import { Modal } from 'antd'
import { ExclamationCircleOutlined } from '../../common/ClinicIcon'

export function openWaitlistConfirmDialog({ errMsg, onConfirm }) {
    Modal.confirm({
        title: 'Ca khám / Bác sĩ đã hết lượt tiếp nhận!',
        icon: <ExclamationCircleOutlined className="text-clinic-warning" />,
        content: (
            <div className="space-y-2 text-xs text-clinic-text-secondary">
                <p>{errMsg}</p>
                <p className="font-semibold text-clinic-navy">
                    Bạn có muốn ghi danh người bệnh vào <strong>Danh sách chờ (Waitlist)</strong> không?
                </p>
                <p className="text-[11px] text-clinic-text-secondary">
                    Hệ thống sẽ cấp mã số chờ (WAIT-xx). Khi có lịch hủy hoặc bác sĩ trống chỗ, người bệnh sẽ được ưu tiên giữ slot và tiếp nhận ngay.
                </p>
            </div>
        ),
        okText: 'Ghi danh vào Danh sách chờ',
        cancelText: 'Hủy bỏ',
        okButtonProps: { className: 'medpro-btn-amber font-bold' },
        onOk: onConfirm,
    })
}
