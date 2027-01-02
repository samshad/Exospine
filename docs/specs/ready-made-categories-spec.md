# Ready-made Categories: spec

Issue: #967. Plan: [`ready-made-categories-build-plan.md`](ready-made-categories-build-plan.md). The list with ids, pictures and search words: [`ready-made-categories-list.json`](ready-made-categories-list.json). The 261 test phrases with their answers: [`ready-made-categories-phrases.json`](ready-made-categories-phrases.json).

This file says what a person sees. Each rule has a number, so that a blind tester can check it. Texts marked **new** are not in the SRS; the pull request lists them.

## Settled by the Owner

1. Order: #967, then M5.3 (#34), then M5.2 pull request 3 (#885).
2. The first 8 for a new person: Groceries, Dining Out, Bills and Utilities, Housing, Health, Car, Shopping, Other Expense.
3. One neutral list. Local words are only for searching.
4. Business Costs is hidden until there is a business Book.
5. In a business Book, Business Costs comes first and all others are behind "More".
6. Two parts. Part 1: easier search and choice with the Categories people have today. Part 2: the full list for new people, and "Suggested categories" for everyone else.

A **business Book** is any Book that is not archived and is not Home. A Book whose kind cannot be read does not count as one.

## Part 1: search and choice

**Search**

- **R1** The Category choice has a field "Search categories" above the first choices. Typing replaces the choices with the matches; an empty field brings them back.
- **R2** A match is found by its name, by its search words, or by its Category's name or words together with a word of its own. Capitals, accents, apostrophes, and singular or plural make no difference. "hydro" finds Electricity, "vet" finds Pets.
- **R3** The search tries these in order and shows the matches of the first one that finds anything:
  1. Every typed word matches. The last word may be only begun: "hairc" finds "Haircut and salon".
  2. The typed text stands somewhere inside a name: "surance" finds "Home insurance".
  3. Every typed word matches with one slip (a letter too many, missing, changed, or two swapped) in a word of four letters or more: "haircutt" finds "Haircut and salon".
  4. At least half of the typed words match: "haircut downtown" finds "Haircut and salon".
  5. At least half of them match with one slip each: "haircutt downtown" finds it too.

  "No categories found" (R8) shows only when all five find nothing, as for "downtown" alone. A single typed letter finds only names that begin with it. So "H&M" finds nothing, unless the person has a Category with that in its name.

- **R4** A word with two meanings shows both: "gas" shows car fuel and heating.
- **R5** A match reads "Haircut and salon" with "in Personal Care" beside it, and is read out as "Haircut and salon, in Personal Care". A main Category reads as its name alone.
- **R6** One tap on a match sets Category and Subcategory together, empties the field, and puts the focus on the chosen Category. Nothing else in the form changes.
- **R7** The first 8 matches show. With more, a button reads "Show all 14 matches" (**new**).
- **R8** The number is said aloud: "1 category found", "3 categories found" (**new**), or "No categories found". "Not sure" (R12) is not counted.
- **R9** When only the other Kind has matches, the line reads "No categories found under Expense. There are matches under Income." (**new**), or the other way round. Nothing switches by itself.
- **R10** Enter in the field does not save the form. Escape empties a field with text and leaves the form open; the next Escape does what it does today.
- **R11** A person who has only the old 12 still gets an answer. "dentist" finds Health, "haircut" finds nothing and offers "Not sure". Words of a ready-made Category they lack lead to these: Car to Transport, House and Garden to Housing, Clothing to Shopping, Hobbies and Sports to Entertainment. A word that stands in the ready-made list, in a name or as a search word, singular or plural, is never taken for a slip of another word of that list. A word of the person's own, such as a Category named "Kidz", is still found by "kids". With the old 12, "pets" finds nothing and offers "Not sure"; under Income, "bills" finds nothing and R9 says where it does. In a text of several words, the other words keep their slip.
- **R12** "Not sure" is the last row of every result and of "More". It picks the Subcategory "Not sure". Where the person lacks that, or the place keeps only main Categories, the row reads "Not sure, use Other Expense" or "Not sure, use Other Income" (**new**) and picks that. When that is deleted, archived, or was changed to the other Kind, there is no such row.

**First choices**

- **R13** Up to 8 Categories show, each with its picture and its word. They are the ones used most in this person's Entries of the last 12 months, filled up in the order of their list. They always stand in the order of the list, not by number. "The last 12 months" are today and the days before it, back to the day after the same date a year ago: on 2 January 2027, from 3 January 2026 to 2 January 2027. Only recorded Entries with a date in that time count, not ones dated later and not Scheduled ones that are still to come.
- **R14** They do not change while the form is open, unless the person changes the Kind or the Book in it. A chosen Category that is not among them shows as well.
- **R15** "More" opens all main Categories with their pictures, the same search, and "Not sure".
- **R16** More than 9 Subcategories show as the first 8, the chosen one, and a button "Show all 15 subcategories" (**new**).
- **R17** A Category shows its own emoji or picture. One without either shows the picture of its ready-made twin when it is one of the 12, else the tag. Nothing is stored for this.

**Places that keep only the main Category** (Loan editor, interest, Forgive, recurring contribution)

- **R18** A Subcategory found there picks its Category, and this line shows until the next change: `Housing is chosen. Only the main category is kept here, not "Mortgage payment".` (**new**)

**Long lists.** These rules start only when a list is long, so a person with the old 12 sees what they see today.

- **R19** Filters, reports' filters, the watch list and the Merge list get "Search categories" when they have more than 12 rows. A picked row always stays visible.
- **R20** In the Categories of a Budget and on the Category Limits page, when there are more than 30 rows, Subcategories are closed behind "Show 7 subcategories" (**new**). Picked ones, and ones with a limit or spending, stay visible. A search opens what it finds.
- **R21** With more than 12 Categories, the chips of the Summary report are those used in the period or chosen, and a button "Show all 30 categories" (**new**).

**Business Costs**

- **R22** Without a business Book, Business Costs and its Subcategories are in no first choices, no "More" and no search. A stored or picked one always shows. When the Books cannot be read and were never read before, nothing is hidden; after an earlier good read, that answer stays. Business Costs that the person moved under another Category is not hidden. Place by place, without a business Book:

  | Place | Business Costs |
  | --- | --- |
  | Every Category choice in a form, with its "More" and search; bulk change; Saved Title | Hidden, unless it is the stored or picked one |
  | Filters, reports' filters, the Categories of a Budget, Category Limits, the watch list | Hidden, unless it is picked, has a limit, or an Entry has used it |
  | The Categories page, Reorder, Merge, and the choice of a parent Category | Always shown, so that it can be tidied away |

- **R23** In the Entry form, for an Expense in a business Book: Business Costs, the chosen one if different, and "More". When Business Costs is missing or archived, R13 holds. An old Entry in an archived business Book gets the same, if Business Costs is on offer.

## Part 2: the list

- **R24** A new person has 30 Categories and 242 Subcategories right after choosing the Main Currency, in the order of the list, each Category with its picture.
- **R25** Nothing changes for a person who already uses the app: no Category is added, renamed or moved. An older Backup restores as it was.
- **R26** The Categories page has a button "Suggested categories" (**new**). Its page reads "Pick what you want to add. Nothing is added until you press Add." (**new**) Nothing is ticked at first.
- **R27** Each suggested Category has a check box and "Show 7 subcategories". Ticking it ticks its Subcategories; each can be unticked. A Subcategory cannot be ticked without its Category.
- **R28** A Category they already have is not offered again. "Already have" means the same built-in Category, or the same name and Kind. Only its missing Subcategories are offered, under "In your category Pets" (**new**), and they go into that Category.
- **R29** Not offered, with the reason in place of the check box: "You have this one in Archived." and "You have an income category with this name." or "You have an expense category with this name." (all **new**).
- **R30** Business Costs is offered only with a business Book.
- **R31** The button reads "Add 3 categories and 14 subcategories", "Add 1 category", "Add 1 subcategory", and is off with the word "Add" while nothing is ticked. Afterwards: "Added 3 categories and 14 subcategories". With nothing left to offer: "You already have every suggested category." (all **new**)
- **R32** What is added stands at the end of its list. Something deleted or archived comes back only when it is picked here.
- **R33** The Categories page closes its Subcategories behind "Show 7 subcategories" when it has more than 30 rows, and then has "Search categories".
- **R34** In the Entry form, with "Mortgage payment", "Car payment", "Student loan payment" or "Loan payment" chosen, a date of today or before, and a Loan that fits (not archived, not paid off, in the same currency, and one that the person pays back): "Is this a payment on a loan? Link it, so that it is not entered twice." with the button "Choose the loan" (**new**), which goes to the Loan field. For a Scheduled Entry, with an open Loan in that currency: "If this pays one of your loans, add it on the loan's page instead, so that it is not entered twice." (**new**) Save is never blocked.
- **R35** A CSV file that says "Utilities" finds "Bills and Utilities", and the other way round, when no Category has the name in the file.
- **R36** Two Devices set up apart join without doubles of built-in Categories, one with the old 12 and one with the full list included.
- **R37** Tidying away ready-made Categories that nobody used, and that are still exactly as they came, does not stop Sync. The limits stay as they are today: more than 20 removed items, or at least 5 that are more than 10% of all. The unused ones as they came count on neither side, not as removed and not in "all". One that was changed, reordered, or added from "Suggested categories" counts like anything else.

Names such as "Medical tests" or "Business meals" are labels. No text says that something can be deducted from tax.

## Done when

- [ ] Every rule above has a passing blind test, or a step in the browser walk.
- [ ] The 261 phrases show every id of the phrases file among the first 8 matches (with the full list; the 5 marked `businessBook` with a business Book).
- [ ] A haircut takes: amount, "hair", one tap, Save.
- [ ] Every picker works by keyboard alone, with a screen reader's names, at 320 px and with text at 200%, without cut-off names.
- [ ] A search answers within 50 ms, and the Entry form opens no more than 50 ms later than before, with 272 Categories and 20,000 Entries.
- [ ] The main file grows by at most 8 kB in Part 1 and 4 kB in Part 2.
- [ ] Five short trials with real people, three of them over 65. They wait for the Owner and block no merge.

**Not part of this:** two Categories of the same name, one made by the person and one ready-made, when a Device first joins. They stay two, as today, until ticket S1, which the Owner merges and which blocks #885. S1 also settles a built-in Category or Subcategory that stands in one place here and in another in Drive.
