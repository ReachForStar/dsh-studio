/**
 * ui-polish browser half: standalone GUI enhancements that need no core
 * package changes —
 *  - whole-app background image (own settings namespace, own body painting,
 *    token-override transparency for the structural surfaces),
 *  - a session stats float with an estimated cost (a composer.dock entry that
 *    pins itself to the viewport's top-right via position:fixed),
 *  - automatic-compaction threshold and model rate-card settings rows,
 *  - Git, LaTeX, Excalidraw, and SSH/SFTP conversation.view tabs, talking to
 *    the node half's /git, /latex, /scene, and /experiment routes and the ssh
 *    Remote surface,
 *  - the paper workbench tab, which carries reading (right Sidebar), running
 *    experiments (this package's experiment panel), and writing (this
 *    package's LaTeX panel) in one place.
 */
import type { BoundActions } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { Context as ClientContext } from '@deepseek-ai/cordis'
// Type-only: pulls the ui-sidebar hoc seat for the New-session action.
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
// Type-only: pulls the config forms Context merge (ctx.configForms).
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import type {} from '@deepseek-ai/dsh-client-ui-theme/client'
// Type-only: pulls the right-Sidebar service and tab-registry Context merge.
import type {} from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
// Type-only: pulls the `main` keyed slot and the `sidebar.panellist` slot maps.
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
// Type-only: pulls the ui-settings-general SlotMap merge (the settings.general.item entry).
import type {} from '@deepseek-ai/dsh-client-ui-settings-general/client'
// Type-only: pulls the locale plugin's Context merge (ctx.locale).
import type {} from '@deepseek-ai/dsh-client-locale/client'
// Type-only: pulls the ui-conversation SlotMap merge (the composer.dock entry).
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
// Type-only: pulls the ui-workspace Context merge (ctx.uiWorkspace).
import type {} from '@deepseek-ai/dsh-client-ui-workspace/client'
// Type-only: pulls the slot registry Context merge (ctx.slots).
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
// Type-only: pulls the SSH Remote methods and forwarded PTY event declarations.
import type {} from '@reachforstar/dsh-host-ssh-remotes/remote'
import type {} from '@reachforstar/dsh-host-ssh-remotes/types'
import { BACKGROUND_SETTINGS_NAMESPACE, COMPACTION_RATIO_FIELD, MONTHLY_BUDGET_FIELD, type PolishSettings } from '../background-settings.ts'
import { BackgroundRuntime } from './background-runtime.ts'
import { BackgroundRow, type BackgroundRowInjected } from './BackgroundRow.tsx'
import { BudgetRow, type BudgetRowInjected } from './BudgetRow.tsx'
import { CompactionRow, type CompactionRowInjected } from './CompactionRow.tsx'
import { PricingRow, type PricingRowInjected } from './PricingRow.tsx'
import {
  createBackgroundRowStore, createBudgetRowStore, createCompactionRowStore, createPricingRowStore,
} from './settings-store.ts'
import { PricingRuntime } from './pricing-store.ts'
import { SEED_RATE_CARD } from './cost.ts'
import { StatsFloat } from './StatsFloat.tsx'
import { GitPanel } from './GitPanel.tsx'
import { LatexPanel } from './LatexPanel.tsx'
import { PaperWorkbenchIcon } from './PaperWorkbenchIcon.tsx'
import {
  PaperWorkbenchConversation, type PaperWorkbenchConversationInjected,
} from './PaperWorkbenchConversation.tsx'
import { PaperWorkbenchPage, type PaperWorkbenchPageInjected } from './PaperWorkbenchPage.tsx'
import { PaperNewSessionAction, type PaperNewSessionActionInjected } from './new-session-action.tsx'
import { watchNewSessionReveal } from './new-session-reveal.ts'

/** Scene-editing tools that render a dedicated Excalidraw card. */
const EXCALIDRAW_TOOL_VIEWS = [
  'excalidraw_draw',
  'excalidraw_write',
  'excalidraw_import',
  'excalidraw_export',
  'excalidraw_create_drawing',
  'excalidraw_update_drawing',
  'excalidraw_delete_drawing',
  'excalidraw_list_drawings',
  'excalidraw_layout',
  'excalidraw_element_create',
  'excalidraw_element_update',
  'excalidraw_element_delete',
  'excalidraw_add_image',
  'excalidraw_screenshot',
]

import { ExcalidrawToolView } from './ExcalidrawToolView.tsx'
import { SshPanel, type SshPanelInjected, type SshPanelRpcResult } from './SshPanel.tsx'
import { de, en, es, fr, ja, pt, ru, zh, type PolishKey } from './locales.ts'

export type { BackgroundRowComponentProps, BackgroundRowInjected } from './BackgroundRow.tsx'
export type { BackgroundRowState } from './settings-store.ts'
export type { PolishKey } from './locales.ts'
export type { PolishSettings } from '../background-settings.ts'
// Re-exported so the declaration entry carries the SlotMap keys the page
// declares; consumers outside this project resolve the built entry.
export type {
  PaperWorkbenchConversationInjected, PaperWorkbenchConversationProps,
} from './PaperWorkbenchConversation.tsx'
export type { PaperWorkbenchPageInjected, PaperWorkbenchPageProps } from './PaperWorkbenchPage.tsx'

/** Namespace owning this plugin's copy. */
export const NS = 'ui-polish'

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface LocaleNamespaceMap {
    /** The ui-polish surface's copy. */
    'ui-polish': PolishKey
  }
}

/**
 * Structural surfaces turn transparent while the whole-app background image is
 * active: overriding the base tokens makes every surface that paints them
 * (the app frame, conversation, details, and sidebar columns) yield to the
 * body-painted image. The raised-surface tokens go with them so page content
 * (cards, rows, panels) reads as part of the image instead of as opaque tiles.
 * Overlays keep `--dsw-alias-bg-overlay`: menus and dialogs float above the
 * page and would lose their contrast against a photograph. The canvas panel is
 * the one page that stays opaque — Excalidraw paints its own view background,
 * and a see-through drawing surface removes the contrast drawing needs — so the
 * raised-surface tokens are re-declared inside it from the un-overridden
 * overlay colour.
 */
const AMBIENT_OVERRIDES = `
body[data-ds-bg-image] {
  --dsw-alias-bg-base: transparent;
  --dsw-alias-bg-layer-1: transparent;
  --dsw-alias-bg-layer-2: transparent;
  --dsw-specific-sidebar-fill: transparent;
}
body[data-ds-bg-image] [data-ui-polish-excalidraw] {
  --dsw-alias-bg-base: var(--dsw-alias-bg-overlay);
  --dsw-alias-bg-layer-1: var(--dsw-alias-bg-overlay);
  --dsw-alias-bg-layer-2: var(--dsw-alias-bg-overlay);
  --dsw-specific-sidebar-fill: var(--dsw-alias-bg-overlay);
}
/* This plugin owns the composer.dock readout: its floating stats panel carries
   a data-ui-polish-stats marker, so every other dock entry (the core's
   under-composer stats band) is hidden to avoid duplicating the session
   readout. */
[data-slot="conversation.composer.dock"] > *:not([data-ui-polish-stats]) {
  display: none;
}
`

/**
 * The paper workbench's global panel id: its `main` entry and its
 * `sidebar.panellist` entry share this key.
 */
export const PAPER_WORKBENCH_PANEL = 'paperWorkbench' as MainPanelId

/** Required services: settings transport plus slots/locale for the registrations. */
export const inject = ['slots', 'locale', 'configForms', 'remote', 'remote.ssh', 'theme', 'layout']

/**
 * Client plugin body: bind the background preference, paint the body, and
 * register the three surface contributions.
 * @param ctx - client cordis context.
 */
export function apply(ctx: ClientContext): void {
  // The workbench opens the right Sidebar's paper reader through the tab
  // registry's public identity; the package that owns the page may not be
  // mounted in this deployment, so the opener reports that instead of throwing.
  const openPaperReader = (): boolean => {
    const definition = ctx.get('sidebarRightTabs')?.entries()
      .find(entry => entry.id === '@reachforstar/dsh-client-ui-paper-reader')
    const sidebar = ctx.get('sidebarRight')
    if (definition === undefined || sidebar === undefined) return false
    sidebar.openTab(definition.kind)
    return true
  }
  const host = ctx.configForms.get<PolishSettings>(BACKGROUND_SETTINGS_NAMESPACE)
  const background = new BackgroundRuntime(ctx, host)
  // Model rate card owner: shared by the stats float (pricing) and the
  // settings row (editing). One instance keeps the scope subscription single.
  const pricing = new PricingRuntime(ctx, host)

  // Global token overrides plus body-write retraction, both owned by this fiber.
  ctx.effect(() => {
    const style = document.createElement('style')
    style.dataset.uiPolishAmbient = ''
    style.textContent = AMBIENT_OVERRIDES
    document.head.append(style)
    return () => { style.remove() }
  }, 'ui-polish: ambient background overrides')
  ctx.effect(() => () => { background.dispose() }, 'ui-polish: background dispose')

  ctx.effect(() => ctx.locale.register(NS, { zh, en, ja, es, fr, de, ru, pt }), 'ui-polish: dictionaries')
  const t = ctx.locale.bind(NS)

  const store = createBackgroundRowStore()
  let bound: BoundActions<typeof store> | undefined
  let revision = 0
  const sync = (): void => {
    revision += 1
    bound?.sync(background.getBackgroundImage(), revision)
  }
  ctx.effect(() => background.subscribe(sync), 'ui-polish: background row sync')
  const injected = (actions: BoundActions<typeof store>): BackgroundRowInjected => {
    bound = actions
    // Re-sync from the getter so no change is lost between registration and
    // first render (the store's revision guard drops stale duplicates).
    sync()
    return {
      setBackgroundImage: (dataUrl) => { background.setBackgroundImage(dataUrl) },
    }
  }
  ctx.slots.inject('settings.general.item', () => ctx.slots.register({
    name: 'settings.general.item',
    id: 'polish-background',
    order: 30,
    store,
    locale: NS,
    inject: injected,
  }, BackgroundRow))

  // Automatic-compaction threshold row: reads and writes the durable
  // ui-polish settings field the node half's per-step control consumes. A
  // store mirrors the adopted ratio so the controlled select follows a change
  // (the row never re-renders from a one-shot inject otherwise).
  const compactionStore = createCompactionRowStore()
  let compactionBound: BoundActions<typeof compactionStore> | undefined
  let compactionRevision = 0
  let compactionRatio: number | null = host.getSnapshot().value?.compactionThresholdRatio ?? null
  const syncCompaction = (): void => {
    compactionRevision += 1
    compactionBound?.sync(compactionRatio, compactionRevision)
  }
  const adoptCompaction = (): void => {
    compactionRatio = host.getSnapshot().value?.compactionThresholdRatio ?? null
    syncCompaction()
  }
  ctx.effect(() => host.subscribe(adoptCompaction), 'ui-polish: compaction row adopt')
  ctx.slots.inject('settings.general.item', () => ctx.slots.register({
    name: 'settings.general.item',
    id: 'polish-compaction',
    order: 40,
    store: compactionStore,
    locale: NS,
    inject: (actions: BoundActions<typeof compactionStore>): CompactionRowInjected => {
      compactionBound = actions
      syncCompaction()
      return {
        setRatio: (ratio) => {
          compactionRatio = ratio
          if (ratio === null) void host.unset(COMPACTION_RATIO_FIELD)
          else void host.set(COMPACTION_RATIO_FIELD, ratio)
          syncCompaction()
        },
      }
    },
  }, CompactionRow))

  // Model rate card row: edit the JSON card that prices the stats float. The
  // row shares the plugin settings scope; the pricing runtime adopts and
  // validates the durable text, so a saved card survives restarts and the
  // float re-prices immediately. A store mirrors the durable card text and
  // whether a user card is set so the reset gate follows a change.
  const pricingStore = createPricingRowStore()
  let pricingBound: BoundActions<typeof pricingStore> | undefined
  let pricingRevision = 0
  const syncPricing = (): void => {
    pricingRevision += 1
    const json = pricing.getUserJson()
    pricingBound?.sync(json ?? JSON.stringify(SEED_RATE_CARD, null, 2), json !== null, pricingRevision)
  }
  ctx.effect(() => host.subscribe(syncPricing), 'ui-polish: pricing row adopt')
  ctx.slots.inject('settings.general.item', () => ctx.slots.register({
    name: 'settings.general.item',
    id: 'polish-pricing',
    order: 50,
    store: pricingStore,
    locale: NS,
    inject: (actions: BoundActions<typeof pricingStore>): PricingRowInjected => {
      pricingBound = actions
      syncPricing()
      return {
        save: (json) => { pricing.save(json) },
        reset: () => { pricing.reset() },
      }
    },
  }, PricingRow))

  // Monthly budget row: the CNY cap the stats float compares this calendar
  // month's estimated spend against. A store handle mounts in one scope, so the
  // root settings row and the session-scoped dock each hold their own; one
  // writer keeps both in step.
  const budgetRowStore = createBudgetRowStore()
  const budgetDockStore = createBudgetRowStore()
  let budgetRowBound: BoundActions<typeof budgetRowStore> | undefined
  const budgetDockBounds = new Map<string, BoundActions<typeof budgetDockStore>>()
  let budgetRevision = 0
  let monthlyBudget: number | null = host.getSnapshot().value?.monthlyBudget ?? null
  const syncBudget = (): void => {
    budgetRevision += 1
    budgetRowBound?.sync(monthlyBudget, budgetRevision)
    for (const actions of budgetDockBounds.values()) actions.sync(monthlyBudget, budgetRevision)
  }
  const adoptBudget = (): void => {
    monthlyBudget = host.getSnapshot().value?.monthlyBudget ?? null
    syncBudget()
  }
  ctx.effect(() => host.subscribe(adoptBudget), 'ui-polish: budget row adopt')
  const budgetInject = (actions: BoundActions<typeof budgetRowStore>): BudgetRowInjected => {
    budgetRowBound = actions
    syncBudget()
    return {
      setBudget: (value) => {
        monthlyBudget = value
        if (value === null) void host.unset(MONTHLY_BUDGET_FIELD)
        else void host.set(MONTHLY_BUDGET_FIELD, value)
        syncBudget()
      },
    }
  }
  ctx.slots.inject('settings.general.item', () => ctx.slots.register({
    name: 'settings.general.item',
    id: 'polish-budget',
    order: 60,
    store: budgetRowStore,
    locale: NS,
    inject: budgetInject,
  }, BudgetRow))

  ctx.slots.inject('conversation.composer.dock', function* () {
    yield ctx.slots.register({
      name: 'conversation.composer.dock',
      id: 'polish-stats',
      order: 0,
      store: budgetDockStore,
      locale: NS,
      inject: (sessionId: string, actions: BoundActions<typeof budgetDockStore>): {
        card: ReturnType<PricingRuntime['getCard']>
      } => {
        budgetDockBounds.set(sessionId, actions)
        syncBudget()
        return { card: pricing.getCard() }
      },
    }, StatsFloat)
  })

  const sshRpc = async (
    method: string,
    payload: Record<string, unknown>,
    signal?: AbortSignal,
  ): Promise<SshPanelRpcResult> => {
    const result = method === 'ssh.list'
      ? await ctx.remote.ssh.list()
      : method === 'ssh.exec'
        ? await ctx.remote.ssh.exec(payload as never, signal)
        : method === 'ssh.pty.open'
          ? await ctx.remote.ssh.ptyOpen(payload as never, signal)
          : method === 'ssh.pty.attach'
            ? await ctx.remote.ssh.ptyAttach(payload as never)
            : method === 'ssh.pty.write'
              ? await ctx.remote.ssh.ptyWrite(payload as never)
              : method === 'ssh.pty.resize'
                ? await ctx.remote.ssh.ptyResize(payload as never)
                : method === 'ssh.pty.close'
                  ? await ctx.remote.ssh.ptyClose(payload as never)
                  : method === 'ssh.sftp.list'
                    ? await ctx.remote.ssh.sftpList(payload as never, signal)
                    : method === 'ssh.sftp.mkdir'
                      ? await ctx.remote.ssh.sftpMkdir(payload as never, signal)
                      : method === 'ssh.sftp.remove'
                        ? await ctx.remote.ssh.sftpRemove(payload as never, signal)
                        : method === 'ssh.sftp.rename'
                          ? await ctx.remote.ssh.sftpRename(payload as never, signal)
                          : method === 'ssh.sftp.stat'
                            ? await ctx.remote.ssh.sftpStat(payload as never, signal)
                            : undefined
    if (result === undefined) throw new Error(t('ssh.unsupportedMethod', { method }))
    return result.ok
      ? { ok: true, value: result.value }
      : { ok: false, error: { message: `${result.error.code}: ${result.error.message}` } }
  }

  const subscribeSshFrames = (
    onFrame: Parameters<SshPanelInjected['subscribeHostFrames']>[0],
    onDrop: Parameters<SshPanelInjected['subscribeHostFrames']>[1],
  ): (() => void) => {
    const offOutput = ctx.remote.$on('ssh/pty/output', (event) => {
      onFrame({ type: 'ssh/pty/output', ptyId: event.ptyId, data: event.data })
    })
    const offExit = ctx.remote.$on('ssh/pty/exit', (event) => {
      onDrop(event.ptyId)
    })
    return () => {
      offOutput()
      offExit()
    }
  }

  // The workbench owns two session-maybe child seats: the reader page (the
  // mounted reader plugin fills it) and the shared Conversation body (filled
  // here). The Conversation occurrence inherits the root tree's session-maybe
  // binding, so it shows the Session the mainView retains.
  const conversationInjected: PaperWorkbenchConversationInjected = {
    openWorkspace: async (workspaceId, adopt) => {
      const workspace = ctx.get('uiWorkspace')
      if (workspace === undefined) throw new Error('paper workbench: ui-workspace is not mounted')
      await workspace.openWorkspace(workspaceId, adopt)
    },
  }
  ctx.slots.inject('main', function* () {
    yield ctx.slots.register({
      name: 'main',
      key: PAPER_WORKBENCH_PANEL,
      locale: NS,
      inject: (): PaperWorkbenchPageInjected => ({
        showConversation: () => { ctx.get('layout')?.selectPanel(null) },
        openPaperReader,
      }),
      children: {
        'paper.workbench.read': { kind: 'single', scope: 'session-maybe' },
        'paper.workbench.conversation': {
          kind: 'single', scope: 'session-maybe', inject: conversationInjected,
        },
      },
    }, PaperWorkbenchPage)
  })
  ctx.slots.inject('paper.workbench.conversation', () => ctx.slots.register({
    name: 'paper.workbench.conversation',
  }, PaperWorkbenchConversation))
  ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
    name: 'sidebar.panellist',
    id: PAPER_WORKBENCH_PANEL,
    order: -10,
    label: () => t('paper.workbench'),
    locale: NS,
  }, PaperWorkbenchIcon))

  // A Workspace represents one paper, so starting a Session opens that paper's
  // workbench instead of the empty Conversation. The click arms a reveal that
  // re-selects the workbench once the Session navigation shows the Conversation.
  const selectWorkbench = (): void => {
    try {
      ctx.layout.selectPanel(PAPER_WORKBENCH_PANEL)
    } catch (_panelUnavailable) {
      // A deployment without this panel keeps the Conversation; starting a
      // Session must not fail because the workbench is absent.
    }
  }
  const newSessionReveal = watchNewSessionReveal(ctx.layout.panelInfo, selectWorkbench)
  ctx.effect(() => () => { newSessionReveal.dispose() }, 'ui-polish: new-session workbench reveal')
  ctx.slots.inject('sidebar.session.action', () => ctx.slots.register({
    name: 'sidebar.session.action',
    id: 'paper-workbench-new-session',
    inject: (): PaperNewSessionActionInjected => ({ requestWorkbench: () => { newSessionReveal.notify() } }),
  }, PaperNewSessionAction))

  ctx.slots.inject('conversation.view', function* () {
    // Git panel as a conversation view tab: appears in the top tab ring right
    // after the trajectory tab, rendered only when selected. Collapsed state and
    // fetch caching live in the component.
    yield ctx.slots.register({
      name: 'conversation.view',
      id: 'git',
      order: 20,
      locale: NS,
      label: () => t('git.tab'),
    }, GitPanel)
    // LaTeX editor: Overleaf-style project/edit/compile/PDF-preview over the
    // local TeX distribution (xelatex, bibtex, fonts, AI writing).
    yield ctx.slots.register({
      name: 'conversation.view',
      id: 'latex',
      order: 27,
      locale: NS,
      label: () => t('latex.tab'),
    }, LatexPanel)
    // SSH/SFTP: interactive PTY terminal + streaming file manager.
    yield ctx.slots.register({
      name: 'conversation.view',
      id: 'ssh',
      order: 30,
      locale: NS,
      label: () => t('ssh.title'),
      inject: (): SshPanelInjected => ({
        rpc: sshRpc,
        subscribeHostFrames: subscribeSshFrames,
      }),
    }, SshPanel)
  })

  // Excalidraw tool call cards: every scene-editing tool renders the same card
  // with an "Open in canvas" button and, when the result carries one, an inline
  // SVG thumbnail of the resulting scene.
  // Excalidraw tool call cards: every scene-editing tool renders the same card
  // with an "Open in canvas" button and, when the result carries one, an inline
  // SVG thumbnail of the resulting scene.
  ctx.slots.inject('tool.call.toolview', function* () {
    for (const key of EXCALIDRAW_TOOL_VIEWS) {
      yield ctx.slots.register({ name: 'tool.call.toolview', key, locale: NS }, ExcalidrawToolView)
    }
  })
}
