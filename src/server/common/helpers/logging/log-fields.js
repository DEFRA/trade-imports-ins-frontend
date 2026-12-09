import { namedValuesText } from './named-values-text.js'

const definedOnly = (fields) =>
  Object.fromEntries(
    Object.entries(fields).filter(([, value]) => value != null)
  )

const nestedUnlessEmpty = (key, fields) => {
  const defined = definedOnly(fields)
  return Object.keys(defined).length === 0 ? {} : { [key]: defined }
}

export const eventFields = ({ notificationReference, reason } = {}) =>
  nestedUnlessEmpty('event', { reference: notificationReference, reason })

export const tenantFields = ({ organisationId, ...values } = {}) =>
  nestedUnlessEmpty('tenant', {
    id: organisationId,
    message: namedValuesText(values)
  })

export const userFields = ({ userId } = {}) =>
  nestedUnlessEmpty('user', { id: userId })

export const responseStatusFields = (statusCode) =>
  Number.isInteger(statusCode)
    ? { http: { response: { status_code: statusCode } } }
    : {}

export const mergeLineFields = (fields, otherFields) => {
  const merged = { ...fields, ...otherFields }
  for (const key of ['http', 'url']) {
    if (fields[key] && otherFields[key]) {
      merged[key] = { ...fields[key], ...otherFields[key] }
    }
  }
  return merged
}

/**
 * Makes an error to log in place of a parse failure. The parser's own message
 * quotes the input it could not read, so the error keeps the parse failure's
 * class and stack frames and carries a fixed message instead.
 *
 * @param {Error} parseError - the error the parser threw
 * @returns {Error} an error of the same class with a fixed message, whose
 *   stack is the fixed first line followed by the parser's own frames
 */
export const parseFailureWithoutInput = (parseError) => {
  const message = 'Input could not be parsed'
  const stackFrame = /^\s+at /
  const ParseFailure = parseError.constructor
  const failure = new ParseFailure(message)
  const frames = (parseError.stack ?? '')
    .split('\n')
    .filter((line) => stackFrame.test(line))
  failure.stack = [`${failure.name}: ${message}`, ...frames].join('\n')
  return failure
}
