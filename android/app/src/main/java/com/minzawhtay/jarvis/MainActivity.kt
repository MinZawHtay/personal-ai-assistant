package com.minzawhtay.jarvis

import android.Manifest
import android.app.AlarmManager
import android.app.PendingIntent
import android.app.TimePickerDialog
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.speech.RecognizerIntent
import android.speech.tts.TextToSpeech
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.app.ActivityCompat
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.util.Calendar
import java.util.Locale

private val ReactorCyan = Color(0xFF55DDF5)
private val DeepNavy = Color(0xFF07111D)
private val PanelNavy = Color(0xFF101F30)

class MainActivity : ComponentActivity() {
    private lateinit var securePrefs: android.content.SharedPreferences
    private var speechLauncher: androidx.activity.result.ActivityResultLauncher<Intent>? = null
    private var speechCallback: ((String) -> Unit)? = null
    private var tts: TextToSpeech? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        securePrefs = securePreferences(this)
        speechLauncher = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
            if (result.resultCode == RESULT_OK) {
                val spoken = result.data?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)?.firstOrNull()
                if (!spoken.isNullOrBlank()) speechCallback?.invoke(spoken)
            }
        }
        tts = TextToSpeech(this) { status ->
            if (status == TextToSpeech.SUCCESS) tts?.language = Locale.UK
        }

        if (Build.VERSION.SDK_INT >= 33 &&
            checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) {
            requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 850)
        }

        setContent {
            JarvisScreen(
                initialUrl = securePrefs.getString("backend_url", "") ?: "",
                initialToken = securePrefs.getString("mobile_token", "") ?: "",
                onSaveSettings = { url, token ->
                    securePrefs.edit()
                        .putString("backend_url", url.trim())
                        .putString("mobile_token", token.trim())
                        .apply()
                },
                onSpeak = { text -> tts?.speak(text, TextToSpeech.QUEUE_FLUSH, null, "jarvis-reply") },
                onListen = { callback ->
                    speechCallback = callback
                    if (ActivityCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
                        ActivityCompat.requestPermissions(this, arrayOf(Manifest.permission.RECORD_AUDIO), 851)
                        Toast.makeText(this, "Allow microphone access, then tap the mic again.", Toast.LENGTH_LONG).show()
                    } else {
                        val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                            putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                            putExtra(RecognizerIntent.EXTRA_LANGUAGE, "en-US")
                            putExtra(RecognizerIntent.EXTRA_PROMPT, "Speak to JARVIS")
                        }
                        runCatching { speechLauncher?.launch(intent) }
                            .onFailure { Toast.makeText(this, "Speech recognition is unavailable.", Toast.LENGTH_SHORT).show() }
                    }
                },
                onSetAlarm = { showAlarmPicker() }
            )
        }
    }

    private fun showAlarmPicker() {
        val alarmManager = getSystemService(Context.ALARM_SERVICE) as AlarmManager
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && !alarmManager.canScheduleExactAlarms()) {
            Toast.makeText(this, "Please allow exact alarms, then tap Set Alarm again.", Toast.LENGTH_LONG).show()
            runCatching { startActivity(Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM)) }
            return
        }
        val now = Calendar.getInstance()
        TimePickerDialog(this, { _, hour, minute ->
            val target = Calendar.getInstance().apply {
                set(Calendar.HOUR_OF_DAY, hour)
                set(Calendar.MINUTE, minute)
                set(Calendar.SECOND, 0)
                set(Calendar.MILLISECOND, 0)
                if (timeInMillis <= System.currentTimeMillis()) add(Calendar.DAY_OF_YEAR, 1)
            }
            val pendingIntent = PendingIntent.getBroadcast(
                this,
                850,
                Intent(this, AlarmReceiver::class.java),
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
            alarmManager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, target.timeInMillis, pendingIntent)
            Toast.makeText(this, "JARVIS alarm set for %02d:%02d".format(hour, minute), Toast.LENGTH_LONG).show()
        }, now.get(Calendar.HOUR_OF_DAY), now.get(Calendar.MINUTE), false).show()
    }

    override fun onDestroy() {
        tts?.stop()
        tts?.shutdown()
        super.onDestroy()
    }
}

private fun securePreferences(context: Context): android.content.SharedPreferences {
    val masterKey = MasterKey.Builder(context)
        .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
        .build()
    return EncryptedSharedPreferences.create(
        context,
        "jarvis_private_settings",
        masterKey,
        EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
        EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM
    )
}

private data class ChatLine(val text: String, val fromUser: Boolean)

@Composable
private fun JarvisScreen(
    initialUrl: String,
    initialToken: String,
    onSaveSettings: (String, String) -> Unit,
    onSpeak: (String) -> Unit,
    onListen: (((String) -> Unit) -> Unit),
    onSetAlarm: () -> Unit
) {
    var backendUrl by remember { mutableStateOf(initialUrl) }
    var mobileToken by remember { mutableStateOf(initialToken) }
    var message by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var status by remember { mutableStateOf("Backend not connected") }
    var conversationId by remember { mutableStateOf<String?>(null) }
    val lines = remember { mutableStateListOf<ChatLine>() }
    val scope = rememberCoroutineScope()

    MaterialTheme(colorScheme = darkColorScheme(
        primary = ReactorCyan,
        secondary = ReactorCyan,
        background = DeepNavy,
        surface = PanelNavy,
        onPrimary = DeepNavy
    )) {
        Surface(modifier = Modifier.fillMaxSize(), color = DeepNavy) {
            Column(
                modifier = Modifier.fillMaxSize().padding(18.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    Text("◉", color = ReactorCyan, fontSize = 34.sp, fontWeight = FontWeight.Bold)
                    Column {
                        Text("J.A.R.V.I.S.", color = ReactorCyan, fontSize = 24.sp, fontWeight = FontWeight.Bold)
                        Text("PERSONAL AI SYSTEM", color = Color.LightGray, fontSize = 10.sp, letterSpacing = 2.sp)
                    }
                }

                Column(
                    modifier = Modifier.fillMaxWidth().background(PanelNavy, RoundedCornerShape(16.dp)).padding(14.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Text("SERVER CONNECTION", color = ReactorCyan, fontSize = 11.sp, fontWeight = FontWeight.Bold)
                    OutlinedTextField(
                        value = backendUrl,
                        onValueChange = { backendUrl = it },
                        modifier = Modifier.fillMaxWidth(),
                        label = { Text("HTTPS backend URL") },
                        singleLine = true,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri)
                    )
                    OutlinedTextField(
                        value = mobileToken,
                        onValueChange = { mobileToken = it },
                        modifier = Modifier.fillMaxWidth(),
                        label = { Text("Private mobile API token") },
                        singleLine = true,
                        visualTransformation = PasswordVisualTransformation()
                    )
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Button(onClick = {
                            onSaveSettings(backendUrl, mobileToken)
                            status = "Settings saved on this device"
                        }) { Text("Save securely") }
                        Button(onClick = {
                            onSaveSettings(backendUrl, mobileToken)
                            scope.launch {
                                status = "Connecting…"
                                try {
                                    val ok = withContext(Dispatchers.IO) { JarvisApi.health(backendUrl, mobileToken) }
                                    status = if (ok) "JARVIS backend online" else "Backend unavailable"
                                } catch (error: Exception) {
                                    status = error.message ?: "Connection failed"
                                }
                            }
                        }, colors = ButtonDefaults.buttonColors(containerColor = PanelNavy)) { Text("Test") }
                    }
                    Text(status, color = if (status.contains("online", true)) ReactorCyan else Color.LightGray, fontSize = 12.sp)
                }

                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Button(onClick = onSetAlarm, modifier = Modifier.weight(1f)) { Text("Set Alarm") }
                    Button(onClick = { onListen { spoken -> message = spoken } }, modifier = Modifier.weight(1f), colors = ButtonDefaults.buttonColors(containerColor = PanelNavy)) {
                        Text("🎙 Speak")
                    }
                }

                Text("CONVERSATION", color = ReactorCyan, fontSize = 11.sp, fontWeight = FontWeight.Bold)
                LazyColumn(
                    modifier = Modifier.weight(1f).fillMaxWidth().background(PanelNavy, RoundedCornerShape(16.dp)).padding(12.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    if (lines.isEmpty()) {
                        item {
                            Text(
                                "Good day, Sir. Configure your secure backend connection above, then speak or type to begin.",
                                color = Color.LightGray,
                                fontSize = 14.sp
                            )
                        }
                    }
                    items(lines) { line ->
                        Column(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalAlignment = if (line.fromUser) Alignment.End else Alignment.Start
                        ) {
                            Text(if (line.fromUser) "YOU" else "JARVIS", color = ReactorCyan, fontSize = 9.sp, fontWeight = FontWeight.Bold)
                            Text(line.text, color = Color.White, fontSize = 14.sp)
                            if (!line.fromUser) {
                                Button(
                                    onClick = { onSpeak(line.text) },
                                    colors = ButtonDefaults.buttonColors(containerColor = Color.Transparent),
                                    contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = 4.dp, vertical = 0.dp)
                                ) { Text("▶ Speak reply", color = ReactorCyan, fontSize = 11.sp) }
                            }
                        }
                    }
                }

                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                    OutlinedTextField(
                        value = message,
                        onValueChange = { message = it },
                        modifier = Modifier.weight(1f),
                        placeholder = { Text("Ask JARVIS anything…") },
                        maxLines = 3
                    )
                    Button(
                        enabled = !busy && message.isNotBlank(),
                        onClick = {
                            val outgoing = message.trim()
                            message = ""
                            lines.add(ChatLine(outgoing, true))
                            busy = true
                            scope.launch {
                                try {
                                    val result = withContext(Dispatchers.IO) {
                                        JarvisApi.chat(backendUrl, mobileToken, outgoing, conversationId)
                                    }
                                    conversationId = result.conversationId
                                    lines.add(ChatLine(result.response, false))
                                    onSpeak(result.response)
                                } catch (error: Exception) {
                                    lines.add(ChatLine("Connection error: ${error.message ?: "Please check your backend settings."}", false))
                                } finally {
                                    busy = false
                                }
                            }
                        }
                    ) { Text(if (busy) "…" else "Send") }
                }
                Spacer(Modifier.height(2.dp))
            }
        }
    }
}
