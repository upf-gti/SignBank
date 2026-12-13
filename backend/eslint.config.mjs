import tsPlugin from '@typescript-eslint/eslint-plugin';
import globals from 'globals';

// Formatting is left to Prettier (npm run format); lint only checks code problems.
export default [
  { ignores: ['dist/**', 'node_modules/**', 'coverage/**', 'scripts/**', 'prisma/**/*.js'] },
  ...tsPlugin.configs['flat/recommended'],
  {
    files: ['**/*.ts'],
    languageOptions: {
      globals: { ...globals.node, ...globals.jest },
    },
    rules: {
      '@typescript-eslint/no-explicit-any': 'off',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', ignoreRestSiblings: true }],
    },
  },
];
