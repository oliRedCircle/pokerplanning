import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Card } from './Card'
import { describe, expect, it, vi } from 'vitest'

describe('Card', () => {
    it('renders label and toggles selection via click', async () => {
        const user = userEvent.setup()
        const onSelect = vi.fn()
        render(<Card label="5" index={0} selected={false} onSelect={onSelect} />)
        const button = screen.getByRole('option', { name: /card 5/i })
        expect(button).toBeInTheDocument()
        await user.click(button)
        expect(onSelect).toHaveBeenCalledWith(0)
    })
})
