import js from '@eslint/js'
import eslintConfigPrettier from 'eslint-config-prettier'
import nPlugin from 'eslint-plugin-n'
import perfectionist from 'eslint-plugin-perfectionist'
import security from 'eslint-plugin-security'
import sonarjs from 'eslint-plugin-sonarjs'
import { defineConfig } from 'eslint/config'
import globals from 'globals'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import tseslint from 'typescript-eslint'

const dirname = path.dirname(fileURLToPath(import.meta.url))

const MAX_NESTED_DEPTH = 3
const NO_MAGIC_NUMBERS_IGNORE = [0, 1, -1, '0n', '1n', '-1n']
const MAX_DESTRUCTURED_PROPERTIES = 8
const NODE_VERSION_RANGE = '>=20.11'

const NODE_BUILTINS_ALLOWED = ['fetch', 'Response']

export default defineConfig(
  {
    ignores: [
      '**/dist/**',
      '**/node_modules/**',
      '**/coverage/**',
      '**/migrations/**',
      'apps/indexer/**',
    ],
  },

  js.configs.recommended,
  tseslint.configs.strictTypeChecked,
  tseslint.configs.stylisticTypeChecked,
  security.configs.recommended,
  nPlugin.configs['flat/recommended'],
  sonarjs.configs.recommended,

  {
    plugins: { perfectionist },
    settings: {
      node: { version: NODE_VERSION_RANGE },
    },
    languageOptions: {
      globals: { ...globals.node },
      parserOptions: {
        projectService: {
          allowDefaultProject: [
            'eslint.config.js',
            'packages/*/drizzle.config.ts',
            'apps/*/scripts/*.ts',
          ],
          defaultProject: 'tsconfig.lint.json',
        },
        tsconfigRootDir: dirname,
      },
    },
    rules: {
      'perfectionist/sort-imports': [
        'error',
        {
          type: 'natural',
          order: 'asc',
          ignoreCase: true,
          newlinesBetween: 1,
          internalPattern: ['^@sahih/.+'],
        },
      ],

      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/no-misused-promises': 'error',
      '@typescript-eslint/await-thenable': 'error',
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-unsafe-assignment': 'error',
      '@typescript-eslint/no-unsafe-call': 'error',
      '@typescript-eslint/no-unsafe-member-access': 'error',
      '@typescript-eslint/no-unsafe-return': 'error',
      '@typescript-eslint/no-unsafe-argument': 'error',
      '@typescript-eslint/switch-exhaustiveness-check': 'error',
      '@typescript-eslint/no-non-null-assertion': 'error',
      '@typescript-eslint/restrict-template-expressions': [
        'error',
        { allowNumber: true, allowBoolean: true },
      ],
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],

      'no-bitwise': 'off',
      'no-restricted-syntax': [
        'error',
        {
          selector: 'BinaryExpression[operator=/^[+\\-*/%]$/] > Literal[value=/^\\d+\\.\\d+$/]',
          message:
            'Nominal rupiah adalah bilangan bulat. Jangan pakai literal desimal dalam aritmatika nominal, pakai bigint.',
        },
        {
          selector: `ObjectPattern[properties.length>${MAX_DESTRUCTURED_PROPERTIES}]`,
          message: `Destructuring lebih dari ${MAX_DESTRUCTURED_PROPERTIES} properti sekaligus menyulitkan pembacaan.`,
        },
      ],

      'security/detect-object-injection': 'off',
      'security/detect-non-literal-fs-filename': 'error',
      'security/detect-eval-with-expression': 'error',
      'security/detect-non-literal-regexp': 'error',
      'security/detect-unsafe-regex': 'error',
      'security/detect-pseudoRandomBytes': 'error',
      'no-eval': 'error',
      'no-new-func': 'error',

      'n/no-missing-import': 'off',
      'n/no-unpublished-import': 'off',
      'n/no-process-exit': 'error',
      'n/no-unsupported-features/node-builtins': ['error', { ignores: NODE_BUILTINS_ALLOWED }],

      'sonarjs/accessor-pairs': 'off',
      'sonarjs/new-cap': 'off',
      'sonarjs/no-accessor-field-mismatch': 'off',
      'sonarjs/no-empty-function': 'off',
      'sonarjs/no-extend-native': 'off',
      'sonarjs/no-unused-expressions': 'off',
      'sonarjs/unnecessary-character-escapes': 'off',
      'sonarjs/use-isnan': 'off',

      'sonarjs/no-invalid-await': 'off',

      'sonarjs/no-identical-functions': 'error',
      'sonarjs/no-duplicate-string': ['error', { threshold: 4 }],
      'sonarjs/no-collapsible-if': 'error',
      'sonarjs/no-redundant-boolean': 'error',

      eqeqeq: ['error', 'always'],
      'no-console': ['warn', { allow: ['warn', 'error'] }],
      'no-return-await': 'off',
      '@typescript-eslint/return-await': ['error', 'in-try-catch'],
      'no-implicit-coercion': 'error',
      'prefer-const': 'error',
      'no-var': 'error',

      'max-depth': ['error', MAX_NESTED_DEPTH],
      'no-nested-ternary': 'error',
      'id-length': [
        'error',
        {
          min: 3,
          exceptions: ['_', 'i', 'j', 'k', 'db', 'fs', 'id', 'js'],
          properties: 'never',
        },
      ],
      'no-magic-numbers': [
        'error',
        {
          ignore: NO_MAGIC_NUMBERS_IGNORE,
          ignoreArrayIndexes: true,
          ignoreDefaultValues: true,
          ignoreClassFieldInitialValues: true,
          enforceConst: true,
          detectObjects: false,
        },
      ],
    },
  },

  {
    files: ['**/*.js'],
    ...tseslint.configs.disableTypeChecked,
  },

  {
    files: ['packages/db/src/schema/**/*.ts', 'packages/chain/src/abi/**/*.ts'],
    rules: {
      'no-magic-numbers': 'off',
      'sonarjs/no-duplicate-string': 'off',
    },
  },

  {
    files: ['packages/agent/src/cli.ts'],
    rules: {
      'no-console': 'off',
      'n/no-process-exit': 'off',
    },
  },

  eslintConfigPrettier,
)
