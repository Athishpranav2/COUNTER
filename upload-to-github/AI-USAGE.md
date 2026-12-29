# AI usage

**Tool:** Claude Code (Claude Opus 5.6), in the Claude desktop app.

**What it did:** nearly all of the hands-on work. It read the brief, profiled the four CSV files, chose the flow, and wrote the code, the tests, the checklist wording and the first draft of these documents. It also clicked through the app in a browser, including a full visit with the server switched off. It drafted the Tamil text, which I then read through and approved.

**Where the AI was wrong**

Its first analysis said 1,018 of the 5,904 logged visits were outside the BDM's territory. The real figure is 286.

It had matched outlet towns to territories with a short list of aliases (Madras, Tiruchirappalli) and missed five others: CBE, Mdu, Nellai, Tanjore and Tiruppur. Every visit to an outlet spelled that way was counted as a BDM straying, which would have wrongly accused people who were where they should have been.

**How it was caught:** the same analysis printed a count of outlets by town. It showed 17 towns, and there are only 12 territories. The five extras were all other spellings of towns already in the list. The aliases were added, and a test (`every town spelling lands in one of the twelve territories`) now fails if a new spelling turns up. Claude caught this while checking its own output, before the figure reached the app.
