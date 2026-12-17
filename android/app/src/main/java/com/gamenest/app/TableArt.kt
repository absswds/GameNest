package com.gamenest.app

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.BitmapShader
import android.graphics.Canvas
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.Shader
import android.graphics.Typeface
import android.util.Log
import org.json.JSONArray
import java.io.File

/**
 * Small pictures for the room notification. A Live Update may not have a layout of its own, only
 * pictures in fixed places: the cards on the table go where the cover is, and a player's avatar
 * travels along the bar.
 */
class TableArt(private val atlas: File) {

    /** A poker card (suit s/h/c/d or a joker) or an UNO card (suit empty, color set). */
    data class Card(val text: String, val suit: String, val color: String)

    private val faces = HashMap<String, Bitmap?>()

    /** The cell of avatars.webp, round, with a white edge (same order as public/js/ui/avatar.js). */
    fun face(avatar: String, seat: Int): Bitmap? {
        val number = avatar.drop(1).toIntOrNull()
        val cell = when {
            avatar.startsWith("a") && number in 1..20 -> number!! - 1
            avatar.startsWith("b") && number in 1..4 -> number!! + 19
            else -> 20 + seat % 4 // a robot without an id of its own
        }
        return faces.getOrPut("$cell") {
            try {
                val all = BitmapFactory.decodeFile(atlas.path) ?: return@getOrPut null
                val side = all.width / COLS
                val out = Bitmap.createBitmap(FACE_PX, FACE_PX, Bitmap.Config.ARGB_8888)
                val c = Canvas(out)
                val half = FACE_PX / 2f
                c.drawCircle(half, half, half, Paint(Paint.ANTI_ALIAS_FLAG).apply { color = WHITE })
                val inner = half - 5
                val paint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
                paint.shader = BitmapShader(all, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP).apply {
                    setLocalMatrix(Matrix().apply {
                        setTranslate(-(cell % COLS) * side.toFloat(), -(cell / COLS) * side.toFloat())
                        postScale(inner * 2 / side, inner * 2 / side)
                        postTranslate(5f, 5f)
                    })
                }
                c.drawCircle(half, half, inner, paint)
                out
            } catch (e: Exception) {
                Log.w("LocalGames", "no face for $avatar", e)
                null
            }
        }
    }

    /** Up to five cards side by side, each over the one before it; of more, the last five. */
    fun drawCards(cards: List<Card>): Bitmap {
        val shown = cards.takeLast(5)
        val out = Bitmap.createBitmap(CARDS_PX, CARDS_PX, Bitmap.Config.ARGB_8888)
        val c = Canvas(out)
        val w = if (shown.size == 1) 168f else if (shown.size <= 3) 138f else 120f
        val h = w * 1.4f
        val step = if (shown.size == 1) 0f else (CARDS_PX - 4 - w) / (shown.size - 1)
        val left = if (shown.size == 1) (CARDS_PX - w) / 2 else 2f
        val top = (CARDS_PX - h) / 2
        shown.forEachIndexed { i, card -> drawCard(c, card, RectF(left + i * step, top, left + i * step + w, top + h), shown.size == 1, step) }
        return out
    }

    private fun drawCard(c: Canvas, card: Card, r: RectF, alone: Boolean, step: Float) {
        val paint = Paint(Paint.ANTI_ALIAS_FLAG)
        val round = r.width() * 0.13f
        val uno = card.color.isNotEmpty()
        val ink = if (uno) WHITE else if (card.suit == "h" || card.suit == "d" || card.text == "JOKER+") RED else BLACK
        paint.color = if (uno) UNO[card.color] ?: BLACK else WHITE
        c.drawRoundRect(RectF(r.left + 2, r.top + 2, r.right - 2, r.bottom - 2), round, round, paint) // not past the edge line
        paint.style = Paint.Style.STROKE
        paint.strokeWidth = if (uno) 8f else 3f
        paint.color = if (uno) WHITE else EDGE
        val inset = paint.strokeWidth / 2
        c.drawRoundRect(RectF(r.left + inset, r.top + inset, r.right - inset, r.bottom - inset), round, round, paint)

        paint.style = Paint.Style.FILL
        paint.color = ink
        paint.typeface = Typeface.DEFAULT_BOLD
        val joker = card.text.startsWith("JOKER")
        val text = if (joker) "\u2605" else card.text
        if (alone) {
            paint.textAlign = Paint.Align.CENTER
            fit(paint, text, r.width() * 0.8f, if (uno) 120f else 100f)
            c.drawText(text, r.centerX(), r.top + r.height() * (if (uno || joker) 0.64f else 0.5f), paint)
            if (!uno && !joker) { paint.textSize = 84f; c.drawText(SUITS[card.suit] ?: "", r.centerX(), r.top + r.height() * 0.86f, paint) }
            return
        }
        // Only a strip of it shows under the next card
        val x = r.left + 8
        paint.textAlign = Paint.Align.LEFT
        fit(paint, text, minOf(step, r.width()) - 10, 60f)
        c.drawText(text, x, r.top + 60, paint)
        if (!joker) { fit(paint, SUITS[card.suit] ?: "", minOf(step, r.width()) - 10, 52f); c.drawText(SUITS[card.suit] ?: "", x, r.top + 116, paint) }
    }

    private fun fit(paint: Paint, text: String, width: Float, size: Float) {
        paint.textSize = size
        val w = paint.measureText(text)
        if (w > width) paint.textSize = size * width / w
    }

    companion object {
        private const val COLS = 6
        private const val FACE_PX = 96
        private const val CARDS_PX = 256
        private const val WHITE = 0xFFFFFFFF.toInt()
        private const val BLACK = 0xFF1C1B19.toInt()
        private const val RED = 0xFFC8322B.toInt()
        private const val EDGE = 0xFFB8B8B4.toInt()
        private val UNO = mapOf("red" to 0xFFD13A32.toInt(), "yellow" to 0xFFD9A11B.toInt(), "green" to 0xFF3C9A55.toInt(), "blue" to 0xFF2F72C4.toInt())
        // With the text variant selector, or Android draws the emoji
        private val SUITS = mapOf("s" to "\u2660\uFE0E", "h" to "\u2665\uFE0E", "c" to "\u2663\uFE0E", "d" to "\u2666\uFE0E")
        private val UNO_SIGNS = mapOf("skip" to "\u2298", "reverse" to "\u21C4", "wild" to "W")

        fun cards(a: JSONArray?): List<Card> = if (a == null) emptyList() else List(a.length()) { i ->
            val o = a.getJSONObject(i)
            if (o.has("color")) Card(o.getString("value").let { UNO_SIGNS[it] ?: it }, "", o.getString("color"))
            else Card(o.getString("rank"), o.getString("suit"), "")
        }
    }
}
