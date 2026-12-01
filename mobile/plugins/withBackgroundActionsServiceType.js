const { withAndroidManifest } = require('expo/config-plugins');

const SERVICE = 'com.asterinet.react.bgactions.RNBackgroundActionsTask';
const WAKE_LOCK_PERMISSION = 'android.permission.WAKE_LOCK';
const IGNORE_BATTERY_PERMISSION = 'android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS';

/**
 * 1. Android 14+ 要求前台服务在 Manifest 里声明 foregroundServiceType,
 *    react-native-background-actions 自带的 Manifest 没有声明,这里补上 dataSync。
 * 2. HeadlessJsTaskService 在息屏后通过 PowerManager.PARTIAL_WAKE_LOCK 保活 CPU,
 *    必须声明 WAKE_LOCK 权限,否则息屏瞬间会抛 SecurityException 或被系统冻结。
 */
module.exports = function withBackgroundActionsServiceType(config) {
  return withAndroidManifest(config, (cfg) => {
    const manifest = cfg.modResults.manifest;

    // 确保 WAKE_LOCK 与 REQUEST_IGNORE_BATTERY_OPTIMIZATIONS 权限已声明
    const permissions = manifest['uses-permission'] ?? [];
    for (const perm of [WAKE_LOCK_PERMISSION, IGNORE_BATTERY_PERMISSION]) {
      const hasPerm = permissions.some((p) => p.$?.['android:name'] === perm);
      if (!hasPerm) {
        permissions.push({ $: { 'android:name': perm } });
      }
    }
    manifest['uses-permission'] = permissions;

    const application = manifest.application?.[0];
    if (!application) return cfg;

    const services = application.service ?? [];
    const existing = services.find((s) => s.$?.['android:name'] === SERVICE);
    if (existing) {
      existing.$['android:foregroundServiceType'] = 'dataSync';
    } else {
      services.push({
        $: {
          'android:name': SERVICE,
          'android:foregroundServiceType': 'dataSync',
        },
      });
      application.service = services;
    }
    return cfg;
  });
};
