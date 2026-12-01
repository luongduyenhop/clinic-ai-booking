import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const FE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const FE_SRC_DIR = path.join(FE_ROOT, 'src')

const ALLOWLIST_PLACEHOLDER_BANK_FILES = new Set([
    'src/components/common/ReceiptModal.jsx',
    'src/components/common/VietQrModal.jsx',
    'src/utils/helpers/cashierInvoiceHelpers.js',
])

const ALLOWLIST_SEPAY_URL_FILES = new Set([
    'src/components/common/ReceiptModal.jsx',
    'src/components/common/VietQrModal.jsx',
])

const ALLOWLIST_VIETQR_URL_FILES = new Set([
    'src/components/common/VietQrModal.jsx',
])

const ALLOWLIST_COMMENTED_FILES = new Set([
    'src/hooks/useDoctorShortcuts.js',
    'src/main.jsx',
    'src/redux/slices/admin/adminSlice.js',
    'src/utils/constants/clinicalTemplates.js',
    'src/utils/helpers/mergeImages.js',
    'src/utils/route/portalAccess.js',
    'src/utils/route/ProtectedRoute.jsx',
])

const MAX_FE_COMMENT_LINES = 12

const SLASH_SLASH = String.fromCharCode(47, 47)
const SLASH_STAR = String.fromCharCode(47, 42)
const JSX_COMMENT_START = `{${SLASH_STAR}`

function walkJsFiles(directory) {
    const entries = fs.readdirSync(directory, { withFileTypes: true })
    const collected = []
    for (const entry of entries) {
        const fullPath = path.join(directory, entry.name)
        if (entry.isDirectory()) {
            collected.push(...walkJsFiles(fullPath))
        } else if (/\.(js|jsx)$/.test(entry.name)) {
            collected.push(fullPath)
        }
    }
    return collected.sort()
}

function toFeRelativePath(fullPath) {
    return path.relative(FE_ROOT, fullPath).replaceAll('\\', '/')
}

test('FE should not spread hardcoded placeholder bank account or payment QR URLs outside allowlist', () => {
    const files = walkJsFiles(FE_SRC_DIR)

    const placeholderFiles = []
    const sepayUrlFiles = []
    const vietQrUrlFiles = []

    for (const filePath of files) {
        const rel = toFeRelativePath(filePath)
        const content = fs.readFileSync(filePath, 'utf8')
        if (content.includes('0901234567') && !ALLOWLIST_PLACEHOLDER_BANK_FILES.has(rel)) {
            placeholderFiles.push(rel)
        }
        if (content.includes('qr.sepay.vn') && !ALLOWLIST_SEPAY_URL_FILES.has(rel)) {
            sepayUrlFiles.push(rel)
        }
        if (content.includes('img.vietqr.io') && !ALLOWLIST_VIETQR_URL_FILES.has(rel)) {
            vietQrUrlFiles.push(rel)
        }
    }

    assert.deepEqual(placeholderFiles, [], `Không hardcode 0901234567 ngoài config: ${placeholderFiles.join(', ')}`)
    assert.deepEqual(sepayUrlFiles, [], `Không hardcode URL SePay ngoài config: ${sepayUrlFiles.join(', ')}`)
    assert.deepEqual(vietQrUrlFiles, [], `Không hardcode URL VietQR ngoài config: ${vietQrUrlFiles.join(', ')}`)
})

test('FE should not introduce new commented source files above Ratchet baseline', () => {
    const files = walkJsFiles(FE_SRC_DIR)
    const unexpectedCommentedFiles = []
    let totalCommentLines = 0

    for (const filePath of files) {
        const rel = toFeRelativePath(filePath)
        const withoutUrls = fs.readFileSync(filePath, 'utf8').replace(/https?:\/\/[^\s'"`]+/g, '')
        const commentLines = withoutUrls
            .split(/\r?\n/)
            .filter((line) => {
                const trimmed = line.trim()
                return (
                    trimmed.startsWith(SLASH_SLASH) ||
                    trimmed.startsWith(SLASH_STAR) ||
                    trimmed.startsWith(JSX_COMMENT_START)
                )
            }).length
        if (commentLines > 0) {
            totalCommentLines += commentLines
            if (!ALLOWLIST_COMMENTED_FILES.has(rel)) {
                unexpectedCommentedFiles.push(`${rel} (${commentLines})`)
            }
        }
    }

    assert.deepEqual(
        unexpectedCommentedFiles,
        [],
        `Không thêm comment mới ở file FE ngoài whitelist: ${unexpectedCommentedFiles.join(', ')}`
    )
    assert.ok(
        totalCommentLines <= MAX_FE_COMMENT_LINES,
        `Tổng số dòng comment FE vượt trần Ratchet (${totalCommentLines} > ${MAX_FE_COMMENT_LINES})`
    )
})
