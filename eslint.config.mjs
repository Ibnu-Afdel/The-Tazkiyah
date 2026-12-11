import pluginVue from 'eslint-plugin-vue'
import { withVueTs, vueTsConfigs } from '@vue/eslint-config-typescript'
import skipFormatting from '@vue/eslint-config-prettier/skip-formatting'

export default withVueTs(
  {
    name: 'app/files-to-lint',
    files: ['**/*.{ts,mts,tsx,vue}'],
  },
  {
    name: 'app/files-to-ignore',
    ignores: [
      '**/dist/**',
      '**/node_modules/**',
      '**/.wrangler/**',
      '**/.local/**',
      '**/coverage/**',
      '**/playwright-report/**',
      '**/test-results/**',
      'public/content/**',
      'worker/generated/**',
      'worker-configuration.d.ts',
    ],
  },
  pluginVue.configs['flat/recommended'],
  vueTsConfigs.recommended,
  {
    rules: {
      'vue/no-bare-strings-in-template': [
        'error',
        {
          allowlist: [
            '(',
            ')',
            ',',
            '.',
            ':',
            ';',
            '/',
            '-',
            '+',
            '%',
            '×',
            '·',
            '—',
            '–',
            '•',
            '©',
            '...',
            '°',
            '~',
            '|',
            '#',
          ],
          attributes: {
            '/.*/': [
              'title',
              'aria-label',
              'aria-placeholder',
              'aria-valuetext',
              'aria-roledescription',
              'placeholder',
              'alt',
            ],
          },
        },
      ],
      'vue/multi-word-component-names': 'off',
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
    },
  },
  skipFormatting,
)
