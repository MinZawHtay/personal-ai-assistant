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
import android.speech.tts.UtteranceProgressListener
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
import androidx.compose.material3.TextButton
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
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
    private val ttsReady = mutableStateOf(false)
    private lateinit var microphonePermissionLauncher: androidx.activity.result.ActivityResultLauncher<String>

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        securePrefs = securePreferences(this)
        speechLauncher = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
            if (result.resultCode == RESULT_OK) {
                val spoken = result.data?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)?.firstOrNull()
                if (!spoken.isNullOrBlank()) speechCallback?.invoke(spoken)
                else Toast.makeText(this, "I didn't catch that. Please try again.", Toast.LENGTH_SHORT).show()
            }
        }
        microphonePermissionLauncher = registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
            if (granted) launchSpeechRecognition()
            else Toast.makeText(this, "Microphone permission is required for voice input.", Toast.LENGTH_LONG).show()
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
                onSpeak = { text ->
                    if (ttsReady.value) {
                        val result = tts?.speak(text, TextToSpeech.QUEUE_FLUSH, null, "jarvis-reply")
                        if (result == TextToSpeech.ERROR) {
                            Toast.makeText(this, "Couldn't start voice playback. Check Text-to-speech settings.", Toast.LENGTH_LONG).show()
                        }
                    } else {
                        Toast.makeText(this, "JARVIS voice is still starting or unavailable. Check Android Text-to-speech settings.", Toast.LENGTH_LONG).show()
                    }
                },
                onListen = { callback ->
                    speechCallback = callback
                    if (ActivityCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
                        microphonePermissionLauncher.launch(Manifest.permission.RECORD_AUDIO)
                    } else {
                        launchSpeechRecognition()
                    }
                },
                onSetAlarm = { showAlarmPicker() },
                onOpenVoiceSettings = {
                    runCatching { startActivity(Intent("com.android.settings.TTS_SETTINGS")) }
                        .onFailure { startActivity(Intent(TextToSpeech.Engine.ACTION_INSTALL_TTS_DATA)) }
                },
                voiceReady = ttsReady.value
            )
        }
    }

    private fun initializeTextToSpeech() {
        ttsReady.value = false
        tts?.stop()
        tts?.shutdown()
        tts = null

        lateinit var engine: TextToSpeech
        engine = TextToSpeech(this) { status ->
            runOnUiThread {
                if (isFinishing || isDestroyed) return@runOnUiThread
                if (status != TextToSpeech.SUCCESS) {
                    ttsReady.value = false
                    Toast.makeText(this, "Android could not initialize a Text-to-speech engine. Check Preferred engine.", Toast.LENGTH_LONG).show()
                    return@runOnUiThread
                }

                // Use a predictable voice locale instead of the phone's possibly unsupported locale.
                val languageStatus = engine.setLanguage(Locale.US)
                val ready = languageStatus >= TextToSpeech.LANG_AVAILABLE
                ttsReady.value = ready
                engine.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
                    override fun onStart(utteranceId: String?) {}
                    override fun onDone(utteranceId: String?) {}
                    override fun onError(utteranceId: String?) {
                        runOnUiThread {
                            ttsReady.value = false
                            Toast.makeText(this@MainActivity, "Text-to-speech playback failed. Check the selected speech engine and voice data.", Toast.LENGTH_LONG).show()
                        }
                    }
                })
                if (!ready) {
                    Toast.makeText(this, "English voice data is missing. Install voice data in Text-to-speech settings.", Toast.LENGTH_LONG).show()
                }
            }
        }
        tts = engine
    }

    override fun onResume() {
        super.onResume()
        // Re-check the engine after returning from Android TTS settings or installing voice data.
        initializeTextToSpeech()
    }

    private fun launchSpeechRecognition() {
        val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
            putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            putExtra(RecognizerIntent.EXTRA_LANGUAGE, Locale.getDefault().toLanguageTag())
            putExtra(RecognizerIntent.EXTRA_PROMPT, "Speak to JARVIS")
        }
        runCatching { speechLauncher?.launch(intent) }
            .onFailure {
                Toast.makeText(this, "No speech recognition app is available. Install or enable Google Speech Services.", Toast.LENGTH_LONG).show()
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
    onSetAlarm: () -> Unit,
    onOpenVoiceSettings: () -> Unit,
    voiceReady: Boolean
) {
    var backendUrl by remember { mutableStateOf(initialUrl) }
    var mobileToken by remember { mutableStateOf(initialToken) }
    var message by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var status by remember { mutableStateOf("Not connected") }
    var showToken by remember { mutableStateOf(false) }
    var showConnectionSettings by remember { mutableStateOf(initialUrl.isBlank() || initialToken.isBlank()) }
    var settingsSaved by remember { mutableStateOf(initialUrl.isNotBlank() && initialToken.isNotBlank()) }
    var conversationId by remember { mutableStateOf<String?>(null) }
    val lines = remember { mutableStateListOf<ChatLine>() }
    val scope = rememberCoroutineScope()

    fun verifyConnection() {
        scope.launch {
            status = "Connecting…"
            try {
                val ok = withContext(Dispatchers.IO) { JarvisApi.health(backendUrl, mobileToken) }
                status = if (ok) "Connected to JARVIS" else "Backend unavailable"
                settingsSaved = true
                showConnectionSettings = !ok
            } catch (error: Exception) {
                status = "Connection failed: ${error.message ?: "Check Wi-Fi and settings"}"
                showConnectionSettings = true
            }
        }
    }

    LaunchedEffect(Unit) {
        if (backendUrl.isNotBlank() && mobileToken.isNotBlank()) verifyConnection()
    }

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

                if (showConnectionSettings || status != "Connected to JARVIS") {
                    Column(modifier = Modifier.fillMaxWidth().background(PanelNavy, RoundedCornerShape(16.dp)).padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text("SYSTEM CONNECTION", color = ReactorCyan, fontSize = 11.sp, fontWeight = FontWeight.Bold)
                        OutlinedTextField(value = backendUrl, onValueChange = { backendUrl = it }, modifier = Modifier.fillMaxWidth(), label = { Text("Backend URL (local Wi-Fi)") }, singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri))
                        OutlinedTextField(value = mobileToken, onValueChange = { mobileToken = it }, modifier = Modifier.fillMaxWidth(), label = { Text("Private mobile API token") }, singleLine = true, visualTransformation = if (showToken) androidx.compose.ui.text.input.VisualTransformation.None else PasswordVisualTransformation(), trailingIcon = { TextButton(onClick = { showToken = !showToken }) { Text(if (showToken) "Hide" else "Show", color = ReactorCyan) } })
                        if (settingsSaved) Text("Private token is stored encrypted on this phone.", color = Color.LightGray, fontSize = 10.sp)
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Button(onClick = { onSaveSettings(backendUrl, mobileToken); settingsSaved = true; verifyConnection() }) { Text("Save & Connect") }
                            Button(onClick = { onSaveSettings(backendUrl, mobileToken); settingsSaved = true; verifyConnection() }, colors = ButtonDefaults.buttonColors(containerColor = PanelNavy)) { Text("Reconnect") }
                        }
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Text(if (status == "Connected to JARVIS") "●" else "○", color = if (status == "Connected to JARVIS") ReactorCyan else Color.LightGray, fontSize = 16.sp)
                            Column { Text(status, color = if (status == "Connected to JARVIS") ReactorCyan else Color.LightGray, fontSize = 12.sp, fontWeight = FontWeight.SemiBold); if (backendUrl.isNotBlank()) Text(backendUrl, color = Color.LightGray, fontSize = 10.sp) }
                        }
                    }
                } else {
                    Row(modifier = Modifier.fillMaxWidth().background(PanelNavy, RoundedCornerShape(14.dp)).padding(horizontal = 14.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) { Text("●", color = ReactorCyan, fontSize = 16.sp); Column { Text("CONNECTED TO JARVIS", color = ReactorCyan, fontSize = 11.sp, fontWeight = FontWeight.Bold); Text(backendUrl, color = Color.LightGray, fontSize = 10.sp) } }
                        TextButton(onClick = { showConnectionSettings = true }) { Text("Settings", color = ReactorCyan) }
                    }
                }
                if (!voiceReady) {
                    Row(modifier = Modifier.fillMaxWidth().background(PanelNavy, RoundedCornerShape(12.dp)).padding(horizontal = 12.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween) {
                        Column(modifier = Modifier.weight(1f)) { Text("VOICE OUTPUT UNAVAILABLE", color = Color(0xFFFFC36B), fontSize = 10.sp, fontWeight = FontWeight.Bold); Text("Enable or install a Text-to-speech engine on this phone.", color = Color.LightGray, fontSize = 11.sp) }
                        TextButton(onClick = onOpenVoiceSettings) { Text("Voice setup", color = ReactorCyan) }
                    }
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
                                    colors = ButtonDefaults.buttonColors(containerColor = PanelNavy),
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
