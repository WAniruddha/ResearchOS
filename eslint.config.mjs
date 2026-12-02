import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default [
  { ignores: ['dist/**', 'out/**', 'test-results/**', 'playwright-report/**', 'node_modules/**'] },
  { ...js.configs.recommended, files: ['**/*.{js,mjs,cjs}'], languageOptions: {
    globals: { process: 'readonly', console: 'readonly', module: 'readonly' },
  } },
  ...tseslint.configs.recommended,
  { files: ['forge.config.js'], rules: { '@typescript-eslint/no-require-imports': 'off', 'no-undef': 'off' } },
];
