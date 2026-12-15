import {
  maxEmail,
  maxText,
  requiredEmail,
  requiredMaxText,
  requiredPhone
} from '../../lib/validate/index.js'

const maxLengthMessageFor = (fieldRules, errors, field) =>
  errors[field].maxLength(fieldRules[field].maxLength)

const requiredTextRule = (fieldRules, errors, field) =>
  requiredMaxText(field, fieldRules[field].maxLength, {
    required: errors[field].required,
    maxLength: maxLengthMessageFor(fieldRules, errors, field)
  })

const optionalTextRule = (fieldRules, errors, field) =>
  maxText(
    field,
    fieldRules[field].maxLength,
    maxLengthMessageFor(fieldRules, errors, field)
  )

const emailRule = (fieldRules, errors, field) =>
  (fieldRules[field].required ? requiredEmail : maxEmail)(
    field,
    fieldRules[field].maxLength,
    {
      required: errors[field].required,
      maxLength: maxLengthMessageFor(fieldRules, errors, field),
      format: errors[field].format
    }
  )

const phoneRule = (fieldRules, errors, field) => {
  if (fieldRules[field].required !== true) {
    throw new Error(`Phone field ${field} must be required`)
  }
  return requiredPhone(field, fieldRules[field].maxLength, {
    required: errors[field].required,
    maxLength: maxLengthMessageFor(fieldRules, errors, field),
    format: errors[field].format
  })
}

export const fieldRuleFor = (fieldRules, errors, field) => {
  const { required, email, phone } = fieldRules[field]
  if (email) {
    return emailRule(fieldRules, errors, field)
  }
  if (phone) {
    return phoneRule(fieldRules, errors, field)
  }
  return required
    ? requiredTextRule(fieldRules, errors, field)
    : optionalTextRule(fieldRules, errors, field)
}
