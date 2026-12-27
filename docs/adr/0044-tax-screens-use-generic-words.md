# Tax screens use generic words, never a country's

03 §5.6 defaults to "keep CRA and HST wording only where the Tax Rate label or region is HST; otherwise use the label", and 02 §6.21 says to show the **Tax Rate**'s own label. We use one set of plain words on every screen, message and file name: Tax collected, Tax paid, Net tax, Pre-tax, Tax Report. No screen names a country, a tax office or a kind of tax. A label the person typed appears in two places only:

- where it describes one **Entry**'s own rate, such as the badge "HST 13%";
- as the name of its own row in the Tax Report's "By tax" table, which totals tax per label (02 §4.9.9) and shows only when the period holds more than one label. Unlabelled tax reads "Tax" there.

Tiles, titles and messages stay generic.

The app stores no region, so "region is HST" cannot be checked, and one **Tax Period** can hold several labels, so no single label can name a whole report. The Custom Report already uses these words.

Example: a freelancer charges two taxes, at 5% and 9.975%, each with its own label. They see one "Tax collected" tile, and each Entry in the list shows its own label and rate. The "By tax" table under the tiles gives each label its own row, so they can fill in both returns.

## Considered Options

- **CRA and HST wording where the label is HST (the 03 default).** Dropped: someone in another country who names a rate "HST" would read about a tax office that is not theirs.
- **The label while a period holds exactly one, generic words otherwise.** Dropped: the same tile would change its name after one purchase at another rate.
- **No label outside a single Entry (this ADR as first written).** Dropped: someone who files two taxes on two returns could not read either figure.
- **"By tax rate", one row per rate.** Dropped: HST 13% and HST 15% go on one return, and the Custom Report already groups by label and rate.
