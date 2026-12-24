package com.harisai.assistant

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
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

private val FridayBg = Color(0xFF020914)
private val FridayPanel = Color(0xFF071A2D)
private val FridayCyan = Color(0xFF26D9FF)
private val FridayText = Color(0xFFE8F8FF)
private val FridayMuted = Color(0xFF8FB3CC)
private val FridayLine = Color(0xFF126B9B)

@Composable
fun FridayDashboard(
    status: String, listening: Boolean, messages: List<ChatMessage>, input: String,
    onInputChange: (String) -> Unit, onSend: () -> Unit, onListen: () -> Unit,
    pending: PendingAction?, onConfirm: (PendingAction) -> Unit, onCancel: () -> Unit,
    autoSend: Boolean, onAutoSend: (Boolean) -> Unit, onSettings: () -> Unit,
    onContacts: () -> Unit, onAccessibility: () -> Unit, onQuickAction: (String) -> Unit
) {
    MaterialTheme(colorScheme = darkColorScheme(primary = FridayCyan, background = FridayBg, surface = FridayPanel, onSurface = FridayText)) {
        Column(Modifier.fillMaxSize().background(Brush.verticalGradient(listOf(Color(0xFF06182C), FridayBg, Color(0xFF01040A)))).padding(horizontal = 12.dp, vertical = 8.dp)) {
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.size(40.dp).border(1.dp, FridayCyan, RoundedCornerShape(12.dp)).background(FridayPanel, RoundedCornerShape(12.dp)), contentAlignment = Alignment.Center) {
                    Text("H", color = FridayCyan, fontSize = 23.sp, fontWeight = FontWeight.Black)
                }
                Spacer(Modifier.width(9.dp))
                Column(Modifier.weight(1f)) {
                    Text("HARIS AI", color = FridayText, fontSize = 19.sp, fontWeight = FontWeight.ExtraBold, letterSpacing = 1.5.sp)
                    Text("ADVANCED PERSONAL ASSISTANT", color = FridayCyan, fontSize = 9.sp, letterSpacing = 1.sp)
                }
                Column(horizontalAlignment = Alignment.End) {
                    Text("● FRIDAY", color = Color(0xFF4BE7A0), fontSize = 12.sp, fontWeight = FontWeight.Bold)
                    Text("ANDROID", color = FridayMuted, fontSize = 9.sp)
                }
                IconButton(onClick = onSettings) { Text("⚙", color = FridayCyan, fontSize = 25.sp) }
            }
            Spacer(Modifier.height(8.dp))
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                DeviceMetricCard("VOICE", if (listening) "LISTENING" else "READY", Modifier.weight(1f))
                DeviceMetricCard("AI ENGINE", "GEMINI", Modifier.weight(1f))
                DeviceMetricCard("STATUS", "ACTIVE", Modifier.weight(1f))
            }
            Spacer(Modifier.height(8.dp))
            Box(Modifier.fillMaxWidth().height(155.dp).border(1.dp, FridayLine, RoundedCornerShape(22.dp)).background(Brush.radialGradient(listOf(Color(0xFF0C4771), Color(0xFF061B32), FridayBg)), RoundedCornerShape(22.dp)), contentAlignment = Alignment.Center) {
                Box(Modifier.size(120.dp).border(1.dp, FridayCyan, CircleShape).padding(9.dp).border(1.dp, Color(0xAA26D9FF), CircleShape).padding(10.dp).background(Brush.radialGradient(listOf(Color(0xFF1B8CC5), Color(0xFF06213D), FridayBg)), CircleShape), contentAlignment = Alignment.Center) {
                    Text("F", color = Color(0xFFB8F5FF), fontSize = 70.sp, fontWeight = FontWeight.Black)
                }
                Column(Modifier.align(Alignment.BottomCenter).padding(bottom = 8.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                    Text(if (listening) "LISTENING…" else "FRIDAY SYSTEM", color = FridayCyan, fontWeight = FontWeight.Bold, fontSize = 11.sp, letterSpacing = 1.6.sp)
                    Text(status, color = FridayMuted, fontSize = 10.sp, textAlign = TextAlign.Center, maxLines = 1)
                }
            }
            Spacer(Modifier.height(8.dp))
            Text("QUICK ACTIONS", color = FridayCyan, fontSize = 13.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.5.sp)
            Spacer(Modifier.height(5.dp))
            val actions = listOf("WhatsApp" to "whatsapp", "YouTube" to "youtube", "Calls" to "calls", "Camera" to "camera", "Contacts" to "contacts", "Volume" to "volume", "Settings" to "settings", "Auto-Send" to "accessibility")
            actions.chunked(4).forEach { row ->
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    row.forEach { item ->
                        Column(Modifier.weight(1f).padding(bottom = 5.dp).height(55.dp).border(1.dp, FridayLine, RoundedCornerShape(11.dp)).background(FridayPanel, RoundedCornerShape(11.dp)).padding(3.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) {
                            Text(when(item.second) { "whatsapp"->"◉"; "youtube"->"▶"; "calls"->"☎"; "camera"->"▣"; "contacts"->"♙"; "volume"->"◖"; "settings"->"⚙"; else->"⌘" }, color = FridayCyan, fontSize = 18.sp)
                            TextButton(onClick = { when(item.second) { "settings"->onSettings(); "contacts"->onContacts(); "accessibility"->onAccessibility(); else->onQuickAction(item.second) } }, contentPadding = PaddingValues(0.dp), modifier = Modifier.height(20.dp)) {
                                Text(item.first, color = FridayText, fontSize = 9.sp, maxLines = 1)
                            }
                        }
                    }
                }
            }
            pending?.let { action ->
                Card(Modifier.fillMaxWidth().padding(bottom = 6.dp), colors = CardDefaults.cardColors(containerColor = Color(0xFF152B43))) {
                    Column(Modifier.padding(9.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Text("CONFIRM ACTION", color = FridayCyan, fontWeight = FontWeight.Bold, fontSize = 11.sp)
                        Text(if (action.type == "call") "Dial " + action.contact.name + " (" + action.contact.phone + ")?" else "WhatsApp " + action.contact.name + ": " + action.message, color = FridayText, fontSize = 12.sp)
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Button(onClick = { onConfirm(action) }, modifier = Modifier.weight(1f)) { Text(if (action.type == "call") "Open dialer" else "Continue") }
                            OutlinedButton(onClick = onCancel, modifier = Modifier.weight(1f)) { Text("Cancel") }
                        }
                    }
                }
            }
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                Text("RECENT CONVERSATION", color = FridayCyan, fontSize = 11.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.sp, modifier = Modifier.weight(1f))
                Text("HISTORY: " + messages.size, color = FridayMuted, fontSize = 9.sp)
            }
            LazyColumn(Modifier.weight(1f).fillMaxWidth().padding(top = 5.dp), verticalArrangement = Arrangement.spacedBy(5.dp)) {
                items(messages) { message ->
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = if (message.fromUser) Arrangement.End else Arrangement.Start) {
                        Column(Modifier.widthIn(max = 310.dp).border(1.dp, if (message.fromUser) FridayLine else Color(0xFF24445D), RoundedCornerShape(13.dp)).background(if (message.fromUser) Color(0xFF0B3048) else FridayPanel, RoundedCornerShape(13.dp)).padding(8.dp)) {
                            Text(if (message.fromUser) "YOU" else "FRIDAY", color = FridayCyan, fontSize = 8.sp, fontWeight = FontWeight.Bold)
                            Text(message.text, color = FridayText, fontSize = 13.sp, lineHeight = 17.sp)
                        }
                    }
                }
            }
            Row(Modifier.fillMaxWidth().border(1.dp, FridayLine, RoundedCornerShape(22.dp)).background(FridayPanel, RoundedCornerShape(22.dp)).padding(horizontal = 7.dp, vertical = 3.dp), verticalAlignment = Alignment.CenterVertically) {
                BasicTextField(value = input, onValueChange = onInputChange, modifier = Modifier.weight(1f).padding(start = 7.dp, end = 5.dp), textStyle = TextStyle(color = FridayText, fontSize = 13.sp), cursorBrush = Brush.verticalGradient(listOf(FridayCyan, Color.Blue)), singleLine = true, keyboardOptions = KeyboardOptions(imeAction = ImeAction.Send), keyboardActions = KeyboardActions(onSend = { onSend() }), decorationBox = { inner -> Box { if (input.isEmpty()) Text("Talk to FRIDAY…", color = FridayMuted, fontSize = 12.sp); inner() } })
                IconButton(onClick = onListen) { Text("🎙", fontSize = 20.sp) }
                IconButton(onClick = onSend) { Text("➤", color = FridayCyan, fontSize = 22.sp) }
            }
            Row(Modifier.fillMaxWidth().padding(top = 3.dp), verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text("WHATSAPP AUTO-SEND", color = FridayCyan, fontSize = 9.sp, fontWeight = FontWeight.Bold)
                    Text("Optional accessibility service", color = FridayMuted, fontSize = 8.sp)
                }
                Switch(checked = autoSend, onCheckedChange = onAutoSend)
            }
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.Center) {
                TextButton(onClick = onAccessibility) { Text("ACCESSIBILITY SETUP", color = FridayMuted, fontSize = 9.sp) }
            }
        }
    }
}

@Composable
private fun DeviceMetricCard(title: String, value: String, modifier: Modifier = Modifier) {
    Column(modifier.border(1.dp, FridayLine, RoundedCornerShape(10.dp)).background(FridayPanel, RoundedCornerShape(10.dp)).padding(horizontal = 8.dp, vertical = 6.dp)) {
        Text(title, color = FridayMuted, fontSize = 8.sp, fontWeight = FontWeight.Bold)
        Text(value, color = FridayCyan, fontSize = 11.sp, fontWeight = FontWeight.Bold, maxLines = 1)
    }
}
