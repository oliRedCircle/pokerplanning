/* eslint-env node */
module.exports = {
    root: true,
    env: { browser: true, es2021: true, node: true },
    parser: '@typescript-eslint/parser',
    parserOptions: { ecmaVersion: 'latest', sourceType: 'module' },
    plugins: ['react-refresh', 'react', '@typescript-eslint', 'react-hooks'],
    extends: [
        'eslint:recommended',
        'plugin:react/recommended',
        'plugin:@typescript-eslint/recommended',
        'plugin:react-hooks/recommended',
        'plugin:react-refresh/recommended',
        'prettier'
    ],
    settings: { react: { version: 'detect' } },
    rules: {
        'react/react-in-jsx-scope': 'off'
    }
}
