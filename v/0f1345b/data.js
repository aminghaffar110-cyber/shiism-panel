// Houses and rooms are the real ones (bot repo, docs/room-tracking-plan.md).
// Users and bookings are invented demo data: no real pilgrim or manager details belong in this file.
import { addDays, roomClashes } from './logic.js';

export const HOUSES = [
  { id: 'SH', name: { fa: 'زائرسرای مشهد', ar: 'دار ضيافة مشهد' }, rooms: ['801', '802', '803', '804', '805', '806', 'حسینیه'] },
  { id: 'NJ', name: { fa: 'زائرسرای نجف', ar: 'دار ضيافة النجف' }, rooms: ['110', '111', '112', '113', '114'] },
  { id: 'KA', name: { fa: 'زائرسرای کربلا', ar: 'دار ضيافة كربلاء' }, rooms: ['101', '102', '103', '104', '301', '302', '303', '304', '305', '306', '401', '402', '403', '404', '405', '406', '501', '502'] },
  { id: 'KZ', name: { fa: 'زائرسرای کاظمین', ar: 'دار ضيافة الكاظمية' }, rooms: ['1', '2', '3'] },
];

// Draft lists: each city manager should approve or change the list for their house.
export const DAILY_TASKS = [
  { id: 'clean', fa: 'نظافت راهرو، پله‌ها و ورودی', ar: 'تنظيف الممرات والسلالم والمدخل' },
  { id: 'trash', fa: 'خالی کردن سطل‌های زباله', ar: 'إفراغ سلال النفايات' },
  { id: 'utilities', fa: 'بررسی آب، برق و گاز', ar: 'فحص الماء والكهرباء والغاز' },
  { id: 'hvac', fa: 'بررسی کولر و بخاری', ar: 'فحص المكيفات والمدافئ' },
  { id: 'linen', fa: 'موجودی ملحفه و پتوی تمیز', ar: 'التأكد من وجود شراشف وبطانيات نظيفة' },
  { id: 'supplies', fa: 'موجودی صابون، دستمال و مواد شوینده', ar: 'التأكد من الصابون والمناديل والمنظفات' },
  { id: 'prayer', fa: 'نظافت نمازخانه / حسینیه', ar: 'تنظيف المصلى / الحسينية' },
  { id: 'arrivals', fa: 'تماس با زائران ورودی فردا', ar: 'الاتصال بزوار الغد' },
];

export const CHECKOUT_TASKS = [
  { id: 'keys', fa: 'کلیدها تحویل گرفته شد', ar: 'تم استلام المفاتيح' },
  { id: 'linen', fa: 'ملحفه و روبالشی عوض شد', ar: 'تم تغيير الشراشف وأغطية الوسائد' },
  { id: 'clean', fa: 'اتاق و سرویس بهداشتی نظافت شد', ar: 'تم تنظيف الغرفة والحمام' },
  { id: 'damage', fa: 'خرابی یا کسری وسایل بررسی شد', ar: 'تم فحص الأضرار أو النواقص' },
  { id: 'left', fa: 'وسایل جامانده بررسی شد', ar: 'تم فحص الأغراض المنسية' },
  { id: 'restock', fa: 'اقلام مصرفی دوباره چیده شد', ar: 'تم تجديد المستلزمات' },
];

export const USERS = [
  { id: 'admin', role: 'admin', lang: 'fa', name: { fa: 'ادمین (نمونه)', ar: 'المشرف (تجريبي)' } },
  { id: 'm-SH', role: 'manager', house: 'SH', lang: 'fa', name: { fa: 'مدیر مشهد (نمونه)', ar: 'مدير مشهد (تجريبي)' } },
  { id: 'm-NJ', role: 'manager', house: 'NJ', lang: 'ar', name: { fa: 'مدیر نجف (نمونه)', ar: 'مدير النجف (تجريبي)' } },
  { id: 'm-KA', role: 'manager', house: 'KA', lang: 'ar', name: { fa: 'مدیر کربلا (نمونه)', ar: 'مدير كربلاء (تجريبي)' } },
  { id: 'm-KZ', role: 'manager', house: 'KZ', lang: 'ar', name: { fa: 'مدیر کاظمین (نمونه)', ar: 'مدير الكاظمية (تجريبي)' } },
];

const NAMES = ['علی رضایی', 'زهرا محمدی', 'حسین کریمی', 'فاطمه حسینی', 'مهدی احمدی', 'مریم موسوی',
  'رضا جعفری', 'سکینه نوری', 'محمد صادقی', 'معصومه رحیمی', 'عباس قاسمی', 'زینب هاشمی'];
const PREFIX = { SH: 'MH', NJ: 'NJ', KA: 'KB', KZ: 'KZ' };

// Bookings around `today` (ISO date), so the draft always has arrivals, departures and open checkouts.
export function demoBookings(today) {
  const out = [];
  let n = 0;
  for (const h of HOUSES) {
    // [entry offset, nights] per booking; negative offsets are stays that already ended.
    const plan = [[-4, 2], [-3, 3], [-2, 2], [-1, 3], [0, 2], [0, 4], [1, 3], [2, 2], [3, 1]];
    plan.forEach(([off, nights], i) => {
      const name = NAMES[(n + i) % NAMES.length];
      const entry = addDays(today, off), exit = addDays(today, off + nights);
      const room = h.rooms.find(r => !roomClashes(out, h.id, [r], entry, exit).length);
      if (!room) return; // house full on those nights (Kadhimiya has 3 units)
      out.push({
        code: `${PREFIX[h.id]}-${String(100231 + n * 7 + i * 13).slice(-6)}`,
        house: h.id,
        rooms: [room],
        guest: name,
        phone: `0912000${String(1000 + n * 9 + i).slice(-4)}`,
        men: 1 + (i % 3),
        women: i % 2 ? 2 : 1,
        entry,
        exit,
      });
    });
    n += 10;
  }
  return out;
}

// Invented requests still waiting for an admin, for the demo "New requests" tab.
export function demoRequests(today) {
  const ago = h => new Date(Date.now() - h * 3600000).toISOString();
  return [
    { code: 'MH-100412', house: 'SH', status: 'pending', guest: NAMES[3], phone: '09120002011', men: 2, women: 2, children: 1, guests: 5,
      entry: addDays(today, 5), exit: addDays(today, 8), created: ago(26), reviewer: '', held: [], refState: 'inactive', refName: NAMES[5], refPhone: '09120002021', repeat: '', notes: '' },
    { code: 'NJ-100433', house: 'NJ', status: 'in_review', guest: NAMES[6], phone: '09120002012', men: 3, women: 0, children: 0, guests: 3,
      entry: addDays(today, 9), exit: addDays(today, 12), created: ago(9), reviewer: 'ادمین نمونه', held: ['112'], refState: 'approved', refName: NAMES[5], refPhone: '09120002021', repeat: '', notes: '',
      // sample of the bot's private review screen (live: saved by the bot for the admin holding the request)
      mine: true, screen: { t: '🔎 بررسی درخواست NJ-100433\n🕌 نجف اشرف · ۳ نفر\n📅 تاریخ: ۱۴۰۵/۱۰/۰۳ تا ۱۴۰۵/۱۰/۰۶\n🏨 زائرسرای نجف\n\n👇 اتاق‌ها را انتخاب کنید:',
        b: [[['✅ 112', 'rm_NJ-100433_12', ''], ['▫️ 113', 'rm_NJ-100433_13', ''], ['❌ 114', 'rmx_NJ-100433_t', '']],
            [['✏️ تغییر تاریخ', 'dq_NJ-100433', ''], ['📅 تأیید تاریخ', 'dc_NJ-100433', '']],
            [['✅ تأیید', 'ap_NJ-100433', ''], ['❌ رد', 'rj_NJ-100433', '']]] }, note: null },
    { code: 'KB-100451', house: 'KA', status: 'pending', guest: NAMES[1], phone: '09120002013', men: 1, women: 2, children: 2, guests: 5,
      entry: addDays(today, 14), exit: addDays(today, 17), created: ago(3), reviewer: '', held: [], refState: 'upcoming', refName: NAMES[7], refPhone: '09120002022', repeat: 'KB-100117',
      notes: 'یکی از همراهان ویلچر دارد' },
    { code: 'KZ-100470', house: 'KZ', status: 'pending', guest: NAMES[8], phone: '09120002014', men: 2, women: 1, children: 0, guests: 3,
      entry: addDays(today, 20), exit: addDays(today, 22), created: ago(0.5), reviewer: '', held: [], refState: 'not_listed', refName: NAMES[4], refPhone: '09120002023', repeat: '', notes: 'ندارد' },
  ];
}

// An invented date-change request, for the demo "New requests" tab.
export function demoDateRequests(today) {
  return [{ code: 'KB-100388', house: 'KA', rooms: ['101'], guest: NAMES[2], phone: '09120002015', entry: addDays(today, 4), exit: addDays(today, 6),
    newEntry: addDays(today, 3), newExit: addDays(today, 7), at: new Date(Date.now() - 2 * 3600000).toISOString(), ok: '', no: '' }];
}
