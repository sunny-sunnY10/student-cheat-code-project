# Test checklist (do this before putting it online)

## 1. Start it
1. Install Node.js (version 18 or newer) from https://nodejs.org, then restart your computer if asked.
2. Unzip this folder. Windows: double-click **start.bat**. Mac: double-click **start.command** (if Mac blocks it, right-click > Open).
3. Your browser opens http://localhost:3000. Keep the black window open while testing. Close it to stop the site.

Optional: to test the AI helper and the owner page, open start.bat (or start.command) in Notepad/TextEdit, remove the `rem` / `#` at the start of the two `ANTHROPIC_API_KEY` and `ADMIN_KEY` lines, fill in your values, save, and start again.

## 2. Test on two devices (the real test)
1. Connect your phone to the **same Wi-Fi** as your computer.
2. Find your computer's address: Windows: open Command Prompt, type `ipconfig`, look for "IPv4 Address" (like 192.168.1.20). Mac: System Settings > Wi-Fi > Details.
3. On the phone open `http://192.168.1.20:3000` (use your own number).
Note: Copy code and Paste buttons can behave differently on plain http phones. This is normal and works on real https once online.

## 3. Checklist
Tick each one.

- [ ] **Upload a photo:** tap Upload file, choose a photo. A 6-character code appears.
- [ ] **Receive on the other device:** tap Receive, type the code. The photo shows as a preview and Download saves it.
- [ ] **Original quality:** compare the downloaded photo's file size with the original. They should be the same.
- [ ] **Video:** upload a video. On the other device, press play and drag the timeline forward. It should play and skip smoothly.
- [ ] **Many files:** upload 3 or more files at once. All appear. "Download all" works.
- [ ] **Big file:** upload a large file (for example 500 MB). The progress bar moves to 100%.
- [ ] **Documents:** upload a PDF, an Excel file and a code file. Each downloads correctly and opens.
- [ ] **Text:** tap Send text, paste a message. Receive it with the code. Copy message works.
- [ ] **Share link:** on the code screen tap Copy link and open it on the other device. It shows the files straight away.
- [ ] **Lowercase code:** type the code in small letters. It still works.
- [ ] **Wrong code:** type a wrong code. You see "Nothing found for that code".
- [ ] **Delete now:** upload something, tap Delete now, then try the code on the other device. It no longer works.
- [ ] **AI helper (needs key):** tap Ask AI, ask a question, ask for today's news, and send a photo of a maths problem. Answers appear.
- [ ] **AI without key:** if no key is set, you see the message that the AI isn't switched on.
- [ ] **Report:** open some content and tap "Report this content".
- [ ] **Owner page (needs ADMIN_KEY):** open /admin.html, enter the key, press Load reports. You see the report and can delete the content.
- [ ] **Terms and Privacy:** open the links in the footer. Both pages load.
- [ ] **Privacy of stored data:** open the `private-data` folder. File names and contents look like random unreadable data. Try opening http://localhost:3000/private-data/ in the browser. It must say "Not found".
- [ ] **Dark mode:** switch your phone or computer to dark mode. The site changes colors.

## 4. If something doesn't work
Write down which line failed and what you saw (or send a screenshot of the black window), and tell me. I'll fix it.

When everything is ticked, you are ready to go online.
