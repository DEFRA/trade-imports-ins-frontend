const browserHeaders = {
  'user-agent':
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'accept-language': 'en-GB,en;q=0.9'
}

const formEncoded = 'application/x-www-form-urlencoded'

/**
 * A session that sends requests the way a browser would: browser headers,
 * cookies kept per host, redirects followed by hand. It stops before
 * fetching the client's callback, so the test reads the callback instead.
 *
 * @param {{ redirectUrl: string }} client - the client signing in
 * @returns {{ visit: Function, submitForm: Function, sendXhr: Function }} the session
 */
export const openBrowserSession = ({ redirectUrl }) => {
  const cookieJarsByHost = new Map()

  const cookieJarFor = (url) => {
    const { host } = new URL(url)
    if (!cookieJarsByHost.has(host)) {
      cookieJarsByHost.set(host, new Map())
    }
    return cookieJarsByHost.get(host)
  }

  const send = async (url, init = {}) => {
    const cookieJar = cookieJarFor(url)
    const response = await fetch(url, {
      ...init,
      redirect: 'manual',
      headers: {
        ...browserHeaders,
        ...init.headers,
        cookie: [...cookieJar]
          .map(([name, value]) => `${name}=${value}`)
          .join('; ')
      }
    })
    for (const cookie of response.headers.getSetCookie()) {
      const nameAndValue = cookie.split(';')[0]
      const separator = nameAndValue.indexOf('=')
      cookieJar.set(
        nameAndValue.slice(0, separator),
        nameAndValue.slice(separator + 1)
      )
    }
    return response
  }

  const follow = async (firstUrl, firstInit) => {
    let url = new URL(firstUrl)
    let init = firstInit
    for (let hop = 0; hop < 10; hop++) {
      if (url.href.startsWith(redirectUrl)) {
        return { callbackUrl: url }
      }
      const response = await send(url, init)
      const location = response.headers.get('location')
      if (!location) {
        return {
          page: {
            url: response.url,
            status: response.status,
            html: await response.text()
          }
        }
      }
      url = new URL(location, response.url)
      init = {}
    }
    throw new Error(
      `More than 10 redirects, the last to ${url.origin}${url.pathname}`
    )
  }

  return {
    visit: (url, { referer } = {}) =>
      follow(url, { headers: referer ? { referer } : {} }),

    submitForm: (pageUrl, form, filledValues = {}) => {
      if (form.method !== 'POST') {
        throw new Error(`Cannot submit a ${form.method} form to ${form.action}`)
      }
      const fields = new URLSearchParams(
        form.inputs.map(({ name, value }) => [name, value])
      )
      for (const [name, value] of Object.entries(filledValues)) {
        fields.set(name, value)
      }
      return follow(new URL(form.action, pageUrl), {
        method: 'POST',
        headers: {
          'content-type': formEncoded,
          origin: new URL(pageUrl).origin,
          referer: pageUrl
        },
        body: fields.toString()
      })
    },

    sendXhr: (url, { referer, headers, fields }) =>
      send(url, {
        method: 'POST',
        headers: {
          accept: 'application/json, text/javascript, */*; q=0.01',
          'content-type': `${formEncoded}; charset=UTF-8`,
          'x-requested-with': 'XMLHttpRequest',
          origin: new URL(referer).origin,
          referer,
          ...headers
        },
        body: new URLSearchParams(fields).toString()
      })
  }
}
