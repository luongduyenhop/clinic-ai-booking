const viteEnv = import.meta.env ?? {}

export const PLACEHOLDER_BANK_ACCOUNT = '0901234567'
export const SEPAY_QR_BASE_URL = 'https://qr.sepay.vn/img'
export const VIETQR_IMG_BASE_URL = 'https://img.vietqr.io/image'

export const DEFAULT_BANK_BIN = viteEnv.VITE_SEPAY_BANK_BIN || '970422'
export const DEFAULT_BANK_NAME = viteEnv.VITE_SEPAY_BANK_NAME || 'MBBank (Ngân hàng TMCP Quân Đội)'
export const DEFAULT_ACCOUNT_NUMBER = viteEnv.VITE_SEPAY_ACCOUNT_NUMBER || PLACEHOLDER_BANK_ACCOUNT
export const DEFAULT_ACCOUNT_NAME = viteEnv.VITE_SEPAY_ACCOUNT_NAME || 'PHONG KHAM DA KHOA HA NOI'
export const ENV_ACCOUNT_NAME = viteEnv.VITE_SEPAY_ACCOUNT_NAME || ''

export function resolveSepayBankCode(bankName) {
    const normalized = String(bankName || '').toLowerCase()
    if (normalized.includes('vietcombank') || normalized.includes('vcb')) return 'Vietcombank'
    if (normalized.includes('techcombank') || normalized.includes('tcb')) return 'Techcombank'
    if (normalized.includes('vietinbank') || normalized.includes('ctg')) return 'VietinBank'
    if (normalized.includes('bidv')) return 'BIDV'
    if (normalized.includes('acb')) return 'ACB'
    if (normalized.includes('tpbank')) return 'TPBank'
    if (normalized.includes('vpbank')) return 'VPBank'
    return 'MBBank'
}

export function buildSepayQrUrl({ accountNumber, bankName, amount, transferContent }) {
    const sepayBank = resolveSepayBankCode(bankName)
    return `${SEPAY_QR_BASE_URL}?acc=${accountNumber}&bank=${sepayBank}&amount=${amount}&des=${encodeURIComponent(
        transferContent
    )}&template=compact`
}

export function buildVietQrUrl({ bankBin, accountNumber, amount, transferContent, accountName }) {
    return `${VIETQR_IMG_BASE_URL}/${bankBin}-${accountNumber}-compact2.png?amount=${amount}&addInfo=${encodeURIComponent(
        transferContent
    )}&accountName=${encodeURIComponent(accountName)}`
}
