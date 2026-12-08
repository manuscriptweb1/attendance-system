const fs = require('fs');
const path = require('path');
const { withDangerousMod, withMainApplication } = require('@expo/config-plugins');

const MODULE_JAVA = `package __PACKAGE__;

import android.content.ContentResolver;
import android.provider.Settings;
import com.facebook.react.bridge.Arguments;
import com.facebook.react.bridge.Promise;
import com.facebook.react.bridge.ReactApplicationContext;
import com.facebook.react.bridge.ReactContextBaseJavaModule;
import com.facebook.react.bridge.ReactMethod;
import com.facebook.react.bridge.WritableMap;

public class DeviceSecurityModule extends ReactContextBaseJavaModule {
  public DeviceSecurityModule(ReactApplicationContext reactContext) {
    super(reactContext);
  }

  @Override
  public String getName() {
    return "DeviceSecurityModule";
  }

  @ReactMethod
  public void getSecurityFlags(Promise promise) {
    try {
      ContentResolver cr = getReactApplicationContext().getContentResolver();
      boolean developerOptionsEnabled =
          Settings.Global.getInt(cr, Settings.Global.DEVELOPMENT_SETTINGS_ENABLED, 0) != 0;
      boolean usbDebuggingEnabled =
          Settings.Global.getInt(cr, Settings.Global.ADB_ENABLED, 0) != 0;

      WritableMap result = Arguments.createMap();
      result.putBoolean("developerOptionsEnabled", developerOptionsEnabled);
      result.putBoolean("usbDebuggingEnabled", usbDebuggingEnabled);
      promise.resolve(result);
    } catch (Exception e) {
      promise.reject("SECURITY_CHECK_ERROR", e);
    }
  }
}
`;

const PACKAGE_JAVA = `package __PACKAGE__;

import com.facebook.react.ReactPackage;
import com.facebook.react.bridge.NativeModule;
import com.facebook.react.bridge.ReactApplicationContext;
import com.facebook.react.uimanager.ViewManager;

import java.util.Collections;
import java.util.List;

public class DeviceSecurityPackage implements ReactPackage {
  @Override
  public List<NativeModule> createNativeModules(ReactApplicationContext reactContext) {
    return Collections.<NativeModule>singletonList(new DeviceSecurityModule(reactContext));
  }

  @Override
  public List<ViewManager> createViewManagers(ReactApplicationContext reactContext) {
    return Collections.emptyList();
  }
}
`;

module.exports = function withDeveloperOptionsGuard(config) {
  config = withDangerousMod(config, [
    'android',
    async (cfg) => {
      const packageName = cfg.android?.package || 'com.mtm.attendance';
      const packagePath = packageName.replace(/\./g, path.sep);
      const targetDir = path.join(
        cfg.modRequest.platformProjectRoot,
        'app',
        'src',
        'main',
        'java',
        packagePath
      );
      fs.mkdirSync(targetDir, { recursive: true });
      fs.writeFileSync(
        path.join(targetDir, 'DeviceSecurityModule.java'),
        MODULE_JAVA.replace('__PACKAGE__', packageName),
        'utf8'
      );
      fs.writeFileSync(
        path.join(targetDir, 'DeviceSecurityPackage.java'),
        PACKAGE_JAVA.replace('__PACKAGE__', packageName),
        'utf8'
      );
      return cfg;
    },
  ]);

  config = withMainApplication(config, (cfg) => {
    const packageName = cfg.android?.package || 'com.mtm.attendance';
    let contents = cfg.modResults.contents;
    const isKotlin = cfg.modResults.language === 'kt';

    if (!contents.includes('DeviceSecurityPackage')) {
      if (isKotlin) {
        contents = contents.replace(
          /PackageList\(this\)\.packages\.apply\s*\{/,
          `PackageList(this).packages.apply {\n              add(${packageName}.DeviceSecurityPackage())`
        );
        if (!contents.includes('DeviceSecurityPackage')) {
          contents = contents.replace(
            /val packages = PackageList\(this\)\.packages/,
            `val packages = PackageList(this).packages\n      packages.add(${packageName}.DeviceSecurityPackage())`
          );
        }
      } else {
        contents = contents.replace(
          /List<ReactPackage> packages = new PackageList\(this\)\.getPackages\(\);/,
          `List<ReactPackage> packages = new PackageList(this).getPackages();\n      packages.add(new ${packageName}.DeviceSecurityPackage());`
        );
      }
      cfg.modResults.contents = contents;
    }

    return cfg;
  });

  return config;
};
