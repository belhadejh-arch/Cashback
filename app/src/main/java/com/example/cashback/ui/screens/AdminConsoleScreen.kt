package com.example.cashback.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Logout
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.cashback.data.Repository

@Composable
fun AdminConsoleScreen(onSignOut: () -> Unit) {
    val merchants by Repository.merchants.collectAsState()
    val currentBank by Repository.libyaBankName.collectAsState()
    val currentReceiver by Repository.libyaReceiverName.collectAsState()

    var bankName by remember { mutableStateOf(currentBank) }
    var receiverName by remember { mutableStateOf(currentReceiver) }
    var savedMessage by remember { mutableStateOf("") }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
    ) {
        Surface(
            modifier = Modifier.fillMaxWidth(),
            color = MaterialTheme.colorScheme.primary,
            shadowElevation = 4.dp
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(16.dp),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column {
                    Text(text = "لوحة تحكم المسؤول (Admin)", fontSize = 18.sp, fontWeight = FontWeight.Bold, color = Color.White)
                    Text(text = "إدارة المتاجر والإعدادات العامة", fontSize = 12.sp, color = Color.White.copy(alpha = 0.8f))
                }
                IconButton(onClick = onSignOut) {
                    Icon(Icons.Default.Logout, contentDescription = "خروج", tint = Color.White)
                }
            }
        }

        LazyColumn(
            modifier = Modifier
                .fillMaxSize()
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp)
        ) {
            // Libya Payment Info Section for Admin
            item {
                Card(
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(16.dp),
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
                ) {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(16.dp),
                        verticalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                        Text(text = "معلومات الدفع الخاصة بتجار ليبيا", fontSize = 16.sp, fontWeight = FontWeight.Bold)
                        Text(text = "هذه المعلومات تظهر لتجار ليبيا عند شحن رصيدهم ويمكنك تعديلها في أي وقت.", fontSize = 12.sp, color = MaterialTheme.colorScheme.onBackground.copy(alpha = 0.6f))

                        OutlinedTextField(
                            value = bankName,
                            onValueChange = { bankName = it },
                            label = { Text("اسم البنك") },
                            modifier = Modifier.fillMaxWidth(),
                            shape = RoundedCornerShape(12.dp)
                        )

                        OutlinedTextField(
                            value = receiverName,
                            onValueChange = { receiverName = it },
                            label = { Text("اسم ولقب المستلم") },
                            modifier = Modifier.fillMaxWidth(),
                            shape = RoundedCornerShape(12.dp)
                        )

                        if (savedMessage.isNotEmpty()) {
                            Text(text = savedMessage, color = Color(0xFF16A34A), fontSize = 13.sp, fontWeight = FontWeight.Bold)
                        }

                        Button(
                            onClick = {
                                Repository.updateLibyaPaymentInfo(bankName, receiverName)
                                savedMessage = "تم حفظ وتحديث معلومات الدفع بنجاح!"
                            },
                            modifier = Modifier.fillMaxWidth(),
                            shape = RoundedCornerShape(12.dp),
                            colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.primary)
                        ) {
                            Text("حفظ التعديلات")
                        }
                    }
                }
            }

            item {
                Text(text = "طلبات انضمام المتاجر", fontSize = 18.sp, fontWeight = FontWeight.Bold)
            }

            items(merchants) { merchant ->
                Card(
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(16.dp),
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
                ) {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(16.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Text(text = merchant.name, fontSize = 16.sp, fontWeight = FontWeight.Bold)
                        Text(text = "${merchant.city} · نسبة الكاش باك: ${merchant.cashbackRate}%", fontSize = 13.sp, color = MaterialTheme.colorScheme.onBackground.copy(alpha = 0.7f))

                        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
                            Button(onClick = { /* Approve */ }) {
                                Text("قبول المتجر")
                            }
                        }
                    }
                }
            }
        }
    }
}
