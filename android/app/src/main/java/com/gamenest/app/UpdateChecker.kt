package com.gamenest.app

import android.content.Context
import android.content.Intent
import android.content.SharedPreferences
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.util.Log
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import org.json.JSONObject
import java.io.InputStreamReader
import java.lang.ref.WeakReference
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.concurrent.thread

/**
 * Checks GitHub Releases once per process for a newer version of the Android app.
 * Never downloads an APK and stays silent on network, timeout, rate-limit or parse errors.
 */
object UpdateChecker {
    private const val TAG = "LocalGames"
    private const val LATEST_URL = "https://api.github.com/repos/absswds/GameNest/releases/latest"
    private const val ALLOWED_URL_PREFIX = "https://github.com/absswds/GameNest/"
    private const val USER_AGENT = "GameNest-Android"
    private const val TIMEOUT_MS = 5_000
    private const val MAX_BODY_CHARS = 256 * 1024
    private const val PREFS_NAME = "update_check"
    private const val KEY_DISMISSED = "dismissed_tag"

    private val checked = AtomicBoolean(false)
    private val shown = AtomicBoolean(false)
    private val mainHandler = Handler(Looper.getMainLooper())

    private class ReleaseInfo(val tag: String, val url: String)

    /** Starts a one-shot background check. Safe to call on every Activity creation. */
    fun check(activity: AppCompatActivity, textsFor: (AppCompatActivity) -> Context = { it }) {
        if (!checked.compareAndSet(false, true)) return
        val appContext = activity.applicationContext
        val activityRef = WeakReference(activity)
        val currentVersion = BuildConfig.VERSION_NAME
        thread(name = "update-check") {
            val release = fetchLatest() ?: return@thread
            if (!isNewer(release.tag, currentVersion)) return@thread
            if (!isAllowedUrl(release.url)) return@thread
            val prefs = appContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            if (prefs.getString(KEY_DISMISSED, null) == release.tag) return@thread
            mainHandler.post {
                val host = activityRef.get() ?: return@post
                if (host.isFinishing || host.isDestroyed) return@post
                if (!shown.compareAndSet(false, true)) return@post
                showDialog(host, textsFor(host), release, prefs)
            }
        }
    }

    /** Returns true when [latest] is numerically newer than [current] (ignores leading v and suffixes like -debug). */
    @JvmStatic
    fun isNewer(latest: String, current: String): Boolean {
        val a = parseVersion(latest) ?: return false
        val b = parseVersion(current) ?: return false
        val len = maxOf(a.size, b.size)
        for (i in 0 until len) {
            val av = if (i < a.size) a[i] else 0L
            val bv = if (i < b.size) b[i] else 0L
            if (av != bv) return av > bv
        }
        return false
    }

    private fun isAllowedUrl(url: String): Boolean =
        url.startsWith(ALLOWED_URL_PREFIX) && url.none { it.isWhitespace() }

    private fun parseVersion(raw: String): LongArray? {
        val trimmed = raw.trim()
        val withoutV = if (trimmed.startsWith('v') || trimmed.startsWith('V')) trimmed.substring(1) else trimmed
        val core = withoutV.substringBefore('-').substringBefore('+').trim()
        if (core.isEmpty()) return null
        val parts = core.split('.')
        val nums = LongArray(parts.size)
        for (i in parts.indices) {
            val n = parts[i].toLongOrNull() ?: return null
            if (n < 0L) return null
            nums[i] = n
        }
        return nums
    }

    private fun fetchLatest(): ReleaseInfo? {
        var conn: HttpURLConnection? = null
        return try {
            conn = (URL(LATEST_URL).openConnection() as HttpURLConnection).apply {
                requestMethod = "GET"
                connectTimeout = TIMEOUT_MS
                readTimeout = TIMEOUT_MS
                setRequestProperty("User-Agent", USER_AGENT)
                setRequestProperty("Accept", "application/vnd.github+json")
            }
            if (conn.responseCode != HttpURLConnection.HTTP_OK) return null
            val body = readBody(conn) ?: return null
            val json = JSONObject(body)
            val tag = json.optString("tag_name", "").trim()
            val url = json.optString("html_url", "").trim()
            if (tag.isEmpty() || !isAllowedUrl(url)) return null
            ReleaseInfo(tag, url)
        } catch (e: Exception) {
            null
        } finally {
            conn?.disconnect()
        }
    }

    private fun readBody(conn: HttpURLConnection): String? {
        val sb = StringBuilder()
        val buf = CharArray(4096)
        InputStreamReader(conn.inputStream, Charsets.UTF_8).use { reader ->
            while (true) {
                val n = reader.read(buf)
                if (n <= 0) break
                if (sb.length + n > MAX_BODY_CHARS) return null
                sb.append(buf, 0, n)
            }
        }
        return sb.toString()
    }

    private fun showDialog(
        activity: AppCompatActivity,
        texts: Context,
        release: ReleaseInfo,
        prefs: SharedPreferences
    ) {
        try {
            AlertDialog.Builder(activity)
                .setTitle(texts.getString(R.string.update_title))
                .setMessage(texts.getString(R.string.update_message, release.tag))
                .setPositiveButton(texts.getString(R.string.update_open)) { _, _ ->
                    if (!isAllowedUrl(release.url)) return@setPositiveButton
                    try {
                        activity.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(release.url)))
                    } catch (e: Exception) {
                        Log.w(TAG, "open download page failed", e)
                    }
                }
                .setNegativeButton(texts.getString(R.string.update_later)) { _, _ ->
                    prefs.edit().putString(KEY_DISMISSED, release.tag).apply()
                }
                .show()
        } catch (e: Exception) {
            Log.w(TAG, "update dialog failed", e)
        }
    }
}
