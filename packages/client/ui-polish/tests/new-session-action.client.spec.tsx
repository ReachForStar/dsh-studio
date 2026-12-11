// @vitest-environment jsdom
/** PaperNewSessionAction: the wrapper arms the workbench only for a press on
 * the New-session button it wraps, never for other content in the row. */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render } from '@testing-library/react'
import {
  PaperNewSessionAction, type PaperNewSessionActionProps,
} from '../src/client/new-session-action.tsx'

afterEach(cleanup)

function action() {
  const requestWorkbench = vi.fn()
  const props = {
    requestWorkbench,
    children: (
      <span>
        <button type="button" data-testid="new-session">新会话</button>
        <span data-testid="other">label</span>
      </span>
    ),
  } as PaperNewSessionActionProps
  const view = render(<PaperNewSessionAction {...props} />)
  return { view, requestWorkbench }
}

describe('PaperNewSessionAction', () => {
  it('arms the workbench when the wrapped button is pressed', () => {
    const { requestWorkbench } = action()
    fireEvent.click(document.querySelector('[data-testid="new-session"]')!)
    expect(requestWorkbench).toHaveBeenCalledOnce()
  })

  it('ignores presses that do not land on a button', () => {
    const { requestWorkbench } = action()
    fireEvent.click(document.querySelector('[data-testid="other"]')!)
    expect(requestWorkbench).not.toHaveBeenCalled()
  })
})
