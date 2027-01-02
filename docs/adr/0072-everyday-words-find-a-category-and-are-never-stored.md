# Everyday words find a Category, and are never stored

Status: accepted (#967 Part 1, built in #1021). ADR 0010 stands: a new person still starts with the twelve **Starter Categories**.

People look for "hydro" or "dentist", not for the name of a **Category**. So the app carries a ready-made list of 30 Categories and 242 **Subcategories** with **Search Words**, and the search over a person's own Categories uses it. In Part 1 the list serves only the search: it adds, renames and moves nothing.

- **The words belong to the app, not to the data.** They are in no table, no **Backup** and no Sync file. The list loads on first use, apart from the start file; until then, or when that fails, the search works on names alone.
- **A ready-made row is matched to the person's own** by its fixed id wherever it stands, else by the same name in the same place (the same **Category Kind**, or under the matched Category). So a Category "Pets" that somebody made themselves is found by its Search Words too.
- **Words of a row the person lacks lead to the nearest one they have:** those of a Subcategory to its Category, and those of four Categories to a stand-in (Car to Transport, House and Garden to Housing, Clothing to Shopping, Hobbies and Sports to Entertainment). Words of any other Category they lack lead nowhere, and the person is offered "Not sure".
- **The first choices follow the person's own use:** the Categories named most in recorded **Entries** of the last 12 months, over all **Books**, shown in the order of the list. This is counted on the **Device** when needed, and never stored or sent.
- **Business Costs**, known by its fixed id, is left out of the choices while there is no active **Business Book**, unless it is already chosen; filters and Budget lists also keep it once an Entry has used it. In a Business Book it comes first for an Expense. No setup adds this Category yet, so the rule shows nothing until Part 2.

## Considered Options

- **Store the Search Words with the Category.** Dropped: it needs a column and a new Backup format, and better words would not reach people who have the Category already.
