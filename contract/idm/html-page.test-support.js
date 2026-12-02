const decodeEntities = (text) =>
  text
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) =>
      String.fromCodePoint(Number.parseInt(hex, 16))
    )
    .replace(/&#(\d+);/g, (_, decimal) => String.fromCodePoint(Number(decimal)))
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')

const attributeOf = (tag, attribute) => {
  const value = tag.match(new RegExp(`\\s${attribute}="([^"]*)"`, 'i'))?.[1]
  return value === undefined ? undefined : decodeEntities(value)
}

const inputsOf = (form) =>
  [...form.matchAll(/<input\b[^>]*>/gi)]
    .map(([input]) => ({
      name: attributeOf(input, 'name'),
      type: (attributeOf(input, 'type') ?? 'text').toLowerCase(),
      value: attributeOf(input, 'value') ?? ''
    }))
    .filter((input) => input.name)

/**
 * The forms on a page, with the inputs each would submit.
 *
 * @param {string} html - the page
 * @returns {Array<{ id: string|undefined, action: string, method: string, inputs: Array<{ name: string, type: string, value: string }>, asksTheUser: boolean }>} the forms in page order
 */
export const formsOf = (html) =>
  [...html.matchAll(/<form\b[^>]*>[\s\S]*?<\/form>/gi)].map(([form]) => {
    const formTag = form.match(/<form\b[^>]*>/i)[0]
    const inputs = inputsOf(form)
    return {
      id: attributeOf(formTag, 'id'),
      action: attributeOf(formTag, 'action') ?? '',
      method: (attributeOf(formTag, 'method') ?? 'GET').toUpperCase(),
      inputs,
      asksTheUser:
        /<select\b|<textarea\b/i.test(form) ||
        inputs.some((input) => input.type !== 'hidden')
    }
  })

/**
 * A page's text with its markup and scripts removed and its spaces collapsed.
 *
 * @param {string} html - the page, or part of it
 * @returns {string} the text a reader sees
 */
export const textOf = (html) =>
  decodeEntities(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
  )

/**
 * The JSON object a page's script assigns to a variable, such as B2C's
 * `var SETTINGS = {...};`.
 *
 * @param {string} html - the page
 * @param {string} variableName - the variable's name
 * @returns {object|undefined} the object, or undefined when the page has none
 */
export const scriptObjectOf = (html, variableName) => {
  const json = html.match(
    new RegExp(`var ${variableName}\\s*=\\s*(\\{[\\s\\S]*?\\});\\s*\\n`)
  )?.[1]
  return json === undefined ? undefined : JSON.parse(json)
}

/**
 * A page's address without its query string, which can hold the client ID
 * and service ID, for error messages.
 *
 * @param {string} url - the page's full address
 * @returns {string} the address's origin and path
 */
export const addressOf = (url) => {
  const { origin, pathname } = new URL(url)
  return `${origin}${pathname}`
}
