/**
 * The cookies a response sets, one `Set-Cookie` header value each.
 *
 * @param {object} headers - the response's headers
 * @returns {string[]} every `Set-Cookie` value, or none
 */
export const setCookiesOf = (headers) =>
  [headers['set-cookie']].flat().filter(Boolean)
