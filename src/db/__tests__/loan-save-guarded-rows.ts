/**
 * What each edit of `loan-save-guarded.test.ts` stores, worked out from the edit and the seed: the
 * changed columns of the Loan, all its Entries and the number of Delete Markers. The seed is $1,200
 * lent on 1 Dec 2026 over 4 monthly Installments of $300, with a Subcategory on the February one.
 */

const JAN = '2027-01-10';
const FEB = '2027-02-10';
const MAR = '2027-03-10';
const APR = '2027-04-10';
const MAY = '2027-05-10';
const JUN = '2027-06-10';

const row = (
  kind: string,
  status: string,
  amount: number,
  date: string,
  category: string | null = 'old',
  title = 'Loan to Sam',
) => ({ kind, status, amount, date, category, sub: null as string | null, title });

const lent = (amount: number, title?: string, date = '2026-12-01') =>
  row('loan-principal', 'posted', amount, date, null, title);
/** The first Installment once paid: it keeps its title. */
const made = (category?: string) => row('loan-payment', 'posted', 30000, JAN, category);
const due = (date: string, amount: number, category?: string, title?: string) =>
  row('loan-payment', 'scheduled', amount, date, category, title);

/** The stored February to April rows, which only an edit that writes no new set leaves. */
const kept = (title?: string) => [
  { ...due(FEB, 30000, 'old', title), sub: 'sub' },
  due(MAR, 30000, 'old', title),
  due(APR, 30000, 'old', title),
];
const quarters = (category?: string, title?: string) =>
  [JAN, FEB, MAR, APR].map((date) => due(date, 30000, category, title));
const sixths = (category?: string, title?: string) =>
  [JAN, FEB, MAR, APR, MAY, JUN].map((date) => due(date, 20000, category, title));
/** $900 left over the 5 that wait of 6. */
const fiveLeft = (category?: string) =>
  [FEB, MAR, APR, MAY, JUN].map((date) => due(date, 18000, category));

interface Stored {
  loan: Record<string, string | number | null>;
  entries: ReturnType<typeof row>[];
  markers: number;
}
/** With no payment made, and with the January Installment paid. */
type Both = [unpaid: Stored, paid: Stored];

const unchangedSet = (loan: Stored['loan'], title?: string, date?: string): Both => [
  {
    loan,
    entries: [lent(120000, title, date), due(JAN, 30000, 'old', title), ...kept(title)],
    markers: 0,
  },
  { loan, entries: [lent(120000, title, date), made(), ...kept(title)], markers: 0 },
];

/** A Flexible Loan has no Installment to pay, so both runs store the same. */
const planned: Stored = {
  loan: {
    plan_kind: 'installments',
    installment_count: 4,
    interval_count: 1,
    interval_unit: 'monthly',
    first_due_date: JAN,
    monthly_payment: 30000,
  },
  entries: [lent(120000), ...quarters()],
  markers: 0,
};

export const EXPECTED = {
  'a name': unchangedSet({ name: 'Car' }, 'Car'),
  'a note, on the Loan alone': unchangedSet({ note: 'Ask Sam' }),
  'a new amount with a new split': [
    {
      loan: { principal: 200000, monthly_payment: 50000 },
      entries: [lent(200000), ...[JAN, FEB, MAR, APR].map((date) => due(date, 50000))],
      markers: 4,
    },
    {
      // $1,700 left over 3, the last taking the rounding.
      loan: { principal: 200000, monthly_payment: 56667 },
      entries: [lent(200000), made(), due(FEB, 56667), due(MAR, 56667), due(APR, 56666)],
      markers: 3,
    },
  ],
  'a new count': [
    {
      loan: { installment_count: 6, monthly_payment: 20000 },
      entries: [lent(120000), ...sixths()],
      markers: 4,
    },
    {
      loan: { installment_count: 6, monthly_payment: 18000 },
      entries: [lent(120000), made(), ...fiveLeft()],
      markers: 3,
    },
  ],
  'Installments to Flexible': [
    {
      loan: {
        plan_kind: 'flexible',
        installment_count: null,
        interval_count: null,
        interval_unit: null,
        first_due_date: null,
        monthly_payment: null,
      },
      entries: [lent(120000)],
      markers: 4,
    },
    {
      loan: {
        plan_kind: 'flexible',
        installment_count: null,
        interval_count: null,
        interval_unit: null,
        first_due_date: null,
        monthly_payment: null,
      },
      entries: [lent(120000), made()],
      markers: 3,
    },
  ],
  'Flexible to Installments': [planned, planned],
  'a start date': unchangedSet({}, undefined, '2026-11-15'),
  'a counted Category': [
    {
      loan: { counted_category_id: 'new' },
      entries: [lent(120000), ...quarters('new')],
      markers: 0,
    },
    {
      loan: { counted_category_id: 'new' },
      entries: [lent(120000), made('new'), ...quarters('new').slice(1)],
      markers: 0,
    },
  ],
  'a name and a Category': [
    {
      loan: { name: 'Car', counted_category_id: 'new' },
      entries: [lent(120000, 'Car'), ...quarters('new', 'Car')],
      markers: 0,
    },
    {
      loan: { name: 'Car', counted_category_id: 'new' },
      entries: [lent(120000, 'Car'), made('new'), ...quarters('new', 'Car').slice(1)],
      markers: 0,
    },
  ],
  'a Category and a count': [
    {
      loan: { counted_category_id: 'new', installment_count: 6, monthly_payment: 20000 },
      entries: [lent(120000), ...sixths('new')],
      markers: 4,
    },
    {
      loan: { counted_category_id: 'new', installment_count: 6, monthly_payment: 18000 },
      entries: [lent(120000), made('new'), ...fiveLeft('new')],
      markers: 3,
    },
  ],
} satisfies Record<string, Both>;
