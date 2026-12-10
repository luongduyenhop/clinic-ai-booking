export const CLINIC_COLORS = {
    canvas: '#F7F7F4',
    surface: '#FFFFFF',
    surfaceSubtle: '#F0F0EC',
    border: '#E3E3DE',
    borderStrong: '#CBCBC4',
    chrome: '#00405F',
    text: '#1B1F23',
    textSecondary: '#4B5259',
    textMuted: '#62686E',
    textPlaceholder: '#5F666D',
    accent: '#0077AA',
    accentHover: '#005F8A',
    accentActive: '#004E73',
    accentSubtle: '#EAF4F9',
    success: '#0E7A4E',
    successBg: '#EBF6F0',
    successBorder: '#BFE3CF',
    warning: '#9A5B00',
    warningBg: '#FDF5E6',
    warningBorder: '#F1D9A8',
    danger: '#B42318',
    dangerHover: '#912018',
    dangerBg: '#FDF0EE',
    dangerBorder: '#F4C7C0',
    infoBorder: '#CDE4EF',
}

export const CLINIC_FONT_FAMILY = '"Be Vietnam Pro", -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif'

export const CLINIC_OVERLAY_SHADOW = '0 4px 16px rgba(16, 24, 32, 0.08)'

const FOCUS_RING = `0 0 0 1px ${CLINIC_COLORS.accent}`

const LOCKED_BASE_TOKENS = {
    colorPrimary: CLINIC_COLORS.accent,
    colorPrimaryHover: CLINIC_COLORS.accentHover,
    colorPrimaryActive: CLINIC_COLORS.accentActive,
    colorPrimaryBg: CLINIC_COLORS.accentSubtle,
    colorTextHeading: CLINIC_COLORS.text,
    colorText: CLINIC_COLORS.text,
    colorTextSecondary: CLINIC_COLORS.textSecondary,
    colorTextTertiary: CLINIC_COLORS.textMuted,
    colorTextQuaternary: CLINIC_COLORS.textPlaceholder,
    colorTextPlaceholder: CLINIC_COLORS.textPlaceholder,
    colorTextDisabled: CLINIC_COLORS.textPlaceholder,
    colorBgContainer: CLINIC_COLORS.surface,
    colorBgElevated: CLINIC_COLORS.surface,
    colorBgLayout: CLINIC_COLORS.canvas,
    colorBgContainerDisabled: CLINIC_COLORS.surfaceSubtle,
    colorFillAlter: CLINIC_COLORS.surfaceSubtle,
    colorFillTertiary: CLINIC_COLORS.surfaceSubtle,
    colorBorder: CLINIC_COLORS.borderStrong,
    colorBorderSecondary: CLINIC_COLORS.border,
    colorSplit: CLINIC_COLORS.border,
    colorLink: CLINIC_COLORS.accent,
    colorLinkHover: CLINIC_COLORS.accentHover,
    colorLinkActive: CLINIC_COLORS.accentActive,
    colorSuccess: CLINIC_COLORS.success,
    colorSuccessBg: CLINIC_COLORS.successBg,
    colorSuccessBorder: CLINIC_COLORS.successBorder,
    colorWarning: CLINIC_COLORS.warning,
    colorWarningBg: CLINIC_COLORS.warningBg,
    colorWarningBorder: CLINIC_COLORS.warningBorder,
    colorError: CLINIC_COLORS.danger,
    colorErrorHover: CLINIC_COLORS.dangerHover,
    colorErrorBg: CLINIC_COLORS.dangerBg,
    colorErrorBorder: CLINIC_COLORS.dangerBorder,
    colorInfo: CLINIC_COLORS.accent,
    colorInfoBg: CLINIC_COLORS.accentSubtle,
    colorInfoBorder: CLINIC_COLORS.infoBorder,
    boxShadow: CLINIC_OVERLAY_SHADOW,
    boxShadowSecondary: CLINIC_OVERLAY_SHADOW,
    boxShadowTertiary: 'none',
    fontFamily: CLINIC_FONT_FAMILY,
    fontFamilyCode: 'ui-monospace, SFMono-Regular, Consolas, monospace',
    fontSize: 14,
    fontSizeSM: 13,
    fontSizeLG: 16,
    fontSizeHeading5: 15,
    fontSizeHeading4: 20,
    fontSizeHeading3: 22,
    fontWeightStrong: 600,
    lineHeight: 1.5715,
    borderRadiusXS: 4,
    borderRadiusSM: 4,
    borderRadius: 6,
    borderRadiusLG: 8,
    motionDurationFast: '0.12s',
    motionDurationMid: '0.18s',
    motionDurationSlow: '0.24s',
    motionEaseOut: 'cubic-bezier(0.2, 0, 0, 1)',
    motionEaseInOut: 'cubic-bezier(0.2, 0, 0, 1)',
    controlOutline: 'transparent',
    controlOutlineWidth: 0,
}

function buildAntdTheme({ controlHeight, tablePaddingBlock, tablePaddingInline }) {
    return {
        token: {
            ...LOCKED_BASE_TOKENS,
            controlHeight,
        },
        components: {
            Button: {
                borderRadius: 6,
                borderRadiusLG: 6,
                borderRadiusSM: 4,
                controlHeight,
                fontWeight: 600,
                primaryShadow: 'none',
                defaultShadow: 'none',
                dangerShadow: 'none',
                defaultBorderColor: CLINIC_COLORS.borderStrong,
                defaultColor: CLINIC_COLORS.text,
                defaultHoverBg: CLINIC_COLORS.surfaceSubtle,
                defaultHoverBorderColor: CLINIC_COLORS.textPlaceholder,
                defaultHoverColor: CLINIC_COLORS.text,
                textHoverBg: CLINIC_COLORS.surfaceSubtle,
            },
            Table: {
                headerBg: CLINIC_COLORS.surfaceSubtle,
                headerColor: CLINIC_COLORS.textSecondary,
                headerSplitColor: 'transparent',
                borderColor: CLINIC_COLORS.border,
                rowHoverBg: CLINIC_COLORS.surfaceSubtle,
                rowSelectedBg: CLINIC_COLORS.accentSubtle,
                rowSelectedHoverBg: CLINIC_COLORS.accentSubtle,
                borderRadius: 8,
                cellFontSize: 14,
                cellPaddingBlock: tablePaddingBlock,
                cellPaddingInline: tablePaddingInline,
            },
            Descriptions: {
                labelBg: CLINIC_COLORS.surfaceSubtle,
                colorTextLabel: CLINIC_COLORS.textSecondary,
                colorSplit: CLINIC_COLORS.border,
                borderRadiusLG: 8,
            },
            Modal: {
                borderRadiusLG: 8,
                headerBg: CLINIC_COLORS.surface,
                titleColor: CLINIC_COLORS.text,
                titleFontSize: 17,
                contentBg: CLINIC_COLORS.surface,
            },
            Drawer: {
                colorBgElevated: CLINIC_COLORS.surface,
            },
            Card: {
                borderRadiusLG: 8,
                colorBorderSecondary: CLINIC_COLORS.border,
                headerFontSize: 15,
            },
            Segmented: {
                itemSelectedBg: CLINIC_COLORS.surface,
                itemSelectedColor: CLINIC_COLORS.text,
                itemColor: CLINIC_COLORS.textSecondary,
                trackBg: CLINIC_COLORS.surfaceSubtle,
                borderRadius: 6,
                borderRadiusSM: 4,
            },
            Tabs: {
                itemColor: CLINIC_COLORS.textSecondary,
                itemHoverColor: CLINIC_COLORS.text,
                itemSelectedColor: CLINIC_COLORS.accentHover,
                inkBarColor: CLINIC_COLORS.accent,
            },
            Tag: {
                borderRadiusSM: 4,
                defaultBg: CLINIC_COLORS.surfaceSubtle,
                defaultColor: CLINIC_COLORS.textSecondary,
            },
            Select: {
                borderRadius: 6,
                controlHeight,
                optionSelectedBg: CLINIC_COLORS.accentSubtle,
                optionSelectedColor: CLINIC_COLORS.accentHover,
                optionActiveBg: CLINIC_COLORS.surfaceSubtle,
                activeOutlineColor: 'transparent',
            },
            Input: {
                borderRadius: 6,
                controlHeight,
                hoverBorderColor: CLINIC_COLORS.textPlaceholder,
                activeBorderColor: CLINIC_COLORS.accent,
                activeShadow: FOCUS_RING,
            },
            InputNumber: {
                borderRadius: 6,
                controlHeight,
                hoverBorderColor: CLINIC_COLORS.textPlaceholder,
                activeBorderColor: CLINIC_COLORS.accent,
                activeShadow: FOCUS_RING,
            },
            DatePicker: {
                borderRadius: 6,
                controlHeight,
                hoverBorderColor: CLINIC_COLORS.textPlaceholder,
                activeBorderColor: CLINIC_COLORS.accent,
                activeShadow: FOCUS_RING,
            },
            Menu: {
                itemSelectedBg: CLINIC_COLORS.accentSubtle,
                itemSelectedColor: CLINIC_COLORS.accentHover,
                itemHoverBg: CLINIC_COLORS.surfaceSubtle,
                itemBorderRadius: 6,
            },
            Message: {
                contentBg: CLINIC_COLORS.surface,
            },
            Notification: {
                width: 360,
            },
        },
    }
}

export const PATIENT_ANTD_THEME = buildAntdTheme({
    controlHeight: 44,
    tablePaddingBlock: 12,
    tablePaddingInline: 16,
})

export const CLINICAL_ANTD_THEME = buildAntdTheme({
    controlHeight: 36,
    tablePaddingBlock: 8,
    tablePaddingInline: 12,
})

export const CLINICAL_WORKBENCH_PREFIXES = ['/admin', '/doctor', '/reception', '/staff']

export function isClinicalWorkbenchPath(pathname = '') {
    const normalizedPath = typeof pathname === 'string' ? pathname : ''
    return CLINICAL_WORKBENCH_PREFIXES.some(
        (prefix) => normalizedPath === prefix || normalizedPath.startsWith(`${prefix}/`)
    )
}
