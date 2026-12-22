// تهيئة واجهة تليجرام المصغرة
if (window.Telegram && window.Telegram.WebApp) {
    window.Telegram.WebApp.ready();
    window.Telegram.WebApp.expand();
}

let client = null;
let phoneCodeHash = null;
let dialogsData = [];

const loginCard = document.getElementById('login-card');
const dashboardCard = document.getElementById('dashboard-card');
const step1 = document.getElementById('step-1');
const step2 = document.getElementById('step-2');
const loginStatus = document.getElementById('login-status');
const actionStatus = document.getElementById('action-status');
const dialogsList = document.getElementById('dialogs-list');
const selectAllCheckbox = document.getElementById('select-all');
const btnLeave = document.getElementById('btn-leave');
const totalCountSpan = document.getElementById('total-count');
const btnSendCode = document.getElementById('btn-send-code');

// التأكد من تحميل مكتبة GramJS أو تحميلها من مصدر بديل
function ensureGramJS() {
    return new Promise((resolve, reject) => {
        if (window.telegram) return resolve(window.telegram);
        const script = document.createElement('script');
        script.src = 'https://unpkg.com';
        script.onload = () => window.telegram ? resolve(window.telegram) : reject(new Error('تعذر تهيئة مكتبة تليجرام'));
        script.onerror = () => reject(new Error('فشل تحميل المكتبة، تحقق من اتصال الإنترنت'));
        document.head.appendChild(script);
    });
}

// استعادة الجلسة عند فتح الصفحة
window.addEventListener('DOMContentLoaded', async () => {
    const savedSession = localStorage.getItem('tg_session');
    const savedApiId = localStorage.getItem('tg_api_id');
    const savedApiHash = localStorage.getItem('tg_api_hash');

    if (savedSession && savedApiId && savedApiHash) {
        loginStatus.textContent = 'جاري استعادة الجلسة...';
        try {
            const tg = await ensureGramJS();
            const { TelegramClient } = tg;
            const { StringSession } = tg.sessions;

            client = new TelegramClient(
                new StringSession(savedSession),
                parseInt(savedApiId),
                savedApiHash,
                { connectionRetries: 5, useWSS: true }
            );
            await client.connect();
            if (await client.isUserAuthorized()) {
                showDashboard();
                return;
            }
        } catch (e) {
            console.error(e);
        }
        loginStatus.textContent = '';
    }
});

// 1. إرسال كود التحقق
btnSendCode.addEventListener('click', async () => {
    const apiId = parseInt(document.getElementById('api-id').value);
    const apiHash = document.getElementById('api-hash').value.trim();
    const phone = document.getElementById('phone').value.trim();

    if (!apiId || !apiHash || !phone) {
        loginStatus.textContent = 'يرجى ملء جميع الحقول المطلوبة.';
        return;
    }

    btnSendCode.disabled = true;
    loginStatus.textContent = 'جاري تجهيز الاتصال بخوادم تليجرام...';

    try {
        const tg = await ensureGramJS();
        const { TelegramClient } = tg;
        const { StringSession } = tg.sessions;

        client = new TelegramClient(new StringSession(''), apiId, apiHash, {
            connectionRetries: 5,
            useWSS: true
        });

        loginStatus.textContent = 'جاري الاتصال بسيرفر تليجرام...';
        await client.connect();

        loginStatus.textContent = 'جاري إرسال رمز التحقق إلى حسابك...';
        const result = await client.sendCode({ apiId, apiHash }, phone);
        phoneCodeHash = result.phoneCodeHash;

        localStorage.setItem('tg_api_id', apiId);
        localStorage.setItem('tg_api_hash', apiHash);

        step1.classList.add('hidden');
        step2.classList.remove('hidden');
        loginStatus.textContent = 'تم إرسال الكود! تفقد رسائل تليجرام الرسمية.';
    } catch (err) {
        console.error(err);
        loginStatus.textContent = 'خطأ: ' + (err.errorMessage || err.message || 'فشل الاتصال');
    } finally {
        btnSendCode.disabled = false;
    }
});

// 2. تأكيد الكود وتسجيل الدخول
document.getElementById('btn-verify').addEventListener('click', async () => {
    const phone = document.getElementById('phone').value.trim();
    const code = document.getElementById('code').value.trim();
    const password = document.getElementById('password').value;
    const apiId = parseInt(localStorage.getItem('tg_api_id'));
    const apiHash = localStorage.getItem('tg_api_hash');

    if (!code) {
        loginStatus.textContent = 'يرجى إدخال كود التحقق.';
        return;
    }

    loginStatus.textContent = 'جاري التحقق من الكود...';
    try {
        const { Api } = window.telegram;
        try {
            await client.invoke(
                new Api.auth.SignIn({
                    phoneNumber: phone,
                    phoneCodeHash: phoneCodeHash,
                    phoneCode: code,
                })
            );
        } catch (err) {
            if (err.errorMessage === 'SESSION_PASSWORD_NEEDED') {
                if (!password) {
                    loginStatus.textContent = 'الحساب محمي بكلمة مرور (2FA)، يرجى إدخالها بالأعلى.';
                    return;
                }
                await client.signInWithPassword(
                    { apiId, apiHash },
                    { password: async () => password, onError: (e) => { throw e; } }
                );
            } else {
                throw err;
            }
        }

        localStorage.setItem('tg_session', client.session.save());
        showDashboard();
    } catch (err) {
        console.error(err);
        loginStatus.textContent = 'فشل الدخول: ' + (err.errorMessage || err.message);
    }
});

// 3. عرض لوحة المجموعات والقنوات
async function showDashboard() {
    loginCard.classList.add('hidden');
    dashboardCard.classList.remove('hidden');
    actionStatus.textContent = 'جاري تحميل المجموعات والقنوات...';

    try {
        const dialogs = await client.getDialogs({ limit: 500 });
        dialogsData = dialogs.filter(d => d.isGroup || d.isChannel);
        
        totalCountSpan.textContent = dialogsData.length;
        renderList();
        actionStatus.textContent = '';
    } catch (err) {
        actionStatus.textContent = 'خطأ في جلب القائمة: ' + err.message;
    }
}

function renderList() {
    dialogsList.innerHTML = '';
    selectAllCheckbox.checked = false;
    updateLeaveButton();

    dialogsData.forEach((dialog, index) => {
        const isChannel = dialog.isChannel && !dialog.isGroup;
        const card = document.createElement('label');
        card.className = 'item-card';
        card.innerHTML = `
            <div class="item-info">
                <input type="checkbox" class="item-checkbox" data-index="${index}">
                <span class="item-title">${escapeHtml(dialog.title || 'بدون اسم')}</span>
            </div>
            <span class="badge">${isChannel ? 'قناة' : 'مجموعة'}</span>
        `;
        dialogsList.appendChild(card);
    });

    document.querySelectorAll('.item-checkbox').forEach(cb => {
        cb.addEventListener('change', () => {
            const all = document.querySelectorAll('.item-checkbox');
            const checked = document.querySelectorAll('.item-checkbox:checked');
            selectAllCheckbox.checked = all.length > 0 && all.length === checked.length;
            updateLeaveButton();
        });
    });
}

// خيار تحديد الكل
selectAllCheckbox.addEventListener('change', (e) => {
    const checkboxes = document.querySelectorAll('.item-checkbox');
    checkboxes.forEach(cb => cb.checked = e.target.checked);
    updateLeaveButton();
});

function updateLeaveButton() {
    const count = document.querySelectorAll('.item-checkbox:checked').length;
    btnLeave.textContent = `مغادرة وحذف المحدد (${count})`;
    btnLeave.disabled = count === 0;
}

// 4. تنفيذ المغادرة والحذف
btnLeave.addEventListener('click', async () => {
    const checkedBoxes = Array.from(document.querySelectorAll('.item-checkbox:checked'));
    if (checkedBoxes.length === 0) return;

    if (!confirm(`هل أنت متأكد من مغادرة وحذف ${checkedBoxes.length} عنصر؟ لا يمكن التراجع عن هذا الإجراء.`)) {
        return;
    }

    btnLeave.disabled = true;
    const { Api } = window.telegram;
    let successCount = 0;

    for (let i = 0; i  setTimeout(r, 1500));
        } catch (err) {
            console.error(`فشل في ${dialog.title}:`, err);
        }
    }

    actionStatus.textContent = `اكتملت العملية! تم مغادرة وحذف ${successCount} بنجاح.`;
    await showDashboard();
});

// تسجيل الخروج
document.getElementById('btn-logout').addEventListener('click', () => {
    localStorage.removeItem('tg_session');
    location.reload();
});

function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}
