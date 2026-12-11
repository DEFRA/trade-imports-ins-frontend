/**
 * The cookies a response sets, one `Set-Cookie` header value each.
 *
 * @param {object} headers - the response's headers
 * @returns {string[]} every `Set-Cookie` value, or none
 */
export const setCookiesOf = (headers) =>
  [headers['set-cookie']].flat().filter(Boolean)

/**
 * The cookie a `Set-Cookie` value sets, as the `name=value` pair a request
 * sends back.
 *
 * @param {string} setCookie - one `Set-Cookie` header value
 * @returns {string} its `name=value` pair, without its attributes
 */
export const cookiePairOf = (setCookie) => setCookie.split(';')[0]
