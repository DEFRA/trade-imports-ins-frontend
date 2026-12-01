const refusalMessage = (
  { dependency, operation },
  { status, statusText },
  body
) => {
  const answer = [status, statusText].filter(Boolean).join(' ')
  const refusal = `${dependency} refused to ${operation.replaceAll('-', ' ')}: ${answer}`
  const reason = body?.detail || body?.message || body?.title
  return reason && reason !== statusText ? `${refusal} - ${reason}` : refusal
}

/**
 * A dependency's refusal of a call: it answered with a status that was not
 * ok. The message names the dependency and the operation in words, the
 * status, the status text when the answer had one, and the reason the
 * problem body gives (its `detail`, else `message`, else `title`) when it is
 * not the status text again, such as
 * `address-book refused to get address: 404 - Address not found`;
 * `dependency` and `operation` carry the call, `status` and `statusText`
 * carry the answer, and `body` the problem body it answered with.
 */
export class RefusedCallError extends Error {
  /**
   * @param {{ dependency: string, operation: string }} call - the call refused: the dependency and its metric operation id
   * @param {{ status: number, statusText: string }} response - the dependency's answer
   * @param {object} [body] - the answer's parsed problem body, empty when it had none
   */
  constructor(call, response, body = {}) {
    super(refusalMessage(call, response, body))
    this.name = 'RefusedCallError'
    this.dependency = call.dependency
    this.operation = call.operation
    this.status = response.status
    this.statusText = response.statusText
    this.body = body
  }
}
