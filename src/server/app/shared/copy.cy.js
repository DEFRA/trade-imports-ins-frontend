// MACHINE-DRAFT Welsh — not reviewed by a translator. Do not ship user-facing without Welsh Language Standards sign-off.
export const copy = {
  layout: {
    serviceName: 'Gwasanaeth hysbysu mewnforio',
    errorTitlePrefix: 'Gwall: ',
    govukSuffix: 'GOV.UK',
    back: 'Yn ôl',
    phaseBanner: {
      tag: 'Alffa',
      bodyPrefix: "Gwasanaeth newydd yw hwn. Helpwch ni i'w wella —",
      feedbackLinkText: 'rhowch eich adborth drwy e-bost'
    },
    serviceNavigation: {
      menuButton: 'Dewislen',
      dashboard: 'Dangosfwrdd',
      addressBook: 'Llyfr cyfeiriadau',
      manageAccount: 'Rheoli cyfrif',
      logOut: 'Allgofnodi'
    },
    footer: {
      privacy: 'Preifatrwydd',
      cookies: 'Cwcis',
      accessibility: 'Datganiad hygyrchedd'
    }
  },
  journeyStrip: {
    draft: 'Drafft'
  },
  unauthorised: {
    title: 'Methu mewngofnodi',
    heading: "Mae'n ddrwg gennym, ni allwn eich mewngofnodi.",
    bodyPrefix: 'Rhowch',
    signInLinkText: 'gynnig arall arni'
  },
  accessRefused: {
    title: "Ni allwch ddefnyddio'r gwasanaeth hwn ar gyfer y sefydliad hwn",
    body: "Nid oes gennych rôl wedi'i chymeradwyo yn y sefydliad a ddewisoch. Gofynnwch i'w weinyddwr gymeradwyo eich mynediad.",
    chooseAnotherOrganisation: 'Dewis sefydliad arall'
  },
  errorSummary: {
    title: 'Mae problem'
  },
  recoverableError: {
    title: 'Mae problem',
    body: 'Mae’n ddrwg gennym, mae problem gyda’r gwasanaeth. Rhowch gynnig arall arni ymhen ychydig funudau.'
  },
  errorPage: {
    notFound: 'Heb ddod o hyd i’r dudalen',
    forbidden: 'Gwaharddedig',
    unauthorized: 'Mae angen i chi fewngofnodi i weld y dudalen hon',
    badRequest: 'Mae problem gyda’ch cais',
    unexpected: 'Aeth rhywbeth o’i le'
  }
}

export const validatorDefaults = {
  oneOf: 'Dewiswch opsiwn dilys',
  postcode: 'Rhowch god post dilys',
  vehicleReg: 'Rhowch rif cofrestru dilys',
  ukPhone: 'Rhowch rif ffôn dilys yn y DU',
  date: 'Rhowch ddyddiad dilys',
  time: 'Rhowch amser go iawn, fel 14:30',
  wholeNumber: 'Rhowch rif cyfan',
  maxLength: (max) => `Rhowch ${max} nod neu lai`,
  numberBetween: (min, max) => `Rhowch rif rhwng ${min} a ${max}`
}
