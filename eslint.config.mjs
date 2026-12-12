import stylistic from '@stylistic/eslint-plugin';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/coverage',
      '**/dist/**',
      '**/android/**',
      '**/ios/**',
      '**/generated/**',
      '**/routeTree.gen.ts',
      '**/*.generated.ts',
    ],
  },
  {
    files: [
      'apps/*/src/**/*.{ts,tsx}',
      'apps/*/tests/**/*.ts',
      'packages/*/src/**/*.ts',
    ],
    languageOptions: {
      parser: tseslint.parser,
    },
    plugins: {
      '@stylistic': stylistic,
    },
    rules: {
      '@stylistic/padding-line-between-statements': [
        'error',
        {
          blankLine: 'always',
          prev: '*',
          next: [
            'function',
            'class',
            'interface',
            'type',
            'enum',
            'export',
          ],
        },
        {
          blankLine: 'always',
          prev: 'import',
          next: '*',
        },
        {
          blankLine: 'any',
          prev: 'import',
          next: 'import',
        },
      ],
      '@stylistic/lines-between-class-members': [
        'error',
        'always',
        {
          exceptAfterSingleLine: true,
        },
      ],
    },
  },
);
