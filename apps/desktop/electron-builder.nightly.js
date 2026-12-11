// electron-builder configuration of a nightly build: electron-builder.yml with the nightly identity
// from public/appIdentity.js, so that a nightly installs next to a stable build instead of over it
// and keeps its own data. The nightly workflow packages with `--config electron-builder.nightly.js`.
const { NIGHTLY } = require("./public/appIdentity.js");

module.exports = {
  extends: "electron-builder.yml",
  appId: NIGHTLY.id,
  // Names the installers, the macOS app bundle, the Windows shortcuts and the Linux desktop entry.
  productName: NIGHTLY.name,
  extraMetadata: {
    // The packaged package.json's productName names the data folder and tells the main process
    // that it runs as a nightly.
    productName: NIGHTLY.name,
    // The Linux package and executable, the Windows install folder and the updater's download
    // folder are named after it.
    name: NIGHTLY.packageName,
  },
  // No link schemes in the macOS Info.plist or the Linux desktop entry (see NIGHTLY in appIdentity.js).
  protocols: [],
  appx: {
    identityName: NIGHTLY.id,
  },
  deb: {
    // electron-builder.yml names the stable package's file; ${name} is the package name above.
    artifactName: "${name}_${version}_${arch}.${ext}",
  },
  publish: {
    channel: NIGHTLY.updateChannel,
    releaseType: "prerelease",
  },
};
