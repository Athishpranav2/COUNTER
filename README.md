# Counter

A phone tool for a BDM standing at a shop counter. It says which shops to go to today and why, walks through the five-step conversation with the shop's own numbers in front of them, and gives them a written summary to send the owner.

The manager gets their answer from that summary: the owner says whether it is right.

## Run it

One command, with [Node](https://nodejs.org) and git installed:

```
npx -y github:Athishpranav2/COUNTER
```

It opens in your browser at http://localhost:3000. The manager view is at http://localhost:3000/manager. There is no account, key or database to set up. The app needs Node 22.13; on an older one it fetches a newer Node for itself, which takes about half a minute the first time.

<details>
<summary>Other ways to run it</summary>

**From a download.** Press Code, then Download ZIP, unzip it, and in that folder run `npm start`.

**With Docker.**

```
docker build -t counter https://github.com/Athishpranav2/COUNTER.git
docker run --rm -p 3000:3000 counter
```

**On a phone.** The app prints an address that works for phones on the same wifi.

If port 3000 is busy, the app takes the next free one and prints it. `npm test` runs the tests. `TODAY=live npm start` uses the real date and removes the demo buttons.
</details>

| Today's list | At the counter | What the owner gets |
|---|---|---|
| ![Six shops to visit, each with a reason in rupees](docs/today.jpg) | ![The first of five checklist items, with six months of units](docs/visit.jpg) | ![The visit summary in Tamil with Yes and No buttons](docs/owner.jpg) |

![The manager view: each visit with how we know it happened](docs/manager.jpg)

## Try it in three minutes

1. **Be the BDM.** Pick Praveen K. Open the first shop, tap "I'm at the counter", fill the five items (promise something for **tomorrow**) and finish.
2. **Be the owner.** Copy the link behind "Open the owner page" into a private window, which stands in for the owner's phone, and tap Yes.
3. **Be the manager.** Open `/manager`. The visit reads "Owner confirmed from the link". Had you tapped Yes in the same browser, it would read "Confirmed on the BDM's own device". Tap "Show example visits" to see the page with a team's worth of visits. Those are made up, and each is marked Example.
4. **Be the BDM the next morning.** In the BDM app, scroll down and tap "Demo: go to the next day". The shop you promised something to is now first, and the visit starts by asking whether we kept our word.

The supplied data ends on 31 July 2026, so the app opens on Monday 3 August 2026. "Start over" on the manager page clears every visit and returns to that day.

## What the data said

| Finding | What the build does |
|---|---|
| Outlets that billed in July got 7.0 logged visits each over three months. Outlets with no billing at all got 7.4. | The daily list is ranked by money at stake, and shows the reason. |
| 106 outlets marked Dormant, Hold or Inactive billed in July. | Status is not used for ranking. Hold shows a warning. |
| 23 pairs of outlets look like the same shop entered twice. In 13 of them, only one code has any billing. | Billing is added across both codes, only one is listed, and the BDM is asked whether it is one shop. Nothing is merged automatically. |
| 2,347 of 5,904 logged visits have at least one oddity: overlapping times, 15+ minutes at a closed shop, a missing time, out of territory, and so on. | Shown to the manager as questions, not as accusations. |
| 108 outlets have no location. 89 have no usable phone number. | Location is never required. A missing number is asked for at the counter. |
| Towns are spelled several ways (CBE, Nellai, Tanjore), dates come in three formats. | Cleaned on load. The source files are never changed. |

## How the list is ranked

One number, in rupees: how far July fell below the average of the three months before, plus up to a quarter of July's billing as time since the last visit grows. Due promises come first. One of the six slots goes to a shop that has gone quiet. The BDM can swap any shop out.

## What the BDM sees before walking in

Besides the totals, one question to open with, chosen from the numbers by a few plain rules (`opener` in `lib/beat.js`), and two lines worked out from the billing file:

- **Fewer phones or cheaper ones?** iStore Telecom fell from ₹25.8 lakh to ₹12.9 lakh between June and July, but units only went from 20 to 19. The average phone went from ₹1.3 lakh to ₹68,000. That is a different conversation from "you sold less".
- **This shop or everyone?** The other shops of the same type in the same town, added together, for the same two months. It is left out when there are fewer than four to compare with.

## With no signal

Today's list and its shops are saved on the phone when the list loads. The app then opens, runs a whole visit and queues it with no connection, and sends it when the connection returns. Search and "show another" still need signal. Browsers only allow this on `localhost` or https, so a phone on plain http over wifi can finish a visit it has open but cannot reopen the app offline.

## Three outlets that share a wall

GPS cannot separate them. In the supplied file the closest two Madurai outlets are 191 m apart (duplicates aside), so the pins do not even show the problem. Location is therefore recorded as supporting detail and never decides anything. What identifies the shop is its owner: the summary goes to the number on file for that shop, and that person says yes or no.

**This is not proof.** A BDM could type a wrong number for an outlet, or open the link on a second phone. It makes faking a visit more work than the old log did.

## What I assumed

- **The checklists.** The brief mentions one per outlet type but none was attached. I used the five steps it describes (review, blocker, help, collect, order) and wrote the wording for each type. It is all in `config/checklists.json`. The app will not start with more than five items.
- **"Multi-Yard"** means one owner with several locations.
- **Money owed** is not in the data, so the BDM records what the owner says. It is not checked against accounts.
- Slashed dates are day first. A BDM's territory is the outlet's town.
- Six shops a day, because the old log averages 6.5 visits.
- Owners have WhatsApp. The BDM can send the summary in English or Tamil, and the owner can switch.
- **The Tamil** was drafted by AI. The text is in `config/tamil.json` for the checklist answers, `lib/visit.js`, `lib/app.js` and `public/confirm.js` for the rest. I have read it through. No shop owner has tried it yet.

## What I left out

- **A GPS pass or fail**, on purpose. It would fail honest BDMs at the 108 outlets without a pin, and pass anyone standing next door.
- **BDM scores and rankings.** They would teach people to fill the form for the score.
- **Weekly planning and routes.** The app gives a day's list. A week needs travel times I do not have.
- **Real order entry.** Units only, no stock or prices.
- **Login security.** You pick a name, and the manager page is open. Do not put this on the public internet with real data.
- **Tamil for the BDM's own screens.** Only what the owner reads is translated.

## What I would do next

1. Spend a day with one BDM and replace my checklist wording with theirs.
2. Send the summary from the company's own WhatsApp number, so the BDM never holds the link.
3. Load real outstanding amounts, so "collect" starts from a figure.
4. Add PIN login.
5. After a month, check whether visited shops recovered more than similar shops that were not visited. If not, the ranking is wrong.

## Where things are

`lib/clean.js` fixes raw values. `lib/data.js` loads the files, finds duplicates and flags the old log. `lib/beat.js` ranks. `lib/visit.js` checks a visit and writes the summary. `lib/example.js` makes the example visits. `lib/app.js` is the server. `public/` holds the three screens. New visits are kept in SQLite at `var/counter.db`.
