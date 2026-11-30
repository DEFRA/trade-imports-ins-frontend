import { formsOf, textOf } from './html-page.test-support.js'

/**
 * The stub's login step: it posts a username, with no password.
 *
 * @param {string} username - an email or CRN the stub holds an account for
 * @returns {(browser: object, landing: object) => Promise<object>} the step, which takes the session and where authorize landed and returns where the login landed
 */
export const logInToStub = (username) => async (browser, landing) => {
  if (landing.callbackUrl) {
    return landing
  }
  const { page } = landing
  const loginForm = formsOf(page.html).find((form) =>
    form.inputs.some((input) => input.name === 'username')
  )
  if (!loginForm) {
    throw new Error(
      `Expected the stub's login page at ${page.url}, got ${page.status}: ${textOf(page.html).slice(0, 200)}`
    )
  }
  return browser.submitForm(page.url, loginForm, { username })
}
