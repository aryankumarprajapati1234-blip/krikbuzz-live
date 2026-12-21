# Krikbuzz Live | Round 2 walkthrough

## 30-second introduction

“Krikbuzz Live ek simulated T20 match centre hai. Node server har lagbhag 2.4 seconds mein ek delivery generate karta hai. Pehle ball aur scoreboard ek hi database transaction mein save hote hain. Phir WebSocket se connected fans ko update milta hai. AI commentary ka kaam baad mein hota hai, isliye slow AI response score ko delay nahi karta.”

## 1. Network chala gaya toh missed balls kaise milengi?

Socho last ball ka `seq` 78 tha. Internet wapas aaya tab server 83 par tha.

1. Browser `/ws?matchId=demo&since=78` open karta hai.
2. Server SQLite se `seq > 78` waali balls ascending order mein read karta hai. Pehle 79, 80, 81, 82 aur 83 milti hain.
3. Replay ke time is socket par direct live balls temporarily skip hoti hain. Agar isi beech 84 aa gayi, server database dobara check karke use bhi replay mein bhejta hai.
4. Jab client ka cursor latest sequence tak pahunchta hai, server current snapshot bhejta hai aur socket live stream join karta hai.
5. Client duplicate sequence ignore karta hai. Gap dikhe toh last continuous sequence se reconnect karta hai.

**Interview point.** Over number ko cursor nahi bana sakte. Ek wide aur uske baad waali legal delivery ka display label same ho sakta hai. Dono ka `seq` alag hai.

**Show in code.** `src/hub.js` mein `replay`, `src/store.js` mein `since` aur `public/app.js` mein `receive`.

## 2. AI fake stats kaise avoid karta hai?

“Top scorer kaun hai?” ke liye application stored batters ke runs compare karti hai. Agar Aarav ke 42 aur Vihaan ke 38 hain, verified answer pehle hi Aarav ke 42 runs se ban chuka hai. Ye numbers sirf example hain.

Model ko question ke liye ek fact key choose karni hoti hai, jaise `top_scorer`. Server actual sentence apni fact list se uthata hai. Model ka likha hua arbitrary number display nahi hota. Agar two batters tie karein toh dono names aate hain. Unavailable ya speculative questions, jaise “Who will win tomorrow?”, refuse hote hain.

**Honest limitation.** Unfamiliar wording par model kabhi galat fact choose kar sakta hai. Number phir bhi stored fact se aata hai. Common questions mein deterministic matching ko priority milti hai.

**Commentary.** Har ball ke saath ek instant fallback line aati hai. Configured model usi delivery ke verified phrases se line compose karta hai. Valid result ko same `seq` ke liye update karte hain. Is update se runs dobara add nahi hote.

**Show in code.** `src/ai.js` mein `facts`, `answer` aur `commentary`. Provider key missing ho toh clearly bolo ki demo local fallback mein hai.

## 3. 100,000 fans par pehle kya break hoga?

Likely pressure socket memory, network bandwidth aur ek process ke broadcast loop par aayega. Agar ek message 4 KB ka hai toh 100,000 fans ke liye lagbhag 400 MB **per delivery** ho jaata hai. 2.4-second gap par average lagbhag 167 MB/s hai, protocol overhead se pehle. Ye estimate hai. Actual tests 50 sockets par hue hain.

| Problem | Next design step |
| --- | --- |
| Har fan ko full scorecard bhejna expensive hai | First load par snapshot, phir sirf changed fields. |
| Ek Node process par bahut saare sockets | Load balancer aur multiple WebSocket instances. Redis pub/sub se har instance ko update ka signal. |
| Slow phone ki queue badh rahi hai | Buffer limit aur disconnect. Phone cursor se replay karega. |
| Bahut saari simultaneous predictions aur messages | Shared Postgres, unique constraints, indexed reads aur chat rooms. |
| Redis signal miss ho gaya | Durable delivery log se replay. Existing build mein periodic polling bhi hai. |
| Reconnect storm | Random delay ke saath retries, cached snapshots aur bounded replay pages. |
| AI quota | Commentary ek baar per ball. Sab fans same result share karte hain. Q&A ko fact aur sequence ke basis par cache kar sakte hain. |

**Current scope.** Do Node processes same machine par SQLite file share karte hain. Multi-host deployment ke liye shared transactional database chahiye.

## 4. Follow-up questions

**Run rate ka formula?** 2.3 overs ka matlab 15 legal balls. Agar 27 runs hain toh `27 × 6 / 15 = 10.80`. Decimal 2.3 se divide karna galat hoga.

**Double prediction kaise roki?** Server active prediction window check karta hai. Database primary key mein match, round, innings, over aur user included hain. Ek user ki do simultaneous requests mein sirf ek insert successful hota hai. Doosri ko 409 milta hai.

**Wide se over start hua toh?** Wide count hote hi prediction lock ho jaati hai. Legal ball count abhi zero hai. Lock ke liye first delivery matter karti hai.

**Admin role kaise protect hai?** Signup body mein `role: "admin"` bhejne par bhi user fan hi banega. Server protected request par session aur database role check karta hai.

**Chat limit?** Accepted messages ke timestamps se rolling ten-second window check hoti hai. Moderation ke baad transaction ke andar dobara count hota hai. Sixth message ko 429 milta hai. Abuse ko 422.

## 5. Two-minute demo order

1. `npm ci` ke baad `npm start`. Browser mein [localhost:3000](http://localhost:3000) kholo. Do balls aane do aur scorecard dikhao.
2. Ek fan account banao. Agle over ka ek range select karo. Doosri browser window mein fan chat ka live update dikhao.
3. “Who is the top scorer?” pucho aur scorecard se compare karo. Answer par delivery number dikhao, kyunki match chalta rahega.
4. “Who will win tomorrow?” se refusal dikhao. Leaderboard par settled points dikhao.
5. Network disconnect karke kuch balls miss karo. Reconnect ke baad updated score aur commentary dikhao. Automated proof ke liye `npm run load` chalao.

**Submission se pehle** provider key configure karo, `npm run check:ai` verify karo aur deployed URL par `npm run load -- https://YOUR-HOST 10` run karo. Local results ko public deployment ke results ke roop mein present mat karna.
