import convict from 'convict'

export const STRICT_BOOLEAN = 'strict-boolean'

convict.addFormat({
  name: STRICT_BOOLEAN,
  validate(val) {
    if (typeof val !== 'boolean') {
      throw new TypeError("must be 'true' or 'false'")
    }
  },
  coerce(val) {
    if (val === 'true') {
      return true
    }
    if (val === 'false') {
      return false
    }
    return val
  }
})
