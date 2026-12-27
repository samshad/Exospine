# The Main Currency prompt is a full-page gate

First run shows Onboarding, then the Main Currency prompt, before anything else (03 §5.23). The prompt is a full page with no top or bottom bars, and a user who leaves at the prompt returns straight to it. The picker shows the device's currency first when the browser gives a region, and is empty otherwise; it never guesses dollars. It searches by code and by currency name. Once chosen, the Main Currency can be changed but never cleared.

## Considered Options

- **Gate only Overview (03 §2.1.2).** Dropped: tabs that lead to screens with no Account to use are confusing.
- **Offer Custom Currency creation in the prompt from the start.** Deferred past M1; the prompt offers the ISO list only until that form exists.
