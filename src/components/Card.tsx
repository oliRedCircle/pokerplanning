import { forwardRef } from 'react'

export type CardProps = {
    label: string
    selected?: boolean
    focused?: boolean
    index: number
    onSelect: (index: number) => void
}

export const Card = forwardRef<HTMLButtonElement, CardProps>(function Card(
    { label, selected = false, focused = false, index, onSelect },
    ref
) {
    return (
        <button
            ref={ref}
            id={String(index)}
            className={`card${selected ? ' selected' : ''}${focused ? ' focused' : ''}`}
            role="option"
            aria-selected={selected}
            aria-label={`Card ${label}${selected ? ' selected' : ''}`}
            tabIndex={focused ? 0 : -1}
            data-idx={index}
            onClick={() => onSelect(index)}
        >
            <span className="label">{label}</span>
        </button>
    )
})
