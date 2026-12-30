import { defineConfig, configDefaults } from 'vitest/config'

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    clearMocks: true,
    // AWS_EMF_ENVIRONMENT: write metric documents to stdout, with no agent.
    // LOG_FORMAT: write log lines as ECS JSON, the deployed format.
    // *_PROXY: empty, so a proxy set in the caller's shell never reaches the tests.
    env: {
      HTTP_PROXY: '',
      HTTPS_PROXY: '',
      http_proxy: '',
      https_proxy: '',
      STUB_MODE: 'true',
      TZ: 'UTC',
      AWS_EMF_ENVIRONMENT: 'Local',
      LOG_FORMAT: 'ecs'
    },
    exclude: [
      ...configDefaults.exclude,
      'fit/**',
      '**/*.fit.spec.js',
      'contract/**'
    ],
    coverage: {
      provider: 'v8',
      reportsDirectory: './coverage',
      reporter: ['text', 'lcov'],
      include: ['src/**/*.js'],
      exclude: [
        ...configDefaults.exclude,
        '.public',
        'coverage',
        'postcss.config.js',
        'stylelint.config.js',
        'vitest.config.js',
        '.sonarlint',
        'babel.config.cjs'
      ]
    }
  }
})
