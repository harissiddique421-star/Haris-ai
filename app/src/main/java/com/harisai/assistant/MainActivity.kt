package com.harisai.assistant

import android.Manifest
import android.content.Intent
import android.provider.Settings
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Bundle
import android.provider.ContactsContract
import android.speech.RecognizerIntent
import android.speech.tts.TextToSpeech
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Call
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material.icons.filled.Send
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.Chat
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import java.net.URLEncoder
import java.util.Locale
import kotlinx.coroutines.launch

private val Night = Color(0xFF080D18)
private val Panel = Color(0xFF111A2B)
private val Cyan = Color(0xFF55E7F4)
private val Purple = Color(0xFF9877FF)
private val SoftWhite = Color(0xFFEAF2FF)
private val Muted = Color(0xFF9AAAC3)

data class ChatMessage(val text: String, val fromUser: Boolean)
data class ContactMatch(val name: String, val phone: String)
data class PendingAction(val type: String, val contact: ContactMatch, val message: String = "")

class MainActivity : ComponentActivity(), TextToSpeech.OnInitListener {
    private var tts: TextToSpeech? = null
    private var ttsReady = false

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        tts = TextToSpeech(this, this)
        setContent {
            var accessToken by remember { mutableStateOf<String?>(null) }
            if (accessToken == null) {
                AuthScreen(
                    onAuthenticated = { accessToken = it },
                    onSpeak = { say(it) }
                )
            } else HarisAIApp(
            accessToken = accessToken!!,
            onSignOut = { accessToken = null },
            onSpeak = { say(it) },
            onConfirmAction = { action -> performPendingAction(action) },
            onRequestContacts = { hasContactsPermission() },
            autoSendEnabled = { getSharedPreferences("haris_ai", MODE_PRIVATE).getBoolean("whatsapp_auto_send", false) },
            onSetAutoSend = { enabled -> getSharedPreferences("haris_ai", MODE_PRIVATE).edit().putBoolean("whatsapp_auto_send", enabled).apply() },
            onOpenAccessibilitySettings = { startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS)) }
        ) }
    }

    override fun onInit(status: Int) {
        ttsReady = status == TextToSpeech.SUCCESS
        if (ttsReady) {
            val engine = tts
            val candidates = listOf(Locale("ur", "PK"), Locale("hi", "IN"), Locale("en", "IN"), Locale.US)
            val chosen = candidates.firstOrNull { engine?.isLanguageAvailable(it) == TextToSpeech.LANG_AVAILABLE || engine?.isLanguageAvailable(it) == TextToSpeech.LANG_COUNTRY_AVAILABLE }
            if (chosen != null) engine?.language = chosen
            engine?.setSpeechRate(0.94f)
            engine?.setPitch(1.02f)
        }
    }

    private fun say(text: String) { if (ttsReady) tts?.speak(text, TextToSpeech.QUEUE_FLUSH, null, "haris-ai") }

    private fun hasContactsPermission() = ContextCompat.checkSelfPermission(this, Manifest.permission.READ_CONTACTS) == PackageManager.PERMISSION_GRANTED

    private fun lookupContact(query: String): ContactMatch? {
        if (!hasContactsPermission()) return null
        val resolver = contentResolver
        resolver.query(ContactsContract.CommonDataKinds.Phone.CONTENT_URI,
            arrayOf(ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME, ContactsContract.CommonDataKinds.Phone.NUMBER),
            null, null, ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME + " ASC")?.use { cursor ->
            val nameIdx = cursor.getColumnIndex(ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME)
            val phoneIdx = cursor.getColumnIndex(ContactsContract.CommonDataKinds.Phone.NUMBER)
            while (cursor.moveToNext()) {
                val name = cursor.getString(nameIdx) ?: continue
                val phone = cursor.getString(phoneIdx) ?: continue
                if (name.contains(query.trim(), ignoreCase = true)) return ContactMatch(name, phone)
            }
        }
        return null
    }

    private fun performPendingAction(action: PendingAction) {
        when (action.type) {
            "call" -> startActivity(Intent(Intent.ACTION_DIAL, Uri.parse("tel:${Uri.encode(action.contact.phone)}")))
            "whatsapp" -> {
                val digits = action.contact.phone.filter { it.isDigit() }
                val prefs = getSharedPreferences("haris_ai", MODE_PRIVATE)
                val autoSend = prefs.getBoolean("whatsapp_auto_send", false)
                prefs.edit()
                    .putBoolean("auto_send_armed", autoSend)
                    .putString("expected_message", action.message.trim())
                    .putString("expected_phone_digits", digits.takeLast(10))
                    .apply()
                val url = "https://wa.me/$digits?text=${URLEncoder.encode(action.message, "UTF-8")}"
                startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
            }
        }
    }

    override fun onDestroy() { tts?.stop(); tts?.shutdown(); super.onDestroy() }

    @Composable
    private fun HarisAIApp(
        accessToken: String,
        onSignOut: () -> Unit,
        onSpeak: (String) -> Unit,
        onConfirmAction: (PendingAction) -> Unit,
        onRequestContacts: () -> Boolean,
        autoSendEnabled: () -> Boolean,
        onSetAutoSend: (Boolean) -> Unit,
        onOpenAccessibilitySettings: () -> Unit
    ) {
        val scope = rememberCoroutineScope()
        var input by remember { mutableStateOf("") }
        var listening by remember { mutableStateOf(false) }
        var pending by remember { mutableStateOf<PendingAction?>(null) }
        var status by remember { mutableStateOf("Ready when you are") }
        var autoSend by remember { mutableStateOf(autoSendEnabled()) }
        var settingsOpen by remember { mutableStateOf(false) }
        val messages = remember { mutableStateListOf(ChatMessage("Assalam-o-alaikum Haris! Main Haris AI hoon. Mic dabao ya message type karo.", false)) }
        val contactsPermission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
            status = if (granted) "Contacts permission enabled" else "Contacts permission denied"
            onSpeak(status)
        }
        val micPermission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
            if (granted) status = "Microphone permission enabled — tap Mic again" else status = "Microphone permission denied"
        }
        val speechLauncher = rememberLauncherForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
            listening = false
            val spoken = result.data?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)?.firstOrNull().orEmpty()
            if (spoken.isNotBlank()) {
                input = spoken
                messages.add(ChatMessage(spoken, true))
                val command = parseCommand(spoken)
                if (command != null) {
                    if (!onRequestContacts()) {
                        status = "Allow contacts permission to find people by name."
                        contactsPermission.launch(Manifest.permission.READ_CONTACTS)
                    } else {
                        val match = lookupContact(command.first)
                        if (match == null) status = "No contact found for '${command.first}'. Check the name in Contacts."
                        else {
                            val action = PendingAction(command.second, match, command.third)
                            pending = action
                            status = "Please review recipient and message, then confirm."
                            onSpeak("I found ${match.name}. Please review the message and confirm before I send it.")
                        }
                    }
                } else {
                    status = "Haris AI is thinking…"
                    scope.launch {
                        val reply = GeminiAssistant.reply(spoken, accessToken)
                        messages.add(ChatMessage(reply, false))
                        status = "AI response ready"
                        onSpeak(reply)
                    }
                }
                input = ""
            } else status = "I didn't catch that. Try again."
        }

        fun sendTyped() {
            val clean = input.trim(); if (clean.isEmpty()) return
            messages.add(ChatMessage(clean, true)); input = ""
            val command = parseCommand(clean)
            if (command != null) {
                if (!onRequestContacts()) contactsPermission.launch(Manifest.permission.READ_CONTACTS)
                else {
                    val match = lookupContact(command.first)
                    if (match == null) { val reply = "Contact '${command.first}' nahi mila. Contacts mein naam check karo."; messages.add(ChatMessage(reply, false)); onSpeak(reply) }
                    else {
                        val action = PendingAction(command.second, match, command.third)
                        pending = action
                        status = "Confirmation required — review recipient and message"
                        onSpeak("${match.name} found. Please review the message and confirm.")
                    }
                }
            } else {
                status = "Haris AI is thinking…"
                scope.launch {
                    val reply = GeminiAssistant.reply(clean, accessToken)
                    messages.add(ChatMessage(reply, false))
                    status = "AI response ready"
                    onSpeak(reply)
                }
            }
        }

        MaterialTheme(colorScheme = darkColorScheme(primary = Cyan, secondary = Purple, background = Night, surface = Panel, onBackground = SoftWhite, onSurface = SoftWhite)) {
            FridayDashboard(
                status = status,
                listening = listening,
                messages = messages,
                input = input,
                onInputChange = { input = it },
                onSend = { sendTyped() },
                onListen = {
                    if (ContextCompat.checkSelfPermission(this@MainActivity, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
                        micPermission.launch(Manifest.permission.RECORD_AUDIO)
                    } else {
                        listening = true
                        status = "Listening — speak now"
                        val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                            putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                            putExtra(RecognizerIntent.EXTRA_LANGUAGE, "ur-PK")
                            putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, "ur-PK")
                            putExtra(RecognizerIntent.EXTRA_PROMPT, "Haris AI se baat karein")
                        }
                        try { speechLauncher.launch(intent) } catch (_: Exception) {
                            listening = false
                            status = "Speech service not available on this phone"
                        }
                    }
                },
                pending = pending,
                onConfirm = { action ->
                    onConfirmAction(action)
                    pending = null
                    status = "Opened requested app"
                },
                onCancel = { pending = null; status = "Action cancelled" },
                autoSend = autoSend,
                onAutoSend = { enabled ->
                    autoSend = enabled
                    onSetAutoSend(enabled)
                    status = if (enabled) "Auto-send enabled. Accessibility setup is required." else "WhatsApp auto-send disabled."
                },
                onSettings = { settingsOpen = true },
                onContacts = {
                    if (!onRequestContacts()) contactsPermission.launch(Manifest.permission.READ_CONTACTS)
                    else status = "Contacts permission already enabled"
                },
                onAccessibility = {
                    onOpenAccessibilitySettings()
                    status = "Accessibility settings opened"
                },
                onQuickAction = { action ->
                    try {
                        when (action) {
                            "whatsapp" -> {
                                val launch = packageManager.getLaunchIntentForPackage("com.whatsapp")
                                    ?: Intent(Intent.ACTION_VIEW, Uri.parse("https://wa.me/"))
                                startActivity(launch)
                                status = "Opening WhatsApp"
                            }
                            "youtube" -> {
                                val launch = packageManager.getLaunchIntentForPackage("com.google.android.youtube")
                                    ?: Intent(Intent.ACTION_VIEW, Uri.parse("https://youtube.com"))
                                startActivity(launch)
                                status = "Opening YouTube"
                            }
                            "calls" -> startActivity(Intent(Intent.ACTION_DIAL))
                            "camera" -> startActivity(Intent(android.provider.MediaStore.ACTION_IMAGE_CAPTURE))
                            "volume" -> startActivity(Intent(Settings.ACTION_SOUND_SETTINGS))
                            else -> status = "Action is not available on this device"
                        }
                    } catch (_: Exception) {
                        status = "Required app or Android action is unavailable"
                    }
                }
            )
            if (settingsOpen) {
                AlertDialog(
                    onDismissRequest = { settingsOpen = false },
                    containerColor = Panel,
                    title = { Text("Haris AI Settings", color = SoftWhite, fontWeight = FontWeight.Bold) },
                    text = {
                        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                            Text("Assistant preferences", color = Cyan, fontSize = 12.sp)
                            OutlinedButton(onClick = onSignOut, modifier = Modifier.fillMaxWidth()) { Text("Sign out") }
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Column(Modifier.weight(1f)) {
                                    Text("WhatsApp Auto-Send", color = SoftWhite, fontSize = 14.sp)
                                    Text("Accessibility permission zaroori hai", color = Muted, fontSize = 10.sp)
                                }
                                Switch(checked = autoSend, onCheckedChange = {
                                    autoSend = it; onSetAutoSend(it)
                                    status = if (it) "Auto-send enabled — Accessibility setup required" else "Auto-send disabled"
                                })
                            }
                            Divider(color = Color(0x334D6685))
                            Text("Microphone Android speech recognition se kaam karta hai.", color = Muted, fontSize = 11.sp)
                            Text("Wake phrase / always-on listening abhi available nahi.", color = Muted, fontSize = 11.sp)
                            OutlinedButton(onClick = {
                                settingsOpen = false
                                onOpenAccessibilitySettings()
                            }, modifier = Modifier.fillMaxWidth()) { Text("Open Accessibility Settings") }
                            OutlinedButton(onClick = {
                                settingsOpen = false
                                startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:$packageName")))
                            }, modifier = Modifier.fillMaxWidth()) { Text("App Permissions & Settings") }
                        }
                    },
                    confirmButton = { TextButton(onClick = { settingsOpen = false }) { Text("Done", color = Cyan) } }
                )
            }
        }
    }
}

private fun parseCommand(text: String): Triple<String, String, String>? {
    val normalized = text.trim().replace(Regex("\\s+"), " ")
    val call = Regex("(?i)^(?:please\\s+)?(?:call|phone|dial)\\s+(.+)$").matchEntire(normalized)
    if (call != null) return Triple(call.groupValues[1].trim(), "call", "")

    // Roman Urdu/Hinglish: "WhatsApp par Anas ko msg karo hi"
    val romanUrdu = Regex("(?i)^(?:please\\s+)?(?:whats?app|wa)\\s+(?:par|pe|pr|mein)\\s+(.+?)\\s+ko\\s+(?:message|msg)\\s+(?:karo|kro|karna|bhejo|bhejna|send\\s+karo)\\s+(.+)$").matchEntire(normalized)
    if (romanUrdu != null) return Triple(romanUrdu.groupValues[1].trim(), "whatsapp", romanUrdu.groupValues[2].trim())

    val romanUrduAlt = Regex("(?i)^(.+?)\\s+ko\\s+(?:whats?app|wa)\\s+(?:par|pe|pr)\\s+(?:message|msg)\\s+(?:karo|kro|karna|bhejo|bhejna)\\s+(.+)$").matchEntire(normalized)
    if (romanUrduAlt != null) return Triple(romanUrduAlt.groupValues[1].trim(), "whatsapp", romanUrduAlt.groupValues[2].trim())

    val wa = Regex("(?i)^(?:send\\s+)?(?:a\\s+)?whats?app(?:\\s+message)?\\s+(.+?)\\s+(?:message|msg|saying|that\\s+says)\\s+(.+)$").matchEntire(normalized)
    if (wa != null) return Triple(wa.groupValues[1].trim(), "whatsapp", wa.groupValues[2].trim())
    return null
}

private fun localReply(text: String): String = when {
    text.contains("hello", true) || text.contains("salam", true) -> "Walaikum assalam, Haris! Kya haal hai? Main yahan hoon."
    text.contains("time", true) -> "Phone ka current time " + java.text.SimpleDateFormat("h:mm a", Locale.getDefault()).format(java.util.Date()) + " hai."
    text.contains("help", true) -> "Tum keh sakte ho: Anas ko WhatsApp par message karo hi, ya call Ali. Contact permission zaroori hai. Ye version abhi local commands tak limited hai."
    else -> "Main abhi is baat ka jawab khud generate nahi kar sakti, kyun ke real AI service connect nahi hai. Filhaal main calls aur WhatsApp commands samajhne ki koshish kar sakti hoon."
}
