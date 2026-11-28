import nx from '@nx/eslint-plugin';
import globals from 'globals';

export default [
    { ignores: ['**/dist/**', '**/coverage/**'] },
    ...nx.configs['flat/base'],
    {
        files: ['**/*.ts', '**/*.tsx', '**/*.js', '**/*.jsx'],
        rules: {
            '@nx/enforce-module-boundaries': [
                'error',
                {
                    enforceBuildableLibDependency: true,
                    allow: [],
                    depConstraints: [
                        {
                            sourceTag: '*',
                            onlyDependOnLibsWithTags: ['*'],
                        },
                    ],
                },
            ],
        },
    },
    ...nx.configs['flat/typescript'],
    ...nx.configs['flat/javascript'],
    {
        files: ['**/*.spec.{ts,tsx,js,jsx}'],
        languageOptions: { globals: globals.jest },
    },
];
