// said-vs-done — shared JSDoc contracts for checkJs. Runtime exports are the
// narrowers used at JSON, argv, and catch boundaries.

/** @typedef {'pl' | 'en' | 'de' | 'es'} Lang */
/** @typedef {'sure' | 'edge'} Tier */
/** @typedef {'sure' | 'edge' | 'all'} TierFilter */
/** @typedef {'covered' | 'no-witness' | 'inspect' | 'elsewhere'} Verdict */
/** @typedef {'deletion' | 'transmission' | 'storage' | 'encryption' | 'sharing' | 'response' | 'payment' | 'access' | 'guarantee'} Area */
/** @typedef {'we-now' | 'we-will' | 'we-did' | 'i-now' | 'i-will' | 'i-did' | 'passive' | 'subject' | 'nominal'} Form */
/** @typedef {'text' | 'json' | 'sarif' | 'github'} OutputFormat */

/**
 * @typedef {object} Qualifiers
 * @property {string[]} time
 * @property {string[]} totality
 */

/**
 * @typedef {object} TextUnit
 * @property {string} file
 * @property {number} line
 * @property {string} text
 * @property {string | null} lang
 * @property {string | null} key
 * @property {string} [where]
 */

/**
 * @typedef {object} Collected
 * @property {string} root
 * @property {number} files
 * @property {number} [skippedNonProduct]
 * @property {TextUnit[]} units
 */

/**
 * @typedef {object} SentenceRow
 * @property {string} file
 * @property {number} line
 * @property {string | null} key
 * @property {string} [where]
 * @property {string} lang
 * @property {string} sentence
 */

/**
 * @typedef {object} PromiseHit
 * @property {string} lang
 * @property {string} area
 * @property {string} form
 * @property {string} tier
 * @property {string} match
 * @property {number} index
 * @property {number} end
 * @property {boolean} negated
 * @property {Qualifiers} qualifiers
 */

/**
 * @typedef {SentenceRow & PromiseHit & { occurrences: number, files: string[] }} PromiseRecord
 */

/**
 * @typedef {object} Finding
 * @property {string} rule
 * @property {string} file
 * @property {string} anchor
 * @property {number} line
 * @property {string} label
 * @property {Record<string, unknown>} [meta]
 * @property {string} [id]
 * @property {string} [detector]
 * @property {string} [unitId]
 * @property {string[]} [changes]
 * @property {number} [wasLine]
 * @property {string} [reason]
 */

/**
 * @typedef {object} UnreadableFile
 * @property {string} file
 * @property {string} rel
 * @property {string} code
 */

/**
 * @typedef {object} Config
 * @property {string | null} file
 * @property {string[]} exclude
 * @property {Map<string, string>} mute
 * @property {(p: string) => boolean} isExcluded
 * @property {(p: string) => boolean} [skipsNonProduct]
 * @property {(id: string) => boolean} isMuted
 * @property {(absFile: string, line: number) => string | null} mutedByComment
 * @property {(id: string) => string} muteReason
 * @property {() => string} describe
 */

/**
 * @typedef {object} WitnessHit
 * @property {string} [root]
 * @property {string} file
 * @property {number} line
 * @property {string} text
 * @property {string} [context]
 * @property {'strong' | 'weak'} [strength]
 */

/**
 * @typedef {object} WitnessSpec
 * @property {RegExp | null} venue
 * @property {RegExp | null} witness
 * @property {RegExp} [weak]
 * @property {RegExp | null} violation
 */

/**
 * @typedef {object} CodeRoot
 * @property {string} root
 * @property {string} label
 * @property {number} files
 */

/**
 * @typedef {object} CodeIndex
 * @property {CodeRoot[]} roots
 * @property {boolean} explicit
 * @property {string | null} textRoot
 * @property {number} files
 * @property {{ file: string, why: string }[]} skipped
 * @property {Record<string, { venue: WitnessHit[], witness: WitnessHit[], violation: WitnessHit[] }>} hits
 */

/**
 * @typedef {object} Judgement
 * @property {Verdict} verdict
 * @property {string} why
 * @property {WitnessHit[]} evidence
 * @property {string[]} numbers
 * @property {string | null} [caveat]
 * @property {string[]} [searched]
 */

/**
 * @typedef {object} Summary
 * @property {number} actionable
 * @property {number} explained
 * @property {number} notApplicable
 * @property {number} unreachable
 * @property {{ aQuestionForAPerson: number, couldNotBeRead: number }} unreachableIs
 */

/**
 * @typedef {object} Snapshot
 * @property {number} version
 * @property {string} [tool]
 * @property {string} detector
 * @property {string} root
 * @property {string[]} [args]
 * @property {string} [createdAt]
 * @property {Record<string, unknown>} [counts]
 * @property {Finding[]} findings
 * @property {Summary} [summary]
 * @property {number} [mutedCount]
 */

/**
 * @typedef {object} ScanResult
 * @property {string} root
 * @property {number} files
 * @property {number} [skippedNonProduct]
 * @property {number} sentences
 * @property {number} unknown
 * @property {number} rejected
 * @property {PromiseRecord[]} promises
 */

/**
 * @typedef {object} CliOptions
 * @property {string[]} argv
 * @property {string | undefined} root
 * @property {string | number | boolean | null} top
 * @property {string | number | boolean | null} area
 * @property {string | number | boolean | null} only
 * @property {string} tier
 */

/**
 * @typedef {object} CommandSpec
 * @property {string | null} module
 * @property {string} arg
 * @property {string} descKey
 * @property {string} [options]
 */

/**
 * @typedef {object} SarifResult
 * @property {string} [ruleId]
 * @property {string} [level]
 * @property {{ text?: string }} [message]
 * @property {{ physicalLocation?: { artifactLocation?: { uri?: string }, region?: { startLine?: number } } }[]} [locations]
 */

/**
 * @typedef {object} SarifDocument
 * @property {{ results?: SarifResult[] }[]} [runs]
 */

/**
 * @typedef {object} McpToolResult
 * @property {boolean} [isError]
 * @property {{ type: string, text: string }[]} content
 */

/** @param {unknown} value @returns {value is Record<string, unknown>} */
export function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** @param {unknown} err @returns {string} */
export function errorMessage(err) {
  if (err instanceof Error) return err.message;
  if (isRecord(err) && typeof err.message === 'string') return err.message;
  return String(err);
}

/** @param {unknown} err @returns {string} */
export function errorCode(err) {
  if (isRecord(err) && (typeof err.code === 'string' || typeof err.code === 'number')) {
    return String(err.code);
  }
  return errorMessage(err);
}

/** @param {unknown} value @returns {string} */
export function asString(value) {
  return typeof value === 'string' ? value : '';
}
