// Sela - Hebrew names for the demo budget ("Try the demo").
//
// The demo is generated with English names (the generator and the e2e tests
// rely on them). When the app runs in Hebrew, the finished demo is renamed
// here so the presentation is in Hebrew too: accounts, payees, categories,
// tags, schedules and the #tags inside transaction notes.
//
// Runs in "import" syncing mode, like the rest of the demo generator, so no
// sync messages are created.
import * as db from '#server/db';

const ACCOUNTS: Record<string, string> = {
  'Bank of America': 'בנק הפועלים - עו"ש',
  'Ally Savings': 'חיסכון - בנק לאומי',
  'Capital One Checking': 'בנק דיסקונט - עו"ש',
  HSBC: 'כרטיס אשראי',
  'Vanguard 401k': 'קרן פנסיה',
  Mortgage: 'משכנתא',
  'House Asset': 'הדירה',
  'Roth IRA': 'קופת גמל להשקעה',
};

const PAYEES: Record<string, string> = {
  'Starting Balance': 'יתרת פתיחה',
  Kroger: 'שופרסל',
  Publix: 'רמי לוי',
  'Home Depot': 'הום סנטר',
  Movies: 'סינמה סיטי',
  'Online store': 'חנות אונליין',
  Deposit: 'הפקדה',
  'Dominion Power': 'חברת החשמל',
  'Extra Watery': 'תאגיד המים',
  'Housy House': 'בנק למשכנתאות',
  'Fast Internet': 'ספק האינטרנט',
  'T-mobile': 'חברת הסלולר',
};

const GROUPS: Record<string, string> = {
  'Usual Expenses': 'הוצאות שוטפות',
  Bills: 'חשבונות',
  Income: 'הכנסות',
};

const CATEGORIES: Record<string, string> = {
  Savings: 'חיסכון',
  Medical: 'בריאות',
  Gift: 'מתנות',
  General: 'כללי',
  Clothing: 'ביגוד',
  Entertainment: 'בילויים',
  Restaurants: 'מסעדות',
  Food: 'מזון',
  Power: 'חשמל',
  Water: 'מים',
  Mortgage: 'משכנתא',
  Internet: 'אינטרנט',
  Cell: 'סלולר',
  Income: 'משכורת',
  Misc: 'שונות',
  'Starting Balances': 'יתרות פתיחה',
};

const SCHEDULES: Record<string, string> = {
  'Phone bills': 'חשבון חשמל',
  'Internet bill': 'חשבון אינטרנט',
  Wedding: 'חתונה',
  Utilities: 'חשבונות הבית',
};

// tag -> [Hebrew tag, Hebrew description]
const TAGS: Record<string, [string, string]> = {
  groceries: ['מכולת', 'קניות בסופר'],
  'dining-out': ['מסעדות', 'מסעדות ומשלוחים'],
  'online-shopping': ['קניות-אונליין', 'קניות באינטרנט'],
  entertainment: ['בילויים', 'סרטים, פעילויות, כיף'],
  'home-improvement': ['שיפוצים', 'תיקונים ושיפוצים בבית'],
  utilities: ['חשבונות', 'חשמל, מים, אינטרנט, סלולר'],
  subscription: ['מנוי', 'שירותים חודשיים'],
  medical: ['בריאות', 'הוצאות רפואיות'],
  gift: ['מתנה', 'מתנות שנתנו או קיבלו'],
  clothing: ['ביגוד', 'קניית בגדים'],
  retirement: ['פנסיה', 'הפקדות לפנסיה ולגמל'],
  mortgage: ['משכנתא', 'תשלומי דיור'],
  emergency: ['חירום', 'הוצאות לא צפויות'],
  income: ['הכנסה', 'משכורות והפקדות'],
  splurge: ['פינוק', 'קניות פינוק'],
  reimbursable: ['להחזר', 'הוצאות שיוחזרו'],
  'tax-deductible': ['מוכר-במס', 'הוצאות שאולי מוכרות במס'],
};

function renameAll(table: string, names: Record<string, string>) {
  for (const [from, to] of Object.entries(names)) {
    db.runQuery(`UPDATE ${table} SET name = ? WHERE name = ?`, [to, from]);
  }
}

export function localizeTestBudgetToHebrew() {
  renameAll('accounts', ACCOUNTS);
  renameAll('payees', PAYEES);
  renameAll('category_groups', GROUPS);
  renameAll('categories', CATEGORIES);
  renameAll('schedules', SCHEDULES);

  // longest tag first, so "#dining-out" is not touched by a shorter tag
  const tags = Object.entries(TAGS).sort((a, b) => b[0].length - a[0].length);
  for (const [tag, [heTag, description]] of tags) {
    db.runQuery('UPDATE tags SET tag = ?, description = ? WHERE tag = ?', [
      heTag,
      description,
      tag,
    ]);
    db.runQuery(
      'UPDATE transactions SET notes = REPLACE(notes, ?, ?) WHERE notes LIKE ?',
      ['#' + tag, '#' + heTag, '%#' + tag + '%'],
    );
  }
}
