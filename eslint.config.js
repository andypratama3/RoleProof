import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['dist/', 'coverage/', 'node_modules/', '.roleproof/'] },
  js.configs.recommended,
  ...tseslint.configs.strict,
);
