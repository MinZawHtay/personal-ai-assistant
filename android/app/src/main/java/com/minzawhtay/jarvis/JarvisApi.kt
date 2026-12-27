package com.minzawhtay.jarvis

import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.util.concurrent.TimeUnit

data class JarvisReply(
    val response: String,
    val conversationId: String
)

object JarvisApi {
    private val client = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(90, TimeUnit.SECONDS)
        .writeTimeout(30, TimeUnit.SECONDS)
        .build()

    fun chat(
        baseUrl: String,
        token: String,
        message: String,
        conversationId: String?
    ): JarvisReply {
        val endpoint = baseUrl.trimEnd('/') + "/api/mobile/chat"
        val payload = JSONObject()
            .put("message", message)
            .put("conversation_id", conversationId ?: JSONObject.NULL)
            .toString()

        val request = Request.Builder()
            .url(endpoint)
            .header("Authorization", "Bearer $token")
            .header("Accept", "application/json")
            .post(payload.toRequestBody("application/json; charset=utf-8".toMediaType()))
            .build()

        client.newCall(request).execute().use { response ->
            val body = response.body?.string().orEmpty()
            val json = runCatching { JSONObject(body) }.getOrNull()
            if (!response.isSuccessful) {
                throw IllegalStateException(
                    json?.optString("error")?.takeIf { it.isNotBlank() }
                        ?: "JARVIS server returned HTTP ${response.code}."
                )
            }
            val reply = json?.optString("response").orEmpty()
            val id = json?.optString("conversation_id").orEmpty()
            if (reply.isBlank() || id.isBlank()) {
                throw IllegalStateException("The server returned an incomplete response.")
            }
            return JarvisReply(reply, id)
        }
    }


    fun control(baseUrl: String, token: String, action: String, confirm: Boolean = false): String {
        val payload = JSONObject().put("action", action).put("confirm", confirm).toString()
        val request = Request.Builder()
            .url(baseUrl.trimEnd('/') + "/api/mobile/control")
            .header("Authorization", "Bearer $token")
            .header("Accept", "application/json")
            .post(payload.toRequestBody("application/json; charset=utf-8".toMediaType()))
            .build()
        client.newCall(request).execute().use { response ->
            val body = response.body?.string().orEmpty()
            val json = runCatching { JSONObject(body) }.getOrNull()
            if (!response.isSuccessful) {
                throw IllegalStateException(json?.optString("error")?.takeIf { it.isNotBlank() } ?: "Control failed: HTTP ${response.code}")
            }
            return json?.optString("response")?.takeIf { it.isNotBlank() } ?: "Command accepted."
        }
    }

    fun health(baseUrl: String, token: String): Boolean {
        val request = Request.Builder()
            .url(baseUrl.trimEnd('/') + "/api/mobile/health")
            .header("Authorization", "Bearer $token")
            .get()
            .build()
        client.newCall(request).execute().use { response ->
            if (!response.isSuccessful) {
                val body = response.body?.string().orEmpty()
                val message = runCatching { JSONObject(body).optString("error") }.getOrNull()
                throw IllegalStateException(message?.takeIf { it.isNotBlank() } ?: "Connection failed: HTTP ${response.code}")
            }
            return JSONObject(response.body?.string().orEmpty()).optString("status") == "online"
        }
    }
}
