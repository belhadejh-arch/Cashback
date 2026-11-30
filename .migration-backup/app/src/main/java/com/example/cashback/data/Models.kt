package com.example.cashback.data

data class User(
    val uid: String,
    val name: String,
    val email: String,
    val role: String, // "customer", "merchant", "admin"
    val country: String, // "Algeria" or "Libya"
    val city: String,
    val phone: String,
    val status: String = "approved", // "approved", "pending", "rejected"
    val rejectionReason: String? = null,
    val avatarUrl: String = ""
)

data class Merchant(
    val id: String,
    val name: String,
    val category: String, // "restaurants", "cafes", "clothing", "electronics", "groceries", "perfume", "gifts", "shops"
    val country: String,
    val city: String,
    val address: String,
    val cashbackRate: Double, // e.g. 5.0%
    val rating: Double,
    val ratingCount: Int,
    val description: String,
    val phone: String,
    val openingHours: String,
    val logoUrl: String = "",
    val qrCodeValue: String = "CASHBACK_PAY_${id}"
)

data class Claim(
    val id: String,
    val mid: String,
    val cid: String,
    val customerName: String,
    val merchantName: String,
    val amount: Double,
    val invoiceNumber: String,
    val date: String,
    val status: String, // "pending", "approved", "rejected"
    val cashback: Double,
    val reason: String? = null
)

data class Txn(
    val id: String,
    val mid: String,
    val merchantName: String,
    val amount: Double,
    val cashback: Double,
    val type: String, // "earn", "spend"
    val date: String
)

data class AppNotification(
    val id: String,
    val text: String,
    val time: String,
    val read: Boolean
)
