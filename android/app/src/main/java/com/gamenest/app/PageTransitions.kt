package com.gamenest.app

import android.animation.ValueAnimator
import android.graphics.Bitmap
import android.graphics.Outline
import android.graphics.Rect
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.view.PixelCopy
import android.view.View
import android.view.ViewOutlineProvider
import android.view.Window
import android.view.animation.PathInterpolator
import android.webkit.WebView
import android.widget.ImageView
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

/**
 * Slides between the lobby and a room. There is one WebView, so the page that is not in it is a
 * picture: the lobby is photographed when a room is opened, lies behind the table while the player
 * is in there, and is what the back gesture uncovers.
 *
 *   into a room:  beforeRoom (picture on top, hides the page change) -> roomShown (the room slides in over it)
 *   back gesture: backStarted / backProgressed / backCancelled, only if this back leaves the room
 *   out of it:    flyOut (the table slides away) -> lobbyShown (the picture fades into the real lobby)
 *
 * Everything runs on the main thread except beforeRoom and flyOut, which the page calls.
 */
class PageTransitions(
    private val window: Window,
    private val web: WebView,
    private val lobby: ImageView,
    private val dim: View,
) {
    private enum class Step { IDLE, ENTERING, SLIDING_IN, GESTURE, FLYING_OUT, COVERED }

    private val main = Handler(Looper.getMainLooper())
    private val density = web.resources.displayMetrics.density
    @Volatile private var shot: Bitmap? = null
    private var step = Step.IDLE
    private var animator: ValueAnimator? = null
    private var radius = 0f
    private var fingerDown = false
    private var lastProgress = 0f
    private var fromRight = false
    private val giveUpEntering = Runnable { roomShown() }
    private val giveUpCover = Runnable { lobbyShown() }

    init {
        web.outlineProvider = object : ViewOutlineProvider() {
            override fun getOutline(view: View, outline: Outline) = outline.setRoundRect(0, 0, view.width, view.height, radius)
        }
    }

    /** The picture only fits the size and the colours it was taken in. */
    private fun usable(): Boolean = shot?.let { it.width == web.width && it.height == web.height } == true && ValueAnimator.areAnimatorsEnabled()

    fun forgetLobby() { shot = null }

    /** Page thread, which waits here: the lobby must not change before it is copied. */
    fun beforeRoom() {
        shot = null
        if (!ValueAnimator.areAnimatorsEnabled() || web.width <= 0 || web.height <= 0) return
        val at = IntArray(2)
        web.getLocationInWindow(at)
        val bitmap = try {
            picture(Rect(at[0], at[1], at[0] + web.width, at[1] + web.height))
        } catch (e: Throwable) { // no surface yet, or no memory for the picture: just no animation
            Log.w("LocalGames", "no picture of the lobby", e)
            null
        } ?: return
        shot = bitmap
        main.post {
            stop()
            step = Step.ENTERING
            cover()
            main.postDelayed(giveUpEntering, 2500)
        }
    }

    private fun picture(area: Rect): Bitmap? {
        val bitmap = Bitmap.createBitmap(area.width(), area.height(), Bitmap.Config.ARGB_8888)
        val copied = CountDownLatch(1)
        var result = PixelCopy.ERROR_UNKNOWN
        PixelCopy.request(window, area, bitmap, { result = it; copied.countDown() }, main)
        return if (copied.await(250, TimeUnit.MILLISECONDS) && result == PixelCopy.SUCCESS) bitmap else null
    }

    /** The room's page has something to show. */
    fun roomShown() {
        if (step != Step.ENTERING) return
        main.removeCallbacks(giveUpEntering)
        if (!usable()) { rest(); return }
        step = Step.SLIDING_IN
        web.postVisualStateCallback(1, object : WebView.VisualStateCallback() {
            override fun onComplete(requestId: Long) = slideIn()
        })
        main.postDelayed({ slideIn() }, 500) // if the page never reports back
    }

    private fun slideIn() {
        if (step != Step.SLIDING_IN || animator != null) return
        web.translationX = web.width.toFloat()
        uncover()
        animate(360, EASE_OUT) { t ->
            web.translationX = web.width * (1 - t)
            under(t)
            corners(CORNER_DP * (1 - t))
        }
    }

    fun backStarted(rightEdge: Boolean) {
        fingerDown = true
        fromRight = rightEdge
        lastProgress = 0f
        web.evaluateJavascript("!!(window.__gnBackLeaves && window.__gnBackLeaves())") { leaves ->
            if (leaves != "true" || !fingerDown || !usable() || (step != Step.IDLE && step != Step.SLIDING_IN)) return@evaluateJavascript
            stop()
            rest()
            step = Step.GESTURE
            uncover()
            preview(lastProgress)
        }
    }

    fun backProgressed(progress: Float) {
        lastProgress = progress
        if (step == Step.GESTURE) preview(progress)
    }

    /** The finger went back, or this back did something else than leaving. */
    fun backCancelled() {
        fingerDown = false
        if (step != Step.GESTURE) return
        val p0 = lastProgress
        animate(220, EASE_OUT) { t -> preview(p0 * (1 - t)) }
    }

    fun backCommitted() { fingerDown = false }

    /** Page thread. True: the page waits for the slide before it goes to the lobby. */
    fun flyOut(): Boolean {
        if (!usable()) return false
        main.post {
            stop()
            if (step != Step.GESTURE) { rest(); uncover(); under(1f) }
            step = Step.FLYING_OUT
            val x0 = web.translationX
            val scale0 = web.scaleX
            val corner0 = radius / density
            val lobby0 = lobby.translationX
            val dim0 = dim.alpha
            val end = web.width * (if (fromRight) -1f else 1f)
            fromRight = false
            animate(280, EASE_OUT, then = {
                cover()
                web.translationX = 0f; web.scaleX = 1f; web.scaleY = 1f
                corners(0f)
                step = Step.COVERED
                main.postDelayed(giveUpCover, 1500)
            }) { t ->
                web.translationX = x0 + (end - x0) * t
                web.scaleX = scale0; web.scaleY = scale0
                corners(maxOf(corner0, CORNER_DP * minOf(1f, t * 4)))
                lobby.translationX = lobby0 * (1 - t)
                dim.alpha = dim0 * (1 - t)
            }
        }
        return true
    }

    /** The lobby is back in the WebView: let the picture go. */
    fun lobbyShown() {
        if (step != Step.COVERED) return
        main.removeCallbacks(giveUpCover)
        animate(180, EASE_OUT) { t -> lobby.alpha = 1 - t }
    }

    // ---- drawing ----

    /** The table under the finger: Material's 90 %, a little towards the side it will leave by. */
    private fun preview(progress: Float) {
        val p = EASE_BACK.getInterpolation(progress)
        web.scaleX = 1 - 0.1f * p
        web.scaleY = web.scaleX
        web.translationX = (if (fromRight) -1 else 1) * (web.width / 20f - 8 * density) * p
        corners(CORNER_DP * minOf(1f, p * 3))
        under(1 - 0.35f * p)
    }

    /** How far the lobby is pushed back: 0 = in its place, 1 = behind the table. */
    private fun under(t: Float) {
        lobby.translationX = (if (fromRight) 1 else -1) * lobby.width * 0.2f * t
        dim.alpha = 0.4f * t
    }

    private fun corners(dp: Float) {
        radius = dp * density
        web.clipToOutline = dp > 0
        web.translationZ = if (dp > 0) 1.5f * density else 0f // a shadow on the lobby, still under the address bar
        web.invalidateOutline()
    }

    private fun cover() {
        lobby.setImageBitmap(shot)
        lobby.alpha = 1f
        lobby.translationX = 0f
        lobby.translationZ = 1.8f * density
        lobby.visibility = View.VISIBLE
        dim.visibility = View.GONE
    }

    private fun uncover() {
        lobby.setImageBitmap(shot)
        lobby.alpha = 1f
        lobby.translationZ = 0f
        lobby.visibility = View.VISIBLE
        dim.visibility = View.VISIBLE
    }

    /** Back to nothing but the WebView. */
    private fun rest() {
        main.removeCallbacks(giveUpEntering)
        main.removeCallbacks(giveUpCover)
        step = Step.IDLE
        web.translationX = 0f
        web.scaleX = 1f
        web.scaleY = 1f
        corners(0f)
        lobby.visibility = View.GONE
        lobby.setImageDrawable(null)
        dim.visibility = View.GONE
    }

    private fun stop() {
        val running = animator
        animator = null
        running?.cancel()
    }

    private fun animate(ms: Long, ease: PathInterpolator, then: () -> Unit = { rest() }, frame: (Float) -> Unit) {
        stop()
        val a = ValueAnimator.ofFloat(0f, 1f)
        animator = a
        a.duration = ms
        a.interpolator = ease
        a.addUpdateListener { if (animator === a) frame(it.animatedValue as Float) }
        a.addListener(object : android.animation.AnimatorListenerAdapter() {
            override fun onAnimationEnd(animation: android.animation.Animator) {
                if (animator !== a) return // replaced by another one
                animator = null
                then()
            }
        })
        frame(0f)
        a.start()
    }

    private companion object {
        const val CORNER_DP = 28f
        val EASE_BACK = PathInterpolator(0.1f, 0.1f, 0f, 1f) // follows the finger closely at first, then holds back
        val EASE_OUT = PathInterpolator(0.2f, 0f, 0f, 1f)
    }
}
