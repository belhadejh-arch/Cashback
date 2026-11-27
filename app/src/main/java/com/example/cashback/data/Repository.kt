package com.example.cashback.data

import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

object Repository {
    private val _currentUser = MutableStateFlow<User?>(
        User(
            uid = "cust_1",
            name = "أمين بن عودة",
            email = "amine@example.com",
            role = "customer",
            country = "Algeria",
            city = "الجزائر",
            phone = "+213 555 123 456"
        )
    )
    val currentUser: StateFlow<User?> = _currentUser.asStateFlow()

    private val _language = MutableStateFlow("ar") // "ar", "en", "fr"
    val language: StateFlow<String> = _language.asStateFlow()

    private val _theme = MutableStateFlow("dark") // "dark", "light"
    val theme: StateFlow<String> = _theme.asStateFlow()

    private val _libyaBankName = MutableStateFlow("مصرف التجارة والتنمية")
    val libyaBankName: StateFlow<String> = _libyaBankName.asStateFlow()

    private val _libyaReceiverName = MutableStateFlow("محمد أحمد الفرجاني")
    val libyaReceiverName: StateFlow<String> = _libyaReceiverName.asStateFlow()

    fun updateLibyaPaymentInfo(bank: String, receiver: String) {
        _libyaBankName.value = bank
        _libyaReceiverName.value = receiver
    }

    private val _merchants = MutableStateFlow(
        listOf(
            Merchant(
                id = "m1",
                name = "مطعم أصيلة الشرق",
                category = "restaurants",
                country = "Algeria",
                city = "الجزائر",
                address = "شارع حسيبة بن بوعلي، الجزائر العاصمة",
                cashbackRate = 8.0,
                rating = 4.8,
                ratingCount = 124,
                description = "أشهى الأطباق التقليدية والعصرية مع خدمة ممتازة.",
                phone = "+213 21 00 11 22",
                openingHours = "11:00 ص - 11:00 م"
            ),
            Merchant(
                id = "m2",
                name = "مقهى البهجة",
                category = "cafes",
                country = "Algeria",
                city = "الجزائر",
                address = "حيدرة، الجزائر العاصمة",
                cashbackRate = 5.0,
                rating = 4.6,
                ratingCount = 89,
                description = "أجود أنواع القهوة والحلويات في أجوٍاء هادئة.",
                phone = "+213 21 33 44 55",
                openingHours = "07:00 ص - 10:00 م"
            ),
            Merchant(
                id = "m3",
                name = "متجر الأناقة للملابس",
                category = "clothing",
                country = "Algeria",
                city = "وهران",
                address = "شارع العربي بن مهيدي، وهران",
                cashbackRate = 10.0,
                rating = 4.9,
                ratingCount = 210,
                description = "أحدث صيحات الموضة والأزياء العصرية للجميع.",
                phone = "+213 41 55 66 77",
                openingHours = "09:00 ص - 09:00 م"
            ),
            Merchant(
                id = "m4",
                name = "عالم التكنولوجيا",
                category = "electronics",
                country = "Libya",
                city = "طرابلس",
                address = "شارع عمر المختار، طرابلس",
                cashbackRate = 6.0,
                rating = 4.7,
                ratingCount = 95,
                description = "أحدث الهواتف الذكية والإلكترونيات الأصلية بضمان شامل.",
                phone = "+218 21 333 4455",
                openingHours = "09:30 ص - 08:30 م"
            ),
            Merchant(
                id = "m5",
                name = "سوبرماركت الخير",
                category = "groceries",
                country = "Algeria",
                city = "قسنطينة",
                address = "المدينة الجديدة، قسنطينة",
                cashbackRate = 4.0,
                rating = 4.5,
                ratingCount = 150,
                description = "كافة احتياجات الأسرة اليومية من مواد غذائية طازجة.",
                phone = "+213 31 88 99 00",
                openingHours = "08:00 ص - 10:00 م"
            )
        )
    )
    val merchants: StateFlow<List<Merchant>> = _merchants.asStateFlow()

    // Map of Merchant ID -> Customer Reward Balance
    private val _shopBalances = MutableStateFlow<Map<String, Double>>(
        mapOf("m1" to 1450.0, "m2" to 320.0, "m3" to 2500.0, "m4" to 0.0, "m5" to 600.0)
    )
    val shopBalances: StateFlow<Map<String, Double>> = _shopBalances.asStateFlow()

    private val _claims = MutableStateFlow(
        mutableListOf(
            Claim(
                id = "cl_1",
                mid = "m1",
                cid = "cust_1",
                customerName = "أمين بن عودة",
                merchantName = "مطعم أصيلة الشرق",
                amount = 12000.0,
                invoiceNumber = "INV-9821",
                date = "2026-05-10",
                status = "approved",
                cashback = 960.0
            ),
            Claim(
                id = "cl_2",
                mid = "m2",
                cid = "cust_1",
                customerName = "أمين بن عودة",
                merchantName = "مقهى البهجة",
                amount = 3200.0,
                invoiceNumber = "INV-4412",
                date = "2026-05-12",
                status = "pending",
                cashback = 160.0
            )
        )
    )
    val claims: StateFlow<List<Claim>> = _claims.asStateFlow()

    private val _transactions = MutableStateFlow(
        mutableListOf(
            Txn(
                id = "tx_1",
                mid = "m1",
                merchantName = "مطعم أصيلة الشرق",
                amount = 12000.0,
                cashback = 960.0,
                type = "earn",
                date = "2026-05-10"
            ),
            Txn(
                id = "tx_2",
                mid = "m3",
                merchantName = "متجر الأناقة للملابس",
                amount = 25000.0,
                cashback = 2500.0,
                type = "earn",
                date = "2026-05-02"
            )
        )
    )
    val transactions: StateFlow<List<Txn>> = _transactions.asStateFlow()

    private val _notifications = MutableStateFlow(
        mutableListOf(
            AppNotification(
                id = "n_1",
                text = "تمت الموافقة على فاتورتك في مطعم أصيلة الشرق وإضافة 960 دج إلى رصيدك.",
                time = "منذ ساعة",
                read = false
            ),
            AppNotification(
                id = "n_2",
                text = "أهلاً بك في منصة CASH BACK! استكشف المتاجر المحلية وابدأ بجمع المكافآت.",
                time = "أمس",
                read = true
            )
        )
    )
    val notifications: StateFlow<List<AppNotification>> = _notifications.asStateFlow()

    fun login(email: String, role: String) {
        val newRole = if (role.isNotEmpty()) role else "customer"
        val name = when (newRole) {
            "merchant" -> "صاحب مطعم أصيلة الشرق"
            "admin" -> "مدير النظام"
            else -> "أمين بن عودة"
        }
        _currentUser.value = User(
            uid = "user_${System.currentTimeMillis()}",
            name = name,
            email = email,
            role = newRole,
            country = "Algeria",
            city = "الجزائر",
            phone = "+213 555 999 888",
            status = if (newRole == "merchant") "approved" else "approved"
        )
    }

    fun logout() {
        _currentUser.value = null
    }

    fun setLanguage(lang: String) {
        _language.value = lang
    }

    fun setTheme(th: String) {
        _theme.value = th
    }

    fun submitReceipt(mid: String, amount: Double, invoice: String, date: String): Boolean {
        val merchant = _merchants.value.find { it.id == mid } ?: return false
        val user = _currentUser.value ?: return false
        val cb = amount * (merchant.cashbackRate / 100.0)
        val newClaim = Claim(
            id = "cl_${System.currentTimeMillis()}",
            mid = mid,
            cid = user.uid,
            customerName = user.name,
            merchantName = merchant.name,
            amount = amount,
            invoiceNumber = invoice.ifEmpty { "INV-${System.currentTimeMillis().toString().takeLast(4)}" },
            date = date,
            status = "approved", // instant approval for demo responsiveness
            cashback = cb
        )
        _claims.value.add(0, newClaim)

        // Update shop balance
        val currentMap = _shopBalances.value.toMutableMap()
        val existing = currentMap[mid] ?: 0.0
        currentMap[mid] = existing + cb
        _shopBalances.value = currentMap

        // Add transaction
        _transactions.value.add(
            0,
            Txn(
                id = "tx_${System.currentTimeMillis()}",
                mid = mid,
                merchantName = merchant.name,
                amount = amount,
                cashback = cb,
                type = "earn",
                date = date
            )
        )

        // Add notification
        _notifications.value.add(
            0,
            AppNotification(
                id = "n_${System.currentTimeMillis()}",
                text = "تمت الموافقة على فاتورتك في ${merchant.name} وإضافة ${cb.toInt()} دج إلى رصيدك.",
                time = "الآن",
                read = false
            )
        )

        return true
    }

    fun redeemReward(mid: String, amount: Double): Boolean {
        val currentMap = _shopBalances.value.toMutableMap()
        val existing = currentMap[mid] ?: 0.0
        if (existing < amount) return false
        currentMap[mid] = existing - amount
        _shopBalances.value = currentMap

        val merchant = _merchants.value.find { it.id == mid }
        if (merchant != null) {
            _transactions.value.add(
                0,
                Txn(
                    id = "tx_${System.currentTimeMillis()}",
                    mid = mid,
                    merchantName = merchant.name,
                    amount = amount,
                    cashback = amount,
                    type = "spend",
                    date = "اليوم"
                )
            )
        }
        return true
    }

    fun updateClaimStatus(claimId: String, newStatus: String) {
        val list = _claims.value.toMutableList()
        val index = list.indexOfFirst { it.id == claimId }
        if (index != -1) {
            val claim = list[index]
            list[index] = claim.copy(status = newStatus)
            _claims.value = list
        }
    }
}
