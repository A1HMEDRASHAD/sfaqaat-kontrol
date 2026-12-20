/* صفقات كنترول — واجهة عربية/إنجليزية/تركية.
   القاموس يترجم نصوص الواجهة التي نتحكم بها (نص/placeholder/title/aria-label/alt)
   بأطول عبارة مطابقة أولاً، مع حدود كلمات عربية حتى لا تُمسّ كلمة داخل كلمة
   (مثل «مي» داخل «مميز»). المحتوى الخارجي (عناوين كتب، أسماء عملاء، قيم
   الحقول، رسائل المستخدم، الفاتورة المطبوعة) خارج النطاق: يُستثنى صراحة
   عبر [data-no-i18n] وcontenteditable و#print-invoice-area و.ka-msg.me،
   وقيم input/textarea لا تُترجم أبداً. الأصل العربي محفوظ لكل عقدة/سمة
   فيعود كما كان عند الرجوع للعربية. */
export const LANG_KEY = "safaqat-lang";
export const LANGS = ["ar", "en", "tr"];
const LOCALES = { ar: "ar-EG", en: "en-GB", tr: "tr-TR" };

/* [عربي, English, Türkçe] — صف واحد لكل عبارة حتى تتساوى اللغتان دائماً. */
export const ENTRIES = [
  // الهيكل والدخول والبحث
  ["صفقات كنترول", "Safaqat Kontrol", "Safaqat Kontrol"],
  ["لوحة الإدارة والتحكم الذكية لدار صفقات كتابية: الكتب والطلبات والاشتراكات وتحديثات العملاء والإعدادات.", "Smart admin panel for Safaqat Kitabiya: books, orders, subscriptions, customer updates and settings.", "Safaqat Kitabiya için akıllı yönetim paneli: kitaplar, siparişler, abonelikler, müşteri güncellemeleri ve ayarlar."],
  ["بوابة الإدارة المعتمدة", "Approved admin gateway", "Onaylı yönetim girişi"],
  ["الإدارة الشاملة للمتجر والكتب والطلبات والاشتراكات", "Full management of the store, books, orders and subscriptions", "Mağaza, kitaplar, siparişler ve aboneliklerin tam yönetimi"],
  ["الدخول عبر حساب Google المعتمد", "Sign in with an approved Google account", "Onaylı Google hesabıyla giriş yap"],
  ["الدخول مقصور على حسابات الإدارة والموظفين المصرح لهم", "Access is limited to authorised admin and staff accounts", "Erişim yalnızca yetkili yönetim ve personel hesaplarıyla sınırlıdır"],
  ["شعار الدار", "House logo", "Yayınevi logosu"],
  ["الشعار", "Logo", "Logo"],
  ["صورة الحساب", "Account photo", "Hesap fotoğrafı"],
  ["تأخر إقلاع الكنترول أكثر من المعتاد. جلستك لم تُمس ولن نسجّل خروجك؛ أعد المحاولة، أو أظهر نافذة الدخول.", "Kontrol took longer than usual to start. Your session is untouched and you will not be signed out; retry, or show the sign-in window.", "Kontrolün açılması normalden uzun sürdü. Oturumunuza dokunulmadı ve çıkış yapılmayacak; tekrar deneyin veya giriş penceresini gösterin."],
  ["تعذر تحميل أحد ملفات الكنترول. جلستك لم تُمس؛ أعد المحاولة أو أظهر نافذة الدخول.", "A Kontrol file could not be loaded. Your session is untouched; retry or show the sign-in window.", "Bir Kontrol dosyası yüklenemedi. Oturumunuza dokunulmadı; tekrar deneyin veya giriş penceresini gösterin."],
  ["إعادة المحاولة", "Retry", "Tekrar dene"],
  ["إظهار نافذة الدخول", "Show sign-in window", "Giriş penceresini göster"],
  ["جارٍ تسجيل الدخول...", "Signing in...", "Giriş yapılıyor..."],
  ["تعذر إتمام تسجيل الدخول.", "Sign-in could not be completed.", "Giriş tamamlanamadı."],
  ["انتهت جلسة الدخول، يرجى إعادة تسجيل الدخول.", "Your session has ended; please sign in again.", "Oturumunuz sona erdi; lütfen tekrar giriş yapın."],
  ["تأخر التحقق من الجلسة؛ جلستك لم تُمس، أعد المحاولة.", "Session check timed out; your session is untouched, please retry.", "Oturum denetimi zaman aşımına uğradı; oturumunuza dokunulmadı, tekrar deneyin."],
  ["تسجيل الخروج", "Sign out", "Çıkış yap"],
  ["هل أنت متأكد من تسجيل الخروج من صفقات كنترول؟", "Are you sure you want to sign out of Safaqat Kontrol?", "Safaqat Kontrol'den çıkış yapmak istediğinizden emin misiniz?"],
  ["نعم، خروج", "Yes, sign out", "Evet, çıkış yap"],
  ["تم تسجيل الخروج.", "Signed out.", "Çıkış yapıldı."],
  ["تعذر تسجيل الخروج حالياً.", "Could not sign out right now.", "Şu anda çıkış yapılamadı."],
  ["الرئيسية", "Home", "Ana sayfa"],
  ["الحساب", "Account", "Hesap"],
  ["المستخدم", "User", "Kullanıcı"],
  ["إدارة الدار", "House management", "Yayınevi yönetimi"],
  ["تغيير صورة الحساب", "Change account photo", "Hesap fotoğrafını değiştir"],
  ["تثبيت كـ تطبيق ويب", "Install as web app", "Web uygulaması olarak yükle"],
  ["وضع الصيانة نشط", "Maintenance mode is on", "Bakım modu açık"],
  ["تبديل المظهر", "Toggle theme", "Temayı değiştir"],
  ["التبديل إلى الوضع الداكن الدافئ", "Switch to warm dark mode", "Sıcak koyu moda geç"],
  ["التبديل إلى الوضع الفاتح الورقي", "Switch to paper light mode", "Kağıt açık moda geç"],
  ["الوضع الداكن الدافئ", "Warm dark mode", "Sıcak koyu mod"],
  ["الوضع الفاتح الورقي", "Paper light mode", "Kağıt açık mod"],
  ["لغة الواجهة", "Interface language", "Arayüz dili"],
  ["العربية", "Arabic", "Arapça"],
  ["الإنجليزية", "English", "İngilizce"],
  ["التركية", "Turkish", "Türkçe"],
  ["بحث ذكي", "Smart search", "Akıllı arama"],
  ["صفحة البحث الذكي", "Smart search page", "Akıllı arama sayfası"],
  ["البحث الذكي", "Smart search", "Akıllı arama"],
  ["ابحث في الكتب والمؤلفين وطلبات المتجر والاشتراكات وأقسام الكنترول…", "Search books, authors, store orders, subscriptions and Kontrol sections…", "Kitaplar, yazarlar, mağaza siparişleri, abonelikler ve Kontrol bölümlerinde ara…"],
  ["ابحث في الكتب والمؤلفين وطلبات المتجر والاشتراكات وأقسام الكنترول", "Search books, authors, store orders, subscriptions and Kontrol sections", "Kitaplar, yazarlar, mağaza siparişleri, abonelikler ve Kontrol bölümlerinde ara"],
  ["ابحث في الكتب والمؤلفين وطلبات المتجر والاشتراكات وأقسام لوحة التحكم", "Search books, authors, store orders, subscriptions and dashboard sections", "Kitaplar, yazarlar, mağaza siparişleri, abonelikler ve panel bölümlerinde ara"],
  ["أدوات البحث", "Search tools", "Arama araçları"],
  ["تصفية النتائج حسب النوع", "Filter results by type", "Sonuçları türe göre filtrele"],
  ["الترتيب", "Sort", "Sıralama"],
  ["ترتيب النتائج", "Sort results", "Sonuçları sırala"],
  ["الأكثر صلة", "Most relevant", "En ilgili"],
  ["أبجدياً (أ-ي)", "Alphabetical (A–Z)", "Alfabetik (A–Z)"],
  ["أبجدياً (ي-أ)", "Alphabetical (Z–A)", "Alfabetik (Z–A)"],
  ["إعادة ضبط", "Reset", "Sıfırla"],
  ["تحديث الفهرس", "Refresh index", "Dizini yenile"],
  ["تحديث بيانات الفهرس", "Refresh index data", "Dizin verilerini yenile"],
  ["نسخ رابط البحث", "Copy search link", "Arama bağlantısını kopyala"],
  ["عرض المزيد", "Show more", "Daha fazla göster"],
  ["عرض كل النتائج", "Show all results", "Tüm sonuçları göster"],
  ["مسح نص البحث", "Clear search text", "Arama metnini temizle"],
  ["مسح النص", "Clear text", "Metni temizle"],
  ["مسح البحث", "Clear search", "Aramayı temizle"],
  ["مسح الكل", "Clear all", "Tümünü temizle"],
  ["التنقل والأدوات", "Navigation and tools", "Gezinme ve araçlar"],
  ["انتقال سريع للأقسام", "Quick jump to sections", "Bölümlere hızlı geçiş"],
  ["قسم إداري", "Admin section", "Yönetim bölümü"],
  ["عمليات بحث أخيرة", "Recent searches", "Son aramalar"],
  ["اقتراحات البحث", "Search suggestions", "Arama önerileri"],
  ["وسوم الكتب", "Book tags", "Kitap etiketleri"],
  ["تم حذف العنصر من سجل البحث.", "Removed from search history.", "Arama geçmişinden kaldırıldı."],
  ["مسح سجل البحث", "Clear search history", "Arama geçmişini temizle"],
  ["هل أنت متأكد من مسح كل عمليات البحث الأخيرة في الكنترول؟", "Clear all recent searches in Kontrol?", "Kontrol'deki tüm son aramalar temizlensin mi?"],
  ["نعم، امسح الكل", "Yes, clear all", "Evet, tümünü temizle"],
  ["تم مسح سجل البحث.", "Search history cleared.", "Arama geçmişi temizlendi."],
  ["تمت إعادة ضبط فلاتر البحث.", "Search filters reset.", "Arama filtreleri sıfırlandı."],
  ["تم تحديث فهرس البحث.", "Search index updated.", "Arama dizini güncellendi."],
  ["تعذر تحديث الفهرس.", "Could not update the index.", "Dizin güncellenemedi."],
  ["نُسخ رابط البحث.", "Search link copied.", "Arama bağlantısı kopyalandı."],
  ["نتائج أخرى", "Other results", "Diğer sonuçlar"],
  ["لا توجد نتائج", "No results", "Sonuç yok"],
  ["ثبّت", "Install", "Yükle"],
  ["كتطبيق على جهازك للفتح السريع بلمسة واحدة", "as an app on your device for one-tap opening", "tek dokunuşla açmak için cihazınıza uygulama olarak"],
  ["تثبيت الآن", "Install now", "Şimdi yükle"],
  ["تثبيت صفقات كنترول على جهازك", "Install Safaqat Kontrol on your device", "Safaqat Kontrol'ü cihazınıza yükleyin"],
  ["افتح قائمة المتصفح أو زر المشاركة.", "Open the browser menu or the share button.", "Tarayıcı menüsünü veya paylaş düğmesini açın."],
  ["اختر «إضافة إلى الشاشة الرئيسية» أو «تثبيت التطبيق».", "Choose “Add to Home Screen” or “Install app”.", "“Ana ekrana ekle” veya “Uygulamayı yükle” seçeneğini seçin."],
  ["أكّد الإضافة، وسيفتح الكنترول كتطبيق بلمسة واحدة.", "Confirm, and Kontrol will open as an app with one tap.", "Onaylayın; Kontrol tek dokunuşla uygulama olarak açılır."],
  ["فهمت", "Got it", "Anladım"],
  ["تم تثبيت صفقات كنترول على جهازك بنجاح!", "Safaqat Kontrol was installed on your device!", "Safaqat Kontrol cihazınıza yüklendi!"],
  ["لا اتصال بالإنترنت — البيانات الحية متوقفة مؤقتاً", "No internet connection — live data is paused", "İnternet bağlantısı yok — canlı veriler duraklatıldı"],
  ["تحديث جديد للكنترول جاهز", "A new Kontrol update is ready", "Yeni bir Kontrol güncellemesi hazır"],
  ["تحديث الآن", "Update now", "Şimdi güncelle"],
  ["تأكيد الإجراء", "Confirm action", "İşlemi onayla"],
  ["هل أنت متأكد من تنفيذ هذا الإجراء؟", "Are you sure you want to do this?", "Bunu yapmak istediğinizden emin misiniz?"],
  ["نعم، تأكيد", "Yes, confirm", "Evet, onayla"],
  // الأقسام والتنقل
  ["نظرة عامة", "Overview", "Genel bakış"],
  ["ملخص الأداء والعمليات المباشرة", "Performance summary and live operations", "Performans özeti ve canlı işlemler"],
  ["مؤشرات الأداء وآخر العمليات", "Performance indicators and latest operations", "Performans göstergeleri ve son işlemler"],
  ["المحتوى", "Content", "İçerik"],
  ["المبيعات", "Sales", "Satışlar"],
  ["النظام", "System", "Sistem"],
  ["الكتب", "Books", "Kitaplar"],
  ["الكتب والإكسسوارات", "Books & accessories", "Kitaplar ve aksesuarlar"],
  ["إدارة الإصدارات الورقية والرقمية", "Manage print and digital editions", "Basılı ve dijital baskıları yönet"],
  ["الأقسام والفروع", "Sections & branches", "Bölümler ve şubeler"],
  ["إنشاء وتنظيم أقسام وفروع المكتبة بحرية", "Create and organise library sections and branches freely", "Kütüphane bölümlerini ve şubelerini özgürce oluştur ve düzenle"],
  ["المؤلفون", "Authors", "Yazarlar"],
  ["ملفات المؤلفين، الشارة القرمزية، والمقتطفات", "Author profiles, the crimson badge, and snippets", "Yazar profilleri, kırmızı rozet ve alıntılar"],
  ["الإكسسوارات", "Accessories", "Aksesuarlar"],
  ["فواصل الكتب والمنتجات الأدبية", "Bookmarks and literary products", "Kitap ayraçları ve edebi ürünler"],
  ["التعاقدات", "Contracts", "Sözleşmeler"],
  ["نشر تعاقدات الدار مرتبطة بالكتاب والكاتب", "Publish house contracts linked to book and author", "Kitap ve yazara bağlı yayınevi sözleşmelerini yayınla"],
  ["الطلبات", "Orders", "Siparişler"],
  ["طلبات المتجر", "Store orders", "Mağaza siparişleri"],
  ["الطلبات والفواتير", "Orders & invoices", "Siparişler ve faturalar"],
  ["فواتير المتجر وحالات التوصيل وPDF", "Store invoices, delivery statuses and PDF", "Mağaza faturaları, teslimat durumları ve PDF"],
  ["الاشتراكات", "Subscriptions", "Abonelikler"],
  ["الاشتراكات والباقات", "Subscriptions & packages", "Abonelikler ve paketler"],
  ["تحديثات العملاء", "Customer updates", "Müşteri güncellemeleri"],
  ["مركز تحديثات العملاء", "Customer updates centre", "Müşteri güncellemeleri merkezi"],
  ["بريد وواتساب معاً: حالة الطلب والفاتورة والاشتراك", "Email and WhatsApp together: order, invoice and subscription status", "E-posta ve WhatsApp birlikte: sipariş, fatura ve abonelik durumu"],
  ["إعدادات الشحن", "Shipping settings", "Kargo ayarları"],
  ["مناطق مصر والدول العربية وأسعارها وتفعيلها ومنعها", "Egypt and Arab-country zones, their prices, enabling and blocking", "Mısır ve Arap ülkeleri bölgeleri, fiyatları, etkinleştirme ve engelleme"],
  ["العروض والكوبونات", "Offers & coupons", "Teklifler ve kuponlar"],
  ["العروض والباكجات", "Offers & bundles", "Teklifler ve paketler"],
  ["كوبونات تلقائية ومخصصة وباكجات الروايات", "Automatic and custom coupons and novel bundles", "Otomatik ve özel kuponlar ile roman paketleri"],
  ["الفعاليات", "Events", "Etkinlikler"],
  ["المعارض والفعاليات", "Fairs & events", "Fuarlar ve etkinlikler"],
  ["المعارض والندوات والمسابقات", "Fairs, seminars and competitions", "Fuarlar, seminerler ve yarışmalar"],
  ["نقاط التوزيع", "Distribution points", "Dağıtım noktaları"],
  ["المكتبات المعتمدة والدول والخرائط", "Approved bookshops, countries and maps", "Onaylı kitapçılar, ülkeler ve haritalar"],
  ["الإعدادات", "Settings", "Ayarlar"],
  ["الإعدادات والمساعد", "Settings & assistant", "Ayarlar ve asistan"],
  ["الواتساب، الأقسام، والصفحات الرسمية — للمطور فقط", "WhatsApp, sections and official pages — developer only", "WhatsApp, bölümler ve resmi sayfalar — yalnızca geliştirici"],
  ["المساعد والعبارات، اختيار مي أو راوي، وصورة معاينة الرابط", "Assistant and quotes, choosing Mai or Rawi, and link preview image", "Asistan ve alıntılar, Mai veya Rawi seçimi ve bağlantı önizleme görseli"],
  ["الفريق والدعم", "Team & support", "Ekip ve destek"],
  ["الموظفون، تذاكر الدعم، التقييمات، والرقابة", "Staff, support tickets, reviews and moderation", "Personel, destek talepleri, değerlendirmeler ve denetim"],
  ["النظام الداخلي", "Internal system", "İç sistem"],
  ["المخزون والمحاسبة والموظفون خلف مفاتيح وصلاحيات", "Inventory, accounting and staff behind switches and permissions", "Envanter, muhasebe ve personel anahtarlar ve izinler arkasında"],
  ["إشعارات SAAD", "SAAD notifications", "SAAD bildirimleri"],
  ["إشعارات تطبيق SAAD", "SAAD app notifications", "SAAD uygulaması bildirimleri"],
  ["المهام والإشعارات الداخلية", "Internal tasks & notifications", "İç görevler ve bildirimler"],
  ["المهام والإشعارات", "Tasks & notifications", "Görevler ve bildirimler"],
  ["الحضور والإجازات", "Attendance & leave", "Devam ve izinler"],
  ["تقارير المؤسسة", "Organisation reports", "Kurum raporları"],
  ["الصلاحيات", "Permissions", "İzinler"],
  ["منح الكنترول بالبريد بصلاحية لكل فعل وإيقاف فوري", "Grant Kontrol access by email with per-action permission and instant stop", "Her işlem için izin ve anında durdurma ile e-postayla Kontrol erişimi ver"],
  ["استوديو المطور", "Developer studio", "Geliştirici stüdyosu"],
  ["الهوية والألوان والزجاجية والفهرسة وخزنة R2", "Identity, colours, glass look, indexing and the R2 vault", "Kimlik, renkler, cam görünümü, dizinleme ve R2 kasası"],
  ["الميزات", "Features", "Özellikler"],
  ["إخفاء وإظهار كل ميزة كبيرة بضغطة زر", "Hide and show every major feature with one tap", "Her büyük özelliği tek dokunuşla gizle ve göster"],
  ["أقسام الكنترول", "Kontrol sections", "Kontrol bölümleri"],
  ["التقييمات والتعليقات", "Reviews & comments", "Değerlendirmeler ve yorumlar"],
  ["الدعم الفني", "Technical support", "Teknik destek"],
  ["سجل الرقابة", "Audit log", "Denetim kaydı"],
  ["المخزون", "Inventory", "Envanter"],
  ["المحاسبة", "Accounting", "Muhasebe"],
  ["الموظفون", "Staff", "Personel"],
  ["العملة", "Currency", "Para birimi"],
  // إجراءات وحقول عامة
  ["حفظ", "Save", "Kaydet"],
  ["حفظ التعديلات", "Save changes", "Değişiklikleri kaydet"],
  ["حفظ الإعدادات", "Save settings", "Ayarları kaydet"],
  ["تم الحفظ", "Saved", "Kaydedildi"],
  ["جارٍ الحفظ...", "Saving...", "Kaydediliyor..."],
  ["إلغاء", "Cancel", "İptal"],
  ["تراجع", "Go back", "Geri al"],
  ["رجوع", "Back", "Geri"],
  ["إغلاق", "Close", "Kapat"],
  ["حذف", "Delete", "Sil"],
  ["حذف نهائي", "Delete permanently", "Kalıcı olarak sil"],
  ["تعديل", "Edit", "Düzenle"],
  ["عرض", "View", "Görüntüle"],
  ["إنشاء", "Create", "Oluştur"],
  ["إضافة", "Add", "Ekle"],
  ["نشر", "Publish", "Yayınla"],
  ["إخفاء", "Hide", "Gizle"],
  ["إظهار", "Show", "Göster"],
  ["تفعيل", "Enable", "Etkinleştir"],
  ["إيقاف", "Stop", "Durdur"],
  ["إطفاء", "Turn off", "Kapat"],
  ["رفض", "Reject", "Reddet"],
  ["اعتماد", "Approve", "Onayla"],
  ["تصدير", "Export", "Dışa aktar"],
  ["تصدير CSV", "Export CSV", "CSV dışa aktar"],
  ["تصدير PDF", "Export PDF", "PDF dışa aktar"],
  ["تحديث", "Refresh", "Yenile"],
  ["بحث", "Search", "Ara"],
  ["الكل", "All", "Tümü"],
  ["جديد", "New", "Yeni"],
  ["السابق", "Previous", "Önceki"],
  ["التالي", "Next", "Sonraki"],
  ["اختياري", "Optional", "İsteğe bağlı"],
  ["مطلوب", "Required", "Zorunlu"],
  ["تحديد", "Select", "Seç"],
  ["إلغاء التحديد", "Clear selection", "Seçimi temizle"],
  ["اختر", "Choose", "Seçin"],
  ["— اختر —", "— Choose —", "— Seçin —"],
  ["بلا تغيير", "No change", "Değişiklik yok"],
  ["تلقائي", "Automatic", "Otomatik"],
  ["يدوي", "Manual", "Manuel"],
  ["الاسم", "Name", "Ad"],
  ["الاسم *", "Name *", "Ad *"],
  ["العنوان", "Title", "Başlık"],
  ["العنوان *", "Title *", "Başlık *"],
  ["الوصف", "Description", "Açıklama"],
  ["الحالة", "Status", "Durum"],
  ["النوع", "Type", "Tür"],
  ["التاريخ", "Date", "Tarih"],
  ["الوقت", "Time", "Saat"],
  ["البريد", "Email", "E-posta"],
  ["البريد الإلكتروني", "Email", "E-posta"],
  ["الهاتف", "Phone", "Telefon"],
  ["الجوال", "Mobile", "Cep telefonu"],
  ["الملاحظة", "Note", "Not"],
  ["ملاحظة", "Note", "Not"],
  ["السعر", "Price", "Fiyat"],
  ["الكمية", "Quantity", "Miktar"],
  ["المبلغ", "Amount", "Tutar"],
  ["الإجمالي", "Total", "Toplam"],
  ["المجموع الفرعي:", "Subtotal:", "Ara toplam:"],
  ["المدة", "Duration", "Süre"],
  ["الحدث", "Event", "Etkinlik"],
  ["الإجراءات", "Actions", "İşlemler"],
  ["إجراءات", "Actions", "İşlemler"],
  ["القسم", "Section", "Bölüm"],
  ["التصنيف", "Category", "Kategori"],
  ["الفرع", "Branch", "Şube"],
  ["الوسوم", "Tags", "Etiketler"],
  ["النبذة", "Bio", "Biyografi"],
  ["الرمز", "Code", "Kod"],
  ["الرابط", "Link", "Bağlantı"],
  ["الصورة", "Image", "Görsel"],
  ["الملف", "File", "Dosya"],
  ["القناة", "Channel", "Kanal"],
  ["القالب", "Template", "Şablon"],
  ["القوالب", "Templates", "Şablonlar"],
  ["المستلم", "Recipient", "Alıcı"],
  ["الخطأ", "Error", "Hata"],
  ["غير معروف", "Unknown", "Bilinmiyor"],
  ["خطأ غير معروف", "Unknown error", "Bilinmeyen hata"],
  ["خطأ غير متوقع", "Unexpected error", "Beklenmeyen hata"],
  ["نشط", "Active", "Aktif"],
  ["موقوف", "Suspended", "Askıya alındı"],
  ["مخفي", "Hidden", "Gizli"],
  ["ظاهر", "Visible", "Görünür"],
  ["منشور", "Published", "Yayınlandı"],
  ["مسودة", "Draft", "Taslak"],
  ["مؤرشف", "Archived", "Arşivlendi"],
  ["مفعّل", "Enabled", "Etkin"],
  ["مفعّلة", "Enabled", "Etkin"],
  ["مطفأة", "Off", "Kapalı"],
  ["مفتوح", "Open", "Açık"],
  ["مغلقة", "Closed", "Kapalı"],
  ["اليوم", "Today", "Bugün"],
  ["هذا الشهر", "This month", "Bu ay"],
  ["الشهر", "Month", "Ay"],
  ["قبل", "Before", "Önce"],
  ["بعد", "After", "Sonra"],
  ["نعم", "Yes", "Evet"],
  ["لا", "No", "Hayır"],
  ["تم", "Done", "Tamam"],
  ["جارٍ التحميل...", "Loading...", "Yükleniyor..."],
  ["جارٍ التحديث...", "Updating...", "Güncelleniyor..."],
  ["جارٍ النشر...", "Publishing...", "Yayınlanıyor..."],
  ["تم النشر", "Published", "Yayınlandı"],
  ["نعم، نشر الآن", "Yes, publish now", "Evet, şimdi yayınla"],
  ["نعم، تفعيل", "Yes, enable", "Evet, etkinleştir"],
  ["نعم، إيقاف", "Yes, stop", "Evet, durdur"],
  ["نعم، إظهار", "Yes, show", "Evet, göster"],
  ["نعم، إغلاق", "Yes, close", "Evet, kapat"],
  ["جاري رفع الصورة...", "Uploading image...", "Görsel yükleniyor..."],
  ["جارٍ رفع الصورة...", "Uploading image...", "Görsel yükleniyor..."],
  ["جاري الرفع...", "Uploading...", "Yükleniyor..."],
  ["تم رفع الصورة.", "Image uploaded.", "Görsel yüklendi."],
  ["تعذر رفع الصورة.", "Could not upload the image.", "Görsel yüklenemedi."],
  ["تم الرفع.", "Uploaded.", "Yüklendi."],
  ["تعذر الحفظ:", "Could not save:", "Kaydedilemedi:"],
  ["تعذر النشر:", "Could not publish:", "Yayınlanamadı:"],
  ["تم حفظ", "Saved", "Kaydedildi"],
  ["تم حذف", "Deleted", "Silindi"],
  ["تم إنشاء", "Created", "Oluşturuldu"],
  ["تم تحديث", "Updated", "Güncellendi"],
  ["تم إرسال", "Sent", "Gönderildi"],
  ["تعذر", "Could not", "Yapılamadı"],
  ["أدخل", "Enter", "Girin"],
  ["اكتب", "Type", "Yazın"],
  ["مثال:", "Example:", "Örnek:"],
  // الكتب والمؤلفون والأقسام
  ["كتاب", "Book", "Kitap"],
  ["الكتاب", "The book", "Kitap"],
  ["كتاب جديد", "New book", "Yeni kitap"],
  ["مؤلف", "Author", "Yazar"],
  ["المؤلف", "Author", "Yazar"],
  ["مؤلف لدى الدار", "House author", "Yayınevi yazarı"],
  ["مؤلف بالدار", "House author", "Yayınevi yazarı"],
  ["مؤلف موثّق لدى الدار", "Verified house author", "Doğrulanmış yayınevi yazarı"],
  ["إنشاء مؤلف جديد", "Create new author", "Yeni yazar oluştur"],
  ["إنشاء مؤلف جديد سريعاً", "Quick-create a new author", "Hızlıca yeni yazar oluştur"],
  ["إضافة مؤلف جديد", "Add new author", "Yeni yazar ekle"],
  ["حذف ملف المؤلف", "Delete author profile", "Yazar profilini sil"],
  ["تعديل وربط", "Edit & link", "Düzenle ve bağla"],
  ["إصلاح ربط المؤلفين", "Fix author linking", "Yazar bağlantısını düzelt"],
  ["الاسم الرسمي للمؤلف *", "Author's official name *", "Yazarın resmi adı *"],
  ["أدخل اسم المؤلف.", "Enter the author's name.", "Yazarın adını girin."],
  ["لا توجد نبذة مضافة.", "No bio added.", "Biyografi eklenmemiş."],
  ["الأعمال المنشورة", "Published works", "Yayınlanan eserler"],
  ["المتابعون", "Followers", "Takipçiler"],
  ["إجمالي القراءات", "Total reads", "Toplam okuma"],
  ["الحساب المرتبط:", "Linked account:", "Bağlı hesap:"],
  ["غير مرتبط بحساب بعد", "Not linked to an account yet", "Henüz bir hesaba bağlı değil"],
  ["بحث ذكي باسم المؤلف أو بريده المرتبط...", "Smart search by author name or linked email...", "Yazar adı veya bağlı e-postayla akıllı arama..."],
  ["اكتب حرفين للبحث في المؤلفين...", "Type two letters to search authors...", "Yazarları aramak için iki harf yazın..."],
  ["اكتب حرفين من اسم الكاتب", "Type two letters of the author's name", "Yazar adından iki harf yazın"],
  ["اكتب حرفين من عنوان الكتاب", "Type two letters of the book title", "Kitap başlığından iki harf yazın"],
  ["بحث ذكي بعنوان الكتاب، المؤلف، أو الهاشتاج...", "Smart search by book title, author, or hashtag...", "Kitap başlığı, yazar veya etiketle akıllı arama..."],
  ["بحث بالاسم، الوصف، التصنيف، أو الهاشتاج...", "Search by name, description, category, or hashtag...", "Ad, açıklama, kategori veya etiketle ara..."],
  ["مثال: رواية يمنستان", "Example: a novel title", "Örnek: bir roman adı"],
  ["اكتب وصفاً شيقاً يظهر في صفحة الكتاب...", "Write an engaging description for the book page...", "Kitap sayfası için ilgi çekici bir açıklama yazın..."],
  ["اكتب هاشتاجاً لاختياره أو اضغط + لإضافته...", "Type a hashtag to pick it or press + to add it...", "Seçmek için etiket yazın veya eklemek için + tuşuna basın..."],
  ["هاشتاج مسجل في المنصة", "Hashtag registered on the platform", "Platformda kayıtlı etiket"],
  ["تحديد الكتاب", "Select book", "Kitabı seç"],
  ["حذف الكتاب نهائياً", "Delete book permanently", "Kitabı kalıcı olarak sil"],
  ["حذف الكتب المحددة نهائياً", "Delete selected books permanently", "Seçili kitapları kalıcı olarak sil"],
  ["إخفاء المحدد", "Hide selected", "Seçilileri gizle"],
  ["حذف المحدد", "Delete selected", "Seçilileri sil"],
  ["الغلاف الخلفي (لتدوير 360°)", "Back cover (for 360° rotation)", "Arka kapak (360° döndürme için)"],
  ["السعر قبل الخصم", "Price before discount", "İndirim öncesi fiyat"],
  ["اتركه فارغاً بلا خصم", "Leave empty for no discount", "İndirim yoksa boş bırakın"],
  ["السعر قبل الخصم يجب أن يكون أكبر من السعر الحالي، أو اتركه فارغاً.", "The pre-discount price must be higher than the current price, or leave it empty.", "İndirim öncesi fiyat geçerli fiyattan yüksek olmalı veya boş bırakılmalıdır."],
  ["ظاهر بالمتجر", "Visible in store", "Mağazada görünür"],
  ["إظهار بالمتجر", "Show in store", "Mağazada göster"],
  ["مخفي حالياً", "Currently hidden", "Şu anda gizli"],
  ["نفد مخزونه", "Out of stock", "Stokta yok"],
  ["نفد المخزون", "Out of stock", "Stokta yok"],
  ["قارب على النفاد", "Almost out of stock", "Stok bitmek üzere"],
  ["ظاهر ومتاح", "Visible and available", "Görünür ve mevcut"],
  ["مميز", "Featured", "Öne çıkan"],
  ["الأحدث", "Newest", "En yeni"],
  ["الاسم أ–ي", "Name A–Z", "Ad A–Z"],
  ["السعر: من الأقل", "Price: low to high", "Fiyat: düşükten yükseğe"],
  ["السعر: من الأعلى", "Price: high to low", "Fiyat: yüksekten düşüğe"],
  ["المخزون: من الأقل", "Stock: low to high", "Stok: düşükten yükseğe"],
  ["ورقي وإلكتروني", "Print & digital", "Basılı ve dijital"],
  ["ورقي فقط", "Print only", "Yalnızca basılı"],
  ["إلكتروني فقط (تطبيق)", "Digital only (app)", "Yalnızca dijital (uygulama)"],
  ["نفد الورقي (متاح بالتطبيق)", "Print sold out (available in app)", "Basılı tükendi (uygulamada mevcut)"],
  ["قسم الكتب الورقية", "Print books section", "Basılı kitaplar bölümü"],
  ["قسم الكتب الإلكترونية", "E-books section", "E-kitaplar bölümü"],
  ["الكتب الورقية", "Print books", "Basılı kitaplar"],
  ["الكتب الورقية بالموقع", "Print books on the site", "Sitedeki basılı kitaplar"],
  ["الكتب الإلكترونية (بالموقع والتطبيق)", "E-books (site & app)", "E-kitaplar (site ve uygulama)"],
  ["مرفوع بالخزنة المحمية", "Uploaded to the protected vault", "Korumalı kasaya yüklendi"],
  ["لم يتم رفع ملف رقمي بعد.", "No digital file uploaded yet.", "Henüz dijital dosya yüklenmedi."],
  ["غير مرفوع", "Not uploaded", "Yüklenmedi"],
  ["غير مصنف", "Uncategorised", "Kategorisiz"],
  ["بدون تصنيف", "No category", "Kategori yok"],
  ["تصنيف كل الكتب", "Categorise all books", "Tüm kitapları kategorize et"],
  ["اسم القسم *", "Section name *", "Bölüm adı *"],
  ["إنشاء قسم جديد", "Create new section", "Yeni bölüm oluştur"],
  ["إنشاء قسم جديد سريعاً", "Quick-create a new section", "Hızlıca yeni bölüm oluştur"],
  ["اكتب اسم القسم...", "Type the section name...", "Bölüm adını yazın..."],
  ["بحث ذكي في الأقسام والفروع...", "Smart search in sections and branches...", "Bölümler ve şubelerde akıllı arama..."],
  ["إضافة فرع", "Add branch", "Şube ekle"],
  ["تعديل القسم", "Edit section", "Bölümü düzenle"],
  ["حذف الفرع", "Delete branch", "Şubeyi sil"],
  ["حذف القسم نهائياً", "Delete section permanently", "Bölümü kalıcı olarak sil"],
  ["— اختر قسماً —", "— Choose a section —", "— Bir bölüm seçin —"],
  ["— بدون فرع —", "— No branch —", "— Şube yok —"],
  ["مثال: روايات، تاريخ، أطفال...", "Example: novels, history, children...", "Örnek: romanlar, tarih, çocuk..."],
  ["مثال: فانتازيا، غموض، تاريخ حديث...", "Example: fantasy, mystery, modern history...", "Örnek: fantastik, gizem, modern tarih..."],
  ["مثبّت", "Pinned", "Sabitlendi"],
  ["اسم الإكسسوار", "Accessory name", "Aksesuar adı"],
  ["مثال: فاصل كتاب معدني", "Example: metal bookmark", "Örnek: metal kitap ayracı"],
  ["مثال: فواصل كتب", "Example: bookmarks", "Örnek: kitap ayraçları"],
  ["العدد المتاح للبيع", "Quantity available for sale", "Satışa uygun miktar"],
  ["وصف يظهر في صفحة المنتج بالمتجر...", "Description shown on the store product page...", "Mağaza ürün sayfasında gösterilen açıklama..."],
  ["مثال: فاصل، هدية، قراءة", "Example: bookmark, gift, reading", "Örnek: ayraç, hediye, okuma"],
  ["فرز الإكسسوارات", "Sort accessories", "Aksesuarları sırala"],
  ["تحديد الإكسسوار", "Select accessory", "Aksesuarı seç"],
  ["حذف الإكسسوار نهائياً", "Delete accessory permanently", "Aksesuarı kalıcı olarak sil"],
  ["حذف الإكسسوارات المحددة نهائياً", "Delete selected accessories permanently", "Seçili aksesuarları kalıcı olarak sil"],
  ["الإكسسوارات الأدبية", "Literary accessories", "Edebi aksesuarlar"],
  ["قسم الإكسسوارات", "Accessories section", "Aksesuarlar bölümü"],
  ["أدخل اسم الإكسسوار.", "Enter the accessory name.", "Aksesuar adını girin."],
  ["سلسلة", "Series", "Seri"],
  ["تعاقد", "Contract", "Sözleşme"],
  ["نشر التعاقد", "Publish contract", "Sözleşmeyi yayınla"],
  ["حذف تعاقد", "Delete contract", "Sözleşmeyi sil"],
  ["أرشفة التعاقد", "Archive contract", "Sözleşmeyi arşivle"],
  ["ابحث بعنوان التعاقد أو المؤلف أو الكتاب...", "Search by contract title, author or book...", "Sözleşme başlığı, yazar veya kitapla ara..."],
  ["سطران يلخصان التعاقد كما يظهران في البطاقة", "Two lines summarising the contract as shown on the card", "Kartta gösterildiği gibi sözleşmeyi özetleyen iki satır"],
  ["نص عادي، فقرات مفصولة بسطر فارغ", "Plain text, paragraphs separated by a blank line", "Düz metin, paragraflar boş satırla ayrılmış"],
  // التصنيفات الأدبية (بذور الدار)
  ["الروايات", "Novels", "Romanlar"],
  ["الروايات والقصص", "Novels & stories", "Romanlar ve öyküler"],
  ["روايات الدار بكل ألوانها", "The house's novels in every colour", "Yayınevinin her renkten romanları"],
  ["الشعر والخواطر", "Poetry & reflections", "Şiir ve düşünceler"],
  ["خواطر نثرية", "Prose reflections", "Düz yazı düşünceler"],
  ["اجتماعية وواقعية", "Social & realistic", "Sosyal ve gerçekçi"],
  ["تطوير الذات والتنمية", "Self-development", "Kişisel gelişim"],
  ["تطوير ذات", "Self-development", "Kişisel gelişim"],
  ["العلوم والمعرفة", "Science & knowledge", "Bilim ve bilgi"],
  ["فانتازيا", "Fantasy", "Fantastik"],
  ["القصص القصيرة", "Short stories", "Kısa öyküler"],
  ["قصص قصيرة", "Short stories", "Kısa öyküler"],
  ["الدين والروحانيات", "Religion & spirituality", "Din ve maneviyat"],
  ["ديستوبيا وخيال علمي", "Dystopia & sci-fi", "Distopya ve bilim kurgu"],
  ["رعب", "Horror", "Korku"],
  ["أدب الأطفال", "Children's literature", "Çocuk edebiyatı"],
  ["الفكر والثقافة", "Thought & culture", "Düşünce ve kültür"],
  ["نفسية", "Psychological", "Psikolojik"],
  ["رومانسية", "Romance", "Romantik"],
  ["غموض وتشويق", "Mystery & suspense", "Gizem ve gerilim"],
  ["مجموعات قصصية", "Story collections", "Öykü derlemeleri"],
  ["شعر", "Poetry", "Şiir"],
  ["تربية وأمومة", "Parenting & motherhood", "Ebeveynlik ve annelik"],
  ["عبادة وروحانيات", "Worship & spirituality", "İbadet ve maneviyat"],
  ["تاريخ وتراث", "History & heritage", "Tarih ve miras"],
  ["قصص الأطفال", "Children's stories", "Çocuk öyküleri"],
  ["تعليم وتربية", "Education & upbringing", "Eğitim ve terbiye"],
  ["خيال علمي", "Science fiction", "Bilim kurgu"],
  ["قرآن وعلومه", "Quran & its sciences", "Kur'an ve ilimleri"],
  ["طب وصحة", "Medicine & health", "Tıp ve sağlık"],
  ["تاريخية وسياسية", "Historical & political", "Tarihi ve siyasi"],
  ["ديستوبيا", "Dystopia", "Distopya"],
  ["استخبارات", "Espionage", "Casusluk"],
  ["رسائل أدبية", "Literary letters", "Edebi mektuplar"],
  ["سلسلات الأطفال", "Children's series", "Çocuk serileri"],
  ["علاقات وأسرة", "Relationships & family", "İlişkiler ve aile"],
  ["اقتصاد واستثمار", "Economics & investment", "Ekonomi ve yatırım"],
  ["تعليمي للأطفال", "Educational for children", "Çocuklar için eğitici"],
  ["قصص دينية", "Religious stories", "Dini öyküler"],
  ["فكر ومجتمع", "Thought & society", "Düşünce ve toplum"],
  ["لغة وأدب", "Language & literature", "Dil ve edebiyat"],
  ["سياسة ومجتمع", "Politics & society", "Siyaset ve toplum"],
  ["علوم طبيعية", "Natural sciences", "Doğa bilimleri"],
  ["لغات", "Languages", "Diller"],
  ["سلسلات", "Series", "Seriler"],
  ["قصص ومجموعات قصصية", "Stories & story collections", "Öyküler ve öykü derlemeleri"],
  ["عوالم مستقبلية واستخبارات وخيال علمي", "Future worlds, espionage and sci-fi", "Gelecek dünyaları, casusluk ve bilim kurgu"],
  ["دواوين وخواطر ورسائل أدبية", "Poetry collections, reflections and literary letters", "Şiir divanları, düşünceler ve edebi mektuplar"],
  ["قصص وسلسلات للأطفال", "Stories and series for children", "Çocuklar için öyküler ve seriler"],
  ["تنمية وعلاقات وتربية", "Development, relationships and upbringing", "Gelişim, ilişkiler ve terbiye"],
  ["قرآن وعبادة وقصص دينية", "Quran, worship and religious stories", "Kur'an, ibadet ve dini öyküler"],
  ["تاريخ وفكر ولغة وسياسة", "History, thought, language and politics", "Tarih, düşünce, dil ve siyaset"],
  ["طب وتعليم ولغات واقتصاد وعلوم", "Medicine, education, languages, economics and science", "Tıp, eğitim, diller, ekonomi ve bilim"],
  // الاقتباسات والمقتطفات
  ["الاقتباسات المتداولة", "Circulating quotes", "Dolaşan alıntılar"],
  ["المساعد والعبارات", "Assistant & quotes", "Asistan ve alıntılar"],
  ["مقتطفات المؤلفين", "Author snippets", "Yazar alıntıları"],
  ["نشر مقتطف كاتب موثّق", "Publish a verified author's snippet", "Doğrulanmış bir yazarın alıntısını yayınla"],
  ["اسم الكاتب الموثّق", "Verified author's name", "Doğrulanmış yazarın adı"],
  ["المقتطف", "Snippet", "Alıntı"],
  ["المقتطف بالإنجليزية", "Snippet in English", "İngilizce alıntı"],
  ["المقتطف بالتركية", "Snippet in Turkish", "Türkçe alıntı"],
  ["اسم الكاتب بالإنجليزية", "Author name in English", "İngilizce yazar adı"],
  ["اسم الكاتب بالتركية", "Author name in Turkish", "Türkçe yazar adı"],
  ["أؤكد أن الكاتب موثّق في الدار", "I confirm the author is verified with the house", "Yazarın yayınevinde doğrulandığını onaylıyorum"],
  ["نشر المقتطف", "Publish snippet", "Alıntıyı yayınla"],
  ["أدخل الكاتب والمقتطف.", "Enter the author and the snippet.", "Yazarı ve alıntıyı girin."],
  ["النشر للكتّاب الموثقين فقط — أكّد التوثيق أولاً.", "Publishing is for verified authors only — confirm verification first.", "Yayın yalnızca doğrulanmış yazarlar içindir — önce doğrulamayı onaylayın."],
  ["نُشر المقتطف وسيظهر في العبارات المتداولة.", "Snippet published; it will appear in circulating quotes.", "Alıntı yayınlandı; dolaşan alıntılarda görünecek."],
  ["نُشر المقتطف بنجاح.", "Snippet published successfully.", "Alıntı başarıyla yayınlandı."],
  ["إدارة مقتطفات وتحديثات الكاتب", "Manage the author's snippets & updates", "Yazarın alıntılarını ve güncellemelerini yönet"],
  ["المقتطفات المنشورة", "Published snippets", "Yayınlanan alıntılar"],
  ["لم ينشر الكاتب أي مقتطفات بعد.", "The author has not published any snippets yet.", "Yazar henüz alıntı yayınlamadı."],
  ["إظهار المقتطف", "Show snippet", "Alıntıyı göster"],
  ["إخفاء المقتطف", "Hide snippet", "Alıntıyı gizle"],
  ["حذف المقتطف", "Delete snippet", "Alıntıyı sil"],
  ["مخفي من الإدارة", "Hidden by admin", "Yönetim tarafından gizlendi"],
  ["ظاهر للجمهور", "Visible to the public", "Herkese görünür"],
  ["تم تحديث حالة المقتطف.", "Snippet status updated.", "Alıntı durumu güncellendi."],
  ["تعذر تحديث حالة المقتطف.", "Could not update snippet status.", "Alıntı durumu güncellenemedi."],
  ["تم حذف المقتطف.", "Snippet deleted.", "Alıntı silindi."],
  ["تعذر حذف المقتطف.", "Could not delete the snippet.", "Alıntı silinemedi."],
  ["تظهر في العبارات المتداولة بالموقع والتطبيق كل دقيقتين. النشر للكتّاب الموثقين فقط.", "Appears in circulating quotes on the site and app every two minutes. Verified authors only.", "Sitede ve uygulamada dolaşan alıntılarda iki dakikada bir görünür. Yalnızca doğrulanmış yazarlar."],
  // الطلبات والفواتير والاشتراكات
  ["الطلب", "Order", "Sipariş"],
  ["رقم الطلب", "Order number", "Sipariş numarası"],
  ["العميل", "Customer", "Müşteri"],
  ["عميل", "Customer", "Müşteri"],
  ["رقم الفاتورة", "Invoice number", "Fatura numarası"],
  ["فاتورة PDF", "PDF invoice", "PDF fatura"],
  ["حفظ الحالة", "Save status", "Durumu kaydet"],
  ["تحديث حالة الطلب", "Update order status", "Sipariş durumunu güncelle"],
  ["حذف الفاتورة نهائياً", "Delete invoice permanently", "Faturayı kalıcı olarak sil"],
  ["عناوين العميل المحفوظة", "Customer's saved addresses", "Müşterinin kayıtlı adresleri"],
  ["ملاحظة للعميل أو رقم التتبع...", "Note for the customer or tracking number...", "Müşteri için not veya takip numarası..."],
  ["بحث ذكي برقم الفاتورة SFQ، اسم العميل، أو الجوال...", "Smart search by SFQ invoice number, customer name, or mobile...", "SFQ fatura numarası, müşteri adı veya cep telefonuyla akıllı arama..."],
  ["الدفع عند الاستلام", "Cash on delivery", "Kapıda ödeme"],
  ["الدفع الإلكتروني (PayPal)", "Online payment (PayPal)", "Çevrimiçi ödeme (PayPal)"],
  ["الدفع الإلكتروني PayPal", "PayPal online payment", "PayPal çevrimiçi ödeme"],
  ["طريقة الدفع", "Payment method", "Ödeme yöntemi"],
  ["حالة الدفع", "Payment status", "Ödeme durumu"],
  ["مدفوع", "Paid", "Ödendi"],
  ["غير مدفوع", "Unpaid", "Ödenmedi"],
  ["الدفع قيد المعالجة", "Payment processing", "Ödeme işleniyor"],
  ["فشل الدفع", "Payment failed", "Ödeme başarısız"],
  ["بانتظار تأكيد واتساب", "Awaiting WhatsApp confirmation", "WhatsApp onayı bekleniyor"],
  ["تم التأكيد", "Confirmed", "Onaylandı"],
  ["قيد التجهيز", "Being prepared", "Hazırlanıyor"],
  ["قيد التجهيز والتغليف", "Preparing & packing", "Hazırlanıyor ve paketleniyor"],
  ["خرج للتوصيل", "Out for delivery", "Teslimata çıktı"],
  ["تم التسليم", "Delivered", "Teslim edildi"],
  ["تم التسليم (مكتمل)", "Delivered (complete)", "Teslim edildi (tamamlandı)"],
  ["متأخر", "Late", "Gecikti"],
  ["ملغي", "Cancelled", "İptal edildi"],
  ["مرفوض", "Rejected", "Reddedildi"],
  ["مسترد", "Refunded", "İade edildi"],
  ["محجوز", "Reserved", "Rezerve edildi"],
  ["منتهي", "Ended", "Sona erdi"],
  ["مكتمل", "Complete", "Tamamlandı"],
  ["قيد المعالجة", "Processing", "İşleniyor"],
  ["المتوفر", "Available", "Mevcut"],
  ["قابل للبيع", "Sellable", "Satılabilir"],
  ["طلبات الاشتراك", "Subscription requests", "Abonelik talepleri"],
  ["الباقة", "Package", "Paket"],
  ["اعتماد وتفعيل", "Approve & activate", "Onayla ve etkinleştir"],
  ["اعتماد الحوالة وتفعيل الاشتراك", "Approve transfer & activate subscription", "Havaleyi onayla ve aboneliği etkinleştir"],
  ["رفض طلب الاشتراك", "Reject subscription request", "Abonelik talebini reddet"],
  ["بانتظار مراجعة الإيصال", "Awaiting receipt review", "Makbuz incelemesi bekleniyor"],
  ["تم التفعيل", "Activated", "Etkinleştirildi"],
  ["تمديد / تعديل", "Extend / edit", "Uzat / düzenle"],
  ["إيقاف الاشتراك", "Stop subscription", "Aboneliği durdur"],
  ["حد الأجهزة", "Device limit", "Cihaz sınırı"],
  ["ضمن الحد", "Within limit", "Sınır içinde"],
  ["فوق الحد الحالي", "Above current limit", "Geçerli sınırın üzerinde"],
  ["إلغاء جهاز", "Remove device", "Cihazı kaldır"],
  ["أجهزة SAAD المسجلة", "Registered SAAD devices", "Kayıtlı SAAD cihazları"],
  ["بحث برقم التذكرة SFQ-SUB، البريد المستفيد، أو اسم العميل...", "Search by SFQ-SUB ticket, beneficiary email, or customer name...", "SFQ-SUB bileti, yararlanıcı e-postası veya müşteri adıyla ara..."],
  ["بحث ذكي ببريد المشترك أو اسم الباقة...", "Smart search by subscriber email or package name...", "Abone e-postası veya paket adıyla akıllı arama..."],
  ["تعديل الباقة", "Edit package", "Paketi düzenle"],
  ["حذف الباقة", "Delete package", "Paketi sil"],
  ["حذف طريقة الدفع", "Delete payment method", "Ödeme yöntemini sil"],
  ["أساسية", "Basic", "Temel"],
  ["بلس", "Plus", "Plus"],
  ["مميزة", "Premium", "Premium"],
  ["عائلية", "Family", "Aile"],
  ["دائم", "Permanent", "Kalıcı"],
  ["مثال: الباقة الشهرية / الباقة الذهبية السنوية", "Example: Monthly package / Annual gold package", "Örnek: Aylık paket / Yıllık altın paket"],
  ["مثال: لم تصل الحوالة أو الإيصال غير واضح...", "Example: transfer not received or receipt unclear...", "Örnek: havale ulaşmadı veya makbuz net değil..."],
  ["مثال: بعد التحويل ارفع صورة الإيصال مباشرة", "Example: after transferring, upload the receipt image right away", "Örnek: havaleden sonra makbuz görselini hemen yükleyin"],
  ["واتساب يدوي", "Manual WhatsApp", "Manuel WhatsApp"],
  ["واتساب", "WhatsApp", "WhatsApp"],
  ["بريد", "Email", "E-posta"],
  ["أُرسل", "Sent", "Gönderildi"],
  ["فشل الإرسال", "Sending failed", "Gönderim başarısız"],
  ["في الطابور — لم يُرسل بعد", "Queued — not sent yet", "Kuyrukta — henüz gönderilmedi"],
  ["في طابور المزود — لم يُرسل بعد", "In provider queue — not sent yet", "Sağlayıcı kuyruğunda — henüz gönderilmedi"],
  ["تُخطي", "Skipped", "Atlandı"],
  ["أُرسل جزئياً", "Partially sent", "Kısmen gönderildi"],
  ["مكرر — لم يُرسل ثانية", "Duplicate — not sent again", "Yinelenen — tekrar gönderilmedi"],
  ["في الطابور", "Queued", "Kuyrukta"],
  ["فشل", "Failed", "Başarısız"],
  ["إعادة محاولة الإرسال", "Retry sending", "Gönderimi tekrar dene"],
  ["إعادة محاولة", "Retry", "Tekrar dene"],
  ["تعذرت إعادة المحاولة.", "Retry failed.", "Tekrar deneme başarısız oldu."],
  // الشحن والكوبونات والفعاليات والتوزيع
  ["المنطقة", "Zone", "Bölge"],
  ["الدولة", "Country", "Ülke"],
  ["الدولة *", "Country *", "Ülke *"],
  ["اكتب مدينة أو محافظة أو بلداً…", "Type a city, governorate or country…", "Bir şehir, il veya ülke yazın…"],
  ["رفع المنع", "Lift block", "Engeli kaldır"],
  ["غير مضبوطة", "Not set", "Ayarlanmadı"],
  ["ممنوعة", "Blocked", "Engellendi"],
  ["موقوفة", "Suspended", "Askıya alındı"],
  ["فارغ = غير مضبوط", "Empty = not set", "Boş = ayarlanmadı"],
  ["فارغ = بلا تغيير", "Empty = no change", "Boş = değişiklik yok"],
  ["اتركه فارغاً لعدم تغييره", "Leave empty to keep unchanged", "Değiştirmemek için boş bırakın"],
  ["معاينة واختبار عنوان شحن", "Preview & test a shipping address", "Kargo adresini önizle ve test et"],
  ["مسح", "Clear", "Temizle"],
  ["تحرير جماعي", "Bulk edit", "Toplu düzenleme"],
  ["حذف منطقة شحن", "Delete shipping zone", "Kargo bölgesini sil"],
  ["شحن مجاني فوق", "Free shipping above", "Şu tutarın üzerinde ücretsiz kargo"],
  ["منطقة مزروعة جاهزة: السعر غير مضبوط بعد.", "Pre-seeded zone: price not set yet.", "Önceden eklenmiş bölge: fiyat henüz ayarlanmadı."],
  ["حذف الكوبون", "Delete coupon", "Kuponu sil"],
  ["حذف الباكج", "Delete bundle", "Paketi sil"],
  ["فعّال", "Active", "Aktif"],
  ["بلا سقف", "No cap", "Üst sınır yok"],
  ["مرفوعة.", "Uploaded.", "Yüklendi."],
  ["بحث ذكي في الكتب...", "Smart search in books...", "Kitaplarda akıllı arama..."],
  ["معرض كتاب", "Book fair", "Kitap fuarı"],
  ["فعالية / ندوة", "Event / seminar", "Etkinlik / seminer"],
  ["مسابقة أدبية", "Literary competition", "Edebiyat yarışması"],
  ["عرض موسمي", "Seasonal offer", "Sezonluk teklif"],
  ["حذف الفعالية", "Delete event", "Etkinliği sil"],
  ["تم حذف الفعالية.", "Event deleted.", "Etkinlik silindi."],
  ["إضافة معرض أو فعالية أو مسابقة", "Add a fair, event or competition", "Fuar, etkinlik veya yarışma ekle"],
  ["رقم الجناح", "Stand number", "Stand numarası"],
  ["التاريخ أو الفترة", "Date or period", "Tarih veya dönem"],
  ["المدينة / المكان", "City / place", "Şehir / yer"],
  ["التفاصيل", "Details", "Ayrıntılar"],
  ["نص الزر (اختياري)", "Button text (optional)", "Düğme metni (isteğe bağlı)"],
  ["رابط الزر (اختياري)", "Button link (optional)", "Düğme bağlantısı (isteğe bağlı)"],
  ["حذف نقطة التوزيع", "Delete distribution point", "Dağıtım noktasını sil"],
  ["مثال: مكتبة جرير / مكتبة الشروق", "Example: a bookshop name", "Örnek: bir kitapçı adı"],
  ["مثال: السعودية، مصر، اليمن...", "Example: Saudi Arabia, Egypt, Yemen...", "Örnek: Suudi Arabistan, Mısır, Yemen..."],
  ["مثال: الرياض، جدة، القاهرة...", "Example: Riyadh, Jeddah, Cairo...", "Örnek: Riyad, Cidde, Kahire..."],
  ["الصق الرابط أو اضغط تحديد موقعي...", "Paste the link or tap locate me...", "Bağlantıyı yapıştırın veya konumumu bul'a dokunun..."],
  ["مصر", "Egypt", "Mısır"],
  ["السعودية", "Saudi Arabia", "Suudi Arabistan"],
  ["اليمن", "Yemen", "Yemen"],
  ["تونس", "Tunisia", "Tunus"],
  ["الرياض", "Riyadh", "Riyad"],
  ["القاهرة", "Cairo", "Kahire"],
  ["الإسكندرية", "Alexandria", "İskenderiye"],
  ["الجيزة", "Giza", "Gize"],
  ["ج.م", "EGP", "EGP"],
  ["ر.س", "SAR", "SAR"],
  // تحديثات العملاء والإشعارات
  ["الإرسال", "Sending", "Gönderim"],
  ["الإعدادات التلقائية", "Automatic settings", "Otomatik ayarlar"],
  ["السجل والإحصاءات", "Log & statistics", "Kayıt ve istatistikler"],
  ["بحث بالاسم أو البريد أو الجوال أو رقم الطلب/الفاتورة...", "Search by name, email, mobile or order/invoice number...", "Ad, e-posta, cep telefonu veya sipariş/fatura numarasıyla ara..."],
  ["تصفية بالحالة", "Filter by status", "Duruma göre filtrele"],
  ["تحديد للإرسال الجماعي", "Select for bulk sending", "Toplu gönderim için seç"],
  ["معاينة حية", "Live preview", "Canlı önizleme"],
  ["إعادة تعيين الرسالة", "Reset message", "Mesajı sıfırla"],
  ["إعادة إصدار/إرسال الفاتورة", "Reissue/resend invoice", "Faturayı yeniden düzenle/gönder"],
  ["تأكيد إرسال التحديث", "Confirm sending update", "Güncelleme gönderimini onayla"],
  ["تأكيد الإرسال الجماعي", "Confirm bulk sending", "Toplu gönderimi onayla"],
  ["استعادة القالب الافتراضي", "Restore default template", "Varsayılan şablonu geri yükle"],
  ["حفظ القالب", "Save template", "Şablonu kaydet"],
  ["حفظ إعداد المزودين", "Save provider settings", "Sağlayıcı ayarlarını kaydet"],
  ["إعداد مزود البريد (للمطور فقط)", "Email provider setup (developer only)", "E-posta sağlayıcı kurulumu (yalnızca geliştirici)"],
  ["مزود البريد المجاني", "Free email provider", "Ücretsiz e-posta sağlayıcı"],
  ["اختبار", "Test", "Test"],
  ["محفوظ في حساب العميل", "Saved in the customer's account", "Müşterinin hesabında kayıtlı"],
  ["أُرسل يدوياً بواتساب (أكّد الموظف)", "Sent manually via WhatsApp (staff confirmed)", "WhatsApp ile manuel gönderildi (personel onayladı)"],
  ["فُتح واتساب يدوياً — لم يُؤكَّد الإرسال", "WhatsApp opened manually — sending not confirmed", "WhatsApp manuel açıldı — gönderim onaylanmadı"],
  ["تحديثات بالبريد الإلكتروني", "Email updates", "E-posta güncellemeleri"],
  ["تحديثات بواتساب", "WhatsApp updates", "WhatsApp güncellemeleri"],
  ["تحديثات الطلبات والشحن", "Order & shipping updates", "Sipariş ve kargo güncellemeleri"],
  ["تحديثات الاشتراك والتجديد", "Subscription & renewal updates", "Abonelik ve yenileme güncellemeleri"],
  ["العروض والإصدارات الجديدة", "Offers & new releases", "Teklifler ve yeni yayınlar"],
  ["تسجيل واتساب اليدوي (اختياري)", "Manual WhatsApp logging (optional)", "Manuel WhatsApp kaydı (isteğe bağlı)"],
  ["تسجيل الفتح فقط؟", "Log opening only?", "Yalnızca açılış kaydedilsin mi?"],
  ["حفظ الإعدادات التلقائية", "Save automatic settings", "Otomatik ayarları kaydet"],
  ["مفعّل تلقائياً", "Auto-enabled", "Otomatik etkin"],
  ["إجمالي السجل", "Log total", "Kayıt toplamı"],
  ["بحث برقم الفاتورة أو القالب أو القناة أو الحالة أو المرسل...", "Search by invoice number, template, channel, status or sender...", "Fatura numarası, şablon, kanal, durum veya gönderenle ara..."],
  ["المزود/الخطأ", "Provider/error", "Sağlayıcı/hata"],
  ["النوع/الفاتورة", "Type/invoice", "Tür/fatura"],
  ["وصل/فشل", "Delivered/failed", "Ulaştı/başarısız"],
  ["أرسله", "Send it", "Gönder"],
  ["حذف مستلم التنبيه", "Delete alert recipient", "Uyarı alıcısını sil"],
  ["حفظ مستلمي التنبيهات الداخلية", "Save internal alert recipients", "İç uyarı alıcılarını kaydet"],
  ["إغلاق التنبيه الداخلي", "Close internal alert", "İç uyarıyı kapat"],
  ["إعادة إرسال التنبيه", "Resend alert", "Uyarıyı tekrar gönder"],
  ["اختبار تنبيه داخلي", "Test internal alert", "İç uyarıyı test et"],
  ["اختبار آمن للمطور", "Safe developer test", "Güvenli geliştirici testi"],
  ["إرسال إشعار عام", "Send public notification", "Genel bildirim gönder"],
  ["الإشعار", "Notification", "Bildirim"],
  ["اكتب عنوان الإشعار.", "Type the notification title.", "Bildirim başlığını yazın."],
  ["اكتب نص الإشعار.", "Type the notification text.", "Bildirim metnini yazın."],
  ["اكتب نص الإشعار كما سيقرأه المستخدم...", "Type the notification text as the user will read it...", "Bildirim metnini kullanıcının okuyacağı gibi yazın..."],
  ["مثال: إصدار جديد وصل SAAD", "Example: a new release arrived on SAAD", "Örnek: SAAD'a yeni bir yayın geldi"],
  ["ابحث في السجل بالعنوان أو الحالة أو المرسل...", "Search the log by title, status or sender...", "Kayıtta başlık, durum veya gönderenle ara..."],
  // الفريق والنظام الداخلي والمحاسبة
  ["موظف", "Staff member", "Personel"],
  ["الموظف", "Staff member", "Personel"],
  ["موظف جديد", "New staff member", "Yeni personel"],
  ["اسم الموظف", "Staff name", "Personel adı"],
  ["المسمى الوظيفي", "Job title", "Unvan"],
  ["تاريخ التعيين", "Hire date", "İşe giriş tarihi"],
  ["الراتب الأساسي", "Base salary", "Temel maaş"],
  ["الأساسي", "Base", "Temel"],
  ["بدلات", "Allowances", "Ödenekler"],
  ["خصومات", "Deductions", "Kesintiler"],
  ["الصافي", "Net", "Net"],
  ["حاضر", "Present", "Mevcut"],
  ["غائب", "Absent", "Yok"],
  ["غياب", "Absence", "Devamsızlık"],
  ["إجازة", "Leave", "İzin"],
  ["ذكر", "Male", "Erkek"],
  ["أنثى", "Female", "Kadın"],
  ["قارئ", "Reader", "Okuyucu"],
  ["تسجيل حضور/غياب", "Record attendance/absence", "Devam/devamsızlık kaydet"],
  ["طلب إجازة", "Request leave", "İzin iste"],
  ["مهمة جديدة", "New task", "Yeni görev"],
  ["حذف مهمة", "Delete task", "Görevi sil"],
  ["إعادة فتح", "Reopen", "Tekrar aç"],
  ["ابحث بالاسم أو المسمى أو البريد...", "Search by name, title or email...", "Ad, unvan veya e-postayla ara..."],
  ["إنهاء خدمة", "End service", "Hizmeti sonlandır"],
  ["حذف حساب موظف", "Delete staff account", "Personel hesabını sil"],
  ["اكتب ردك هنا...", "Type your reply here...", "Yanıtınızı buraya yazın..."],
  ["إرسال الرد", "Send reply", "Yanıtı gönder"],
  ["رقم التذكرة", "Ticket number", "Bilet numarası"],
  ["حذف التقييم", "Delete review", "Değerlendirmeyi sil"],
  ["حذف التعليق", "Delete comment", "Yorumu sil"],
  ["دخل", "Income", "Gelir"],
  ["مصروف", "Expense", "Gider"],
  ["أصل", "Asset", "Varlık"],
  ["التزام", "Liability", "Yükümlülük"],
  ["تحويل", "Transfer", "Havale"],
  ["نقدية", "Cash", "Nakit"],
  ["بنك / محفظة", "Bank / wallet", "Banka / cüzdan"],
  ["تهيئة شجرة الحسابات", "Set up chart of accounts", "Hesap planını kur"],
  ["إنشاء سجلات جرد فارغة", "Create empty stock-count records", "Boş sayım kayıtları oluştur"],
  ["حد التنبيه", "Alert threshold", "Uyarı eşiği"],
  ["ابحث بعنوان الكتاب أو المؤلف...", "Search by book title or author...", "Kitap başlığı veya yazarla ara..."],
  ["مثال: 50 أو -3", "Example: 50 or -3", "Örnek: 50 veya -3"],
  ["حذف القيد", "Delete entry", "Kaydı sil"],
  ["حذف قيد", "Delete entry", "Kaydı sil"],
  ["فتح الفترة", "Open period", "Dönemi aç"],
  ["إقفال الفترة", "Close period", "Dönemi kapat"],
  ["مفتوحة", "Open", "Açık"],
  ["صرف راتب", "Pay salary", "Maaş öde"],
  ["اختر الموظف.", "Choose the staff member.", "Personeli seçin."],
  ["اسم الموظف إلزامي.", "Staff name is required.", "Personel adı zorunludur."],
  ["معتمدة", "Approved", "Onaylandı"],
  // الإعدادات والميزات والصلاحيات
  ["إعدادات التشغيل", "Operating settings", "Çalışma ayarları"],
  ["حفظ إعدادات التشغيل", "Save operating settings", "Çalışma ayarlarını kaydet"],
  ["حفظ إعدادات المنصة", "Save platform settings", "Platform ayarlarını kaydet"],
  ["حفظ الصفحة", "Save page", "Sayfayı kaydet"],
  ["إزالة الشعار", "Remove logo", "Logoyu kaldır"],
  ["تم رفع الشعار بنجاح.", "Logo uploaded successfully.", "Logo başarıyla yüklendi."],
  ["استعادة الهوية الافتراضية", "Restore default identity", "Varsayılan kimliği geri yükle"],
  ["وحدات الكنترول الداخلية", "Internal Kontrol modules", "İç Kontrol modülleri"],
  ["المتجر والواجهات العامة", "Store & public surfaces", "Mağaza ve genel yüzeyler"],
  ["التصميم والهوية", "Design & identity", "Tasarım ve kimlik"],
  ["عن الدار والمنصة", "About the house & platform", "Yayınevi ve platform hakkında"],
  ["سياسة الخصوصية", "Privacy policy", "Gizlilik politikası"],
  ["شروط الاستخدام", "Terms of use", "Kullanım şartları"],
  ["سياسة الشحن والاستبدال", "Shipping & returns policy", "Kargo ve iade politikası"],
  ["حسابات التواصل الاجتماعي للدار", "House social media accounts", "Yayınevi sosyal medya hesapları"],
  ["فيسبوك", "Facebook", "Facebook"],
  ["إنستغرام", "Instagram", "Instagram"],
  ["إكس (X)", "X", "X"],
  ["تيك توك", "TikTok", "TikTok"],
  ["يوتيوب", "YouTube", "YouTube"],
  ["تيليغرام", "Telegram", "Telegram"],
  ["مفاتيح الميزات", "Feature switches", "Özellik anahtarları"],
  ["إعادة تفعيل", "Reactivate", "Tekrar etkinleştir"],
  ["إيقاف فوري", "Immediate stop", "Anında durdurma"],
  ["قائم في الإنتاج.", "Live in production.", "Üretimde canlı."],
  ["الاقتباسات المتداولة (إيقاف صيانة فوري)", "Circulating quotes (instant maintenance stop)", "Dolaşan alıntılar (anında bakım durdurma)"],
  ["المساعدة مي (إيقاف صيانة فوري)", "Assistant Mai (instant maintenance stop)", "Asistan Mai (anında bakım durdurma)"],
  ["قسم البودكاست", "Podcast section", "Podcast bölümü"],
  ["البودكاست", "Podcasts", "Podcast'ler"],
  ["التقييمات", "Reviews", "Değerlendirmeler"],
  ["اللوك الزجاجي الجديد", "New glass look", "Yeni cam görünümü"],
  ["دعم فقط", "Support only", "Yalnızca destek"],
  ["محتوى ونشر", "Content & publishing", "İçerik ve yayın"],
  ["طلبات وشحن", "Orders & shipping", "Siparişler ve kargo"],
  ["محاسب", "Accountant", "Muhasebeci"],
  ["مدير تشغيل", "Operations manager", "Operasyon yöneticisi"],
  ["حذف حساب إدارة", "Delete admin account", "Yönetim hesabını sil"],
  ["حذف مطور احتياطي", "Delete backup developer", "Yedek geliştiriciyi sil"],
  ["استعادة المسميات", "Restore labels", "Etiketleri geri yükle"],
  ["مصيرية", "Critical", "Kritik"],
  ["حذف ملف من R2", "Delete file from R2", "Dosyayı R2'den sil"],
  ["حذف الإصدار", "Delete release", "Sürümü sil"],
  ["نشر تحديث داخلي جديد (APK)", "Publish new internal update (APK)", "Yeni iç güncelleme yayınla (APK)"],
  ["رابط ملف APK من الجسر السحابي", "APK file link from the cloud bridge", "Bulut köprüsünden APK dosya bağlantısı"],
  ["تطبيق تحويل العملة جماعياً والتراجع", "Apply currency conversion in bulk & undo", "Para birimi dönüşümünü toplu uygula ve geri al"],
  ["تطبيق إعداد العملة", "Apply currency settings", "Para birimi ayarlarını uygula"],
  ["التراجع عن آخر تطبيق عملة", "Undo last currency application", "Son para birimi uygulamasını geri al"],
  ["مثال: سعر الإدارة اليدوي", "Example: manual admin rate", "Örnek: manuel yönetim kuru"],
  ["مثال: سعر الإدارة اليدوي / بنك …", "Example: manual admin rate / bank …", "Örnek: manuel yönetim kuru / banka …"],
  ["عملة تحصيل PayPal", "PayPal collection currency", "PayPal tahsilat para birimi"],
  ["إظهار الدفع الإلكتروني", "Show online payment", "Çevrimiçi ödemeyi göster"],
  ["التبديل إلى البيئة الحية", "Switch to live environment", "Canlı ortama geç"],
  ["اختيار مظهر لوحة التحكم", "Choose dashboard appearance", "Panel görünümünü seç"],
  ["اختيار مساعد الكنترول", "Choose Kontrol assistant", "Kontrol asistanını seç"],
  ["دار صفقات كتابية للنشر والتوزيع", "Safaqat Kitabiya for Publishing & Distribution", "Safaqat Kitabiya Yayıncılık ve Dağıtım"],
  ["ختم / توقيع الدار", "House stamp / signature", "Yayınevi kaşesi / imzası"],
  ["فاتورة إلكترونية معتمدة", "Certified e-invoice", "Onaylı e-fatura"],
  ["الجوال:", "Mobile:", "Cep telefonu:"],
  // المساعد
  ["مساعد الكنترول مي وراوي", "Kontrol assistant Mai & Rawi", "Kontrol asistanı Mai ve Rawi"],
  ["المساعدة مي", "Assistant Mai", "Asistan Mai"],
  ["المساعد راوي", "Assistant Rawi", "Asistan Rawi"],
  ["إغلاق المساعد", "Close assistant", "Asistanı kapat"],
  ["اسأل بأي صيغة: كيف أضيف كتاب؟ وين الرواتب؟", "Ask any way: how do I add a book? Where are salaries?", "Her şekilde sorun: kitap nasıl eklerim? Maaşlar nerede?"],
  ["اسأل", "Ask", "Sor"],
  ["تعذر التنفيذ.", "Could not execute.", "Yürütülemedi."],
  ["تفعيل الآن", "Enable now", "Şimdi etkinleştir"],
  ["إطفاء الآن", "Turn off now", "Şimdi kapat"],
  ["افتح المتجر العام", "Open the public store", "Genel mağazayı aç"],
  ["افتحها من الشريط السفلي:", "Open it from the bottom bar:", "Alt çubuktan açın:"],
  ["المزود", "Provider", "Sağlayıcı"],
  ["النموذج", "Model", "Model"],
  ["اسم النموذج", "Model name", "Model adı"],
  ["حفظ إعداد النموذج", "Save model settings", "Model ayarlarını kaydet"],
  ["تم حفظ إعداد النموذج.", "Model settings saved.", "Model ayarları kaydedildi."],
  ["إيقاف/إخفاء فوري (صيانة)", "Instant stop/hide (maintenance)", "Anında durdur/gizle (bakım)"],
  ["إطفاؤها يخفي «مي» من الموقع والتطبيق مباشرة ويوقف /ai/chat", "Turning it off hides Mai from site and app immediately and stops /ai/chat", "Kapatmak Mai'yi site ve uygulamadan hemen gizler ve /ai/chat'i durdurur"],
  ["إطفاؤها يخفي الاقتباسات من الموقع والتطبيق مباشرة", "Turning it off hides quotes from site and app immediately", "Kapatmak alıntıları site ve uygulamadan hemen gizler"],
  ["تعذر تبديل المفتاح ولم يتغير شيء.", "Could not toggle the switch; nothing changed.", "Anahtar değiştirilemedi; hiçbir şey değişmedi."],
  ["أُظهرت", "Shown", "Gösterildi"],
  ["أُخفيت", "Hidden", "Gizlendi"],
  ["تم حفظ الإعدادات", "Settings saved", "Ayarlar kaydedildi"],
  ["بنجاح", "successfully", "başarıyla"],
  ["المصدر", "Source", "Kaynak"],
  ["المصدر بالإنجليزية", "Source in English", "İngilizce kaynak"],
  ["المصدر بالتركية", "Source in Turkish", "Türkçe kaynak"],
  ["إدارة الاقتباسات", "Manage quotes", "Alıntıları yönet"],
  ["كل الاقتباسات المنشورة والمحفوظة في الدار؛ التعديل لا يحذف أي حقل قائم.", "All quotes stored for the house; editing never deletes an existing field.", "Yayınevinde kayıtlı tüm alıntılar; düzenleme mevcut hiçbir alanı silmez."],
  ["ابحث في الاقتباسات أو الكاتب أو المصدر...", "Search quotes, author or source...", "Alıntılarda, yazarda veya kaynakta ara..."],
  ["جارٍ تحميل الاقتباسات...", "Loading quotes...", "Alıntılar yükleniyor..."],
  ["لا توجد اقتباسات بعد.", "No quotes yet.", "Henüz alıntı yok."],
  ["تعذر تحميل الاقتباسات:", "Could not load quotes:", "Alıntılar yüklenemedi:"],
  ["تعديل الاقتباس", "Edit quote", "Alıntıyı düzenle"],
  ["حذف الاقتباس", "Delete quote", "Alıntıyı sil"],
  ["حفظ تعديل الاقتباس", "Save quote changes", "Alıntı değişikliklerini kaydet"],
  ["إلغاء التعديل", "Cancel editing", "Düzenlemeyi iptal et"],
  ["تم حفظ تعديل الاقتباس.", "Quote changes saved.", "Alıntı değişiklikleri kaydedildi."],
  ["تعذر حفظ تعديل الاقتباس:", "Could not save quote changes:", "Alıntı değişiklikleri kaydedilemedi:"],
  ["هل أنت متأكد من حذف هذا الاقتباس نهائياً؟", "Delete this quote permanently?", "Bu alıntı kalıcı olarak silinsin mi?"],
  ["تم حذف الاقتباس.", "Quote deleted.", "Alıntı silindi."],
  ["تعذر حذف الاقتباس:", "Could not delete the quote:", "Alıntı silinemedi:"],
  ["استيراد جماعي للاقتباسات", "Bulk-import quotes", "Toplu alıntı içe aktarma"],
  ["الصق JSON (مصفوفة) أو أسطر CSV/TSV. الحقول: text, author, source, textEn, authorEn, sourceEn, textTr, authorTr, sourceTr, tags, categories, taste. بلا ترويسة: النص، الكاتب، المصدر، ثم الإنجليزية، ثم التركية بنفس الترتيب.", "Paste JSON (an array) or CSV/TSV lines. Fields: text, author, source, textEn, authorEn, sourceEn, textTr, authorTr, sourceTr, tags, categories, taste. Without a header: text, author, source, then English, then Turkish in the same order.", "JSON (dizi) veya CSV/TSV satırları yapıştırın. Alanlar: text, author, source, textEn, authorEn, sourceEn, textTr, authorTr, sourceTr, tags, categories, taste. Başlıksız: metin, yazar, kaynak, sonra İngilizce, sonra aynı sırayla Türkçe."],
  ["الصق الاقتباسات هنا...", "Paste quotes here...", "Alıntıları buraya yapıştırın..."],
  ["معاينة الاستيراد", "Preview import", "İçe aktarmayı önizle"],
  ["استيراد الاقتباسات", "Import quotes", "Alıntıları içe aktar"],
  ["جارٍ الاستيراد...", "Importing...", "İçe aktarılıyor..."],
  ["اقتباس جاهز للاستيراد", "quotes ready to import", "alıntı içe aktarmaya hazır"],
  ["مكرر سيُتخطى", "duplicates will be skipped", "yinelenen atlanacak"],
  ["سطر غير صالح سيُتخطى", "invalid lines will be skipped", "geçersiz satır atlanacak"],
  ["لا توجد اقتباسات صالحة للاستيراد.", "No valid quotes to import.", "İçe aktarılacak geçerli alıntı yok."],
  ["تعذر قراءة الاستيراد:", "Could not parse the import:", "İçe aktarma okunamadı:"],
  ["هل أنت متأكد من استيراد هذه الاقتباسات؟", "Import these quotes?", "Bu alıntılar içe aktarılsın mı?"],
  ["نعم، استيراد", "Yes, import", "Evet, içe aktar"],
  ["تم استيراد الاقتباسات.", "Quotes imported.", "Alıntılar içe aktarıldı."],
  ["تعذر استيراد الاقتباسات:", "Could not import quotes:", "Alıntılar içe aktarılamadı:"],
  ["منشور للجمهور", "Published to the public", "Herkese yayınlandı"],
  ["غير منشور", "Not published", "Yayınlanmadı"],
  ["موثّق", "Verified", "Doğrulandı"],
  ["وسوم الاقتباس (افصل بفاصلة)", "Quote tags (comma-separated)", "Alıntı etiketleri (virgülle ayırın)"],
  ["تصنيفات الاقتباس (افصل بفاصلة)", "Quote categories (comma-separated)", "Alıntı kategorileri (virgülle ayırın)"],
  ["ذوق الاقتباس", "Quote taste", "Alıntı zevki"],
  ["مثال: حكمة، أمل", "Example: wisdom, hope", "Örnek: bilgelik, umut"],
  ["مثال: أدب، فلسفة", "Example: literature, philosophy", "Örnek: edebiyat, felsefe"],
  ["مثال: هادئ / حماسي / تأملي", "Example: calm / rousing / reflective", "Örnek: sakin / coşkulu / düşünceli"],
  ["مدة تدوير الاقتباسات (بالثواني)", "Quote rotation period (seconds)", "Alıntı döndürme süresi (saniye)"],
  ["حفظ مدة التدوير", "Save rotation period", "Döndürme süresini kaydet"],
  ["تم حفظ مدة تدوير الاقتباسات.", "Quote rotation period saved.", "Alıntı döndürme süresi kaydedildi."],
  ["تعذر حفظ مدة التدوير:", "Could not save the rotation period:", "Döndürme süresi kaydedilemedi:"],
  ["مدة التدوير بين 10 و3600 ثانية.", "Rotation period must be between 10 and 3600 seconds.", "Döndürme süresi 10 ile 3600 saniye arasında olmalıdır."],
  ["بواسطة", "By", "Tarafından"],
  ["دليل المؤلفين", "Authors directory", "Yazarlar dizini"],
  ["النطاق", "Scope", "Kapsam"],
  ["العنصر", "Item", "Öğe"],
  ["مي", "Mai", "Mai"],
  ["راوي", "Rawi", "Rawi"],
  ["ليه لازم تثبّت تطبيق SAAD؟", "Why install the SAAD app?", "SAAD uygulaması neden yüklenmeli?"],
  ["طلبات الإيصالات، المشتركون، الباقات، والبنوك", "Receipt requests, subscribers, packages and banks", "Makbuz talepleri, aboneler, paketler ve bankalar"],
  ["إدارة التعاقدات في الكنترول", "Contracts management in Kontrol", "Kontrol'de sözleşme yönetimi"],
  ["وحدة المخزون", "Inventory module", "Envanter modülü"],
  ["وحدة المحاسبة", "Accounting module", "Muhasebe modülü"],
  ["وحدة الموظفين", "Staff module", "Personel modülü"],
  ["إعدادات مناطق الشحن", "Shipping zone settings", "Kargo bölgesi ayarları"],
  ["تحديثات تلقائية عند تغير الحالة", "Automatic updates on status change", "Durum değişiminde otomatik güncellemeler"],
  ["إشعارات بريد تلقائية عند تغير الحالة", "Automatic email notifications on status change", "Durum değişiminde otomatik e-posta bildirimleri"],
  ["إشعارات واتساب تلقائية عند تغير الحالة", "Automatic WhatsApp notifications on status change", "Durum değişiminde otomatik WhatsApp bildirimleri"],
  ["التنبيهات الداخلية للموظفين", "Internal staff alerts", "İç personel uyarıları"],
  ["إرسال جماعي للعملاء", "Bulk sending to customers", "Müşterilere toplu gönderim"],
  ["تبويبة تعاقدات الدار في المتجر", "House contracts tab in the store", "Mağazada yayınevi sözleşmeleri sekmesi"],
  ["شريط أحدث التعاقدات بالرئيسية", "Latest contracts strip on the home page", "Ana sayfada en son sözleşmeler şeridi"],
  ["صفحة تطبيق SAAD التعريفية (app.)", "SAAD app landing page (app.)", "SAAD uygulaması tanıtım sayfası (app.)"],
  ["شراء الكتب بحساب موثّق", "Buying books with a verified account", "Doğrulanmış hesapla kitap satın alma"],
  ["خريطة الموقع الديناميكية", "Dynamic sitemap", "Dinamik site haritası"],
  ["بيع الاشتراكات في المتجر", "Selling subscriptions in the store", "Mağazada abonelik satışı"],
  ["الشراء كضيف", "Guest checkout", "Misafir olarak satın alma"],
  ["فاتورة PDF آلية إلى بريد العميل", "Automatic PDF invoice to the customer's email", "Müşteri e-postasına otomatik PDF fatura"],
  ["المساعد للعامة (بلا حساب)", "Assistant for the public (no account)", "Herkes için asistan (hesapsız)"],
  ["المساعد لأصحاب الحسابات", "Assistant for account holders", "Hesap sahipleri için asistan"],
  ["المساعد للمؤلفين فقط/أيضاً", "Assistant for authors only/also", "Yalnızca/ayrıca yazarlar için asistan"],
  ["المساعد للموظفين والإدارة", "Assistant for staff & management", "Personel ve yönetim için asistan"],
  ["المساعد في المتجر/الموقع", "Assistant in the store/site", "Mağaza/sitede asistan"],
  ["المساعد في تطبيق SAAD", "Assistant in the SAAD app", "SAAD uygulamasında asistan"],
  ["المساعد في صفحة الهبوط", "Assistant on the landing page", "Açılış sayfasında asistan"],
  ["المساعد في الكنترول وحده", "Assistant in Kontrol only", "Yalnızca Kontrol'de asistan"],
  ["مساعد الكنترول الذكي", "Smart Kontrol assistant", "Akıllı Kontrol asistanı"],
  ["قسم الإكسسوارات الأدبية", "Literary accessories section", "Edebi aksesuarlar bölümü"],
  ["قسم المؤلفين والكتّاب", "Authors & writers section", "Yazarlar bölümü"],
  ["قسم العروض والباكجات", "Offers & bundles section", "Teklifler ve paketler bölümü"],
  ["قسم المعارض والفعاليات والمسابقات", "Fairs, events & competitions section", "Fuarlar, etkinlikler ve yarışmalar bölümü"],
  ["نظام التقييمات والتعليقات", "Reviews & comments system", "Değerlendirme ve yorum sistemi"],
  ["قسم البودكاست في التطبيق", "Podcast section in the app", "Uygulamada podcast bölümü"],
  ["الملفات (R2)", "Files (R2)", "Dosyalar (R2)"],
  ["تطبيق SAAD", "SAAD app", "SAAD uygulaması"],
  ["المتجر العام وتصفح الكتب", "Public store & book browsing", "Genel mağaza ve kitap gezintisi"],
  ["حساب العميل وتسجيل الدخول بالمتجر", "Customer account & store sign-in", "Müşteri hesabı ve mağaza girişi"],
  ["طلبات العميل والفاتورة بالمتجر", "Customer orders & invoice in the store", "Mağazada müşteri siparişleri ve fatura"],
  ["اشتراك SAAD وتطبيق القراءة", "SAAD subscription & reading app", "SAAD aboneliği ve okuma uygulaması"],
  ["المؤلفون والعبارات بالمتجر", "Authors & quotes in the store", "Mağazada yazarlar ve alıntılar"],
  ["الدعم والتواصل للزائر", "Visitor support & contact", "Ziyaretçi desteği ve iletişim"],
  ["إدارة الكتب والإكسسوارات", "Managing books & accessories", "Kitap ve aksesuar yönetimi"],
  ["إدارة المؤلفين وربط الحسابات", "Managing authors & account linking", "Yazar yönetimi ve hesap bağlama"],
  ["معالجة الطلبات والفواتير", "Processing orders & invoices", "Sipariş ve fatura işleme"],
  ["إدارة الاشتراكات والباقات", "Managing subscriptions & packages", "Abonelik ve paket yönetimi"],
  ["إدارة العروض والباكجات والكوبونات", "Managing offers, bundles & coupons", "Teklif, paket ve kupon yönetimi"],
  ["نشر الفعاليات والمعارض والمسابقات", "Publishing events, fairs & competitions", "Etkinlik, fuar ve yarışma yayınlama"],
  ["إدارة التقييمات والتعليقات", "Managing reviews & comments", "Değerlendirme ve yorum yönetimi"],
  ["الرد على تذاكر الدعم الفني", "Replying to support tickets", "Destek taleplerini yanıtlama"],
  ["منح الصلاحيات للمطور وحده.", "Granting permissions is developer-only.", "İzin verme yalnızca geliştiriciye aittir."],
  ["نشر/إخفاء", "Publish/hide", "Yayınla/gizle"],
  ["تعديل الأسعار", "Edit prices", "Fiyatları düzenle"],
  ["رفع/استبدال الملف الرقمي", "Upload/replace digital file", "Dijital dosyayı yükle/değiştir"],
  ["ربط حساب مؤلف ببريد", "Link author account to email", "Yazar hesabını e-postaya bağla"],
  ["إنشاء مسودة", "Create draft", "Taslak oluştur"],
  ["نشر/أرشفة", "Publish/archive", "Yayınla/arşivle"],
  ["تغيير الحالة", "Change status", "Durumu değiştir"],
  ["استرداد", "Refund", "İade"],
  ["رؤية إيصالات التحويل", "View transfer receipts", "Havale makbuzlarını gör"],
  ["تعديل الباقات ووسائل الدفع", "Edit packages & payment methods", "Paketleri ve ödeme yöntemlerini düzenle"],
  ["الكوبونات والعروض", "Coupons & offers", "Kuponlar ve teklifler"],
  ["الفعاليات ونقاط التوزيع", "Events & distribution points", "Etkinlikler ve dağıtım noktaları"],
  ["إشراف وحذف", "Moderation & deletion", "Denetim ve silme"],
  ["عرض التذاكر", "View tickets", "Biletleri gör"],
  ["الرد", "Reply", "Yanıtla"],
  ["إغلاق/فتح", "Close/open", "Kapat/aç"],
  ["استلام دفعة", "Receive payment", "Ödeme al"],
  ["تسوية/جرد", "Settlement/count", "Mutabakat/sayım"],
  ["جرد فعلي", "Physical count", "Fiili sayım"],
  ["عرض القيود", "View entries", "Kayıtları gör"],
  ["إنشاء قيد", "Create entry", "Kayıt oluştur"],
  ["التقارير ومستحقات المؤلفين", "Reports & author dues", "Raporlar ve yazar alacakları"],
  ["إدارة الحسابات المالية", "Managing financial accounts", "Mali hesap yönetimi"],
  ["إنهاء/تعطيل", "Terminate/disable", "Sonlandır/devre dışı bırak"],
  ["اعتماد/رفض الإجازات", "Approve/reject leave", "İzinleri onayla/reddet"],
  ["إنشاء وإسناد", "Create & assign", "Oluştur ve ata"],
  ["عرض التقارير", "View reports", "Raporları gör"],
  ["عرض المركز والعملاء", "View centre & customers", "Merkezi ve müşterileri gör"],
  ["إرسال تحديث بالبريد", "Send update by email", "E-postayla güncelleme gönder"],
  ["إرسال تحديث بواتساب", "Send update by WhatsApp", "WhatsApp ile güncelleme gönder"],
  ["تحرير القوالب", "Edit templates", "Şablonları düzenle"],
  ["إرسال جماعي", "Bulk sending", "Toplu gönderim"],
  ["رؤية سجل الإرسال وتصديره", "View & export sending log", "Gönderim kaydını gör ve dışa aktar"],
  ["إعدادات الأحداث والمزودين", "Event & provider settings", "Etkinlik ve sağlayıcı ayarları"],
  ["تحرير مستلمي التنبيهات الداخلية وإغلاقها", "Edit & close internal alert recipients", "İç uyarı alıcılarını düzenle ve kapat"],
  ["إرسال اختبار تنبيه داخلي", "Send internal alert test", "İç uyarı testi gönder"],
  ["تعديل الواتساب والأقسام والصفحات", "Edit WhatsApp, sections & pages", "WhatsApp, bölümler ve sayfaları düzenle"],
  ["عرض مناطق وأسعار الشحن", "View shipping zones & prices", "Kargo bölgelerini ve fiyatlarını gör"],
  ["إدارة مناطق وأسعار الشحن والاختبار والحذف", "Manage shipping zones, prices, testing & deletion", "Kargo bölgeleri, fiyatlar, test ve silme yönetimi"],
  ["إدارة عملة المتجر وأسعار التحويل", "Manage store currency & conversion rates", "Mağaza para birimi ve dönüşüm kurları yönetimi"],
  ["رفع صور عامة", "Upload public images", "Genel görseller yükle"],
  ["حذف ملفات", "Delete files", "Dosyaları sil"],
  ["عرض نشاط غير المطور", "View non-developer activity", "Geliştirici olmayan etkinliğini gör"],
  ["إرسال إشعارات تطبيق SAAD (FCM)", "Send SAAD app notifications (FCM)", "SAAD uygulaması bildirimleri gönder (FCM)"],
  ["منح الصلاحيات (مطور فقط)", "Grant permissions (developer only)", "İzin ver (yalnızca geliştirici)"],
  ["مفاتيح الميزات (مطور فقط)", "Feature switches (developer only)", "Özellik anahtarları (yalnızca geliştirici)"],
  ["إخفاء/إظهار الميزات", "Hide/show features", "Özellikleri gizle/göster"],

];

export const DICT = { en: {}, tr: {} };
for (const [ar, en, tr] of ENTRIES) { DICT.en[ar] = en; DICT.tr[ar] = tr; }
/* أطول عبارة أولاً حتى لا تسبق كلمةٌ عبارةً أطول تحويها. */
const SORTED_KEYS = Object.keys(DICT.en).sort((a, b) => b.length - a.length);
const ARABIC = /[\u0600-\u06FF]/;
const WORD_CHAR = /[\u0600-\u06FF0-9]/;

export function normalizeLang(value) {
  const v = String(value || "").toLowerCase().slice(0, 2);
  return LANGS.includes(v) ? v : "ar";
}
export function getLang() {
  try { return normalizeLang(globalThis.localStorage?.getItem(LANG_KEY)); }
  catch (_) { return "ar"; }
}
export function localeFor(lang = getLang()) { return LOCALES[normalizeLang(lang)]; }

/* ترجمة سلسلة: مطابقة تامة أولاً، ثم استبدال أطول عبارة بحدود كلمات. */
export function translateString(input, lang = getLang()) {
  const l = normalizeLang(lang);
  if (l === "ar" || typeof input !== "string" || !ARABIC.test(input)) return input;
  const map = DICT[l];
  const trimmed = input.trim();
  if (map[trimmed]) return input.replace(trimmed, map[trimmed]);
  let out = input;
  for (const key of SORTED_KEYS) {
    if (!out.includes(key)) continue;
    let result = "", i = 0;
    while (i < out.length) {
      const at = out.indexOf(key, i);
      if (at < 0) { result += out.slice(i); break; }
      const before = at > 0 ? out[at - 1] : "";
      const after = out[at + key.length] || "";
      if ((before && WORD_CHAR.test(before)) || (after && WORD_CHAR.test(after))) {
        result += out.slice(i, at + key.length); i = at + key.length;
      } else {
        result += out.slice(i, at) + map[key]; i = at + key.length;
      }
    }
    out = result;
  }
  return out;
}
export const t = translateString;

/* مساعدات Intl بلغة الواجهة الحالية (أرقام/تواريخ/عملة/نسبي). */
export function formatNumber(value, options, lang = getLang()) {
  return new Intl.NumberFormat(localeFor(lang), options).format(Number(value) || 0);
}
export function formatDate(value, options = { dateStyle: "medium" }, lang = getLang()) {
  const d = value?.toDate ? value.toDate() : new Date(value);
  return Number.isNaN(d.getTime()) ? "" : new Intl.DateTimeFormat(localeFor(lang), options).format(d);
}
export function formatCurrency(value, currency = "EGP", lang = getLang()) {
  try { return new Intl.NumberFormat(localeFor(lang), { style: "currency", currency }).format(Number(value) || 0); }
  catch (_) { return formatNumber(value, undefined, lang); }
}
export function formatRelative(value, lang = getLang()) {
  const d = value?.toDate ? value.toDate() : new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  const secs = Math.round((d.getTime() - Date.now()) / 1000);
  const units = [[31536000, "year"], [2592000, "month"], [604800, "week"], [86400, "day"], [3600, "hour"], [60, "minute"]];
  const rtf = new Intl.RelativeTimeFormat(localeFor(lang), { numeric: "auto" });
  for (const [size, unit] of units) if (Math.abs(secs) >= size) return rtf.format(Math.round(secs / size), unit);
  return rtf.format(secs, "second");
}

/* ---- تطبيق DOM (متصفح فقط) ---- */
const ATTRS = ["placeholder", "title", "aria-label", "alt"];
const SKIP_SELECTOR = "[data-no-i18n], script, style, textarea, [contenteditable='true'], #print-invoice-area, .ka-msg.me, .kontrol-lang-switch";
const textOriginals = new WeakMap();   // عقدة -> الأصل العربي
const textWritten = new WeakMap();     // عقدة -> آخر ما كتبناه نحن
const attrOriginals = new WeakMap();   // عنصر -> {attr: الأصل}
const attrWritten = new WeakMap();
let currentLang = typeof document !== "undefined" ? getLang() : "ar";
let originalTitle = null;

function skipped(node) {
  const el = node.nodeType === 1 ? node : node.parentElement;
  return !el || Boolean(el.closest?.(SKIP_SELECTOR));
}
function translateTextNode(node) {
  if (skipped(node) || !node.nodeValue?.trim()) return;
  if (!textOriginals.has(node) || (textWritten.has(node) && node.nodeValue !== textWritten.get(node))) {
    textOriginals.set(node, node.nodeValue); // نص جديد من التطبيق = أصل عربي جديد
  }
  const next = translateString(textOriginals.get(node), currentLang);
  if (node.nodeValue !== next) node.nodeValue = next;
  textWritten.set(node, next);
}
function translateAttrs(el) {
  if (skipped(el)) return;
  for (const attr of ATTRS) {
    if (!el.hasAttribute?.(attr)) continue;
    let originals = attrOriginals.get(el), written = attrWritten.get(el);
    if (!originals) { originals = {}; attrOriginals.set(el, originals); }
    if (!written) { written = {}; attrWritten.set(el, written); }
    if (!(attr in originals) || (attr in written && el.getAttribute(attr) !== written[attr])) {
      originals[attr] = el.getAttribute(attr);
    }
    const next = translateString(originals[attr], currentLang);
    if (el.getAttribute(attr) !== next) el.setAttribute(attr, next);
    written[attr] = next;
  }
}
export function translateRoot(root) {
  if (typeof document === "undefined" || !root) return;
  const scope = root.nodeType === 1 || root.nodeType === 9 ? root : root.parentElement;
  if (!scope) return;
  if (scope.nodeType === 1) translateAttrs(scope);
  scope.querySelectorAll?.("[placeholder],[title],[aria-label],[alt]").forEach(translateAttrs);
  const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  nodes.forEach(translateTextNode);
}
function paintSwitchers() {
  document.querySelectorAll(".kontrol-lang-switch").forEach((wrap) => {
    const names = { ar: "العربية", en: "English", tr: "Türkçe" };
    const cur = wrap.querySelector(".kontrol-lang-current");
    if (cur) cur.textContent = names[currentLang];
    const lab = wrap.querySelector(".kontrol-lang-label");
    if (lab) lab.textContent = translateString("لغة الواجهة", currentLang);
    wrap.querySelectorAll("[data-lang]").forEach((b) => {
      const on = b.dataset.lang === currentLang;
      b.setAttribute("aria-checked", on ? "true" : "false");
      b.style.background = on ? "var(--brand-soft,rgba(196,50,75,.10))" : "transparent";
      b.style.color = on ? "var(--brand-600,#A3243A)" : "var(--sfq-ink,#211417)";
      const tick = b.querySelector(".kontrol-lang-tick"); if (tick) tick.style.opacity = on ? "1" : "0";
    });
  });
}
export function applyLang(lang = getLang()) {
  if (typeof document === "undefined") return normalizeLang(lang);
  currentLang = normalizeLang(lang);
  document.documentElement.lang = currentLang;
  document.documentElement.dir = currentLang === "ar" ? "rtl" : "ltr";
  if (originalTitle === null) originalTitle = document.title;
  document.title = translateString(originalTitle, currentLang);
  document.querySelectorAll('meta[name="description"], meta[name="application-name"]').forEach((meta) => {
    if (!meta.dataset.i18nOriginal) meta.dataset.i18nOriginal = meta.getAttribute("content") || "";
    meta.setAttribute("content", translateString(meta.dataset.i18nOriginal, currentLang));
  });
  translateRoot(document.body);
  paintSwitchers();
  return currentLang;
}
export function setLang(lang) {
  const next = normalizeLang(lang);
  try { globalThis.localStorage?.setItem(LANG_KEY, next); } catch (_) {}
  applyLang(next);
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("kontrol-language", { detail: { language: next } }));
  return next;
}
function makeSwitcher(id) {
  const wrap = document.createElement("div");
  wrap.className = "kontrol-lang-switch"; wrap.id = id;
  wrap.style.cssText = "position:relative;display:inline-flex;flex-direction:column;gap:4px;flex:none;min-width:132px";
  wrap.innerHTML = '<span class="kontrol-lang-label" style="font-size:.72rem;font-weight:800;letter-spacing:.02em;color:var(--text-secondary,#5C504A);white-space:nowrap"></span>'
    + '<button type="button" class="kontrol-lang-btn" aria-haspopup="listbox" aria-expanded="false" style="min-height:44px;display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 14px;border-radius:9999px;border:1px solid var(--brand-border,rgba(196,50,75,.28));background:linear-gradient(180deg,var(--sfq-surface,#fff),var(--brand-soft,rgba(196,50,75,.06)));color:var(--sfq-ink,#211417);font:inherit;font-weight:800;cursor:pointer;box-shadow:0 8px 22px rgba(33,20,23,.10);white-space:nowrap">'
    + '<span class="kontrol-lang-current"></span><span aria-hidden="true" style="color:var(--brand-500,#C4324B)">▾</span></button>'
    + '<div class="kontrol-lang-list" role="listbox" hidden style="position:absolute;top:calc(100% + 8px);inset-inline-start:0;min-width:180px;padding:6px;border-radius:18px;background:var(--sfq-surface,#fff);border:1px solid var(--sfq-border,rgba(33,20,23,.14));box-shadow:0 24px 60px rgba(33,20,23,.24);z-index:10000"></div>';
  const btn = wrap.querySelector(".kontrol-lang-btn"), list = wrap.querySelector(".kontrol-lang-list");
  [["ar","العربية"],["en","English"],["tr","Türkçe"]].forEach(([code,label]) => {
    const b = document.createElement("button"); b.type = "button"; b.dataset.lang = code; b.setAttribute("role", "option");
    b.style.cssText = "width:100%;min-height:44px;display:flex;align-items:center;justify-content:space-between;gap:12px;padding:8px 12px;border:0;border-radius:12px;font:inherit;font-weight:800;cursor:pointer;background:transparent;white-space:nowrap";
    b.innerHTML = '<span>' + label + '</span><span class="kontrol-lang-tick" aria-hidden="true" style="color:var(--brand-500,#C4324B)">✓</span>';
    b.addEventListener("click", () => { list.hidden = true; btn.setAttribute("aria-expanded", "false"); setLang(code); });
    list.append(b);
  });
  btn.addEventListener("click", (e) => { e.stopPropagation(); const open = list.hidden; document.querySelectorAll(".kontrol-lang-list").forEach((l) => { l.hidden = true; }); list.hidden = !open; btn.setAttribute("aria-expanded", open ? "true" : "false"); });
  document.addEventListener("click", () => { list.hidden = true; btn.setAttribute("aria-expanded", "false"); });
  wrap.addEventListener("keydown", (e) => { if (e.key === "Escape") { list.hidden = true; btn.focus(); } });
  paintSwitchers();
  return wrap;
}
function injectSwitchers() {
  const actions = document.querySelector(".app-banner .banner-actions");
  if (actions && !document.getElementById("kontrol-lang-header")) {
    actions.prepend(makeSwitcher("kontrol-lang-header"));
  }
  const auth = document.getElementById("auth-screen");
  if (auth && !document.getElementById("kontrol-lang-login")) {
    const sw = makeSwitcher("kontrol-lang-login");
    sw.style.cssText += ";position:fixed;top:calc(16px + env(safe-area-inset-top,0px));inset-inline-start:16px;z-index:20";
    auth.prepend(sw);
  }
}

if (typeof document !== "undefined") {
  const boot = () => {
    injectSwitchers();
    applyLang(getLang());
    let queued = new Set(), scheduled = false;
    const schedule = (node) => {
      if (node) queued.add(node);
      if (scheduled) return;
      scheduled = true;
      requestAnimationFrame(() => {
        scheduled = false;
        const roots = [...queued]; queued = new Set();
        injectSwitchers();
        roots.forEach((r) => { if (r.isConnected !== false) translateRoot(r); });
        paintSwitchers();
      });
    };
    new MutationObserver((mutations) => {
      for (const m of mutations) {
        if (m.type === "characterData") schedule(m.target);
        else if (m.type === "attributes") schedule(m.target);
        else m.addedNodes.forEach((n) => { if (n.nodeType === 1 || n.nodeType === 3) schedule(n); });
      }
    }).observe(document.body, {
      childList: true, subtree: true, characterData: true,
      attributes: true, attributeFilter: ATTRS
    });
    window.addEventListener("storage", (e) => { if (e.key === LANG_KEY) applyLang(getLang()); });
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
  window.KontrolI18n = { getLang, setLang, applyLang, t: translateString, formatNumber, formatDate, formatCurrency, formatRelative, DICT, ENTRIES };
}