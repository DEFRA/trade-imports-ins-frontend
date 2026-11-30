import { formsOf, scriptObjectOf, textOf } from './html-page.test-support.js'

const governmentGatewayMethod = 'scp'

const selfAssertedValuesFor = {
  amrExecuted: governmentGatewayMethod,
  internalRedirect: ''
}

const unexpectedPage = (page, reason) =>
  new Error(
    `${reason} at ${page.url} (${page.status}): ${textOf(page.html).slice(0, 300)}`
  )

const selfAssertedStepOf = (page) => {
  const settings = scriptObjectOf(page.html, 'SETTINGS')
  if (settings?.api !== 'SelfAsserted') {
    return undefined
  }
  const fieldIds = (
    scriptObjectOf(page.html, 'SA_FIELDS')?.AttributeFields ?? []
  )
    .filter((field) => field.UX_INPUT_TYPE !== 'Readonly')
    .map((field) => field.ID)
  const unknownFieldIds = fieldIds.filter(
    (id) => !(id in selfAssertedValuesFor)
  )
  if (unknownFieldIds.length > 0) {
    throw unexpectedPage(
      page,
      `B2C asks for fields this login step cannot fill: ${unknownFieldIds.join(', ')}`
    )
  }
  return {
    settings,
    fields: Object.fromEntries(
      fieldIds.map((id) => [id, selfAssertedValuesFor[id]])
    )
  }
}

const submitSelfAsserted = async (browser, page, { settings, fields }) => {
  const tenantUrl = `${new URL(page.url).origin}${settings.hosts.tenant}`
  const transaction = { tx: settings.transId, p: settings.hosts.policy }
  const response = await browser.sendXhr(
    `${tenantUrl}/SelfAsserted?${new URLSearchParams(transaction)}`,
    {
      referer: page.url,
      headers: { 'x-csrf-token': settings.csrf },
      fields: { request_type: 'RESPONSE', ...fields }
    }
  )
  const result = await response.json()
  if (result.status !== '200') {
    throw new Error(
      `B2C refused ${Object.keys(fields).join(', ')}: ${result.status} ${result.message}`
    )
  }
  const confirmed = new URLSearchParams({
    rememberMe: 'false',
    csrf_token: settings.csrf,
    ...transaction
  })
  return browser.visit(
    `${tenantUrl}/api/${settings.api}/confirmed?${confirmed}`,
    {
      referer: page.url
    }
  )
}

const isCookieBannerForm = (form) => form.action.includes('cookie')

/**
 * The login step for IDM in cdpdev, signing in through Government Gateway
 * with an account that has no second factor. It passes the registration
 * app's JavaScript check, chooses Government Gateway, submits its login
 * form once and passes B2C's steps after login.
 *
 * @param {{ userId: string, password: string }} credentials - the Government Gateway account
 * @returns {(browser: object, landing: object) => Promise<object>} the step, which takes the session and where authorize landed and returns where the login landed
 */
export const logInThroughGovernmentGateway =
  ({ userId, password }) =>
  async (browser, landing) => {
    let current = landing
    let loginSubmitted = false
    for (let step = 0; step < 12 && !current.callbackUrl; step++) {
      const { page } = current
      if (page.status !== 200) {
        throw unexpectedPage(page, 'Sign-in stopped')
      }
      const selfAssertedStep = selfAssertedStepOf(page)
      if (selfAssertedStep) {
        current = await submitSelfAsserted(browser, page, selfAssertedStep)
        continue
      }
      const forms = formsOf(page.html).filter(
        (form) => !isCookieBannerForm(form)
      )
      const loginForm = forms.find((form) => form.id === 'loginForm')
      if (loginForm && loginSubmitted) {
        throw unexpectedPage(page, 'Government Gateway refused the login')
      }
      if (loginForm) {
        loginSubmitted = true
        current = await browser.submitForm(page.url, loginForm, {
          user_id: userId,
          password
        })
        continue
      }
      const hiddenOnlyForm = forms.find(
        (form) => form.inputs.length > 0 && !form.asksTheUser
      )
      if (!hiddenOnlyForm) {
        throw unexpectedPage(
          page,
          'A page asks for something this login step cannot give'
        )
      }
      current = await browser.submitForm(page.url, hiddenOnlyForm)
    }
    if (!current.callbackUrl) {
      throw new Error('Sign-in did not reach the callback within 12 steps')
    }
    return current
  }
