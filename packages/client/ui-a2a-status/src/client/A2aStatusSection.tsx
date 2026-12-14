import { useEffect, type ReactNode } from 'react'
import type { SnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { A2aStatusState } from './a2a-status-store.ts'
import { A2aStatusStore } from './a2a-status-store.ts'
import css from './A2aStatusSection.module.css'

/** 注册侧注入面：store 句柄和快照席位。 */
export interface A2aStatusSectionInjected {
  controller: A2aStatusStore
  hooks: { snapshot: SnapshotStore<A2aStatusState> }
}

/** 组件完整 props。 */
export type A2aStatusSectionProps =
  PropsRuntime<'settings.section'>
  & PropsLocale<'settings.a2aStatus'>
  & InjectFace<A2aStatusSectionInjected>

/** 渲染 a2a 服务状态指示器。 */
export function A2aStatusSection({ controller, useSnapshot, t }: A2aStatusSectionProps): ReactNode {
  const state = useSnapshot(snapshot => snapshot)

  useEffect(() => {
    void controller.load()
  }, [controller])

  // 失败类别来自 Host，文案取自本地字典：同一快照在不同语言下都能正确呈现。
  const failureText = ((): string | null => {
    if (state.kafkaFailure === 'no-runtime') return t('kafkaNoRuntime')
    if (state.kafkaFailure === 'start-failed') return t('kafkaStartFailed')
    if (state.kafkaFailure === 'not-listening') return t('kafkaNotListening')
    return null
  })()
  const kafkaPhaseText = ((): string => {
    if (state.kafkaPhase === 'starting') return t('kafkaStarting')
    if (state.kafkaPhase === 'ready') return t('kafkaReady')
    return t('kafkaUnavailable')
  })()
  const hostStatusText = state.hostRunning ? t('hostRunning').replace('{port}', String(state.hostPort)) : t('hostStopped')

  return (
    <div className={css.section}>
      <p className={css.description}>{t('description')}</p>
      {state.status === 'loading' ? <p className={css.status}>{t('loading')}</p> : null}
      {/* 设置页共有的失败重试块：跨包共享要在 ui-settings/ui-primitives 新增公开组件并带上各自的本地化文案与样式类，超出纯去重范围。 */}
      {/* jscpd:ignore-start */}
      {state.status === 'error' ? (
        <div className={css.failure}>
          <p role="alert">{t('loadFailed')}</p>
          <button type="button" onClick={() => { void controller.load() }}>{t('retry')}</button>
        </div>
      ) : null}
      {/* jscpd:ignore-end */}
      {state.status === 'ready' ? (
        <dl className={css.grid}>
          <dt>{t('hostStatus')}</dt>
          <dd data-host-running={state.hostRunning}>
            {hostStatusText}
          </dd>
          <dt>{t('kafkaStatus')}</dt>
          <dd data-kafka-phase={state.kafkaPhase}>
            {kafkaPhaseText}
          </dd>
        </dl>
      ) : null}
      {state.status === 'ready' && state.kafkaPhase === 'unavailable' ? (
        <div className={css.diagnosis}>
          {failureText !== null && <p className={css.reason}>{failureText}</p>}
          <p className={css.brokers}>{t('kafkaBrokers')}: {state.kafkaBrokers.join(', ')}</p>
          {state.kafkaDiagnostic !== '' && (
            <p className={css.diagnostic}>{t('kafkaDiagnostic')}: {state.kafkaDiagnostic}</p>
          )}
        </div>
      ) : null}
    </div>
  )
}
