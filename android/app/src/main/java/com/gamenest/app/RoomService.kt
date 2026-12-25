package com.gamenest.app

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.content.res.Configuration
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.BitmapShader
import android.graphics.Canvas
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Shader
import android.net.wifi.WifiManager
import android.os.Build
import android.os.Handler
import android.os.HandlerThread
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import androidx.core.graphics.drawable.IconCompat
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.util.Locale
import kotlin.math.abs

/**
 * Keeps the game server reachable while the host looks at another app or turns the screen off.
 * Without it Android freezes the process a little later and everybody at the table drops out.
 *
 * Runs as long as a room is open. While the host is away it also holds the CPU and Wi-Fi locks and
 * shows how the game is going: whose turn it is, the clock, who is at the table. On Android 16 that
 * is a Live Update (the chip in the status bar and the card on the lock screen); older versions show
 * the same as a normal ongoing notification.
 */
class RoomService : Service() {

    /** A room on this phone's own server, as the page describes it (room-client.js tellApp). */
    class Room(val token: String, val game: String, val title: String, val lang: String)

    private class Seat(val index: Int, val name: String, val avatar: String, val bot: Boolean)

    private class Status(json: JSONObject) {
        val roomId: String = json.getString("roomId")
        val phase: String = json.getString("phase")
        val seat = json.getInt("seat")
        val turn = json.getInt("turn")
        val yourTurn = json.getBoolean("yourTurn")
        val maxPlayers = json.getInt("maxPlayers")
        val endsAt = json.getLong("msLeft").let { if (it > 0) System.currentTimeMillis() + it else 0L }
        val seats = json.getJSONArray("seats").let { a ->
            List(a.length()) { i -> a.getJSONObject(i).run { Seat(getInt("index"), getString("name"), optString("avatar"), optBoolean("bot")) } }
        }
        val cards = TableArt.cards(json.optJSONArray("cards"))
        val round = json.optJSONObject("round")?.run { getInt("n") to getInt("of") }

        /** Same picture as before, give or take the time the question took? Then leave the notification alone. */
        fun sameAs(o: Status?) = o != null && o.phase == phase && o.turn == turn && o.yourTurn == yourTurn &&
            o.seats.map { it.name } == seats.map { it.name } && o.cards == cards && o.round == round && abs(o.endsAt - endsAt) < 1500
    }

    private var wakeLock: PowerManager.WakeLock? = null
    private var wifiLock: WifiManager.WifiLock? = null
    private val handler = Handler(Looper.getMainLooper())
    private val giveUp = Runnable { finish() }
    private lateinit var poller: HandlerThread
    private lateinit var pollHandler: Handler
    private var status: Status? = null
    private var swipedAway = false // the player does not want to see it: no updates until they come back
    private var lastAlertAt = 0L
    private val art by lazy { TableArt(File(filesDir, "nodejs-project/public/assets/avatars/avatars.webp")) }
    private var cover: Bitmap? = null
    private var coverOf: String? = null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        poller = HandlerThread("room-status").apply { start() }
        pollHandler = Handler(poller.looper)
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_SWIPED) {
            swipedAway = true
            if (running == null) stopSelf()
            return START_NOT_STICKY
        }
        val notification = buildNotification()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE)
        } else {
            startForeground(NOTIFICATION_ID, notification)
        }
        running = this
        // The player may have left the room before the service got this far
        if (!wanted) finish() else if (away) goAway()
        return START_NOT_STICKY
    }

    /** Swiped away from the recent apps: the player wants the app gone, server included. */
    override fun onTaskRemoved(rootIntent: Intent?) {
        KeepAlive.setAway(this, false)
        finish()
        android.os.Process.killProcess(android.os.Process.myPid())
    }

    override fun onDestroy() {
        releaseLocks()
        poller.quitSafely()
        if (running === this) running = null
        super.onDestroy()
    }

    private fun finish() {
        releaseLocks()
        pollHandler.removeCallbacksAndMessages(null)
        running = null
        manager().cancel(TURN_ID)
        ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
        stopSelf()
    }

    private fun goAway() {
        acquireLocks()
        pollHandler.removeCallbacksAndMessages(null)
        status = null
        pollHandler.post(poll)
    }

    private fun comeBack() {
        releaseLocks()
        pollHandler.removeCallbacksAndMessages(null)
        status = null
        swipedAway = false
        manager().cancel(TURN_ID)
        show()
    }

    private fun show() {
        if (running === this && !swipedAway) manager().notify(NOTIFICATION_ID, buildNotification())
    }

    private fun acquireLocks() {
        if (wakeLock != null) return
        handler.postDelayed(giveUp, MAX_BACKGROUND_MS) // an abandoned room must not hold the Wi-Fi and the notification
        try {
            val power = getSystemService(Context.POWER_SERVICE) as PowerManager
            wakeLock = power.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "GameNest:room").apply {
                setReferenceCounted(false)
                acquire(MAX_BACKGROUND_MS)
            }
            val wifi = applicationContext.getSystemService(Context.WIFI_SERVICE) as WifiManager
            @Suppress("DEPRECATION")
            wifiLock = wifi.createWifiLock(WifiManager.WIFI_MODE_FULL_HIGH_PERF, "GameNest:room").apply {
                setReferenceCounted(false)
                acquire()
            }
        } catch (e: Exception) {
            Log.w(TAG, "could not take the locks", e)
        }
    }

    private fun releaseLocks() {
        handler.removeCallbacks(giveUp)
        try {
            wakeLock?.let { if (it.isHeld) it.release() }
            wifiLock?.let { if (it.isHeld) it.release() }
        } catch (e: Exception) {
            Log.w(TAG, "could not release the locks", e)
        }
        wakeLock = null
        wifiLock = null
    }

    // ---- how the game is going ----

    private val poll = object : Runnable {
        override fun run() {
            val r = room ?: return
            if (!away) return
            val now = ask(r)
            handler.post { if (away && running === this@RoomService && now != null) update(now) }
            pollHandler.postDelayed(this, POLL_MS)
        }
    }

    private fun ask(r: Room): Status? = try {
        val conn = URL("http://127.0.0.1:3000/api/seat-status").openConnection() as HttpURLConnection
        conn.connectTimeout = 1500
        conn.readTimeout = 1500
        conn.setRequestProperty("X-Seat-Token", r.token)
        try {
            if (conn.responseCode == 200) Status(JSONObject(conn.inputStream.bufferedReader().use { it.readText() })) else null
        } finally { conn.disconnect() }
    } catch (e: Exception) { null }

    private fun update(now: Status) {
        val before = status
        if (now.sameAs(before)) return
        status = now
        show()
        if (!now.yourTurn) manager().cancel(TURN_ID)
        else if (before != null && !before.yourTurn) alertTurn()
    }

    /** It became the host's turn while they were in another app. */
    private fun alertTurn() {
        val t = System.currentTimeMillis()
        if (t - lastAlertAt < ALERT_GAP_MS) return // fast games: once in a while is enough
        lastAlertAt = t
        val r = room ?: return
        val text = texts()
        manager().createNotificationChannel(
            NotificationChannel(TURN_CHANNEL_ID, text.getString(R.string.turn_channel), NotificationManager.IMPORTANCE_HIGH)
        )
        manager().notify(TURN_ID, NotificationCompat.Builder(this, TURN_CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_room)
            .setColor(GOLD)
            .setContentTitle(text.getString(R.string.live_your_turn))
            .setContentText(r.title)
            .setContentIntent(openApp())
            .setCategory(NotificationCompat.CATEGORY_REMINDER)
            .setAutoCancel(true)
            .setTimeoutAfter(60_000)
            .build())
    }

    // ---- the notification ----

    private fun manager() = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

    private fun texts(): Context = textsIn(this, room?.lang)

    private fun openApp(): PendingIntent? = packageManager.getLaunchIntentForPackage(packageName)?.let {
        PendingIntent.getActivity(this, 0, it, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    }

    private fun buildNotification(): Notification {
        val text = texts()
        manager().createNotificationChannel(
            NotificationChannel(CHANNEL_ID, text.getString(R.string.room_channel), NotificationManager.IMPORTANCE_LOW)
        )
        val r = room
        val s = status
        val b = NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_room)
            .setColor(GOLD)
            .setContentTitle(r?.title ?: text.getString(R.string.room_open_title))
            .setContentText(text.getString(if (r == null) R.string.room_open_text else R.string.room_open_short))
            .setContentIntent(openApp())
            .setDeleteIntent(PendingIntent.getService(this, 1, Intent(this, RoomService::class.java).setAction(ACTION_SWIPED), PendingIntent.FLAG_IMMUTABLE))
            .setCategory(NotificationCompat.CATEGORY_PROGRESS)
            .setOnlyAlertOnce(true)
            .setShowWhen(false)
            .setOngoing(true)
        if (r == null) return b.build()
        coverFor(r.game)?.let { b.setLargeIcon(it) }
        if (s == null || !away) return b.build() // in the app: just the quiet line the service needs

        val people = s.seats.count { !it.bot }
        val where = s.round?.takeIf { s.phase == "playing" }?.let { (n, of) -> text.getString(R.string.live_round, n, of) }
            ?: text.getString(R.string.live_room, s.roomId)
        if (s.cards.isNotEmpty()) b.setLargeIcon(art.drawCards(s.cards))
        val turnName = s.seats.find { it.index == s.turn }?.name
        when {
            s.phase == "waiting" -> {
                b.setContentTitle(text.getString(R.string.live_waiting, r.title))
                b.setContentText(text.getString(R.string.live_seats, s.seats.size, s.maxPlayers) + " · " + where)
                b.setShortCriticalText("${s.seats.size}/${s.maxPlayers}")
            }
            s.phase == "over" -> {
                b.setContentTitle(text.getString(R.string.live_over, r.title))
                b.setContentText(text.getString(R.string.live_over_text) + " · " + where)
                b.setShortCriticalText(text.getString(R.string.live_over_chip))
            }
            s.yourTurn -> {
                b.setContentTitle(text.getString(R.string.live_your_turn))
                b.setContentText(r.title + " · " + where)
                b.setShortCriticalText(text.getString(R.string.live_your_turn_chip))
            }
            else -> {
                b.setContentTitle(if (turnName != null) text.getString(R.string.live_turn_of, turnName) else text.getString(R.string.live_playing, r.title))
                b.setContentText((if (turnName != null) r.title + " · " else text.getString(R.string.live_people, people) + " · ") + where)
                b.setShortCriticalText(turnName?.take(6) ?: text.getString(R.string.live_playing_chip))
            }
        }
        if (s.phase == "playing" && s.endsAt > System.currentTimeMillis() + 1000) {
            b.setWhen(s.endsAt).setShowWhen(true).setUsesChronometer(true).setChronometerCountDown(true)
        }
        b.addAction(0, text.getString(R.string.live_back), openApp())
        if (Build.VERSION.SDK_INT >= 36) {
            b.setRequestPromotedOngoing(true)
            b.setStyle(table(s))
            val n = b.build()
            Log.i(TAG, "live update: promotable=${n.hasPromotableCharacteristics()} allowed=${manager().canPostPromotedNotifications()}")
            return n
        }
        return b.build()
    }

    /** The table as a bar: one piece per seat, and the face of whoever's turn it is. */
    private fun table(s: Status): NotificationCompat.ProgressStyle {
        val style = NotificationCompat.ProgressStyle().setStyledByProgress(false)
        val waiting = s.phase == "waiting"
        val count = (if (waiting) s.maxPlayers else s.seats.size).coerceIn(1, 12)
        style.setProgressSegments(List(count) { i ->
            val seat = s.seats.getOrNull(i)
            NotificationCompat.ProgressStyle.Segment(SEAT).setColor(when {
                waiting -> if (seat != null) GOLD else EMPTY
                seat != null && seat.index == s.seat -> if (s.yourTurn) GREEN else GOLD
                seat != null && seat.index == s.turn -> GREEN
                else -> EMPTY
            })
        })
        val at = if (waiting) -1 else s.seats.indexOfFirst { it.index == (if (s.yourTurn) s.seat else s.turn) }
        if (at in 0 until count) {
            style.setProgress(at * SEAT + SEAT / 2)
            val face = art.face(s.seats[at].avatar, s.seats[at].index)
            style.setProgressTrackerIcon(if (face != null) IconCompat.createWithBitmap(face) else IconCompat.createWithResource(this, R.drawable.ic_live_die))
        } else style.setProgress(if (waiting) minOf(s.seats.size, count) * SEAT else count * SEAT)
        return style
    }

    /** The game's picture from the lobby, cut to a rounded square. */
    private fun coverFor(game: String): Bitmap? {
        if (coverOf == game) return cover
        coverOf = game
        cover = null
        if (!game.matches(Regex("[a-z0-9-]+"))) return null
        try {
            val path = File(filesDir, "nodejs-project/public/assets/game-covers/$game.webp").path
            val src = BitmapFactory.decodeFile(path, BitmapFactory.Options().apply { inSampleSize = 4 }) ?: return null
            val side = minOf(src.width, src.height).toFloat()
            val out = Bitmap.createBitmap(COVER_PX, COVER_PX, Bitmap.Config.ARGB_8888)
            val paint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
            paint.shader = BitmapShader(src, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP).apply {
                setLocalMatrix(Matrix().apply {
                    setTranslate(-(src.width - side) / 2, -(src.height - side) / 2)
                    postScale(COVER_PX / side, COVER_PX / side)
                })
            }
            Canvas(out).drawRoundRect(0f, 0f, COVER_PX.toFloat(), COVER_PX.toFloat(), COVER_PX * 0.2f, COVER_PX * 0.2f, paint)
            cover = out
        } catch (e: Exception) {
            Log.w(TAG, "no cover for $game", e)
        }
        return cover
    }

    companion object {
        private const val TAG = "LocalGames"
        private const val CHANNEL_ID = "room"
        private const val TURN_CHANNEL_ID = "turn"
        private const val NOTIFICATION_ID = 1
        private const val TURN_ID = 2
        private const val ACTION_SWIPED = "com.gamenest.app.SWIPED"
        private const val POLL_MS = 2000L
        private const val ALERT_GAP_MS = 30_000L
        private const val COVER_PX = 256
        private const val SEAT = 100
        private const val GOLD = 0xFFB9954F.toInt()
        private const val GREEN = 0xFF3FA76A.toInt()
        private const val EMPTY = 0xFFB8B8B4.toInt()
        const val MAX_BACKGROUND_MS = 2 * 60 * 60 * 1000L

        // Main thread only, except the two the poller reads
        @Volatile private var room: Room? = null
        private var wanted = false
        @Volatile private var away = false
        private var running: RoomService? = null

        /** The page is in a room on this phone. */
        fun open(context: Context, r: Room) {
            room = r
            start(context)
            running?.show()
        }

        /** The app goes to the background: from here on the room lives on the notification. */
        fun goAway(context: Context) {
            away = true
            val service = running
            if (service != null) service.goAway() else start(context)
        }

        /** The app is in front again; the service stays only for a room. */
        fun comeBack(context: Context) {
            away = false
            if (room == null) { close(); return }
            val service = running
            if (service != null) service.comeBack() else start(context) // it gives up after two hours away
        }

        fun refresh() { running?.show() }

        // Not stopService(): stopping a service before it has called startForeground() crashes the app.
        fun close() {
            room = null
            wanted = false
            running?.finish()
        }

        private fun start(context: Context) {
            wanted = true
            if (running != null) return
            try {
                ContextCompat.startForegroundService(context, Intent(context, RoomService::class.java))
            } catch (e: Exception) {
                Log.w(TAG, "room service not started", e)
            }
        }

        /** Our own texts in the language the page is in, whatever the phone speaks. */
        fun textsIn(context: Context, lang: String?): Context =
            context.createConfigurationContext(Configuration(context.resources.configuration).apply {
                setLocale(Locale.forLanguageTag(if (lang.isNullOrEmpty() || lang == "zh") "zh-CN" else if (lang == "zh-Hant") "zh-Hant-TW" else lang))
            })
    }
}
