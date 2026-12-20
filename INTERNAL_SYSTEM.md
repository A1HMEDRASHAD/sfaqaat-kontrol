# النظام المؤسسي الداخلي — صفقات كتابية (كنترول)

وحدة `js/modules/internal-system.js` + منطق نقي `js/core/enterprise.js`
(مختبَر في `tests/enterprise.test.mjs`). كل تبويبة خلف مفتاح ميزة وصلاحية
عرض معاً؛ المطور يراها دائماً للتجربة.

## الوحدات والمجموعات (Firestore)

| الوحدة | مفتاح الميزة (افتراضي) | المجموعات |
|---|---|---|
| المخزون | `kontrol.inventory` (مطفأ) | `inventory_items/{bookId}`، `stock_movements` |
| المحاسبة | `kontrol.accounting` (مطفأ، حساس) | `accounting_accounts/{code}`، `accounting_entries`، `accounting_periods/{YYYY-MM}` |
| الموظفون والرواتب | `kontrol.employees` (مطفأ) | `employees`، `salary_payments/{employeeId}_{YYYY-MM}` |
| الحضور والإجازات | `kontrol.attendance` (مفعّل) | `attendance_records/{employeeId}_{YYYY-MM-DD}`، `leave_requests` |
| المهام والإشعارات | `kontrol.tasks` (مفعّل) | `tasks` |
| تقارير المؤسسة | `kontrol.reports` (مفعّل) | قراءة فقط من المجموعات أعلاه + `orders`/`subscription_orders`/`books` بصلاحية كل قسم |
| الصلاحيات | — (للمطور وحده) | `staff_accounts/{email}`، `audit_logs` |
| إشعارات تطبيق SAAD | `kontrol.app_notifications` (مفعّل) + صلاحية `app.notify` | عبر الجسر فقط: `GET /app/notifications/status`، `GET /app/notifications/log`، `POST /app/notifications/send`، `POST /app/notifications/new-book` |

المعرّفات الحتمية تمنع الازدواج: حضور واحد لكل موظف/يوم (إعادة التسجيل
تحديث)، وصرف راتب واحد لكل موظف/شهر. صرف الراتب وقيد الرواتب المحاسبي
في `writeBatch` واحد متى توفرت صلاحية المحاسبة والفترة مفتوحة، وغياب
القيد يُقال في رسالة النجاح صراحة.

## الصلاحيات (لكل فعل، `js/core/catalog.js`)

`inventory.*` (view/receive/adjust/transfer/count/export)،
`accounting.*` (view/create_entry/edit_entry/view_reports/close_period/
export/manage_accounts)، `employees.*` (view/create/edit/deactivate/
pay_salary/export)، `attendance.*` (view/record/request_leave/
approve_leave/export)، `tasks.*` (view/create/edit/delete)،
`reports.*` (view/export)، `app.notify` (إشعارات تطبيق SAAD العامة وسجلها
وحالة FCM). منح الصلاحيات ومفاتيح الميزات للمطور وحده
ولا تُمنح لبريد (`devOnly`). دور «إدارة الدار» يأخذ وحدات العمل عدا
المحاسبة و`app.notify` — الأخيرة قابلة للمنح للمديرة صراحةً في وثيقتها
فقط، ليست افتراضية ولا في أي قالب — والسحب الصريح (`false`) يغلب الافتراضي.
عند نشر كتاب جديد أو تحويله لمنشور (حفظ/تبديل/جماعي) يستدعي الكنترول
`POST /app/notifications/new-book` تلقائياً؛ الإكسسوارات لا تُشعَر أبداً،
وفشل الإشعار لا يلغي نشر الكتاب بل يُعلَن بتحذير.

## ما لا يكمله الكود هنا (يحتاج قواعد/أسرار/جسراً)

1. **قواعد Firestore**: الواجهة تخفي وتتحقق فقط. الفرض الحقيقي أن
   تعكس القواعد نفس الصلاحيات على المجموعات أعلاه (قراءة/كتابة لكل
   مجموعة بشرط `staff_accounts/{email}` النشط والفعل المناسب،
   `audit_logs` إضافة فقط ونشاط المطور محجوب عن الإدارة،
   `salary_payments`/`accounting_*` أضيق نطاق). بلا قواعد يستطيع أي
   حساب مصادَق الكتابة مباشرة إن كانت القواعد مفتوحة.
2. **الكتابة الخادمية للتدقيق**: `audit_logs` يكتبها العميل حالياً
   فيمكن تزويرها/حذفها من عميل مخترق؛ التدقيق الموثوق من الجسر.
3. **أتمتة الطلبات**: حجز مخزون تلقائي عند تأكيد طلب، وقيود مبيعات
   تلقائية، وخصم مخزون عند الشحن — تحتاج إنشاء/تحديث الطلبات خادمياً
   في الجسر (لا تُبنى بأمان من المتصفح).
4. **إشعارات خارجية للمهام/الإجازات**: التنبيه داخل الكنترول فقط؛
   بريد/واتساب للموظف يحتاج مزوداً وأسراراً في بيئة الجسر.
5. **قرارات تشغيل**: عملة المحاسبة، نسبة عمولة المؤلفين
   (`royaltyPercent`)، إظهار المحاسبة للإدارة، تفعيل مفاتيح
   المخزون/المحاسبة/الموظفين بعد إدخال الجرد الفعلي.
6. **حدود تحميل معلنة**: تقارير/قوائم تحمل 300–500 وثيقة؛ الواجهة
   تحذّر عند بلوغ الحد. التوسع الكبير يحتاج ترقيماً/تجميعاً خادمياً.
