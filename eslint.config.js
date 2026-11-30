const nextPlugin = require('@next/eslint-plugin-next');
const reactPlugin = require('eslint-plugin-react');
const hooksPlugin = require('eslint-plugin-react-hooks');
const tsPlugin = require('@typescript-eslint/eslint-plugin');
const tsParser = require('@typescript-eslint/parser');
const simpleImportSort = require('eslint-plugin-simple-import-sort');

module.exports = [
  {
    ignores: [
      'node_modules/**',
      '.next/**',
      'out/**',
      'dist/**',
      'build/**',
      'coverage/**',
      'playwright-report/**',
      'test-results/**',
      '*.config.js',
      '*.config.mjs',
      'public/**',
      '.agents/**',
      '.eslintrc.json',
    ],
  },
  {
    files: ['**/*.{js,jsx,ts,tsx}'],
    languageOptions: {
      parser: tsParser,
      parserOptions: {
        ecmaVersion: 'latest',
        sourceType: 'module',
        ecmaFeatures: {
          jsx: true,
        },
      },
    },
    plugins: {
      '@next/next': nextPlugin,
      'react': reactPlugin,
      'react-hooks': hooksPlugin,
      '@typescript-eslint': tsPlugin,
      'simple-import-sort': simpleImportSort,
    },
    rules: {
      // Import sorting
      'simple-import-sort/imports': 'error',
      'simple-import-sort/exports': 'error',
      // Next.js rules
      '@next/next/no-html-link-for-pages': 'error',
      '@next/next/no-img-element': 'error',

      // React rules  
      'react/jsx-uses-react': 'off',
      'react/react-in-jsx-scope': 'off',
      'react/no-unescaped-entities': 'off',
      'react/prop-types': 'off',
      
      // React Hooks
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',

      // TypeScript rules
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
          caughtErrorsIgnorePattern: '^_',
        },
      ],

      // General JavaScript/TypeScript rules
      'no-console': ['error', { allow: ['warn', 'error'] }],
      'prefer-const': 'error',
      'no-var': 'error',
    },
  },
  {
    files: ['app/**/*.tsx', 'components/**/*.tsx'],
    ignores: ['components/ui/**', 'app/global-error.tsx', 'app/**/opengraph-image.tsx', 'app/**/twitter-image.tsx', 'app/**/icon.tsx', 'app/**/apple-icon.tsx', 'app/emails/**'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: "JSXOpeningElement[name.name=/^[a-z]/] > JSXAttribute[name.name='title']",
          message: 'Design system: use Tooltip from components/ui, never the HTML title attribute.',
        },
        {
          selector: "JSXOpeningElement[name.name=/^(select|textarea)$/]",
          message: 'Design system: use Select or Textarea from components/ui.',
        },
        {
          selector: "JSXAttribute[name.name='className'] Literal[value=/(^|\\s)uppercase(\\s|$)/]",
          message: 'Design system: sentence case only, no all-caps text. Use DetailLabel for small labels.',
        },
        {
          selector: "JSXAttribute[name.name='className'] Literal[value=/(^|\\s)(\\S+:)?shadow-(xs|sm|md|lg|xl|2xl)(\\s|$)/]",
          message: 'Design system: no shadows. Use a border.',
        },
        {
          selector: "JSXAttribute[name.name='className'] Literal[value=/(^|\\s)(\\S+:)?ring-[1-9]/]",
          message: 'Design system: focus is a border colour change, never a ring.',
        },
        {
          selector: "JSXAttribute[name.name='className'] Literal[value=/scrollbar-color|scrollbar-width:thin/]",
          message: 'Design system: the thin scrollbar is global (styles/globals.css). Setting scrollbar-color or scrollbar-width replaces it with the native one.',
        },
        {
          selector: "JSXAttribute[name.name='className'] Literal[value=/fixed inset-0/]",
          message: 'Design system: build overlays on Dialog or Sheet from components/ui.',
        },
        {
          selector: "JSXAttribute[name.name=/^(title|subtitle|label|badge)$/] > Literal[value=/^[A-Z][a-z]+ (?!(Calendar|Spot|Pay|Maps)\\b)[A-Z][a-z]+\\b/]",
          message: 'Design system: sentence case for headings, labels and buttons ("Add new package", not "Add New Package").',
        },
      ],
    },
  },
  {
    files: ['tests/e2e/**/*.{js,jsx,ts,tsx}'],
    rules: {
      'react-hooks/rules-of-hooks': 'off',
    },
  },
];
