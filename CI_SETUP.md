# GitHub Actions पर Content Agent (Android से)

**चलाना:** GitHub ऐप/ब्राउज़र → Actions → *Content Agent* → Run workflow → `plan`.
**देखना:** रन खोलो → नीचे *Summary* (script, fact-check, log)। Telegram secrets हों तो वही summary Telegram पर भी आती है।
**Approve:** command `approve` + episode (जैसे `e41`)।

## Secrets (Settings → Secrets and variables → Actions → Secrets)
| नाम | ज़रूरी? | कहाँ से |
|---|---|---|
| `ANTHROPIC_API_KEY` **या** `CLAUDE_CODE_OAUTH_TOKEN` (सिर्फ़ एक) | हाँ | API key: console.anthropic.com (pay-per-use). OAuth token: `claude setup-token` (browser वाली मशीन पर एक बार) |
| `YT_API_KEY` | **नहीं चाहिए** | research अब बिना key के चलता है (public search + channel RSS). Key हो तो `api` mode अपने आप चुनता है |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` | वैकल्पिक | @BotFather |
| `YT_CLIENT_ID`, `YT_CLIENT_SECRET`, `YT_REFRESH_TOKEN` | अभी नहीं | सिर्फ़ असली upload के समय |

## Tests
`npm test` (या `node tests/run.mjs`): 12 टेस्ट। इनमें pipeline वाले टेस्ट **नकली (mock) Claude** से चलते हैं: वे handoff, resume, error, approval, test-mode और वीडियो बनना जाँचते हैं, असली Claude की गुणवत्ता नहीं।

## Test mode
डिफ़ॉल्ट रूप से **ON**: कुछ भी YouTube पर upload/post नहीं होता, और `upload`/`reply`/`thumbnail` का code भी test mode में ख़ुद मना कर देता है। Live करने के लिए repo Variable `AGENT_LIVE` = `yes` (Settings → Variables). पहले `config.json` की `publish.testMode` भी देखो: workflow इसे `AGENT_TEST_MODE` से override करता है।

## Secrets की सुरक्षा
Artifact अपलोड और state सेव होने से पहले `scripts/scan-secrets.sh` API key/token जैसा कुछ मिलने पर दोनों रोक देता है। Public repo में comment drafts state branch में नहीं जाते।

## State
`data/` हर रन के बाद `agent-data` branch पर commit होता है (hook bank, content map, lessons, runs). `youtube-token.json` और screenshots कभी commit नहीं होते। **Repo public है तो यह branch भी public दिखेगा**: content plan गोपनीय रखना हो तो repo private करो।

## Video Generator (`tech-shorts/`, इसी repo में)
Script → आवाज़ → music → animated scenes + captions → 1080×1920 MP4। Remotion से बनता है।
- **`video_test`** command: Claude login के बिना पूरा video engine जाँचता है (sample script से MP4 बनाकर verify करता है)। **पहले यही चलाओ।**
- **`run`** command: पूरा pipeline (research → script → video → cover → approval)। Approve के बाद `approve` command।
- वीडियो रन पेज के **Artifacts → videos-and-review** में मिलता है (7 दिन)। Telegram secrets हों तो approval के लिए वीडियो Telegram पर भी जाता है। **Public repo में Artifacts कोई भी डाउनलोड कर सकता है।**
- आवाज़: पहले Kokoro (`af_heart`, 3 कोशिशें) आज़माता है, न चले तो espeak-ng (रोबोट जैसी, पर हमेशा चलती है)। `config.json` → `video.tts` से `espeak` या `kokoro` पक्का कर सकते हो।
- Music: हर episode के लिए code से बनती है (कोई copyright नहीं)।
- Frame check: ख़ाली दृश्य, गायब captions, दोहराए दृश्य अपने आप पकड़ता और बदलता है। फिर MP4 की जाँच (1080×1920, ≤60 सेकंड, आवाज़ मौजूद, ≤49 MB)। मतलब/अर्थ की जाँच के लिए `video.semanticReview` (डिफ़ॉल्ट ON: Claude contact-sheet की तस्वीर देखकर ग़लत/अप्रासंगिक दृश्य सुझाता है, थोड़ा ज़्यादा usage; बंद करने के लिए false)।
- Remotion व्यक्तिगत/छोटी टीम के लिए मुफ़्त है; बड़ी कंपनी के लिए उसका लाइसेंस अलग है।

## अभी क्या नहीं चलता / टेस्ट नहीं हुआ
- Browser research (Playwright+Chrome) CI पर टेस्ट नहीं हुआ; CI में `api` mode इस्तेमाल होता है।
- Kokoro आवाज़ का model डाउनलोड मेरे टेस्ट माहौल में बंद था, इसलिए वह पहली बार GitHub पर ही चलेगी।
- असली Claude से scene-planner और script लिखना टेस्ट नहीं हुआ (नकली stub से pipeline जाँचा गया)।
- Render का समय: मेरे 1-CPU टेस्ट में ~5 मिनट। GitHub runner पर अलग होगा।
- YouTube upload/OAuth: जानबूझकर बंद (test mode)।
