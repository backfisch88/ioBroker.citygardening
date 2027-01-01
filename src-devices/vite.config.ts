import react from '@vitejs/plugin-react';
import commonjs from 'vite-plugin-commonjs';
import { federation } from '@module-federation/vite';
import { moduleFederationShared } from '@iobroker/dm-widgets/modulefederation.devices.config';

/**
 * The tiles of Citygardening for the devices app.
 *
 * React and MUI of the devices app are taken from its globals through `@iobroker/dm-widgets`; the views use no hooks,
 * so it does not matter which copy of the JSX runtime creates their elements.
 */
const config = {
    plugins: [
        federation({
            manifest: true,
            name: 'DevicesWidgetCitygardeningSet',
            filename: 'customDevices.js',
            exposes: {
                './Components': './src/Components.tsx',
                './translations': './src/translations',
            },
            remotes: {},
            // MUI and gui-components are only imported as types here; their runtime comes from the host's globals.
            // Sharing them would bundle megabytes of fallback copies that are never loaded.
            shared: moduleFederationShared(['react', 'react-dom', '@iobroker/dm-widgets']),
            dts: false,
        }),
        react(),
        commonjs(),
    ],
    resolve: {
        dedupe: ['react', 'react-dom'],
    },
    base: './',
    build: {
        // Top-level await, emitted by the federation plugin, needs chrome89+
        target: 'chrome89',
        outDir: './build',
        rollupOptions: {
            onwarn(warning: { code: string }, warn: (warning: { code: string }) => void): void {
                // Suppress "Module level directives cause errors when bundled" warnings
                if (warning.code === 'MODULE_LEVEL_DIRECTIVE') {
                    return;
                }
                warn(warning);
            },
        },
    },
};

export default config;
