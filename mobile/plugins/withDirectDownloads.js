const fs = require('fs');
const path = require('path');
const { withDangerousMod, withMainApplication } = require('@expo/config-plugins');

const MODULE_JAVA = `package __PACKAGE__;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;

import com.facebook.react.bridge.Promise;
import com.facebook.react.bridge.ReactApplicationContext;
import com.facebook.react.bridge.ReactContextBaseJavaModule;
import com.facebook.react.bridge.ReactMethod;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;

public class DirectDownloadsModule extends ReactContextBaseJavaModule {
  public DirectDownloadsModule(ReactApplicationContext reactContext) {
    super(reactContext);
  }

  @Override
  public String getName() {
    return "DirectDownloadsModule";
  }

  @ReactMethod
  public void saveBase64ToDownloads(String fileName, String mimeType, String base64Data, Promise promise) {
    try {
      byte[] bytes = Base64.decode(base64Data, Base64.DEFAULT);
      ReactApplicationContext ctx = getReactApplicationContext();

      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
        ContentResolver resolver = ctx.getContentResolver();
        ContentValues values = new ContentValues();
        values.put(MediaStore.Downloads.DISPLAY_NAME, fileName);
        values.put(MediaStore.Downloads.MIME_TYPE, mimeType != null ? mimeType : "application/pdf");
        values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
        values.put(MediaStore.Downloads.IS_PENDING, 1);

        Uri uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
        if (uri == null) {
          promise.reject("MEDIASTORE_INSERT_FAILED", "Failed to create file in Downloads.");
          return;
        }

        try (OutputStream out = resolver.openOutputStream(uri)) {
          if (out == null) {
            promise.reject("STREAM_OPEN_FAILED", "Failed to open output stream for Downloads.");
            return;
          }
          out.write(bytes);
          out.flush();
        }

        values.clear();
        values.put(MediaStore.Downloads.IS_PENDING, 0);
        resolver.update(uri, values, null, null);
        promise.resolve(uri.toString());
      } else {
        File downloadsDir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
        if (!downloadsDir.exists()) {
          downloadsDir.mkdirs();
        }
        File outFile = new File(downloadsDir, fileName);
        try (FileOutputStream fos = new FileOutputStream(outFile)) {
          fos.write(bytes);
          fos.flush();
        }
        MediaScannerConnection.scanFile(
          ctx,
          new String[]{outFile.getAbsolutePath()},
          new String[]{mimeType != null ? mimeType : "application/pdf"},
          (path, uri) -> promise.resolve(uri != null ? uri.toString() : outFile.getAbsolutePath())
        );
      }
    } catch (Exception e) {
      promise.reject("SAVE_DOWNLOAD_ERROR", e.getMessage(), e);
    }
  }

  @ReactMethod
  public void openContentUri(String uriString, String mimeType, Promise promise) {
    try {
      ReactApplicationContext ctx = getReactApplicationContext();
      Uri uri = Uri.parse(uriString);
      Intent intent = new Intent(Intent.ACTION_VIEW);
      intent.setDataAndType(uri, mimeType != null ? mimeType : "application/pdf");
      intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
      intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
      ctx.startActivity(intent);
      promise.resolve(true);
    } catch (Exception e) {
      promise.reject("OPEN_FILE_ERROR", e.getMessage(), e);
    }
  }
}
`;

const PACKAGE_JAVA = `package __PACKAGE__;

import androidx.annotation.Nullable;

import com.facebook.react.BaseReactPackage;
import com.facebook.react.bridge.NativeModule;
import com.facebook.react.bridge.ReactApplicationContext;
import com.facebook.react.module.model.ReactModuleInfo;
import com.facebook.react.module.model.ReactModuleInfoProvider;

import java.util.HashMap;
import java.util.Map;

public class DirectDownloadsPackage extends BaseReactPackage {
  @Nullable
  @Override
  public NativeModule getModule(String name, ReactApplicationContext reactContext) {
    if ("DirectDownloadsModule".equals(name)) {
      return new DirectDownloadsModule(reactContext);
    }
    return null;
  }

  @Override
  public ReactModuleInfoProvider getReactModuleInfoProvider() {
    return () -> {
      final Map<String, ReactModuleInfo> moduleInfos = new HashMap<>();
      moduleInfos.put(
        "DirectDownloadsModule",
        new ReactModuleInfo(
          "DirectDownloadsModule",
          DirectDownloadsModule.class.getName(),
          false,
          false,
          false,
          false
        )
      );
      return moduleInfos;
    };
  }
}
`;

module.exports = function withDirectDownloads(config) {
  config = withDangerousMod(config, [
    'android',
    async (cfg) => {
      const packageName = cfg.android?.package || 'com.mtm.officeattendance';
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
        path.join(targetDir, 'DirectDownloadsModule.java'),
        MODULE_JAVA.replace('__PACKAGE__', packageName),
        'utf8'
      );
      fs.writeFileSync(
        path.join(targetDir, 'DirectDownloadsPackage.java'),
        PACKAGE_JAVA.replace('__PACKAGE__', packageName),
        'utf8'
      );
      return cfg;
    },
  ]);

  config = withMainApplication(config, (cfg) => {
    const packageName = cfg.android?.package || 'com.mtm.officeattendance';
    let contents = cfg.modResults.contents;
    const isKotlin = cfg.modResults.language === 'kt';

    if (!contents.includes('DirectDownloadsPackage')) {
      if (isKotlin) {
        contents = contents.replace(
          /PackageList\(this\)\.packages\.apply\s*\{/,
          `PackageList(this).packages.apply {\n              add(${packageName}.DirectDownloadsPackage())`
        );
        if (!contents.includes('DirectDownloadsPackage')) {
          contents = contents.replace(
            /val packages = PackageList\(this\)\.packages/,
            `val packages = PackageList(this).packages\n      packages.add(${packageName}.DirectDownloadsPackage())`
          );
        }
      } else {
        contents = contents.replace(
          /List<ReactPackage> packages = new PackageList\(this\)\.getPackages\(\);/,
          `List<ReactPackage> packages = new PackageList(this).getPackages();\n      packages.add(new ${packageName}.DirectDownloadsPackage());`
        );
      }
      cfg.modResults.contents = contents;
    }

    return cfg;
  });

  return config;
};
