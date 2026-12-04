export const SIDEBAR_ICON_SIZE = 18

export const sidebarAsideClass = (isCollapsed) =>
    `h-screen h-[100dvh] sticky top-0 z-40 flex flex-col shrink-0 overflow-hidden select-none bg-clinic-chrome text-clinic-on-chrome transition-[width] duration-200 ease-out ${
        isCollapsed ? 'w-16' : 'w-62'
    }`

export const SIDEBAR_BRAND_ROW = 'h-14 px-3 flex items-center shrink-0 border-b border-[color:var(--clinic-nav-divider)]'

export const SIDEBAR_BRAND_LINK = 'flex items-center gap-3 min-w-0 rounded-md'

export const SIDEBAR_BRAND_MARK = 'w-8 h-8 rounded-md bg-clinic-accent text-clinic-on-chrome flex items-center justify-center shrink-0'

export const SIDEBAR_BRAND_TITLE = 'text-label font-semibold text-clinic-on-chrome truncate'

export const SIDEBAR_BRAND_SUBTITLE = 'text-caption text-clinic-on-chrome-muted truncate'

export const SIDEBAR_NAV = 'flex-1 overflow-y-auto no-scrollbar px-2 py-3 space-y-4'

export const SIDEBAR_SECTION = 'space-y-0.5'

export const SIDEBAR_SECTION_LABEL = 'px-3 pb-1 text-caption text-clinic-on-chrome-subtle truncate'

export const SIDEBAR_SECTION_DIVIDER = 'mx-3 mb-2 border-t border-[color:var(--clinic-nav-divider)]'

const ITEM_BASE =
    'relative flex items-center gap-3 rounded-md text-label transition-colors duration-150 ease-out'

const ITEM_ACTIVE =
    'bg-[color:var(--clinic-nav-active)] text-clinic-on-chrome before:absolute before:left-0 before:top-2 before:bottom-2 before:w-0.5 before:rounded-full before:bg-clinic-on-chrome'

const ITEM_IDLE =
    'font-normal text-clinic-on-chrome-muted hover:bg-[color:var(--clinic-nav-hover)] hover:text-clinic-on-chrome'

export const sidebarItemClass = (active, isCollapsed = false) =>
    `${ITEM_BASE} h-9 ${isCollapsed ? 'justify-center px-0' : 'px-3'} ${active ? `${ITEM_ACTIVE} font-medium` : ITEM_IDLE}`

export const sidebarGroupClass = (active, isCollapsed = false) =>
    `${ITEM_BASE} w-full h-9 justify-between cursor-pointer ${isCollapsed ? 'px-0 justify-center' : 'px-3'} ${
        active ? 'text-clinic-on-chrome font-medium' : ITEM_IDLE
    }`

export const SIDEBAR_SUBLIST = 'ml-5 pl-2 py-0.5 space-y-0.5 border-l border-[color:var(--clinic-nav-divider)]'

export const sidebarSubItemClass = (active) =>
    `${ITEM_BASE} h-8 px-3 ${active ? `${ITEM_ACTIVE} font-medium` : ITEM_IDLE}`

export const SIDEBAR_ITEM_LABEL = 'flex-1 flex items-center justify-between gap-2 min-w-0'

export const SIDEBAR_BADGE =
    'text-caption font-medium px-1.5 rounded-sm shrink-0 tabular-nums bg-[color:var(--clinic-nav-active)] text-clinic-on-chrome'

export const SIDEBAR_BADGE_DANGER =
    'text-caption font-medium px-1.5 rounded-sm shrink-0 tabular-nums bg-clinic-danger text-clinic-on-chrome'

export const SIDEBAR_FOOTER =
    'p-2 shrink-0 space-y-1 border-t border-[color:var(--clinic-nav-divider)] text-caption text-clinic-on-chrome-muted'

export const SIDEBAR_FOOTER_BUTTON =
    'w-full h-8 flex items-center justify-center gap-2 rounded-md text-label text-clinic-on-chrome-muted hover:bg-[color:var(--clinic-nav-hover)] hover:text-clinic-on-chrome transition-colors duration-150 cursor-pointer'

export const SIDEBAR_FOOTER_ROW = 'flex items-center justify-between gap-2 px-3 h-7'

export const SIDEBAR_STATUS = 'inline-flex items-center gap-1.5 text-clinic-on-chrome'

export const SIDEBAR_STATUS_DOT = 'w-1.5 h-1.5 rounded-full bg-clinic-success-border shrink-0'

export const WORKBENCH_HEADER =
    'h-14 bg-clinic-surface border-b border-clinic-border px-4 sm:px-6 flex items-center justify-between gap-4 shrink-0 sticky top-0 z-30 select-none'

export const WORKBENCH_TITLE = 'text-heading text-clinic-text truncate'

export const WORKBENCH_MAIN = 'flex-1 p-4 sm:p-6 overflow-y-auto bg-clinic-canvas'

export const HEADER_CHIP =
    'items-center gap-1.5 h-7 px-2.5 rounded-md bg-clinic-surface-subtle border border-clinic-border text-label text-clinic-text-secondary whitespace-nowrap shrink-0'

export const HEADER_AVATAR =
    'w-8 h-8 rounded-full bg-clinic-surface-subtle border border-clinic-border text-clinic-text-secondary text-caption font-semibold flex items-center justify-center shrink-0'

const HEADER_ICON_BUTTON_BASE =
    'relative inline-flex items-center justify-center w-9 h-9 rounded-md text-clinic-text-secondary transition-colors duration-150 cursor-pointer disabled:cursor-not-allowed disabled:text-clinic-text-placeholder'

export const HEADER_ICON_BUTTON = `${HEADER_ICON_BUTTON_BASE} hover:bg-clinic-surface-subtle hover:text-clinic-text`

export const HEADER_ICON_BUTTON_DANGER = `${HEADER_ICON_BUTTON_BASE} hover:bg-clinic-danger-bg hover:text-clinic-danger`

export const headerToggleClass = (open) =>
    `inline-flex items-center gap-1.5 h-9 px-3 rounded-md border text-label transition-colors duration-150 cursor-pointer whitespace-nowrap ${
        open
            ? 'bg-clinic-accent-subtle border-clinic-accent text-clinic-accent-hover'
            : 'bg-clinic-surface border-clinic-border-strong text-clinic-text hover:bg-clinic-surface-subtle'
    }`

export const headerIconToggleClass = (open) =>
    `relative inline-flex items-center justify-center w-9 h-9 rounded-md transition-colors duration-150 cursor-pointer ${
        open
            ? 'bg-clinic-accent-subtle text-clinic-accent-hover'
            : 'text-clinic-text-secondary hover:bg-clinic-surface-subtle hover:text-clinic-text'
    }`

export const HEADER_MENU_PANEL =
    'absolute right-0 top-full mt-2 bg-clinic-surface rounded-lg border border-clinic-border shadow-overlay py-1 z-50 origin-top-right animate-[clinic-overlay-in_160ms_cubic-bezier(0.2,0,0,1)]'

export const HEADER_MENU_HEADING =
    'px-3 py-2 border-b border-clinic-border flex items-center justify-between gap-2 text-label text-clinic-text'

export const HEADER_MENU_ITEM =
    'flex items-center gap-2 px-3 h-9 text-body text-clinic-text hover:bg-clinic-surface-subtle transition-colors duration-150'

export const HEADER_MENU_ITEM_DANGER =
    'w-full flex items-center gap-2 px-3 h-9 text-body text-clinic-danger hover:bg-clinic-danger-bg transition-colors duration-150 cursor-pointer disabled:cursor-not-allowed disabled:text-clinic-text-placeholder'

export const HEADER_COUNT_BADGE =
    'absolute -top-0.5 -right-0.5 min-w-4 h-4 px-1 rounded-sm bg-clinic-danger text-clinic-on-chrome text-caption leading-4 font-medium tabular-nums flex items-center justify-center'

export const lightNavItemClass = (active) =>
    `relative flex min-h-10 items-center gap-3 rounded-md px-3 text-body transition-colors duration-150 ease-out whitespace-nowrap ${
        active
            ? 'bg-clinic-accent-subtle text-clinic-accent-hover font-medium before:absolute before:left-0 before:top-2 before:bottom-2 before:w-0.5 before:rounded-full before:bg-clinic-accent'
            : 'text-clinic-text-secondary hover:bg-clinic-surface-subtle hover:text-clinic-text'
    }`

export const bottomNavItemClass = (active) =>
    `flex flex-col items-center justify-center min-h-13 rounded-md px-1 text-caption transition-colors duration-150 cursor-pointer ${
        active ? 'text-clinic-accent-hover font-medium' : 'text-clinic-text-secondary hover:text-clinic-text'
    }`

export const HEADER_COUNT_BADGE_WARNING =
    'absolute -top-0.5 -right-0.5 min-w-4 h-4 px-1 rounded-sm bg-clinic-warning text-clinic-on-chrome text-caption leading-4 font-medium tabular-nums flex items-center justify-center'

const SECTION_ACRONYMS = new Set(['BI', 'IAM', 'ICD-10', 'BYT', 'EMR', 'HIS', 'RBAC', 'ĐTQG', 'CCHN', 'ĐVT', 'CLS', 'LIS', 'PACS'])

export const formatSectionTitle = (title = '') => {
    const raw = String(title || '').replace(/^\s*\d+\.\s*/, '').trim()
    if (!raw || raw !== raw.toLocaleUpperCase('vi')) return raw
    const sentence = raw
        .split(/\s+/)
        .map((word) => (SECTION_ACRONYMS.has(word.replace(/[()]/g, '')) ? word : word.toLocaleLowerCase('vi')))
        .join(' ')
    return sentence.charAt(0).toLocaleUpperCase('vi') + sentence.slice(1)
}
