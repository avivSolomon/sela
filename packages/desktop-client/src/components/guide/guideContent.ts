// Sela — the in-app guide: what a person needs to know to run the budget.
// Short sections, one subject each; pages link to their section by id.
import { t } from 'i18next';

export type GuideSectionId =
  | 'start'
  | 'accounts'
  | 'budget'
  | 'summary'
  | 'schedules'
  | 'review'
  | 'mortgage'
  | 'routine'
  | 'terms';

export type GuideSection = {
  id: GuideSectionId;
  title: string;
  lead?: string;
  points: string[];
  tip?: string;
  /** a two-column table: term, meaning */
  terms?: [string, string][];
};

/** The guide section for a page, so "Help" opens the right one. */
export function guideSectionForPath(path: string): GuideSectionId {
  if (path.startsWith('/accounts')) return 'accounts';
  if (path.startsWith('/budget')) return 'budget';
  if (path.startsWith('/schedules')) return 'schedules';
  if (path.startsWith('/review')) return 'review';
  if (path.startsWith('/mortgage')) return 'mortgage';
  return 'start';
}

export function getGuideSections(): GuideSection[] {
  return [
    {
      id: 'start',
      title: t('How Sela works, in a minute'),
      lead: t(
        'Sela is an envelope budget: every shekel you have gets a job before you spend it.',
      ),
      points: [
        t(
          'Accounts hold the money: checking, credit card, savings. Accounts "on budget" take part in the budget; accounts "off budget" (pension, the mortgage loan, the apartment) only track a balance.',
        ),
        t(
          'The budget splits the money of the on-budget accounts among categories (food, bills, savings), month by month.',
        ),
        t(
          'Transactions come from a bank file or are added by hand, each with a category. That is how the budget knows what was spent.',
        ),
        t(
          'The aim: "To budget" at 0, so that every shekel is assigned to a category.',
        ),
      ],
      tip: t(
        'To try things without touching real data, use "Create a demo budget" on the files screen.',
      ),
    },
    {
      id: 'accounts',
      title: t('Accounts and transactions'),
      points: [
        t(
          'Add an account with "Add account" at the bottom of the side bar, with the balance the bank shows today.',
        ),
        t(
          'Import a file from the bank ("Import" in the account) or add transactions by hand. Give each one a category; Sela learns the payee and suggests it next time.',
        ),
        t(
          'Moving money between two of your accounts (paying the credit card from checking) is a transfer, not an expense: choose the other account as the payee.',
        ),
        t(
          'From time to time compare the balance with the bank ("Reconcile"), so the numbers stay right.',
        ),
      ],
    },
    {
      id: 'budget',
      title: t('The monthly budget'),
      points: [
        t(
          'Budgeted: what you set aside for the category this month. Click the number to change it.',
        ),
        t(
          'Spent: what went out in the category this month. Recurring transactions still to come show in italics.',
        ),
        t(
          'Balance: what is left. A positive balance moves on to next month; a red balance means you spent more than you budgeted.',
        ),
        t(
          'To cover a red balance, move money to it from another category: click the balance and choose where from.',
        ),
        t(
          'The arrows and the month bar at the top move between months; the summary card shows where the month stands.',
        ),
      ],
      tip: t(
        'Budget the fixed bills first (rent, mortgage, bills), then food and the rest.',
      ),
    },
    {
      id: 'summary',
      title: t('The month summary'),
      points: [
        t(
          'Available funds: what came in this month plus what was left unassigned.',
        ),
        t(
          'Overspent last month: the red balances of last month, taken off this month.',
        ),
        t('Budgeted: the total set aside in categories this month.'),
        t('For next month: money you held back for next month.'),
        t(
          'Expected recurring transactions: recurring transactions still due this month.',
        ),
        t(
          'To budget: what is left to assign. Above zero, give it a category; below zero, budget less somewhere.',
        ),
      ],
    },
    {
      id: 'schedules',
      title: t('Recurring transactions'),
      points: [
        t(
          'A recurring transaction is an income or expense that repeats: salary, rent, bills, the mortgage. It may be a standing order at the bank, or paid by card or in cash.',
        ),
        t(
          'Each one shows in the budget of the coming months, so you see in advance what is due.',
        ),
        t(
          'With "Record the transaction automatically" it is entered in the account on its date. Without it, Sela waits for the matching transaction from the bank file and links them.',
        ),
        t(
          'Statuses: upcoming, due today, paid, missed (the date passed with no transaction) and ended. Hover a status to see what it means.',
        ),
      ],
    },
    {
      id: 'review',
      title: t('Monthly review'),
      points: [
        t(
          'Looks back: for each month, what came in, what went out and where you went over.',
        ),
        t(
          'The line in the chart is the balance of the budget accounts at the end of each month: is it going up or down?',
        ),
        t(
          'Open a month to see the categories that went over, and "Open the month in the budget" to fix them.',
        ),
      ],
    },
    {
      id: 'mortgage',
      title: t('Mortgage'),
      points: [
        t(
          'Step 1, details: the prime and the CPI (the button brings the latest from the Bank of Israel and the Central Bureau of Statistics) and the tracks. A principle approval or a bank file can fill the tracks for you.',
        ),
        t(
          'Step 2, results: the monthly payment, the total cost, the schedule and where the mortgage stands today.',
        ),
        t(
          'Steps 3 and 4: compare mixes, and find an unknown (rate, amount, years or payment).',
        ),
        t(
          'Step 5, connect to the budget: a recurring transaction for the payment, so every coming month of the budget shows it. Its amount is brought up to date every month.',
        ),
      ],
    },
    {
      id: 'routine',
      title: t('A routine that works'),
      points: [
        t(
          'Once a week, about 10 minutes: import or add transactions and give them categories.',
        ),
        t(
          'At the start of the month: budget the month until "To budget" is 0.',
        ),
        t(
          'When a category turns red: move money to it from another category right away.',
        ),
        t(
          'At the end of the month: look at the monthly review: what went over, and what to change next month.',
        ),
      ],
    },
    {
      id: 'terms',
      title: t('Terms'),
      points: [],
      terms: [
        [
          t('On budget account'),
          t(
            'An account whose money is part of the budget (checking, credit card).',
          ),
        ],
        [
          t('Off budget account'),
          t(
            'An account tracked for its balance only (pension, loan, property).',
          ),
        ],
        [t('Category'), t('A purpose money is set aside for (food, rent).')],
        [t('Payee'), t('Who you paid, or who paid you.')],
        [
          t('Overspending'),
          t(
            'Spending more than budgeted in a category; its balance turns red.',
          ),
        ],
        [
          t('Recurring transaction'),
          t('An income or expense that repeats on set dates.'),
        ],
        [
          t('Reconcile'),
          t(
            'Comparing the account balance with the bank and locking the transactions that were checked.',
          ),
        ],
        [
          t('Track'),
          t(
            'One part of a mortgage with its own rate and linkage (prime, CPI-linked, fixed).',
          ),
        ],
      ],
    },
  ];
}
