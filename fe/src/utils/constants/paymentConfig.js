const viteEnv = import.meta.env ?? {}

export const PLACEHOLDER_BANK_ACCOUNT = '0901234567'
export const SEPAY_QR_BASE_URL = 'https://qr.sepay.vn/img'
export const VIETQR_IMG_BASE_URL = 'https://img.vietqr.io/image'

export const DEFAULT_BANK_BIN = viteEnv.VITE_SEPAY_BANK_BIN || ''
export const DEFAULT_BANK_NAME = viteEnv.VITE_SEPAY_BANK_NAME || ''
export const DEFAULT_ACCOUNT_NUMBER = viteEnv.VITE_SEPAY_ACCOUNT_NUMBER || PLACEHOLDER_BANK_ACCOUNT
export const DEFAULT_ACCOUNT_NAME = viteEnv.VITE_SEPAY_ACCOUNT_NAME || ''
export const ENV_ACCOUNT_NAME = viteEnv.VITE_SEPAY_ACCOUNT_NAME || ''

export const SUPPORTED_VIETQR_BANKS = [
    { bin: '546034', sepayCode: 'CAKE', shortName: 'CAKE', fullName: 'CAKE by VPBank', aliases: ['cake'] },
    { bin: '963388', sepayCode: 'TIMO', shortName: 'Timo', fullName: 'Timo by BVBank', aliases: ['timo'] },
    { bin: '970436', sepayCode: 'Vietcombank', shortName: 'Vietcombank', fullName: 'Vietcombank (Ngoại thương)', aliases: ['vietcombank', 'ngoai thuong', 'vcb'] },
    { bin: '970415', sepayCode: 'VietinBank', shortName: 'VietinBank', fullName: 'VietinBank (Công thương)', aliases: ['vietinbank', 'cong thuong', 'ctg'] },
    { bin: '970418', sepayCode: 'BIDV', shortName: 'BIDV', fullName: 'BIDV (Đầu tư và Phát triển)', aliases: ['bidv', 'dau tu va phat trien'] },
    { bin: '970405', sepayCode: 'Agribank', shortName: 'Agribank', fullName: 'Agribank (Nông nghiệp)', aliases: ['agribank', 'vbard', 'nong nghiep'] },
    { bin: '970422', sepayCode: 'MBBank', shortName: 'MBBank', fullName: 'MBBank (Quân Đội)', aliases: ['mbbank', 'mb bank', 'quan doi', 'mb'] },
    { bin: '970407', sepayCode: 'Techcombank', shortName: 'Techcombank', fullName: 'Techcombank (Kỹ thương)', aliases: ['techcombank', 'ky thuong', 'tcb'] },
    { bin: '970416', sepayCode: 'ACB', shortName: 'ACB', fullName: 'ACB (Á Châu)', aliases: ['acb', 'a chau'] },
    { bin: '970432', sepayCode: 'VPBank', shortName: 'VPBank', fullName: 'VPBank (Việt Nam Thịnh Vượng)', aliases: ['vpbank', 'viet nam thinh vuong'] },
    { bin: '970423', sepayCode: 'TPBank', shortName: 'TPBank', fullName: 'TPBank (Tiên Phong)', aliases: ['tpbank', 'tien phong'] },
    { bin: '970403', sepayCode: 'Sacombank', shortName: 'Sacombank', fullName: 'Sacombank (Sài Gòn Thương Tín)', aliases: ['sacombank', 'sai gon thuong tin', 'stb'] },
    { bin: '970437', sepayCode: 'HDBank', shortName: 'HDBank', fullName: 'HDBank (Phát triển TP.HCM)', aliases: ['hdbank'] },
    { bin: '970441', sepayCode: 'VIB', shortName: 'VIB', fullName: 'VIB (Quốc Tế)', aliases: ['vib', 'quoc te'] },
    { bin: '970448', sepayCode: 'OCB', shortName: 'OCB', fullName: 'OCB (Phương Đông)', aliases: ['ocb', 'phuong dong'] },
    { bin: '970426', sepayCode: 'MSB', shortName: 'MSB', fullName: 'MSB (Hàng Hải)', aliases: ['msb', 'hang hai', 'maritime'] },
    { bin: '970443', sepayCode: 'SHB', shortName: 'SHB', fullName: 'SHB (Sài Gòn - Hà Nội)', aliases: ['shb', 'sai gon ha noi'] },
    { bin: '970431', sepayCode: 'Eximbank', shortName: 'Eximbank', fullName: 'Eximbank (Xuất Nhập Khẩu)', aliases: ['eximbank', 'xuat nhap khau', 'eib'] },
    { bin: '970440', sepayCode: 'SeABank', shortName: 'SeABank', fullName: 'SeABank (Đông Nam Á)', aliases: ['seabank', 'dong nam a'] },
    { bin: '970428', sepayCode: 'NamABank', shortName: 'NamABank', fullName: 'NamABank (Nam Á)', aliases: ['namabank', 'nam a'] },
    { bin: '970449', sepayCode: 'LPBank', shortName: 'LPBank', fullName: 'LPBank (Lộc Phát / Liên Việt)', aliases: ['lpbank', 'lienvietpostbank', 'loc phat'] },
    { bin: '970454', sepayCode: 'BVBank', shortName: 'BVBank', fullName: 'BVBank (Bản Việt)', aliases: ['bvbank', 'ban viet', 'vietcapital'] },
]

function normalizeBankLookupText(value) {
    return String(value || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[đĐ]/g, 'd')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ')
        .trim()
}

export function findSupportedBankByName(bankName) {
    const normalized = normalizeBankLookupText(bankName)
    if (!normalized) return null
    for (const bank of SUPPORTED_VIETQR_BANKS) {
        for (const alias of bank.aliases) {
            const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
            if (new RegExp(`(?:^| )${escaped}(?: |$)`).test(normalized)) {
                return bank
            }
        }
    }
    return null
}

export function findSupportedBankByBin(bankBin) {
    const cleaned = String(bankBin || '').trim()
    if (!cleaned) return null
    return SUPPORTED_VIETQR_BANKS.find((bank) => bank.bin === cleaned) || null
}

export function resolveSepayBankCode(bankName) {
    return findSupportedBankByName(bankName)?.sepayCode || ''
}

export function resolveVietQrBankBin(bankName) {
    return findSupportedBankByName(bankName)?.bin || ''
}

export function validateBankQrConfig({ bankBin = '', bankName = '', accountNumber = '' } = {}) {
    const cleanedAccount = String(accountNumber || '').trim()
    if (!cleanedAccount || cleanedAccount === PLACEHOLDER_BANK_ACCOUNT || !/^[A-Za-z0-9]{4,30}$/.test(cleanedAccount)) {
        return {
            isValid: false,
            effectiveBankBin: '',
            effectiveSepayCode: '',
            reason: 'PLACEHOLDER_OR_MISSING_ACCOUNT',
            message: 'Chưa cấu hình tài khoản ngân hàng nhận tiền hợp lệ. Vui lòng thiết lập trong Cài đặt phòng khám hoặc chuyển sang thu tiền mặt.',
        }
    }

    const cleanedBankName = String(bankName || '').trim()
    const cleanedBin = String(bankBin || '').trim() || String(DEFAULT_BANK_BIN || '').trim()
    const matchedByName = findSupportedBankByName(cleanedBankName)
    const matchedByBin = findSupportedBankByBin(cleanedBin)

    if (!cleanedBankName && !cleanedBin) {
        return {
            isValid: false,
            effectiveBankBin: '',
            effectiveSepayCode: '',
            reason: 'MISSING_BANK_NAME',
            message: 'Chưa cấu hình ngân hàng thụ hưởng VietQR. Vui lòng chọn ngân hàng hợp lệ trong Cài đặt phòng khám hoặc thu tiền mặt.',
        }
    }

    if (cleanedBin && !matchedByBin) {
        return {
            isValid: false,
            effectiveBankBin: '',
            effectiveSepayCode: '',
            reason: 'INVALID_BANK_BIN',
            message: `Mã BIN ngân hàng "${cleanedBin}" không nằm trong danh sách NAPAS được hỗ trợ. Vui lòng cập nhật lại trong Cài đặt phòng khám.`,
        }
    }

    if (matchedByName && matchedByBin && matchedByName.bin !== matchedByBin.bin) {
        return {
            isValid: false,
            effectiveBankBin: '',
            effectiveSepayCode: '',
            reason: 'BANK_BIN_MISMATCH',
            message: `Cấu hình ngân hàng "${cleanedBankName}" không khớp với mã BIN ${matchedByBin.bin} (${matchedByBin.shortName}). Vui lòng kiểm tra và lưu lại trong Cài đặt phòng khám.`,
        }
    }

    const effectiveBank = matchedByBin || matchedByName
    if (!effectiveBank) {
        return {
            isValid: false,
            effectiveBankBin: '',
            effectiveSepayCode: '',
            reason: 'UNSUPPORTED_BANK',
            message: `Không xác định được mã BIN NAPAS cho ngân hàng "${cleanedBankName}". Vui lòng chọn đúng ngân hàng Việt Nam trong Cài đặt phòng khám (ví dụ: Vietcombank, MBBank, Techcombank, BIDV, ACB...) hoặc chuyển sang Tiền mặt.`,
        }
    }

    return {
        isValid: true,
        effectiveBankBin: effectiveBank.bin,
        effectiveSepayCode: effectiveBank.sepayCode,
        reason: null,
        message: '',
    }
}

export function buildSepayQrUrl({ accountNumber, bankName, bankBin = '', amount, transferContent }) {
    const sepayBank = resolveSepayBankCode(bankName) || findSupportedBankByBin(bankBin)?.sepayCode || ''
    if (!sepayBank || !accountNumber) return ''
    return `${SEPAY_QR_BASE_URL}?acc=${encodeURIComponent(accountNumber)}&bank=${encodeURIComponent(sepayBank)}&amount=${amount}&des=${encodeURIComponent(
        transferContent
    )}&template=compact`
}

export function buildVietQrUrl({ bankBin, accountNumber, amount, transferContent, accountName }) {
    if (!bankBin || !accountNumber) return ''
    return `${VIETQR_IMG_BASE_URL}/${encodeURIComponent(bankBin)}-${encodeURIComponent(accountNumber)}-compact2.png?amount=${amount}&addInfo=${encodeURIComponent(
        transferContent
    )}&accountName=${encodeURIComponent(accountName || '')}`
}
