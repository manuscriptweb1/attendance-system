const fs = require('fs');
const path = require('path');
const { withDangerousMod } = require('@expo/config-plugins');

const GRADLE_9_9_4_URL = 'https\\://services.gradle.org/distributions/gradle-9.9.4-bin.zip';

module.exports = function withPatchedGradle(config) {
  return withDangerousMod(config, [
    'android',
    async (cfg) => {
      const wrapperPath = path.join(
        cfg.modRequest.platformProjectRoot,
        'gradle',
        'wrapper',
        'gradle-wrapper.properties'
      );
      if (fs.existsSync(wrapperPath)) {
        let content = fs.readFileSync(wrapperPath, 'utf8');
        content = content.replace(
          /^distributionUrl=.*$/m,
          `distributionUrl=${GRADLE_9_9_4_URL}`
        );
        fs.writeFileSync(wrapperPath, content, 'utf8');
      }
      return cfg;
    },
  ]);
};
