const LIVE_ANIMALS_SET = '/live-animals'
const GERMINAL_PRODUCTS_SET = '/germinal-products'

export const LIVE_ANIMALS = {
  value: 'live-animals',
  label: 'Live animals',
  setBase: LIVE_ANIMALS_SET
}

export const GERMINAL_PRODUCTS = {
  value: 'germinal-products',
  label: 'Germinal products (semen, ova, embryos)',
  setBase: GERMINAL_PRODUCTS_SET
}

export const handOversFor = ({ animalsBaseUrl, plantsBaseUrl }) => [
  [LIVE_ANIMALS.value, `${animalsBaseUrl}${LIVE_ANIMALS.setBase}/start`],
  [
    GERMINAL_PRODUCTS.value,
    `${animalsBaseUrl}${GERMINAL_PRODUCTS.setBase}/start`
  ],
  ['plants-for-planting', `${plantsBaseUrl}/high-risk-plants/start`],
  ['potatoes', `${plantsBaseUrl}/high-risk-plants/start`],
  ['wood-products', `${plantsBaseUrl}/high-risk-plants/start`]
]

export const expectedReturnUrl = ({ animalsBaseUrl, setBase, reference }) =>
  `${animalsBaseUrl}${setBase}/notifications/${encodeURIComponent(reference)}/origin`

export const SAMPLE_REFERENCE = 'DRAFT.IMP.2026.1'

export const LABELS_IN_ORDER = [
  LIVE_ANIMALS.label,
  GERMINAL_PRODUCTS.label,
  'Plants for planting',
  'Potatoes (seed and ware)',
  'Wood products'
]

export const TAKE_BACK_TYPES = [LIVE_ANIMALS, GERMINAL_PRODUCTS]
