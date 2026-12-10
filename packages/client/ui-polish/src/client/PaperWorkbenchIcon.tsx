/** Sidebar entry glyph for the paper workbench global panel; the sidebar owns the button around it. */

import type { ReactNode } from 'react'
import { IconDeliverDocRegular } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'

/**
 * Render the workbench glyph at the size the sidebar asks for.
 * @param props - the sidebar's icon share.
 * @returns the icon element.
 */
export function PaperWorkbenchIcon({ size }: PropsRuntime<'sidebar.panellist'>): ReactNode {
  return <IconDeliverDocRegular size={size} />
}
