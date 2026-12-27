# The Default Tax Rate starts only new Business Book entries

02 §4.9.7 allows one Default Tax Rate but no source says which new entries it applies to, and tax can sit on entries in any Book (02 §4.9.2). A plain New Entry in a Business Book starts on the Default Tax Rate; a new Home Entry starts on "No tax". If the Book changes before the person touches the Tax section, the starting choice follows the Book, including when the Book changes because the person picked an Account with its own default Book; once they pick something in the Tax section, it stays. Example: a freelancer's invoice in "Business" starts at HST 14%, while their grocery receipt in Home starts at No tax; picking the "Business Chequing" account on a new Entry moves it to the Business Book and starts it on HST 14%.

Limits:

- Only while the Tax switch is on. With it off every new Entry starts on "No tax", so the app never writes hidden tax the person cannot see.
- Only a plain New Entry. Editing keeps the saved tax; Duplicate copies its source; Scheduled occurrences and editors prefilled from a Goal or Loan keep what their source sets; loan rows never get tax (02 §4.9.2).
- With no Default Tax Rate, every new Entry starts on "No tax".

## Considered Options

- **Every new Standard Entry starts on the default.** Dropped: every Home coffee and rent payment would need a tap on "No tax", and Home tax never goes in a return (02 §4.9.9).
- **The default only sorts that rate first.** Dropped: the freelancer taps the same rate on every invoice.
