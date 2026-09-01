import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      '**/dist/**',
      '**/node_modules/**',
      '.factory/**',
      '.factory-spaces/**',
      '.factory-artifacts/**',
      '.factory-tmp/**',
      'docs/normative/**',
      'scripts/tmp-*.mjs',
      'scripts/_*.mjs',
    ],
  },
  ...tseslint.configs.recommended,
  {
    files: ['packages/**/*.{ts,js,mjs}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: '@agentdb/api',
              message: 'packages must not import services',
            },
            {
              name: '@agentdb/coordinator',
              message: 'packages must not import services',
            },
          ],
          patterns: [
            {
              group: ['**/services/**', '*/services/*', '../*/services/**'],
              message: 'packages must not import the services tree',
            },
            {
              group: ['@agentdb/*/src', '@agentdb/*/src/*'],
              message: 'import a package public export, not package internals',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['packages/deployment/**/*.{ts,js,mjs}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['**/services/**', '*/services/*', '../*/services/**'],
              message: 'deployment must compose services through their public package exports',
            },
            {
              group: ['@agentdb/*/src', '@agentdb/*/src/*'],
              message: 'import a package public export, not package internals',
            },
          ],
        },
      ],
    },
  },
);
