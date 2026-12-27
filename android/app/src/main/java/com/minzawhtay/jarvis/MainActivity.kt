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
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.AlertDialog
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
    var pendingPowerAction by remember { mutableStateOf<String?>(null) }

    fun sendMessage(text: String) {
        val outgoing = text.trim()
        if (outgoing.isBlank() || busy) return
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

    fun runControl(action: String, confirm: Boolean = false) {
        if (busy || backendUrl.isBlank() || mobileToken.isBlank()) return
        busy = true
        scope.launch {
            try {
                val result = withContext(Dispatchers.IO) {
                    JarvisApi.control(backendUrl, mobileToken, action, confirm)
                }
                lines.add(ChatLine("SYSTEM: $result", false))
                onSpeak(result)
            } catch (error: Exception) {
                lines.add(ChatLine("Control error: ${error.message ?: "Unable to control laptop."}", false))
            } finally {
                busy = false
            }
        }
    }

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
                modifier = Modifier.fillMaxSize().padding(horizontal = 18.dp, vertical = 14.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        Box(
                            modifier = Modifier.size(48.dp)
                                .background(Color(0xFF0C2638), CircleShape)
                                .border(1.dp, ReactorCyan.copy(alpha = 0.8f), CircleShape),
                            contentAlignment = Alignment.Center
                        ) {
                            Text("J", color = ReactorCyan, fontSize = 28.sp, fontWeight = FontWeight.Light)
                        }
                        Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                            Text("J.A.R.V.I.S.", color = Color.White, fontSize = 22.sp, fontWeight = FontWeight.Bold, letterSpacing = 2.sp)
                            Text("PERSONAL AI  •  MARK 85", color = ReactorCyan, fontSize = 9.sp, letterSpacing = 1.7.sp)
                        }
                    }
                    Text("ONLINE", color = Color(0xFF9DB7C8), fontSize = 9.sp, letterSpacing = 1.5.sp)
                }

                Row(
                    modifier = Modifier.fillMaxWidth()
                        .background(Color(0xFF0C1B2A), RoundedCornerShape(14.dp))
                        .border(1.dp, Color(0xFF1D3B50), RoundedCornerShape(14.dp))
                        .padding(horizontal = 13.dp, vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(9.dp)) {
                        Box(modifier = Modifier.size(8.dp).background(if (status == "Connected to JARVIS") ReactorCyan else Color(0xFFFFB45E), CircleShape))
                        Column {
                            Text(if (status == "Connected to JARVIS") "SYSTEM LINK ESTABLISHED" else status.uppercase(), color = if (status == "Connected to JARVIS") ReactorCyan else Color(0xFFFFB45E), fontSize = 10.sp, fontWeight = FontWeight.Bold, letterSpacing = 0.8.sp)
                            Text(if (status == "Connected to JARVIS") "Local network secure connection" else "Check your local backend connection", color = Color(0xFF91A8B8), fontSize = 9.sp)
                        }
                    }
                    TextButton(onClick = { showConnectionSettings = !showConnectionSettings }) {
                        Text(if (showConnectionSettings) "Close" else "SETUP", color = ReactorCyan, fontSize = 10.sp)
                    }
                }

                if (showConnectionSettings) {
                    Column(
                        modifier = Modifier.fillMaxWidth()
                            .background(Color(0xFF0C1B2A), RoundedCornerShape(16.dp))
                            .border(1.dp, Color(0xFF24465D), RoundedCornerShape(16.dp))
                            .padding(14.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Text("SYSTEM CONFIGURATION", color = ReactorCyan, fontSize = 10.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.3.sp)
                        OutlinedTextField(value = backendUrl, onValueChange = { backendUrl = it }, modifier = Modifier.fillMaxWidth(), label = { Text("Backend URL · local Wi-Fi") }, singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri))
                        OutlinedTextField(value = mobileToken, onValueChange = { mobileToken = it }, modifier = Modifier.fillMaxWidth(), label = { Text("Private mobile API token") }, singleLine = true, visualTransformation = if (showToken) androidx.compose.ui.text.input.VisualTransformation.None else PasswordVisualTransformation(), trailingIcon = { TextButton(onClick = { showToken = !showToken }) { Text(if (showToken) "Hide" else "Show", color = ReactorCyan) } })
                        if (settingsSaved) Text("Token is stored encrypted on this phone.", color = Color(0xFF91A8B8), fontSize = 10.sp)
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Button(onClick = { onSaveSettings(backendUrl, mobileToken); settingsSaved = true; verifyConnection() }) { Text("SAVE & CONNECT") }
                            TextButton(onClick = { verifyConnection() }) { Text("RETRY", color = ReactorCyan) }
                        }
                    }
                }

                if (!voiceReady) {
                    Row(
                        modifier = Modifier.fillMaxWidth().background(Color(0xFF2A2118), RoundedCornerShape(12.dp)).padding(10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text("VOICE OUTPUT OFFLINE", color = Color(0xFFFFC36B), fontSize = 10.sp, fontWeight = FontWeight.Bold)
                            Text("Install or enable a phone TTS voice.", color = Color(0xFFC6B9A7), fontSize = 10.sp)
                        }
                        TextButton(onClick = onOpenVoiceSettings) { Text("SET UP", color = ReactorCyan, fontSize = 10.sp) }
                    }
                }

                Column(
                    modifier = Modifier.fillMaxWidth().padding(top = 2.dp, bottom = 2.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(5.dp)
                ) {
                    Box(
                        modifier = Modifier.size(158.dp)
                            .background(Color(0xFF0B2233), CircleShape)
                            .border(1.dp, Color(0xFF2B7893), CircleShape)
                            .padding(9.dp)
                            .border(1.dp, ReactorCyan.copy(alpha = 0.35f), CircleShape)
                            .padding(9.dp)
                            .background(Color(0xFF102D40), CircleShape),
                        contentAlignment = Alignment.Center
                    ) {
                        Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(1.dp)) {
                            Text("◈", color = ReactorCyan, fontSize = 38.sp)
                            Text("J.A.R.V.I.S.", color = Color.White, fontSize = 13.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.5.sp)
                            Text(if (busy) "PROCESSING" else "READY", color = ReactorCyan, fontSize = 9.sp, letterSpacing = 2.sp)
                        }
                    }
                    Text("HOW MAY I ASSIST YOU, SIR?", color = Color(0xFF9DB7C8), fontSize = 9.sp, letterSpacing = 1.8.sp)
                }

                Column(
                    modifier = Modifier.fillMaxWidth()
                        .background(Color(0xFF0C1B2A), RoundedCornerShape(14.dp))
                        .border(1.dp, Color(0xFF1D3B50), RoundedCornerShape(14.dp))
                        .padding(10.dp),
                    verticalArrangement = Arrangement.spacedBy(7.dp)
                ) {
                    Text("LAPTOP CONTROL", color = ReactorCyan, fontSize = 10.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.2.sp)
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.fillMaxWidth()) {
                        listOf("Wi-Fi ON" to "wifi_on", "Wi-Fi OFF" to "wifi_off", "BT ON" to "bluetooth_on", "BT OFF" to "bluetooth_off").forEach { (label, action) ->
                            TextButton(onClick = { runControl(action) }, enabled = !busy, modifier = Modifier.weight(1f)) { Text(label, color = ReactorCyan, fontSize = 9.sp) }
                        }
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.fillMaxWidth()) {
                        listOf("VOL +" to "volume_up", "VOL −" to "volume_down", "MUTE" to "volume_mute", "UNMUTE" to "volume_unmute").forEach { (label, action) ->
                            TextButton(onClick = { runControl(action) }, enabled = !busy, modifier = Modifier.weight(1f)) { Text(label, color = ReactorCyan, fontSize = 9.sp) }
                        }
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.fillMaxWidth()) {
                        listOf("PLAY" to "media_play", "PAUSE" to "media_pause", "NEXT" to "media_next", "PREV" to "media_previous").forEach { (label, action) ->
                            TextButton(onClick = { runControl(action) }, enabled = !busy, modifier = Modifier.weight(1f)) { Text(label, color = ReactorCyan, fontSize = 9.sp) }
                        }
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.fillMaxWidth()) {
                        TextButton(onClick = { runControl("lock") }, enabled = !busy, modifier = Modifier.weight(1f)) { Text("LOCK", color = ReactorCyan, fontSize = 9.sp) }
                        TextButton(onClick = { pendingPowerAction = "shutdown" }, enabled = !busy, modifier = Modifier.weight(1f)) { Text("SHUTDOWN", color = Color(0xFFFFB45E), fontSize = 9.sp) }
                        TextButton(onClick = { pendingPowerAction = "restart" }, enabled = !busy, modifier = Modifier.weight(1f)) { Text("RESTART", color = Color(0xFFFFB45E), fontSize = 9.sp) }
                    }
                }

                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Button(
                        onClick = onSetAlarm,
                        modifier = Modifier.weight(1f).height(46.dp),
                        shape = RoundedCornerShape(13.dp),
                        colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF142B3D))
                    ) { Text("◷  ALARM", color = ReactorCyan, fontSize = 11.sp, fontWeight = FontWeight.Bold) }
                    Button(
                        onClick = { onListen { spoken -> message = spoken; sendMessage(spoken) } },
                        modifier = Modifier.weight(1f).height(46.dp),
                        shape = RoundedCornerShape(13.dp),
                        colors = ButtonDefaults.buttonColors(containerColor = ReactorCyan)
                    ) { Text("🎙  SPEAK", color = DeepNavy, fontSize = 11.sp, fontWeight = FontWeight.Bold) }
                }

                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween, modifier = Modifier.fillMaxWidth()) {
                    Text("LIVE CONVERSATION", color = ReactorCyan, fontSize = 10.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.4.sp)
                    Text("${lines.size} MESSAGES", color = Color(0xFF718B9D), fontSize = 9.sp)
                }

                LazyColumn(
                    modifier = Modifier.weight(1f).fillMaxWidth()
                        .background(Color(0xFF0A1825), RoundedCornerShape(16.dp))
                        .border(1.dp, Color(0xFF1A3448), RoundedCornerShape(16.dp))
                        .padding(12.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    if (lines.isEmpty()) {
                        item {
                            Column(verticalArrangement = Arrangement.spacedBy(5.dp)) {
                                Text("GOOD DAY, SIR.", color = ReactorCyan, fontSize = 11.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.sp)
                                Text("Your personal AI system is standing by. Type a message or tap Speak to begin.", color = Color(0xFFB2C2CE), fontSize = 13.sp)
                            }
                        }
                    }
                    items(lines) { line ->
                        Column(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalAlignment = if (line.fromUser) Alignment.End else Alignment.Start
                        ) {
                            Text(if (line.fromUser) "YOU" else "JARVIS", color = if (line.fromUser) Color(0xFF8FA9BA) else ReactorCyan, fontSize = 9.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.sp)
                            Column(
                                modifier = Modifier.fillMaxWidth(0.92f)
                                    .background(if (line.fromUser) Color(0xFF173044) else Color(0xFF102333), RoundedCornerShape(13.dp))
                                    .padding(11.dp)
                            ) {
                                Text(line.text, color = Color(0xFFE8F0F5), fontSize = 13.sp)
                                if (!line.fromUser) {
                                    TextButton(onClick = { onSpeak(line.text) }) {
                                        Text("▶  PLAY VOICE", color = ReactorCyan, fontSize = 9.sp)
                                    }
                                }
                            }
                        }
                    }
                }

                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                    OutlinedTextField(
                        value = message,
                        onValueChange = { message = it },
                        modifier = Modifier.weight(1f),
                        placeholder = { Text("Message JARVIS…") },
                        maxLines = 3,
                        shape = RoundedCornerShape(14.dp)
                    )
                    Button(
                        enabled = !busy && message.isNotBlank() && backendUrl.isNotBlank() && mobileToken.isNotBlank(),
                        onClick = { sendMessage(message) },
                        modifier = Modifier.height(54.dp),
                        shape = RoundedCornerShape(14.dp),
                        colors = ButtonDefaults.buttonColors(containerColor = ReactorCyan, disabledContainerColor = Color(0xFF29404F))
                    ) { Text(if (busy) "…" else "SEND", color = DeepNavy, fontSize = 10.sp, fontWeight = FontWeight.Bold) }
                }
            }
        }
        pendingPowerAction?.let { action ->
            AlertDialog(
                onDismissRequest = { pendingPowerAction = null },
                title = { Text(if (action == "shutdown") "Shut down laptop?" else "Restart laptop?") },
                text = { Text("This will immediately ${action} the connected Ubuntu laptop. Make sure your work is saved.") },
                confirmButton = {
                    TextButton(onClick = {
                        pendingPowerAction = null
                        runControl(action, confirm = true)
                    }) { Text(if (action == "shutdown") "SHUT DOWN" else "RESTART", color = Color(0xFFFFB45E)) }
                },
                dismissButton = {
                    TextButton(onClick = { pendingPowerAction = null }) { Text("CANCEL", color = ReactorCyan) }
                }
            )
        }
    }
}
