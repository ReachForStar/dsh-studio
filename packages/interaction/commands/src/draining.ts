/**
 * Command registration whose teardown drains the invocations it already started,
 * shared by every plugin that starts work per invocation.
 * @module @deepseek-ai/dsh-commands/draining
 */

import { Context } from '@deepseek-ai/cordis'
import type { CommandInvocation, CommandDefinition } from './index.ts'
import type { CommandResult } from './types.ts'

/**
 * Register one command whose teardown drains the invocations it already started.
 * Composite teardown is LIFO, so the drain yields before the registration is
 * removed: no invocation can enter the drained set after it settles.
 * @param ctx - context carrying the command registry.
 * @param definition - the command metadata, without a handler.
 * @param execute - one invocation's result; its rejection reaches the caller.
 * @param label - effect label naming the owning plugin lifecycle.
 */
export function registerDrainingCommand(
  ctx: Context,
  definition: Omit<CommandDefinition, 'handler'>,
  execute: (invocation: CommandInvocation) => Promise<CommandResult>,
  label: string,
): void {
  const active = new Set<Promise<CommandResult>>()
  const handler = (invocation: CommandInvocation): Promise<CommandResult> => {
    const operation = execute(invocation)
    active.add(operation)
    const retire = (): void => { active.delete(operation) }
    // Both branches retire without rethrowing, so the derived observer promise
    // cannot become an unhandled mirror of an expected handler rejection.
    void operation.then(retire, retire)
    return operation
  }

  ctx.effect(function* () {
    // Drain before registration: composite teardown is LIFO, so no new
    // invocation can enter while already-started handler promises quiesce.
    yield async () => { await Promise.allSettled(active) }
    yield ctx.commands.register({ ...definition, handler })
  }, label)
}
