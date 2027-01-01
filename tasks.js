'use strict';

/**
 * Builds the tiles of the devices app: src-devices -> admin/dm-widgets. The result is committed.
 */
const { deleteFoldersRecursive, buildReact, copyFiles, npmInstall } = require('@iobroker/build-tools');

const src = `${__dirname}/src-devices/`;
const target = 'admin/dm-widgets';

async function main() {
    // emptied first, so that no chunk of an earlier build is shipped
    deleteFoldersRecursive(`${__dirname}/${target}`);
    deleteFoldersRecursive(`${src}build`);
    await npmInstall(src);
    await buildReact(src, { rootDir: src, vite: true });
    // mf-manifest.json belongs to the result: the devices app reads it next to the remote entry
    copyFiles(['src-devices/build/**/*', '!src-devices/build/index.html'], `${target}/`);
    // the icon of the tiles in the list of the devices app
    copyFiles(['admin/citygardening.png'], `${target}/`);
}

main().catch(error => {
    console.error(error);
    process.exit(2);
});
