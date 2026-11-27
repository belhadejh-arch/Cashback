package com.example.cashback.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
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
fun WalletScreen(onShopClick: (String) -> Unit) {
    val merchants by Repository.merchants.collectAsState()
    val shopBalances by Repository.shopBalances.collectAsState()
    val transactions by Repository.transactions.collectAsState()

    val totalBalance = shopBalances.values.sum()

    LazyColumn(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
            .padding(bottom = 90.dp),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        item {
            Text(text = "محفظتي", fontSize = 22.sp, fontWeight = FontWeight.Bold)
            Text(text = "رصيد مستقل لكل متجر، يُستخدم لديه فقط", fontSize = 13.sp, color = MaterialTheme.colorScheme.onBackground.copy(alpha = 0.6f))
        }

        // Total Balance Hero Card
        item {
            Card(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(20.dp),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.primary)
            ) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(20.dp),
                    horizontalAlignment = Alignment.CenterHorizontally
                ) {
                    Text(text = "إجمالي أرصدة المكافآت", color = Color.White.copy(alpha = 0.8f), fontSize = 13.sp)
                    Spacer(modifier = Modifier.height(6.dp))
                    Text(text = "${totalBalance.toInt()} دج", color = Color.White, fontSize = 32.sp, fontWeight = FontWeight.Black)
                }
            }
        }

        item {
            Text(text = "الأرصدة حسب المتجر", fontSize = 16.sp, fontWeight = FontWeight.Bold)
        }

        items(merchants) { merchant ->
            val bal = shopBalances[merchant.id] ?: 0.0
            Card(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(16.dp),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(16.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column {
                        Text(text = merchant.name, fontSize = 15.sp, fontWeight = FontWeight.Bold)
                        Text(text = merchant.city, fontSize = 12.sp, color = MaterialTheme.colorScheme.onBackground.copy(alpha = 0.6f))
                    }
                    Text(
                        text = "${bal.toInt()} دج",
                        fontSize = 18.sp,
                        fontWeight = FontWeight.Bold,
                        color = MaterialTheme.colorScheme.primary
                    )
                }
            }
        }

        item {
            Spacer(modifier = Modifier.height(8.dp))
            Text(text = "النشاط الأخير", fontSize = 16.sp, fontWeight = FontWeight.Bold)
        }

        items(transactions) { tx ->
            Card(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(14.dp),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(14.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column {
                        Text(text = tx.merchantName, fontSize = 14.sp, fontWeight = FontWeight.Bold)
                        Text(text = tx.date, fontSize = 11.sp, color = MaterialTheme.colorScheme.onBackground.copy(alpha = 0.6f))
                    }
                    Text(
                        text = (if (tx.type == "earn") "+" else "-") + "${tx.cashback.toInt()} دج",
                        fontSize = 15.sp,
                        fontWeight = FontWeight.Bold,
                        color = if (tx.type == "earn") Color(0xFF16A34A) else Color(0xFFB3261E)
                    )
                }
            }
        }
    }
}
