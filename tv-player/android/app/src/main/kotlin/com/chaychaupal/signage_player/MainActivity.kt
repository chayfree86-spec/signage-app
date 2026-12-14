package com.chaychaupal.signage_player

import android.app.PendingIntent
import android.app.admin.DevicePolicyManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInstaller
import android.os.Build
import android.os.Bundle
import android.view.WindowManager
import androidx.core.content.FileProvider
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel
import java.io.File
import java.io.FileInputStream

class MainActivity : FlutterActivity() {
    private var resumed = false

    companion object {
        private const val APPS_CHANNEL = "com.chaychaupal.signage_player/apps"
        private const val UPDATER_CHANNEL = "com.chaychaupal.signage_player/updater"
        private val TV_PACKAGES = setOf(
            "com.chaychaupal.signage_player", "com.netflix.ninja", "com.jio.tv",
            "in.startv.hotstar", "com.amazon.amazonvideo.livingroom", "com.sonyliv",
            "com.graymatrix.did", "com.google.android.youtube.tv",
        )
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    }

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, APPS_CHANNEL)
            .setMethodCallHandler { call, result ->
                val packageName = call.argument<String>("packageName")?.trim().orEmpty()
                when (call.method) {
                    "getInstalledApps" -> result.success(TV_PACKAGES.filter { resolveLaunchIntent(it) != null })
                    "isAppInstalled" -> result.success(resolveLaunchIntent(packageName) != null)
                    "launchApp" -> result.success(openTvApp(packageName))
                    else -> result.notImplemented()
                }
            }

        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, UPDATER_CHANNEL)
            .setMethodCallHandler { call, result ->
                when (call.method) {
                    "getAppInfo" -> {
                        val pkgInfo = packageManager.getPackageInfo(packageName, 0)
                        val versionCode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                            pkgInfo.longVersionCode.toInt()
                        } else {
                            @Suppress("DEPRECATION")
                            pkgInfo.versionCode
                        }
                        val dpm = getSystemService(Context.DEVICE_POLICY_SERVICE) as? DevicePolicyManager
                        result.success(
                            mapOf(
                                "versionCode" to versionCode,
                                "versionName" to (pkgInfo.versionName ?: "0.1.0"),
                                "isDeviceOwner" to (dpm?.isDeviceOwnerApp(packageName) == true),
                            )
                        )
                    }
                    "installApk" -> {
                        val path = call.argument<String>("path")?.trim().orEmpty()
                        val apkFile = File(path)
                        if (path.isEmpty() || !apkFile.exists()) {
                            result.success(false)
                            return@setMethodCallHandler
                        }
                        val dpm = getSystemService(Context.DEVICE_POLICY_SERVICE) as? DevicePolicyManager
                        if (dpm?.isDeviceOwnerApp(packageName) == true) {
                            result.success(installSilently(apkFile))
                        } else {
                            result.success(launchSystemInstaller(apkFile))
                        }
                    }
                    else -> result.notImplemented()
                }
            }
    }

    override fun onResume() {
        super.onResume()
        resumed = true
    }

    override fun onPause() {
        resumed = false
        super.onPause()
    }

    private fun openTvApp(packageName: String): String {
        if (!resumed) return "not_ready"
        val intent = resolveLaunchIntent(packageName) ?: return "missing"
        return try {
            startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            "opened"
        } catch (_: android.content.ActivityNotFoundException) {
            "missing"
        } catch (_: SecurityException) {
            "failed"
        }
    }

    private fun resolveLaunchIntent(packageName: String): Intent? {
        if (packageName !in TV_PACKAGES) return null
        if (packageName == this.packageName) {
            return Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_REORDER_TO_FRONT)
        }
        val intent = packageManager.getLeanbackLaunchIntentForPackage(packageName)
            ?: packageManager.getLaunchIntentForPackage(packageName)
        // Older Google Play archives resolve to a restore stub instead of the app.
        return intent?.takeUnless {
            it.component?.className == "com.google.android.archive.ReactivateActivity"
        }
    }

    private fun installSilently(apkFile: File): Boolean {
        return try {
            val installer = packageManager.packageInstaller
            val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL)
            val sessionId = installer.createSession(params)
            installer.openSession(sessionId).use { session ->
                FileInputStream(apkFile).use { input ->
                    session.openWrite("base.apk", 0, apkFile.length()).use { output ->
                        input.copyTo(output)
                        session.fsync(output)
                    }
                }
                val statusIntent = Intent(this, UpdateReceiver::class.java)
                val flags = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_MUTABLE
                } else {
                    PendingIntent.FLAG_UPDATE_CURRENT
                }
                val pendingIntent = PendingIntent.getBroadcast(this, sessionId, statusIntent, flags)
                session.commit(pendingIntent.intentSender)
            }
            true
        } catch (_: Exception) {
            false
        }
    }

    private fun launchSystemInstaller(apkFile: File): Boolean {
        return try {
            val uri = FileProvider.getUriForFile(this, "${packageName}.fileprovider", apkFile)
            val intent = Intent(Intent.ACTION_VIEW).apply {
                setDataAndType(uri, "application/vnd.android.package-archive")
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            startActivity(intent)
            true
        } catch (_: Exception) {
            false
        }
    }
}
