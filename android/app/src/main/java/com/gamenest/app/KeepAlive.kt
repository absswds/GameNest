package com.gamenest.app

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.os.SystemClock
import android.provider.Settings
import android.util.Log
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity

/**
 * Asks for what a phone needs to keep a room alive while its host is in another app: the
 * notification, no battery saving, and on phones with their own app killer a switch only the player
 * can find. Each is asked once, when a room is opened; again only after the system did kill a room.
 * Create it in onCreate (it registers for activity results).
 */
class KeepAlive(private val activity: AppCompatActivity) {

    private val prefs = activity.getSharedPreferences("keepalive", Context.MODE_PRIVATE)
    private val notifications = activity.registerForActivityResult(ActivityResultContracts.RequestPermission()) {
        RoomService.refresh()
        askBattery()
    }
    private val battery = activity.registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { askVendor() }
    private var text: Context = activity
    private var killed = false

    /** @param texts a context in the page's language */
    fun roomOpened(texts: Context) {
        text = texts
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            activity.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED && once("notifications")) {
            notifications.launch(Manifest.permission.POST_NOTIFICATIONS)
        } else askBattery()
    }

    @SuppressLint("BatteryLife") // a game server for the people in the room: they drop out when it sleeps
    private fun askBattery() {
        val power = activity.getSystemService(Context.POWER_SERVICE) as PowerManager
        if (power.isIgnoringBatteryOptimizations(activity.packageName)) { askVendor(); return }
        if (!once("battery") && !killed) return
        dialog(if (killed) R.string.keep_killed_title else R.string.keep_title, R.string.keep_text, R.string.keep_allow) {
            try {
                battery.launch(Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + activity.packageName)))
            } catch (e: Exception) {
                Log.w(TAG, "no battery dialog", e)
                askVendor()
            }
        }
    }

    private fun askVendor() {
        if (VENDORS.none { Build.MANUFACTURER.contains(it, true) || Build.BRAND.contains(it, true) }) { killed = false; return }
        if (!once("vendor") && !killed) return
        killed = false
        dialog(R.string.keep_vendor_title, R.string.keep_vendor_text, R.string.keep_settings) {
            try {
                activity.startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + activity.packageName)))
            } catch (e: Exception) { Log.w(TAG, "no app settings", e) }
        }
    }

    private fun dialog(title: Int, message: Int, yes: Int, action: () -> Unit) {
        if (activity.isFinishing || activity.isDestroyed) return
        AlertDialog.Builder(activity)
            .setTitle(text.getString(title))
            .setMessage(text.getString(message))
            .setPositiveButton(text.getString(yes)) { _, _ -> action() }
            .setNegativeButton(text.getString(R.string.keep_later), null)
            .show()
    }

    private fun once(what: String): Boolean {
        if (prefs.getBoolean(what, false)) return false
        prefs.edit().putBoolean(what, true).apply()
        return true
    }

    /** A new process. If the last one had a room in the background and never came back, the system killed it. */
    fun processStarted() {
        val away = awaySince(activity)
        setAway(activity, false)
        val now = System.currentTimeMillis()
        val booted = now - SystemClock.elapsedRealtime()
        val installed = activity.packageManager.getPackageInfo(activity.packageName, 0).lastUpdateTime
        killed = away > maxOf(booted, installed) && now - away < RoomService.MAX_BACKGROUND_MS
    }

    companion object {
        private const val TAG = "LocalGames"
        private val VENDORS = listOf("xiaomi", "redmi", "poco", "huawei", "honor", "oppo", "realme", "oneplus", "vivo", "iqoo", "meizu")

        private fun prefs(context: Context) = context.getSharedPreferences("keepalive", Context.MODE_PRIVATE)
        private fun awaySince(context: Context) = prefs(context).getLong("away", 0)

        /** commit(): on the way out the process may be gone before apply() has written anything. */
        @SuppressLint("ApplySharedPref")
        fun setAway(context: Context, away: Boolean) {
            if (!away && awaySince(context) == 0L) return
            prefs(context).edit().putLong("away", if (away) System.currentTimeMillis() else 0L).commit()
        }
    }
}
