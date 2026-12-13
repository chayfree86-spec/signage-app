package com.chaychaupal.signage_player

import android.content.pm.PackageManager
import android.os.Bundle
import android.view.KeyEvent
import android.view.WindowManager
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel

class MainActivity : FlutterActivity() {
    private var volumeChannel: MethodChannel? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    }

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        if (packageManager.hasSystemFeature(PackageManager.FEATURE_LEANBACK)) {
            volumeChannel = MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "signage/player_volume")
        }
    }

    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        val channel = volumeChannel ?: return super.dispatchKeyEvent(event)
        val change = when (event.keyCode) {
            KeyEvent.KEYCODE_DPAD_LEFT -> -10
            KeyEvent.KEYCODE_DPAD_RIGHT -> 10
            else -> return super.dispatchKeyEvent(event)
        }
        if (event.action == KeyEvent.ACTION_DOWN) channel.invokeMethod("adjust", change)
        return true
    }
}
