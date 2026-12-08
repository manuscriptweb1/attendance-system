const { withAndroidManifest } = require('@expo/config-plugins');

/**
 * Disables Android Google Auto Backup so uninstalling and reinstalling the app
 * never restores old SecureStore auth tokens or App Lock biometric flags.
 */
module.exports = function withNoAutoBackup(config) {
  return withAndroidManifest(config, (cfg) => {
    const app = cfg.modResults?.manifest?.application?.[0];
    if (app && app.$) {
      app.$['android:allowBackup'] = 'false';
      app.$['android:fullBackupContent'] = 'false';
    }
    return cfg;
  });
};
