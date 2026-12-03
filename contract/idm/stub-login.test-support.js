import { addressOf, formsOf, textOf } from './html-page.test-support.js'

/**
 * The stub's login step: it posts a username, with no password.
 *
 * @param {object} browser - from `openBrowserSession`
 * @param {object} landing - where the authorize request landed
 * @param {{ username: string }} credentials - an email or CRN the stub holds an account for
 * @returns {Promise<object>} where the login landed
 */
export const logInToStub = async (browser, landing, { username }) => {
  if (landing.callbackUrl) {
    return landing
  }
  const { page } = landing
  const loginForm = formsOf(page.html).find((form) =>
    form.inputs.some((input) => input.name === 'username')
  )
  if (!loginForm) {
    throw new Error(
      `Expected the stub's login page at ${addressOf(page.url)}, got ${page.status}: ${textOf(page.html).slice(0, 200)}`
    )
  }
  return browser.submitForm(page.url, loginForm, { username })
}
