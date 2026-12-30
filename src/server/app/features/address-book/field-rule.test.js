import { describe, expect, test } from 'vitest'

import { fieldRuleFor } from './field-rule.js'
import { copy } from './copy/copy.en.js'

describe('#fieldRuleFor', () => {
  test('refuses a phone field whose rule is not required', () => {
    const fieldRules = {
      phone: { maxLength: 20, required: false, phone: true }
    }

    expect(() => fieldRuleFor(fieldRules, copy.errors, 'phone')).toThrow(
      'Phone field phone must be required'
    )
  })
})
