import autoprefixer from 'autoprefixer'
import cssnano from 'cssnano'
import cssnanoPresetDefault from 'cssnano/presets/default'

export default {
  plugins: [
    autoprefixer({
      env: 'stylesheets'
    }),

    cssnano({
      preset: cssnanoPresetDefault,
      browserslist: {
        env: 'stylesheets'
      }
    })
  ]
}
