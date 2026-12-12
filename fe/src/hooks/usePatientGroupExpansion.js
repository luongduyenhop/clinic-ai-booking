import { useEffect, useState } from 'react'
import { patientGroupKeyOf } from '../utils/helpers/cashierVoucherMappers'

export function usePatientGroupExpansion({ groupedPatients, selectedVoucher, searchText }) {
    const [expandedPatients, setExpandedPatients] = useState(() => new Set())
    const { id: selectedId, maBN, hoTenBN } = selectedVoucher || {}

    useEffect(() => {
        if (!maBN && !hoTenBN) return
        const key = patientGroupKeyOf({ maBN, hoTenBN })
        if (key) {
            setExpandedPatients((prev) => new Set([...prev, key]))
        }
    }, [selectedId, maBN, hoTenBN])

    useEffect(() => {
        if (searchText.trim()) {
            setExpandedPatients(new Set(groupedPatients.map((group) => group.key)))
        }
    }, [searchText, groupedPatients])

    const togglePatient = (key) => {
        setExpandedPatients((prev) => {
            const next = new Set(prev)
            if (next.has(key)) next.delete(key)
            else next.add(key)
            return next
        })
    }

    const isAllExpanded =
        groupedPatients.length > 0 && groupedPatients.every((group) => expandedPatients.has(group.key))

    const toggleExpandAll = () => {
        setExpandedPatients(isAllExpanded ? new Set() : new Set(groupedPatients.map((group) => group.key)))
    }

    return { expandedPatients, togglePatient, toggleExpandAll, isAllExpanded }
}
