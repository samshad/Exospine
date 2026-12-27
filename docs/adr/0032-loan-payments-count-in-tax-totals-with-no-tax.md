# Loan Payments count in tax totals but never carry tax

02 §4.8.15 and §4.9.2 say tax never applies to loan rows. 02 §4.9.9 says the tax summary counts Loan Payments on a No-account Loan. We read the two together. A Loan Payment on a No-account Loan counts in the tax report's non-taxed income line (Lent) or its expenses line (Borrowed), always with $0 tax. A loan row never gets a Tax field or a tax amount. Principal and Forgiveness rows never count in the tax report.

Example: a business finances an e-bike with store financing and pays $100 a month. The tax report shows $100 under expenses and $0 under tax paid. The HST was charged on the purchase, not on each payment.

## Considered Options

- **Leave loan rows out of the tax report entirely (§4.8.15 alone).** Dropped: a financed business purchase would never appear as a business expense.
- **Let Loan Payments carry tax.** Dropped: sales tax is charged on the purchase, so tax on each payment would double-count it.
