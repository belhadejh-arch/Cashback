package com.example.cashback.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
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
fun MerchantWorkspaceScreen(onSignOut: () -> Unit) {
    var selectedTab by remember { mutableIntStateOf(0) }
    val claims by Repository.claims.collectAsState()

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
                    Text(text = "لوحة تحكم التاجر", fontSize = 18.sp, fontWeight = FontWeight.Bold, color = Color.White)
                    Text(text = "مطعم أصيلة الشرق (نشط)", fontSize = 12.sp, color = Color.White.copy(alpha = 0.8f))
                }
                IconButton(onClick = onSignOut) {
                    Icon(Icons.Default.ExitToApp, contentDescription = "خروج", tint = Color.White)
                }
            }
        }

        Box(
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth()
        ) {
            when (selectedTab) {
                0 -> {
                    LazyColumn(
                        modifier = Modifier.fillMaxSize(),
                        contentPadding = PaddingValues(16.dp),
                        verticalArrangement = Arrangement.spacedBy(16.dp)
                    ) {
                        item {
                            Card(
                                modifier = Modifier.fillMaxWidth(),
                                shape = RoundedCornerShape(16.dp),
                                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
                            ) {
                                Column(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(20.dp),
                                    verticalArrangement = Arrangement.spacedBy(8.dp)
                                ) {
                                    Text(text = "إحصائيات المبيعات والمكافآت", fontSize = 16.sp, fontWeight = FontWeight.Bold)
                                    Spacer(modifier = Modifier.height(8.dp))
                                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                        Text("إجمالي المبيعات المؤكدة:")
                                        Text("145,000 دج", fontWeight = FontWeight.Bold)
                                    }
                                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                        Text("مكافآت العملاء الصادرة:")
                                        Text("11,600 دج", fontWeight = FontWeight.Bold)
                                    }
                                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                        Text("نسبة الكاش باك الحالية:")
                                        Text("8.0%", fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.primary)
                                    }
                                }
                            }
                        }
                    }
                }
                1 -> {
                    LazyColumn(
                        modifier = Modifier.fillMaxSize(),
                        contentPadding = PaddingValues(16.dp),
                        verticalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                        item {
                            Text(text = "طلبات إيصالات العملاء للمراجعة", fontSize = 16.sp, fontWeight = FontWeight.Bold)
                        }
                        items(claims) { claim ->
                            Card(
                                modifier = Modifier.fillMaxWidth(),
                                shape = RoundedCornerShape(14.dp),
                                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
                            ) {
                                Column(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(14.dp),
                                    verticalArrangement = Arrangement.spacedBy(8.dp)
                                ) {
                                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                        Text(text = claim.customerName, fontWeight = FontWeight.Bold)
                                        Text(text = "${claim.amount.toInt()} دج", color = MaterialTheme.colorScheme.primary, fontWeight = FontWeight.Bold)
                                    }
                                    Text(text = "رقم الفاتورة: ${claim.invoiceNumber} · التاريخ: ${claim.date}", fontSize = 12.sp, color = MaterialTheme.colorScheme.onBackground.copy(alpha = 0.6f))
                                    Text(text = "مكافأة العميل: ${claim.cashback.toInt()} دج", fontSize = 12.sp, fontWeight = FontWeight.Bold)

                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        horizontalArrangement = Arrangement.End,
                                        verticalAlignment = Alignment.CenterVertically
                                    ) {
                                        if (claim.status == "pending") {
                                            OutlinedButton(onClick = { Repository.updateClaimStatus(claim.id, "rejected") }) {
                                                Text("رفض", color = Color.Red)
                                            }
                                            Spacer(modifier = Modifier.width(8.dp))
                                            Button(onClick = { Repository.updateClaimStatus(claim.id, "approved") }) {
                                                Text("موافقة")
                                            }
                                        } else {
                                            Surface(
                                                color = if (claim.status == "approved") Color(0xFF16A34A).copy(alpha = 0.1f) else Color.Red.copy(alpha = 0.1f),
                                                shape = RoundedCornerShape(8.dp)
                                            ) {
                                                Text(
                                                    text = if (claim.status == "approved") "تمت الموافقة" else "مرفوض",
                                                    modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp),
                                                    color = if (claim.status == "approved") Color(0xFF16A34A) else Color.Red,
                                                    fontSize = 12.sp,
                                                    fontWeight = FontWeight.Bold
                                                )
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
                2 -> {
                    Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                        Text("سجل مدفوعات QR المستلمة من العملاء")
                    }
                }
                3 -> {
                    val libyaBank by Repository.libyaBankName.collectAsState()
                    val libyaReceiver by Repository.libyaReceiverName.collectAsState()

                    LazyColumn(
                        modifier = Modifier.fillMaxSize(),
                        contentPadding = PaddingValues(16.dp),
                        verticalArrangement = Arrangement.spacedBy(16.dp)
                    ) {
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
                                    verticalArrangement = Arrangement.spacedBy(10.dp)
                                ) {
                                    Text(text = "شحن رصيد المتجر (تجار ليبيا)", fontSize = 16.sp, fontWeight = FontWeight.Bold)
                                    Text(text = "لشحن رصيد حسابك، يرجى إتمام التحويل المالي إلى الحساب المصرفي أدناه:", fontSize = 13.sp, color = MaterialTheme.colorScheme.onBackground.copy(alpha = 0.7f))

                                    Divider()

                                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                        Text("اسم البنك:", color = MaterialTheme.colorScheme.onBackground.copy(alpha = 0.6f))
                                        Text(libyaBank, fontWeight = FontWeight.Bold, fontSize = 15.sp)
                                    }

                                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                        Text("اسم ولقب المستلم:", color = MaterialTheme.colorScheme.onBackground.copy(alpha = 0.6f))
                                        Text(libyaReceiver, fontWeight = FontWeight.Bold, fontSize = 15.sp)
                                    }

                                    Spacer(modifier = Modifier.height(8.dp))
                                    Text(text = "بعد إتمام التحويل، يرجى إرسال إيصال التحويل للدعم الفني لتأكيد شحن رصيدك.", fontSize = 12.sp, color = MaterialTheme.colorScheme.primary)
                                }
                            }
                        }
                    }
                }
                4 -> {
                    Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                        Text("إعدادات المتجر وبيانات الحساب")
                    }
                }
            }
        }

        NavigationBar {
            NavigationBarItem(
                selected = selectedTab == 0,
                onClick = { selectedTab = 0 },
                icon = { Icon(Icons.Default.Home, contentDescription = null) },
                label = { Text("الرئيسية") }
            )
            NavigationBarItem(
                selected = selectedTab == 1,
                onClick = { selectedTab = 1 },
                icon = { Icon(Icons.Default.List, contentDescription = null) },
                label = { Text("الفواتير") }
            )
            NavigationBarItem(
                selected = selectedTab == 2,
                onClick = { selectedTab = 2 },
                icon = { Icon(Icons.Default.QrCode, contentDescription = null) },
                label = { Text("المدفوعات") }
            )
            NavigationBarItem(
                selected = selectedTab == 3,
                onClick = { selectedTab = 3 },
                icon = { Icon(Icons.Default.AccountBalanceWallet, contentDescription = null) },
                label = { Text("المحفظة") }
            )
            NavigationBarItem(
                selected = selectedTab == 4,
                onClick = { selectedTab = 4 },
                icon = { Icon(Icons.Default.Settings, contentDescription = null) },
                label = { Text("المزيد") }
            )
        }
    }
}
