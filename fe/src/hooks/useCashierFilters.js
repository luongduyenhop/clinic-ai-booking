import { useCallback, useState } from 'react'
import { getDateRangeForPreset } from '../utils/helpers/cashierInvoiceHelpers'

export function useCashierFilters() {
    const [searchText, setSearchText] = useState('')
    const [statusFilter, setStatusFilter] = useState('ALL')
    const [datePreset, setDatePreset] = useState('ALL')
    const [fromDate, setFromDate] = useState('')
    const [toDate, setToDate] = useState('')
    const [shiftFilter, setShiftFilter] = useState('ALL')

    const handleSelectDatePreset = useCallback((preset) => {
        const range = getDateRangeForPreset(preset)
        setDatePreset(preset)
        setFromDate(range.fromDate)
        setToDate(range.toDate)
    }, [])

    const handleFromDateChange = useCallback(
        (value) => {
            setDatePreset('CUSTOM')
            setFromDate(value)
            if (toDate && value && value > toDate) {
                setToDate(value)
            }
        },
        [toDate]
    )

    const handleToDateChange = useCallback(
        (value) => {
            setDatePreset('CUSTOM')
            setToDate(value)
            if (fromDate && value && value < fromDate) {
                setFromDate(value)
            }
        },
        [fromDate]
    )

    const handleResetFilters = useCallback(() => {
        setSearchText('')
        setStatusFilter('ALL')
        setDatePreset('ALL')
        setFromDate('')
        setToDate('')
        setShiftFilter('ALL')
    }, [])

    return {
        searchText,
        setSearchText,
        statusFilter,
        setStatusFilter,
        datePreset,
        fromDate,
        toDate,
        shiftFilter,
        setShiftFilter,
        handleSelectDatePreset,
        handleFromDateChange,
        handleToDateChange,
        handleResetFilters,
    }
}
