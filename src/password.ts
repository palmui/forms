import { ZxcvbnFactory } from '@zxcvbn-ts/core'
import { dictionary as common, adjacencyGraphs } from '@zxcvbn-ts/language-common'
import { dictionary as english } from '@zxcvbn-ts/language-en'
import { dictionary as russian, translations } from '@zxcvbn-ts/language-ru'
import type { PasswordStrengthScore } from './password.types.js'

// Intended for a worker or explicitly invoked local evaluator. No password or per-instance context is cached.
let engine: ZxcvbnFactory | undefined
export function estimatePassword(value: string, userInputs: readonly string[]): PasswordStrengthScore {
  engine ??= new ZxcvbnFactory({ dictionary: { ...common, ...english, ...russian }, graphs: adjacencyGraphs, translations, useLevenshteinDistance: false, maxLength: 100 })
  return engine.check(value, userInputs.slice(0, 100).map(word => word.slice(0, 100))).score
}
