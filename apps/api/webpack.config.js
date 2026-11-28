const { NxAppWebpackPlugin } = require('@nx/webpack/app-plugin');

module.exports = {
    mode: process.env.NX_TASK_TARGET_CONFIGURATION === 'development' ? 'development' : 'production',
    plugins: [
        new NxAppWebpackPlugin({
            target: 'node',
            compiler: 'tsc',
            outputPath: '../../dist/apps/api',
            outputHashing: 'none',
            main: './src/main.ts',
            tsConfig: './tsconfig.app.json',
            assets: ['./src/assets'],
        }),
    ],
};
