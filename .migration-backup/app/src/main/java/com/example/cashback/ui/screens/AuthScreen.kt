package com.example.cashback.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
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
fun AuthScreen(onLoggedIn: () -> Unit) {
    var email by remember { mutableStateOf("amine@example.com") }
    var password by remember { mutableStateOf("password123") }
    var selectedRole by remember { mutableStateOf("customer") }
    var isRegister by remember { mutableStateOf(false) }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
            .padding(24.dp),
        contentAlignment = Alignment.Center
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .widthIn(max = 480.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(16.dp)
        ) {
            Text(
                text = "CASH BACK",
                fontSize = 32.sp,
                fontWeight = FontWeight.Black,
                color = MaterialTheme.colorScheme.primary
            )
            Text(
                text = "مكافأة صغيرة، في متجرك المفضل.",
                fontSize = 14.sp,
                color = MaterialTheme.colorScheme.onBackground.copy(alpha = 0.7f)
            )

            Spacer(modifier = Modifier.height(8.dp))

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                Button(
                    onClick = { selectedRole = "customer" },
                    modifier = Modifier.weight(1.0f),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = if (selectedRole == "customer") MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surface
                    ),
                    shape = RoundedCornerShape(12.dp)
                ) {
                    Text("عميل", color = if (selectedRole == "customer") Color.White else MaterialTheme.colorScheme.onBackground)
                }
                Button(
                    onClick = { selectedRole = "merchant" },
                    modifier = Modifier.weight(1.0f),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = if (selectedRole == "merchant") MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surface
                    ),
                    shape = RoundedCornerShape(12.dp)
                ) {
                    Text("تاجر", color = if (selectedRole == "merchant") Color.White else MaterialTheme.colorScheme.onBackground)
                }
                Button(
                    onClick = { selectedRole = "admin" },
                    modifier = Modifier.weight(1.0f),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = if (selectedRole == "admin") MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surface
                    ),
                    shape = RoundedCornerShape(12.dp)
                ) {
                    Text("مسؤول", color = if (selectedRole == "admin") Color.White else MaterialTheme.colorScheme.onBackground)
                }
            }

            OutlinedTextField(
                value = email,
                onValueChange = { email = it },
                label = { Text("البريد الإلكتروني") },
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(12.dp)
            )

            OutlinedTextField(
                value = password,
                onValueChange = { password = it },
                label = { Text("كلمة المرور") },
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(12.dp)
            )

            Button(
                onClick = {
                    Repository.login(email, selectedRole)
                    onLoggedIn()
                },
                modifier = Modifier
                    .fillMaxWidth()
                    .height(52.dp),
                shape = RoundedCornerShape(14.dp),
                colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.primary)
            ) {
                Text(
                    text = if (isRegister) "إنشاء الحساب" else "تسجيل الدخول",
                    fontSize = 16.sp,
                    fontWeight = FontWeight.Bold
                )
            }

            TextButton(onClick = { isRegister = !isRegister }) {
                Text(
                    text = if (isRegister) "لديك حساب بالفعل؟ تسوق الآن" else "جديد على CASH BACK؟ أنشئ حساباً",
                    color = MaterialTheme.colorScheme.primary
                )
            }
        }
    }
}
