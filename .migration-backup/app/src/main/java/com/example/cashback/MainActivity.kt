package com.example.cashback

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.cashback.data.Repository
import com.example.cashback.ui.screens.*
import com.example.cashback.ui.theme.CashBackTheme

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent {
            val user by Repository.currentUser.collectAsState()
            val theme by Repository.theme.collectAsState()

            CashBackTheme(darkTheme = theme == "dark") {
                Surface(
                    modifier = Modifier.fillMaxSize(),
                    color = MaterialTheme.colorScheme.background
                ) {
                    if (user == null) {
                        AuthScreen(onLoggedIn = {})
                    } else {
                        when (user?.role) {
                            "merchant" -> {
                                MerchantWorkspaceScreen(onSignOut = { Repository.logout() })
                            }
                            "admin" -> {
                                AdminConsoleScreen(onSignOut = { Repository.logout() })
                            }
                            else -> {
                                CustomerMainFlow(onSignOut = { Repository.logout() })
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun CustomerMainFlow(onSignOut: () -> Unit) {
    var currentTab by remember { mutableIntStateOf(0) }
    var currentScreen by remember { mutableStateOf("main") }
    var selectedShopId by remember { mutableStateOf<String?>(null) }

    Box(modifier = Modifier.fillMaxSize()) {
        when (currentScreen) {
            "shop_detail" -> {
                ShopDetailScreen(
                    shopId = selectedShopId ?: "",
                    onBack = { currentScreen = "main" },
                    onNavigateReceipt = { mid ->
                        selectedShopId = mid
                        currentScreen = "receipt"
                    },
                    onNavigateQrPay = { mid ->
                        selectedShopId = mid
                        currentScreen = "qr_pay"
                    }
                )
            }
            "receipt" -> {
                ReceiptScreen(
                    preselectedMid = selectedShopId,
                    onBack = { currentScreen = if (selectedShopId != null) "shop_detail" else "main" },
                    onSuccess = { currentScreen = "wallet" }
                )
            }
            "qr_pay" -> {
                QrPaymentScreen(
                    shopId = selectedShopId,
                    onBack = { currentScreen = if (selectedShopId != null) "shop_detail" else "main" },
                    onSuccess = { currentScreen = "wallet" }
                )
            }
            "profile" -> {
                ProfileScreen(
                    onBack = { currentScreen = "main" },
                    onSignOut = onSignOut
                )
            }
            "notifications" -> {
                NotificationsScreen(
                    onBack = { currentScreen = "main" }
                )
            }
            else -> {
                Column(modifier = Modifier.fillMaxSize()) {
                    Box(modifier = Modifier
                        .weight(1f)
                        .fillMaxWidth()) {
                        when (currentTab) {
                            0 -> HomeScreen(
                                onShopClick = { shopId ->
                                    selectedShopId = shopId
                                    currentScreen = "shop_detail"
                                },
                                onNavigateReceipt = {
                                    selectedShopId = null
                                    currentScreen = "receipt"
                                },
                                onNavigateNotifications = {
                                    currentScreen = "notifications"
                                },
                                onNavigateProfile = {
                                    currentScreen = "profile"
                                }
                            )
                            1 -> WalletScreen(
                                onShopClick = { shopId ->
                                    selectedShopId = shopId
                                    currentScreen = "shop_detail"
                                }
                            )
                        }
                    }

                    NavigationBar {
                        NavigationBarItem(
                            selected = currentTab == 0 && currentScreen == "main",
                            onClick = {
                                currentTab = 0
                                currentScreen = "main"
                            },
                            icon = { Icon(Icons.Default.Home, contentDescription = null) },
                            label = { Text("اكتشف") }
                        )
                        NavigationBarItem(
                            selected = (currentTab == 1 || currentScreen == "wallet") && currentScreen != "profile",
                            onClick = {
                                currentTab = 1
                                currentScreen = "main"
                            },
                            icon = { Icon(Icons.Default.AccountBalanceWallet, contentDescription = null) },
                            label = { Text("محفظتي") }
                        )
                        NavigationBarItem(
                            selected = currentScreen == "profile",
                            onClick = { currentScreen = "profile" },
                            icon = { Icon(Icons.Default.Person, contentDescription = null) },
                            label = { Text("حسابي") }
                        )
                    }
                }
            }
        }
    }
}

@Composable
fun NotificationsScreen(onBack: () -> Unit) {
    val notifications by Repository.notifications.collectAsState()

    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            IconButton(onClick = onBack) {
                Icon(Icons.Default.ArrowBack, contentDescription = "رجوع")
            }
            Text(text = "الإشعارات", fontSize = 18.sp, fontWeight = FontWeight.Bold)
            Spacer(modifier = Modifier.width(40.dp))
        }

        notifications.forEach { notif ->
            Card(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(12.dp),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
            ) {
                Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text(text = notif.text, fontSize = 14.sp)
                    Text(text = notif.time, fontSize = 11.sp, color = MaterialTheme.colorScheme.onBackground.copy(alpha = 0.5f))
                }
            }
        }
    }
}
