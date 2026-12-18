import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { formatDateTime } from '../src/utils/helpers/formatDate.js'
import {
    countQueueTab,
    filterAndSortQueueTickets,
    findActiveExamTicket,
} from '../src/components/doctor/exam/examHelpers.js'

test('PJ2026-341: auto-save timestamp keeps full date and removes .slice(-8) truncation', async () => {
    const formatted = formatDateTime('2026-12-12T17:50:00+07:00')
    assert.match(formatted, /12\/12\/2026/)
    assert.match(formatted, /\d{2}:\d{2}/)

    const [bannerSrc, headerBarSrc] = await Promise.all([
        readFile(new URL('../src/components/doctor/exam/PatientBanner.jsx', import.meta.url), 'utf8'),
        readFile(new URL('../src/components/doctor/exam/WorkstationHeaderBar.jsx', import.meta.url), 'utf8'),
    ])
    assert.ok(!bannerSrc.includes('.slice(-8)'))
    assert.ok(bannerSrc.includes('Đã lưu ${formatDateTime(savedAt)}'))
    assert.ok(!headerBarSrc.includes('.slice(-8)'))
    assert.ok(headerBarSrc.includes('Đã lưu nháp ${formatDateTime(savedAt)}'))
})

test('PJ2026-341: calling waiting patient into exam drops Chờ khám count to 0 and pins Đang khám ticket', () => {
    const waitingTicket = {
        ticket_id: 10,
        encounter_id: 'ticket-10',
        so_thu_tu_kham: '01',
        ten_benh_nhan: 'Nguyễn Văn A',
        trang_thai: 'cho_kham',
        muc_do_uu_tien: 5,
    }

    assert.equal(countQueueTab([waitingTicket], 'cho_kham'), 1)
    assert.equal(filterAndSortQueueTickets([waitingTicket], 'cho_kham').length, 1)
    assert.equal(findActiveExamTicket([waitingTicket]), null)

    const examiningTicket = {
        ...waitingTicket,
        trang_thai: 'dang_kham',
        ghi_chu: 'Đang khám',
    }

    assert.equal(countQueueTab([examiningTicket], 'cho_kham'), 0)
    assert.equal(countQueueTab([examiningTicket], 'co_ket_qua'), 0)
    assert.equal(countQueueTab([examiningTicket], 'tam_hoan'), 0)
    assert.equal(countQueueTab([examiningTicket], 'da_kham'), 0)
    assert.equal(filterAndSortQueueTickets([examiningTicket], 'cho_kham').length, 0)
    assert.equal(findActiveExamTicket([examiningTicket])?.ticket_id, 10)
})

test('PJ2026-341: queue helpers sort mixed queue statuses cleanly without double counting dang_kham', () => {
    const queue = [
        { ticket_id: 1, trang_thai: 'dang_kham', muc_do_uu_tien: 3, so_thu_tu_kham: '01', ghi_chu: '⭐ CÓ KQ CLS: Đã có kết quả' },
        { ticket_id: 2, trang_thai: 'cho_kham', muc_do_uu_tien: 5, so_thu_tu_kham: '04' },
        { ticket_id: 3, trang_thai: 'cho_kham', muc_do_uu_tien: 2, so_thu_tu_kham: '03' },
        { ticket_id: 4, trang_thai: 'co_ket_qua_cls', muc_do_uu_tien: 4, so_thu_tu_kham: '02' },
        { ticket_id: 5, trang_thai: 'tam_hoan', muc_do_uu_tien: 5, so_thu_tu_kham: '05' },
        { ticket_id: 6, trang_thai: 'da_kham', muc_do_uu_tien: 5, so_thu_tu_kham: '06' },
    ]

    assert.equal(countQueueTab(queue, 'cho_kham'), 2)
    assert.equal(countQueueTab(queue, 'co_ket_qua'), 1)
    assert.equal(countQueueTab(queue, 'tam_hoan'), 1)
    assert.equal(countQueueTab(queue, 'da_kham'), 1)
    assert.deepEqual(
        filterAndSortQueueTickets(queue, 'cho_kham').map((t) => t.ticket_id),
        [3, 2],
    )
    assert.equal(findActiveExamTicket(queue)?.ticket_id, 1)
})

test('PJ2026-341: QueuePanel removes 5-tier subtitle, pins active exam card, and WorkstationEmptyState syncs waitingCount', async () => {
    const [queuePanelSrc, emptyStateSrc] = await Promise.all([
        readFile(new URL('../src/components/doctor/exam/QueuePanel.jsx', import.meta.url), 'utf8'),
        readFile(new URL('../src/components/doctor/exam/WorkstationEmptyState.jsx', import.meta.url), 'utf8'),
    ])

    assert.ok(!queuePanelSrc.includes('Phân luồng 5 bậc ưu tiên'))
    assert.ok(queuePanelSrc.includes('findActiveExamTicket'))
    assert.ok(queuePanelSrc.includes('countQueueTab'))
    assert.ok(queuePanelSrc.includes('pinnedExamTicket'))
    assert.ok(emptyStateSrc.includes("countQueueTab(queue, 'cho_kham')"))
})
