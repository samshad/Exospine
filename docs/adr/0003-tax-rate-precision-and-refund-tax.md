# Tax rates carry three decimals, and a Refund carries its own tax

02 §4.9.4 allows rates with three decimals below 100, while 03 shows "0 to 99.99" in its error text. The domain follows 02, because real combined rates such as 14.975% need the third decimal; the UI text is corrected when those screens are built. A Refund works out its own tax with the same inclusive formula and its own rate snapshot, so returning a 115.00 purchase with 15.00 tax inside brings both the spend and the tax back to zero.
