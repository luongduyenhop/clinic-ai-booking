import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import { test } from 'node:test'

async function collectJsxFiles(dirPath) {
    const entries = await readdir(dirPath, { withFileTypes: true })
    const collected = []
    for (const entry of entries) {
        const fullPath = path.join(dirPath, entry.name)
        if (entry.isDirectory()) {
            collected.push(...(await collectJsxFiles(fullPath)))
        } else if (entry.name.endsWith('.jsx')) {
            collected.push(fullPath)
        }
    }
    return collected
}

test('Impeccable floor: fe/src JSX files ban sub-12px functional text utility classes', async () => {
    const srcRoot = fileURLToPath(new URL('../src', import.meta.url))
    const jsxFiles = await collectJsxFiles(srcRoot)
    const sub12Pattern = /\btext-\[(?:[1-9]|10|11)(?:\.\d+)?px\]/

    for (const filePath of jsxFiles) {
        const rel = path.relative(srcRoot, filePath)
        const content = await readFile(filePath, 'utf8')
        assert.equal(
            sub12Pattern.test(content),
            false,
            `${rel} must not use sub-12px text-[Npx] classes; use text-xs (12px) or the type scale`
        )
    }
})

const DISTILLED_ADMIN_AND_CASHIER_FILES = [
    '../src/components/cashier/CashierStatsHeader.jsx',
    '../src/components/cashier/CashierClosingTab.jsx',
    '../src/components/cashier/VoucherEditorForm.jsx',
    '../src/pages/admin/DashboardAdminPage.jsx',
    '../src/pages/admin/ComplianceAndAuditPage.jsx',
    '../src/components/admin/catalog/CatalogNavigationTabs.jsx',
    '../src/components/admin/catalog/CatalogTableView.jsx',
    '../src/components/admin/catalog/CatalogFormDetail.jsx',
    '../src/pages/admin/NewsManagementPage.jsx',
    '../src/pages/admin/TemplateManagementPage.jsx',
    '../src/pages/admin/GuideAndQaManagementPage.jsx',
    '../src/pages/admin/PatientManagementPage.jsx',
]

test('Impeccable distill and quieter: refined admin and cashier views avoid nested table boxes, shouty uppercase headings, and duplicate CTAs', async () => {
    for (const relPath of DISTILLED_ADMIN_AND_CASHIER_FILES) {
        const content = await readFile(new URL(relPath, import.meta.url), 'utf8')
        assert.ok(
            !/overflow-[xy]-auto border border-clinic-border rounded-\[6px\]/.test(content),
            `${relPath} must not nest bordered rounded table wrappers inside cards`
        )
        assert.ok(
            !/font-extrabold[^"'\n]*\buppercase\b|\buppercase\b[^"'\n]*font-extrabold/.test(content),
            `${relPath} must use sentence-case section headings instead of uppercase extrabold`
        )
    }

    const cashierHeader = await readFile(new URL('../src/components/cashier/CashierStatsHeader.jsx', import.meta.url), 'utf8')
    assert.ok(
        !cashierHeader.includes('Khóa sổ ca hôm nay'),
        'CashierStatsHeader must not duplicate the Khóa sổ ca hôm nay primary button rendered inside CashierClosingTab'
    )

    const catalogForm = await readFile(new URL('../src/components/admin/catalog/CatalogFormDetail.jsx', import.meta.url), 'utf8')
    assert.ok(
        !catalogForm.includes('>Mã chuẩn hóa<'),
        'CatalogFormDetail must not insert wrapping inline badges beside labels that misalign adjacent inputs'
    )

    const catalogTable = await readFile(new URL('../src/components/admin/catalog/CatalogTableView.jsx', import.meta.url), 'utf8')
    assert.ok(
        !catalogTable.includes('text-clinic-cta'),
        'CatalogTableView must use high-contrast text-clinic-accent-hover on selected tinted rows'
    )
})

test('Admin sidebar navigation preserves clickable leaf links without empty children arrays', async () => {
    const { getNavigationConfig } = await import('../src/utils/helpers/clinicConfigHelpers.js')
    const config = getNavigationConfig({
        navigationConfig: {
            sidebarSections: [
                {
                    id: 'pillar-executive',
                    title: 'Điều hành và thống kê',
                    menus: [
                        { id: 'dashboard', title: 'Tổng quan', icon: 'HouseLine', path: '/admin', children: [] },
                        { id: 'reports', title: 'Báo cáo thống kê', icon: 'ChartBar', path: '/admin/bao-cao' },
                    ],
                },
                { id: 'pillar-catalogs', title: 'Quản trị danh mục y tế', menus: [{ id: 'catalogs', title: 'Danh mục nền tảng', children: [] }] },
                { id: 'pillar-iam-hr', title: 'Nhân sự và phân quyền', menus: [{ id: 'patients', title: 'Hồ sơ bệnh nhân', path: '/admin/benh-nhan' }] },
                { id: 'pillar-compliance-settings', title: 'Tuân thủ và cấu hình hệ thống', menus: [{ id: 'settings', title: 'Cấu hình phòng khám', path: '/admin/cai-dat' }] },
            ],
        },
    })

    const allMenus = config.sidebarSections.flatMap((s) => s.menus)
    for (const leafId of ['dashboard', 'reports', 'patients', 'settings']) {
        const item = allMenus.find((m) => m.id === leafId)
        assert.ok(item, `Expected leaf menu ${leafId}`)
        assert.equal(item.children, undefined, `Leaf menu ${leafId} must not have an empty children array`)
        assert.ok(item.path, `Leaf menu ${leafId} must retain its navigation path`)
    }

    const defaultMenus = getNavigationConfig({}).sidebarSections.flatMap((s) => s.menus)
    for (const leafId of ['dashboard', 'reports', 'cashier-vietqr', 'patients', 'audit-logs', 'settings']) {
        const item = defaultMenus.find((m) => m.id === leafId)
        assert.ok(item && item.children === undefined, `Default leaf menu ${leafId} must remain clickable`)
    }

    const adminTemplate = await readFile(new URL('../src/layouts/AdminTemplate.jsx', import.meta.url), 'utf8')
    assert.ok(
        adminTemplate.includes('item.children.length === 0'),
        'AdminTemplate must treat empty children arrays as leaf Link items'
    )
})
